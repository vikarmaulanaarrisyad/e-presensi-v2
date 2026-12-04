"use server";

import { prisma } from "@/lib/prisma";
import { isWithinGeofence } from "@/lib/geo";
import { revalidatePath } from "next/cache";
import { AttendanceStatus } from "@prisma/client";
import { uploadAttendancePhotoToDrive } from "@/lib/google-drive";
import { requireAuth } from "@/server/utils/auth-guard";
import { toUtcMidnight, getMonthUtcRange, getWibDateParts } from "@/lib/date-utils";
import { createPermitRequest } from "@/server/repositories/permit.repo";

function safeRevalidatePath(path: string) {
  try {
    revalidatePath(path);
  } catch {
    // Ignore when called outside of Next.js request context (e.g. testing)
  }
}

export interface MobileAttendancePayload {
  userId?: string;
  type: "CHECK_IN" | "CHECK_OUT" | "FULL";
  lat?: number;
  lng?: number;
  distance?: number;
  photoBase64?: string;
  notes?: string;
  dateStr?: string; // YYYY-MM-DD for backdated/retroactive attendance
  customCheckInTime?: string; // HH:mm
  customCheckOutTime?: string; // HH:mm
}

interface DailyScheduleEntry {
  day?: number;
  isActive?: boolean;
  startTime?: string;
  lateThreshold?: string;
  endTime?: string;
}

function resolveScheduleForIsoDay(
  settings: {
    workStartTime?: string | null;
    lateThreshold?: string | null;
    workEndTime?: string | null;
    workDays?: string | null;
    dailySchedules?: string | null;
  },
  isoDay: number
) {
  const activeWorkDays = String(settings.workDays || "1,2,3,4,5,6")
    .split(",")
    .map((s: string) => Number(s.trim()))
    .filter((n: number) => !isNaN(n));

  let isWeekend =
    !activeWorkDays.includes(isoDay) && !(isoDay === 7 && activeWorkDays.includes(0));
  let workStartTime = settings.workStartTime || "07:00";
  let lateThreshold = settings.lateThreshold || "07:15";
  let workEndTime = settings.workEndTime || "14:00";

  if (settings.dailySchedules) {
    try {
      const parsed = JSON.parse(settings.dailySchedules);
      if (Array.isArray(parsed)) {
        const dayCfg = (parsed as DailyScheduleEntry[]).find((d) => d.day === isoDay);
        if (dayCfg) {
          if (typeof dayCfg.isActive === "boolean") {
            isWeekend = !dayCfg.isActive;
          }
          if (dayCfg.startTime) workStartTime = dayCfg.startTime;
          if (dayCfg.lateThreshold) lateThreshold = dayCfg.lateThreshold;
          if (dayCfg.endTime) workEndTime = dayCfg.endTime;
        }
      }
    } catch {
      // fallback to global settings
    }
  }

  return { isWeekend, workStartTime, lateThreshold, workEndTime };
}

/**
 * Standardized upsert for attendance logs using strict UTC midnight for @db.Date
 */
async function upsertAttendanceRecord({
  logId,
  madrasahId,
  userId,
  date,
  data,
}: {
  logId?: string | null;
  madrasahId: string;
  userId: string;
  date: Date;
  data: any;
}) {
  const dateUtc = toUtcMidnight(date);

  if (logId) {
    try {
      return await prisma.attendanceLog.update({
        where: { id: logId },
        data,
      });
    } catch {
      // Fall through to upsert
    }
  }

  return await prisma.attendanceLog.upsert({
    where: {
      userId_date: {
        userId,
        date: dateUtc,
      },
    },
    create: {
      madrasahId,
      userId,
      date: dateUtc,
      ...data,
    },
    update: data,
  });
}

/**
 * Fetch teacher profile, madrasah geofence settings, today's attendance status, and holiday status
 */
export async function getTeacherMobileDashboardData(explicitUserId?: string) {
  try {
    const user = await requireAuth();

    let targetUserId = user.id;
    if (user.role === "TEACHER" || user.role === "KEPALA_MADRASAH") {
      targetUserId = user.id;
    } else if (user.role === "ADMIN_MADRASAH") {
      if (explicitUserId && explicitUserId.trim()) {
        const check = await prisma.user.findFirst({
          where: { id: explicitUserId.trim(), madrasahId: user.madrasahId },
          select: { id: true },
        });
        if (!check) {
          return { error: "Akses ditolak: Guru tidak terdaftar di madrasah Anda." };
        }
        targetUserId = check.id;
      }
    } else if (user.role === "SUPERADMIN") {
      if (explicitUserId && explicitUserId.trim()) {
        targetUserId = explicitUserId.trim();
      }
    }

    const userId = targetUserId;

    let teacher: any = null;
    try {
      teacher = await prisma.user.findUnique({
        where: { id: userId },
        include: {
          position: true,
          madrasah: {
            include: {
              settings: true,
            },
          },
        },
      });
    } catch {
      teacher = await prisma.user.findUnique({
        where: { id: userId },
        include: {
          madrasah: {
            include: {
              settings: true,
            },
          },
        },
      });
    }

    if (!teacher) {
      return { error: "Data pengguna tidak ditemukan." };
    }

    // If the logged-in user is an ADMIN / SUPERADMIN testing the mobile portal:
    if (teacher.role !== "TEACHER" && teacher.role !== "KEPALA_MADRASAH") {
      const targetMadrasahId = teacher.madrasahId;
      let previewTeacher: any = null;

      if (targetMadrasahId) {
        try {
          previewTeacher = await prisma.user.findFirst({
            where: { madrasahId: targetMadrasahId, role: "TEACHER", isActive: true },
            include: {
              position: true,
              madrasah: {
                include: { settings: true },
              },
            },
            orderBy: { name: "asc" },
          });
        } catch {
          previewTeacher = await prisma.user.findFirst({
            where: { madrasahId: targetMadrasahId, role: "TEACHER", isActive: true },
            include: {
              madrasah: {
                include: { settings: true },
              },
            },
            orderBy: { name: "asc" },
          });
        }
      }

      if (!previewTeacher && teacher.role === "SUPERADMIN") {
        try {
          previewTeacher = await prisma.user.findFirst({
            where: { role: "TEACHER", isActive: true },
            include: {
              position: true,
              madrasah: {
                include: { settings: true },
              },
            },
            orderBy: { name: "asc" },
          });
        } catch {
          previewTeacher = await prisma.user.findFirst({
            where: { role: "TEACHER", isActive: true },
            include: {
              madrasah: {
                include: { settings: true },
              },
            },
            orderBy: { name: "asc" },
          });
        }
      }

      if (previewTeacher) {
        teacher = previewTeacher;
      }
    }

    if (!teacher || !teacher.madrasah) {
      return { error: "Data guru atau madrasah tidak ditemukan." };
    }

    const madrasahId = teacher.madrasah.id;
    const settings = teacher.madrasah.settings ?? {
      latitude: -6.2615,
      longitude: 106.8106,
      radiusMeters: 50,
      workStartTime: "07:00",
      lateThreshold: "07:15",
      workEndTime: "14:00",
      workDays: "1,2,3,4,5,6",
      requireSelfie: true,
    };

    // Standardized today UTC midnight and monthly range
    const todayUtc = toUtcMidnight();
    const { startDate: startOfMonth, endDate: endOfMonth } = getMonthUtcRange(
      todayUtc.getUTCFullYear(),
      todayUtc.getUTCMonth() + 1
    );

    // 1. Fetch Today's Attendance Log (exact UTC midnight match for @db.Date)
    const todayLog = await prisma.attendanceLog.findFirst({
      where: {
        userId: teacher.id,
        madrasahId,
        date: todayUtc,
      },
    });

    // 2. Check if Today is Holiday (Single or Multi-day / Semester break)
    const holiday = await prisma.holiday.findFirst({
      where: {
        madrasahId,
        OR: [
          {
            endDate: null,
            date: todayUtc,
          },
          {
            date: { lte: todayUtc },
            endDate: { gte: todayUtc },
          },
        ],
      },
    });

    // 3. Check day of week & resolve today's dailySchedules (1=Senin..7=Minggu)
    const isoDay = todayUtc.getUTCDay() === 0 ? 7 : todayUtc.getUTCDay();
    const resolvedTodaySchedule = resolveScheduleForIsoDay(
      settings as {
        workStartTime?: string | null;
        lateThreshold?: string | null;
        workEndTime?: string | null;
        workDays?: string | null;
        dailySchedules?: string | null;
      },
      isoDay
    );
    const isWeekend = resolvedTodaySchedule.isWeekend;
    const effectiveWorkStartTime = resolvedTodaySchedule.workStartTime;
    const effectiveLateThreshold = resolvedTodaySchedule.lateThreshold;
    const effectiveWorkEndTime = resolvedTodaySchedule.workEndTime;

    const monthlyLogs = await prisma.attendanceLog.findMany({
      where: {
        userId: teacher.id,
        madrasahId,
        date: {
          gte: startOfMonth,
          lte: endOfMonth,
        },
      },
      select: {
        id: true,
        date: true,
        status: true,
        checkInTime: true,
        checkOutTime: true,
      },
    });

    const presentMonth = monthlyLogs.filter((l) => l.status === "PRESENT" || l.status === "DUTY").length;
    const lateMonth = monthlyLogs.filter((l) => l.status === "LATE").length;
    const permitMonth = monthlyLogs.filter((l) => l.status === "PERMIT").length;
    const sickMonth = monthlyLogs.filter((l) => l.status === "SICK").length;
    const absentMonth = monthlyLogs.filter((l) => l.status === "ABSENT").length;
    const totalMonth = monthlyLogs.length;

    const nowMs = Date.now();
    let totalWorkMinutes = 0;
    monthlyLogs.forEach((l) => {
      if (l.checkInTime && l.checkOutTime) {
        const diffMs = new Date(l.checkOutTime).getTime() - new Date(l.checkInTime).getTime();
        if (diffMs > 0) {
          totalWorkMinutes += Math.min(16 * 60, Math.round(diffMs / (1000 * 60)));
        }
      } else if (
        l.checkInTime &&
        l.date.getTime() === todayUtc.getTime() &&
        (l.status === "PRESENT" || l.status === "LATE")
      ) {
        // Count live elapsed minutes for today's active shift only (never fabricate +6h for past incomplete logs)
        const elapsedMs = nowMs - new Date(l.checkInTime).getTime();
        if (elapsedMs > 0) {
          totalWorkMinutes += Math.min(12 * 60, Math.round(elapsedMs / (1000 * 60)));
        }
      }
    });

    const totalWorkHours = (totalWorkMinutes / 60).toFixed(1);
    // Weighted discipline rate: on-time/duty = 100%, late = 50%, permit/sick/absent = 0%; 0% when no logs yet
    const disciplineRate =
      totalMonth > 0
        ? Math.min(100, Math.round(((presentMonth + lateMonth * 0.5) / totalMonth) * 100))
        : 0;

    return {
      success: true,
      teacher: {
        id: teacher.id,
        name: teacher.name,
        nip: teacher.nip ?? "-",
        email: teacher.email,
        phone: teacher.phone ?? "-",
        avatarUrl: teacher.avatarUrl,
        positionName: (teacher as any).position?.name || "Guru Madrasah",
        isHeadmaster: (teacher as any).position?.isHeadmaster || false,
        madrasahName: teacher.madrasah.name,
        madrasahAddress: teacher.madrasah.address ?? "",
      },
      settings: {
        latitude: settings.latitude,
        longitude: settings.longitude,
        radiusMeters: settings.radiusMeters,
        workStartTime: effectiveWorkStartTime,
        lateThreshold: effectiveLateThreshold,
        workEndTime: effectiveWorkEndTime,
        requireSelfie: settings.requireSelfie,
        allowBackdatedAttendance: (settings as any).allowBackdatedAttendance ?? false,
      },
      todayLog: todayLog
        ? {
            id: todayLog.id,
            status: todayLog.status,
            checkInTime: todayLog.checkInTime ? todayLog.checkInTime.toISOString() : null,
            checkInDistance: todayLog.checkInDistance,
            checkInPhotoUrl: todayLog.checkInPhotoUrl,
            checkInLat: todayLog.checkInLat,
            checkInLng: todayLog.checkInLng,
            checkOutTime: todayLog.checkOutTime ? todayLog.checkOutTime.toISOString() : null,
            checkOutDistance: todayLog.checkOutDistance,
            checkOutPhotoUrl: todayLog.checkOutPhotoUrl,
            notes: todayLog.notes,
          }
        : null,
      holiday: holiday
        ? {
            name: holiday.name,
            isNational: holiday.isNational,
            description: holiday.description,
          }
        : null,
      isWeekend,
      monthlyStats: {
        presentMonth,
        lateMonth,
        permitMonth,
        sickMonth,
        absentMonth,
        totalMonth,
        totalWorkHours,
        disciplineRate,
      },
    };
  } catch (error: any) {
    console.error("Gagal memuat data mobile guru:", error);
    return { error: error.message || "Gagal memuat data presensi mobile." };
  }
}

/**
 * Record Check-In or Check-Out with Geofencing and Selfie
 */
export async function recordMobileAttendanceAction(payload: MobileAttendancePayload) {
  try {
    const sessionUser = await requireAuth();

    let userId = sessionUser.id;
    if (sessionUser.role === "TEACHER" || sessionUser.role === "KEPALA_MADRASAH") {
      userId = sessionUser.id; // Non-admin GTK can ONLY record attendance for themselves
    } else if (sessionUser.role === "ADMIN_MADRASAH") {
      if (payload.userId && payload.userId !== sessionUser.id) {
        const check = await prisma.user.findFirst({
          where: { id: payload.userId, madrasahId: sessionUser.madrasahId },
          select: { id: true },
        });
        if (!check) {
          return { error: "Akses ditolak: Guru tidak terdaftar di madrasah Anda." };
        }
        userId = check.id;
      }
    } else if (sessionUser.role === "SUPERADMIN") {
      if (payload.userId) {
        userId = payload.userId;
      }
    }

    const teacher = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        madrasah: {
          include: {
            settings: true,
          },
        },
      },
    });

    if (!teacher || !teacher.madrasah) {
      return { error: "Data guru tidak terdaftar pada madrasah." };
    }

    const settings = teacher.madrasah.settings;
    if (!settings) {
      return { error: "Pengaturan koordinat madrasah belum dikonfigurasi oleh admin." };
    }

    // 1. Check Target Date & Backdated / Retroactive Mode
    const now = new Date();
    const todayUtc = toUtcMidnight();

    let targetDateUtc: Date = todayUtc;
    let isBackdated = false;

    if (payload.dateStr) {
      const targetDate = toUtcMidnight(payload.dateStr);

      if (targetDate > todayUtc) {
        return { error: "Tidak dapat melakukan presensi untuk tanggal di masa depan." };
      }

      if (targetDate < todayUtc) {
        isBackdated = true;
        const allowBackdated = (settings as any).allowBackdatedAttendance ?? false;
        if (!allowBackdated) {
          return {
            error: "Fitur presensi tanggal terlewat sedang dinonaktifkan oleh Admin Madrasah.",
          };
        }

        // Enforce maximum 14-day lookback window for self-service backdated attendance
        const diffDaysBack = Math.round(
          (todayUtc.getTime() - targetDate.getTime()) / (1000 * 60 * 60 * 24)
        );
        if ((sessionUser.role === "TEACHER" || sessionUser.role === "KEPALA_MADRASAH") && diffDaysBack > 14) {
          return {
            error:
              "Presensi susulan mandiri hanya diperbolehkan maksimal 14 hari ke belakang. Hubungi Operator Madrasah untuk tanggal yang lebih lama.",
          };
        }
      }

      targetDateUtc = targetDate;
    }

    // 2. Check Selfie Requirement (only enforced for live real-time attendance)
    if (!isBackdated && settings.requireSelfie && !payload.photoBase64) {
      return { error: "Foto wajah verifikasi diperlukan untuk melakukan presensi." };
    }

    // 3. Geofencing verification (strictly enforced for live real-time attendance)
    if (!isBackdated) {
      if (
        typeof payload.lat !== "number" ||
        typeof payload.lng !== "number" ||
        !Number.isFinite(payload.lat) ||
        !Number.isFinite(payload.lng) ||
        (payload.lat === 0 && payload.lng === 0)
      ) {
        return {
          error:
            "Koordinat GPS valid tidak terdeteksi. Aktifkan layanan lokasi (GPS) perangkat Anda untuk melakukan presensi.",
        };
      }
    }

    const effectiveCheckLat =
      typeof payload.lat === "number" && Number.isFinite(payload.lat)
        ? payload.lat
        : settings.latitude;
    const effectiveCheckLng =
      typeof payload.lng === "number" && Number.isFinite(payload.lng)
        ? payload.lng
        : settings.longitude;

    const geofence = isWithinGeofence(
      effectiveCheckLat,
      effectiveCheckLng,
      settings.latitude,
      settings.longitude,
      settings.radiusMeters
    );

    if (!isBackdated) {
      // Give a generous 15m GPS jitter tolerance for real-world devices
      const allowedRadius = settings.radiusMeters + 15;
      if (geofence.distance > allowedRadius) {
        return {
          error: `Anda berada ${geofence.distance.toFixed(1)} meter dari madrasah. Presensi hanya diizinkan dalam radius ${settings.radiusMeters} meter.`,
        };
      }
    }

    const wibNow = getWibDateParts(now);

    // Upload foto selfie ke Google Drive Madrasah jika madrasah mengaktifkan Google Drive
    let processedPhotoUrl: string | null = payload.photoBase64 || null;
    if (payload.photoBase64 && teacher?.madrasah?.id) {
      try {
        const driveUrl = await uploadAttendancePhotoToDrive({
          madrasahId: teacher.madrasah.id,
          photoBase64: payload.photoBase64,
          teacherName: teacher.name || "Guru",
          dateStr: payload.dateStr || wibNow.dateStr,
          type: payload.type === "CHECK_OUT" ? "CHECK_OUT" : "CHECK_IN",
        });
        if (driveUrl) {
          processedPhotoUrl = driveUrl;
        }
      } catch (driveErr) {
        console.warn("Upload Google Drive gagal, menggunakan foto langsung:", driveErr);
      }
    }

    // Find existing log on the target date (exact UTC midnight match for @db.Date)
    let log = await prisma.attendanceLog.findFirst({
      where: {
        userId: teacher.id,
        madrasahId: teacher.madrasah.id,
        date: targetDateUtc,
      },
      orderBy: { createdAt: "desc" },
    });

    // 4. Handle Backdated / Retroactive Submission
    if (isBackdated) {
      // Integrity guard for non-admin roles: prevent overwriting existing PRESENT/LATE/PERMIT/SICK/DUTY records
      if ((sessionUser.role === "TEACHER" || sessionUser.role === "KEPALA_MADRASAH") && log) {
        if (log.status === "PERMIT" || log.status === "SICK" || log.status === "DUTY") {
          return {
            error:
              "Tanggal ini sudah tercatat dengan status Izin/Sakit/Dinas Luar dan tidak dapat ditimpa melalui presensi susulan.",
          };
        }
        if ((payload.type === "FULL" || payload.type === "CHECK_IN") && log.checkInTime) {
          return {
            error:
              "Presensi masuk pada tanggal ini sudah tercatat sebelumnya dan tidak dapat diubah sendiri. Gunakan mode Scan Keluar jika hanya lupa absen pulang, atau hubungi Operator Madrasah.",
          };
        }
        if (payload.type === "CHECK_OUT" && log.checkOutTime) {
          return {
            error:
              "Presensi pulang pada tanggal ini sudah tercatat sebelumnya dan tidak dapat diubah sendiri.",
          };
        }
      }

      const targetIsoDay = targetDateUtc.getUTCDay() === 0 ? 7 : targetDateUtc.getUTCDay();
      const targetDaySchedule = resolveScheduleForIsoDay(settings, targetIsoDay);
      const [threshH, threshM] = targetDaySchedule.lateThreshold.split(":").map(Number);

      const effectiveLat = payload.lat || settings.latitude;
      const effectiveLng = payload.lng || settings.longitude;
      const effectiveDistance = payload.distance || 0;

      if (payload.type === "FULL") {
        const inTimeStr = payload.customCheckInTime || targetDaySchedule.workStartTime;
        const outTimeStr = payload.customCheckOutTime || targetDaySchedule.workEndTime;
        const [inH, inM] = inTimeStr.split(":").map(Number);
        const [outH, outM] = outTimeStr.split(":").map(Number);

        if (isNaN(inH) || isNaN(inM) || isNaN(outH) || isNaN(outM)) {
          return { error: "Format jam masuk atau jam pulang tidak valid." };
        }
        if (outH * 60 + outM <= inH * 60 + inM) {
          return { error: "Jam pulang harus lebih akhir daripada jam masuk." };
        }

        const checkInTimestamp = new Date(
          `${payload.dateStr}T${String(inH).padStart(2, "0")}:${String(inM).padStart(2, "0")}:00+07:00`
        );
        const checkOutTimestamp = new Date(
          `${payload.dateStr}T${String(outH).padStart(2, "0")}:${String(outM).padStart(2, "0")}:00+07:00`
        );

        const isLate = inH > threshH || (inH === threshH && inM > threshM);
        const status: AttendanceStatus = isLate ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;

        const defaultNote =
          payload.notes || `Presensi susulan tanggal terlewat (${inTimeStr} - ${outTimeStr} WIB)`;

        log = await upsertAttendanceRecord({
          logId: log?.id,
          madrasahId: teacher.madrasah.id,
          userId: teacher.id,
          date: targetDateUtc,
          data: {
            checkInTime: checkInTimestamp,
            checkInLat: effectiveLat,
            checkInLng: effectiveLng,
            checkInDistance: effectiveDistance,
            checkInPhotoUrl: processedPhotoUrl || log?.checkInPhotoUrl || null,
            checkOutTime: checkOutTimestamp,
            checkOutLat: effectiveLat,
            checkOutLng: effectiveLng,
            checkOutDistance: effectiveDistance,
            checkOutPhotoUrl: processedPhotoUrl || log?.checkOutPhotoUrl || null,
            status,
            notes: defaultNote,
          },
        });

        safeRevalidatePath("/guru");
        safeRevalidatePath("/admin");

        return {
          success: true,
          message: `Presensi Lengkap susulan untuk tanggal ${payload.dateStr} berhasil dicatat!`,
          log: {
            id: log.id,
            date: log.date,
            checkInTime: log.checkInTime,
            checkOutTime: log.checkOutTime,
            status: log.status,
          },
        };
      }

      if (payload.type === "CHECK_IN") {
        const inTimeStr = payload.customCheckInTime || targetDaySchedule.workStartTime;
        const [inH, inM] = inTimeStr.split(":").map(Number);
        if (isNaN(inH) || isNaN(inM)) {
          return { error: "Format jam masuk tidak valid." };
        }

        const checkInTimestamp = new Date(
          `${payload.dateStr}T${String(inH).padStart(2, "0")}:${String(inM).padStart(2, "0")}:00+07:00`
        );

        const isLate = inH > threshH || (inH === threshH && inM > threshM);
        const status: AttendanceStatus = isLate ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;

        const defaultNote = `Presensi susulan tanggal terlewat (${inTimeStr} WIB)`;

        log = await upsertAttendanceRecord({
          logId: log?.id,
          madrasahId: teacher.madrasah.id,
          userId: teacher.id,
          date: targetDateUtc,
          data: {
            checkInTime: checkInTimestamp,
            checkInLat: effectiveLat,
            checkInLng: effectiveLng,
            checkInDistance: effectiveDistance,
            checkInPhotoUrl: processedPhotoUrl || log?.checkInPhotoUrl || null,
            status,
            notes: payload.notes || log?.notes || defaultNote,
          },
        });

        safeRevalidatePath("/guru");
        safeRevalidatePath("/admin");

        return {
          success: true,
          message: `Presensi Masuk susulan untuk tanggal ${payload.dateStr} berhasil dicatat!`,
          log: {
            id: log.id,
            date: log.date,
            checkInTime: log.checkInTime,
            status: log.status,
          },
        };
      } else if (payload.type === "CHECK_OUT") {
        const outTimeStr = payload.customCheckOutTime || targetDaySchedule.workEndTime;
        const [outH, outM] = outTimeStr.split(":").map(Number);
        if (isNaN(outH) || isNaN(outM)) {
          return { error: "Format jam pulang tidak valid." };
        }

        const checkOutTimestamp = new Date(
          `${payload.dateStr}T${String(outH).padStart(2, "0")}:${String(outM).padStart(2, "0")}:00+07:00`
        );

        if (!log || !log.checkInTime) {
          if (sessionUser.role === "TEACHER" || sessionUser.role === "KEPALA_MADRASAH") {
            return {
              error:
                "Belum ada catatan presensi masuk pada tanggal ini. Pilih mode 'Masuk & Pulang' untuk mengisi keduanya sekaligus.",
            };
          }

          // Admin/Superadmin retroactive fallback: validate against target day's schedule
          const inTimeStr = payload.customCheckInTime || targetDaySchedule.workStartTime;
          const [inH, inM] = inTimeStr.split(":").map(Number);
          if (isNaN(inH) || isNaN(inM) || outH * 60 + outM <= inH * 60 + inM) {
            return { error: "Jam pulang harus lebih akhir daripada jam masuk." };
          }
          const checkInTimestamp = new Date(
            `${payload.dateStr}T${String(inH).padStart(2, "0")}:${String(inM).padStart(2, "0")}:00+07:00`
          );
          const isLate = inH > threshH || (inH === threshH && inM > threshM);

          log = await upsertAttendanceRecord({
            logId: log?.id,
            madrasahId: teacher.madrasah.id,
            userId: teacher.id,
            date: targetDateUtc,
            data: {
              checkInTime: checkInTimestamp,
              checkInLat: effectiveLat,
              checkInLng: effectiveLng,
              checkInDistance: effectiveDistance,
              checkInPhotoUrl: processedPhotoUrl || null,
              checkOutTime: checkOutTimestamp,
              checkOutLat: effectiveLat,
              checkOutLng: effectiveLng,
              checkOutDistance: effectiveDistance,
              checkOutPhotoUrl: processedPhotoUrl || null,
              status: isLate ? AttendanceStatus.LATE : AttendanceStatus.PRESENT,
              notes:
                payload.notes || `Presensi susulan tanggal terlewat (${inTimeStr} - ${outTimeStr} WIB)`,
            },
          });
        } else {
          // Ensure backdated check-out is strictly after existing check-in
          if (checkOutTimestamp.getTime() <= new Date(log.checkInTime).getTime()) {
            return {
              error:
                "Jam pulang susulan harus lebih akhir daripada jam masuk yang sudah tercatat.",
            };
          }

          const mergedNotes = payload.notes?.trim()
            ? log.notes
              ? `${log.notes} | Pulang: ${payload.notes.trim()}`
              : payload.notes.trim()
            : log.notes || `Presensi pulang susulan tanggal terlewat (${outTimeStr} WIB)`;

          log = await prisma.attendanceLog.update({
            where: { id: log.id },
            data: {
              checkOutTime: checkOutTimestamp,
              checkOutLat: effectiveLat,
              checkOutLng: effectiveLng,
              checkOutDistance: effectiveDistance,
              checkOutPhotoUrl: processedPhotoUrl || log.checkOutPhotoUrl,
              notes: mergedNotes,
            },
          });
        }

        safeRevalidatePath("/guru");
        safeRevalidatePath("/admin");

        return {
          success: true,
          message: `Presensi Pulang susulan untuk tanggal ${payload.dateStr} berhasil dicatat!`,
          log: {
            id: log.id,
            date: log.date,
            checkOutTime: log.checkOutTime,
            status: log.status,
          },
        };
      }
    }

    // 5. Handle Live Today's Attendance
    if (payload.type !== "CHECK_IN" && payload.type !== "CHECK_OUT") {
      return {
        error: "Jenis presensi tidak valid untuk presensi langsung hari ini.",
      };
    }

    // Protect existing approved PERMIT / SICK / DUTY status on today's date
    if (log && (log.status === "PERMIT" || log.status === "SICK" || log.status === "DUTY")) {
      const statusText =
        log.status === "DUTY" ? "Dinas Luar" : log.status === "SICK" ? "Sakit" : "Izin";
      return {
        error: `Hari ini Anda sudah tercatat berstatus ${statusText} sehingga tidak perlu melakukan presensi masuk/pulang.`,
      };
    }

    if (payload.type === "CHECK_IN") {
      if (log && log.checkInTime) {
        return { error: "Anda sudah melakukan presensi masuk hari ini." };
      }

      const todaySchedule = resolveScheduleForIsoDay(settings, wibNow.isoDay);
      const [threshH, threshM] = todaySchedule.lateThreshold.split(":").map(Number);
      const isLate =
        wibNow.hours > threshH || (wibNow.hours === threshH && wibNow.minutes > threshM);

      const status: AttendanceStatus = isLate ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;

      log = await upsertAttendanceRecord({
        logId: log?.id,
        madrasahId: teacher.madrasah.id,
        userId: teacher.id,
        date: targetDateUtc,
        data: {
          checkInTime: now,
          checkInLat: effectiveCheckLat,
          checkInLng: effectiveCheckLng,
          checkInDistance: geofence.distance,
          checkInPhotoUrl: processedPhotoUrl || null,
          status,
          notes: payload.notes?.trim() || (isLate ? "Terlambat hadir" : "Hadir tepat waktu"),
        },
      });
    } else {
      // CHECK_OUT
      if (!log || !log.checkInTime) {
        return { error: "Anda belum melakukan presensi masuk hari ini." };
      }
      if (log.checkOutTime) {
        return { error: "Anda sudah melakukan presensi pulang hari ini." };
      }

      const cleanOutNote = payload.notes?.trim();
      const updatedNotes = cleanOutNote
        ? log.notes
          ? `${log.notes} | Pulang: ${cleanOutNote}`
          : cleanOutNote
        : log.notes;

      log = await prisma.attendanceLog.update({
        where: { id: log.id },
        data: {
          checkOutTime: now,
          checkOutLat: effectiveCheckLat,
          checkOutLng: effectiveCheckLng,
          checkOutDistance: geofence.distance,
          checkOutPhotoUrl: processedPhotoUrl || null,
          ...(updatedNotes !== log.notes ? { notes: updatedNotes } : {}),
        },
      });
    }

    safeRevalidatePath("/guru");
    safeRevalidatePath("/admin");

    return {
      success: true,
      message:
        payload.type === "CHECK_IN"
          ? "Presensi Masuk berhasil dicatat!"
          : "Presensi Pulang berhasil dicatat!",
      log: {
        id: log.id,
        date: log.date,
        checkInTime: log.checkInTime,
        checkOutTime: log.checkOutTime,
        status: log.status,
      },
    };
  } catch (error: any) {
    console.error("Gagal merekam presensi:", error);
    return { error: error.message || "Gagal menyimpan presensi ke database." };
  }
}

/**
 * Check attendance status for a specific date (used by teacher for retroactive / backdated attendance)
 */
export async function getTeacherAttendanceForDateAction(
  dateStr: string,
  explicitUserId?: string
) {
  try {
    const user = await requireAuth();
    let targetUserId = user.id;

    if (user.role === "TEACHER" || user.role === "KEPALA_MADRASAH") {
      targetUserId = user.id;
    } else if (user.role === "ADMIN_MADRASAH") {
      if (explicitUserId && explicitUserId.trim()) {
        const check = await prisma.user.findFirst({
          where: { id: explicitUserId.trim(), madrasahId: user.madrasahId },
          select: { id: true },
        });
        if (!check) {
          return { error: "Akses ditolak: Guru tidak terdaftar di madrasah Anda." };
        }
        targetUserId = check.id;
      }
    } else if (user.role === "SUPERADMIN") {
      if (explicitUserId && explicitUserId.trim()) {
        targetUserId = explicitUserId.trim();
      }
    }

    const userId = targetUserId;

    const targetDateUtc = toUtcMidnight(dateStr);

    const targetTeacher = await prisma.user.findUnique({
      where: { id: userId },
      select: { madrasahId: true },
    });

    const log = await prisma.attendanceLog.findFirst({
      where: {
        userId,
        date: targetDateUtc,
      },
    });

    const holiday = targetTeacher?.madrasahId
      ? await prisma.holiday.findFirst({
          where: {
            madrasahId: targetTeacher.madrasahId,
            OR: [
              { endDate: null, date: targetDateUtc },
              { date: { lte: targetDateUtc }, endDate: { gte: targetDateUtc } },
            ],
          },
        })
      : null;

    return {
      success: true,
      log: log
        ? {
            id: log.id,
            status: log.status,
            checkInTime: log.checkInTime ? log.checkInTime.toISOString() : null,
            checkOutTime: log.checkOutTime ? log.checkOutTime.toISOString() : null,
            notes: log.notes,
          }
        : null,
      holiday: holiday ? { name: holiday.name } : null,
    };
  } catch (error: any) {
    return { error: error.message || "Gagal memuat status presensi tanggal." };
  }
}

/**
 * Fetch monthly attendance history for a teacher
 */
export async function getTeacherMonthlyHistoryAction(
  userId: string,
  month: number, // 1 - 12
  year: number,
  page?: number,
  pageSize?: number
) {
  try {
    const sessionUser = await requireAuth();

    if ((sessionUser.role === "TEACHER" || sessionUser.role === "KEPALA_MADRASAH") && userId !== sessionUser.id) {
      return { error: "Akses ditolak: Anda hanya dapat melihat riwayat kehadiran Anda sendiri." };
    }

    if (sessionUser.role === "ADMIN_MADRASAH") {
      const check = await prisma.user.findFirst({
        where: { id: userId, madrasahId: sessionUser.madrasahId },
        select: { id: true },
      });
      if (!check) {
        return { error: "Akses ditolak: Guru tidak terdaftar di madrasah Anda." };
      }
    }
    const { startDate, endDate } = getMonthUtcRange(year, month);

    const teacher = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, madrasahId: true },
    });

    if (!teacher || !teacher.madrasahId) {
      return { error: "Guru tidak ditemukan." };
    }

    const currentPage = page && page > 0 ? Number(page) : 1;
    const limit = pageSize && pageSize > 0 ? Number(pageSize) : undefined;
    const skip = limit !== undefined ? (currentPage - 1) * limit : undefined;
    const take = limit;

    const [statusAggregates, totalCount, logs, holidays] = await Promise.all([
      // 1. SQL GroupBy for accurate full-month stats regardless of pagination
      prisma.attendanceLog.groupBy({
        by: ["status"],
        where: {
          userId: teacher.id,
          madrasahId: teacher.madrasahId,
          date: {
            gte: startDate,
            lte: endDate,
          },
        },
        _count: {
          status: true,
        },
      }),

      // 2. Total count of logs for the month
      prisma.attendanceLog.count({
        where: {
          userId: teacher.id,
          madrasahId: teacher.madrasahId,
          date: {
            gte: startDate,
            lte: endDate,
          },
        },
      }),

      // 3. Paginated logs with SQL take & skip
      prisma.attendanceLog.findMany({
        where: {
          userId: teacher.id,
          madrasahId: teacher.madrasahId,
          date: {
            gte: startDate,
            lte: endDate,
          },
        },
        orderBy: {
          date: "desc",
        },
        ...(skip !== undefined && { skip }),
        ...(take !== undefined && { take }),
      }),

      // 4. Holidays for the month
      prisma.holiday.findMany({
        where: {
          madrasahId: teacher.madrasahId,
          OR: [
            {
              date: {
                gte: startDate,
                lte: endDate,
              },
            },
            {
              date: { lte: endDate },
              endDate: { gte: startDate },
            },
          ],
        },
      }),
    ]);

    // Calculate Summary from SQL groupBy aggregates
    const statusCountMap = new Map<string, number>();
    statusAggregates.forEach((item) => {
      statusCountMap.set(item.status, item._count.status);
    });

    const stats = {
      present: (statusCountMap.get("PRESENT") ?? 0) + (statusCountMap.get("DUTY") ?? 0),
      duty: statusCountMap.get("DUTY") ?? 0,
      late: statusCountMap.get("LATE") ?? 0,
      permit: statusCountMap.get("PERMIT") ?? 0,
      sick: statusCountMap.get("SICK") ?? 0,
      absent: statusCountMap.get("ABSENT") ?? 0,
      total: totalCount,
    };

    return {
      success: true,
      logs: logs.map((l) => ({
        id: l.id,
        date: l.date.toISOString(),
        status: l.status,
        checkInTime: l.checkInTime ? l.checkInTime.toISOString() : null,
        checkInDistance: l.checkInDistance,
        checkInPhotoUrl: l.checkInPhotoUrl,
        checkOutTime: l.checkOutTime ? l.checkOutTime.toISOString() : null,
        checkOutDistance: l.checkOutDistance,
        checkOutPhotoUrl: l.checkOutPhotoUrl,
        notes: l.notes,
      })),
      holidays: holidays.map((h) => ({
        id: h.id,
        name: h.name,
        date: h.date.toISOString(),
        endDate: h.endDate ? h.endDate.toISOString() : null,
        isNational: h.isNational,
      })),
      stats,
      pagination: {
        total: totalCount,
        page: currentPage,
        pageSize: limit || totalCount,
        totalPages: limit ? Math.ceil(totalCount / limit) : 1,
      },
    };
  } catch (error: any) {
    console.error("Gagal memuat riwayat presensi:", error);
    return { error: error.message || "Gagal mengambil data riwayat presensi." };
  }
}

/**
 * Submit Permit or Sick Request
 */
export async function submitTeacherPermitAction(payload: {
  userId: string;
  status: "PERMIT" | "SICK" | "DUTY";
  startDate: string; // YYYY-MM-DD
  endDate?: string;
  notes: string;
  attachmentBase64?: string;
}) {
  try {
    const sessionUser = await requireAuth();

    let targetUserId = sessionUser.id;
    if (sessionUser.role === "TEACHER" || sessionUser.role === "KEPALA_MADRASAH") {
      targetUserId = sessionUser.id; // non-admin cannot submit on behalf of others
    } else if (sessionUser.role === "ADMIN_MADRASAH") {
      if (payload.userId && payload.userId !== sessionUser.id) {
        const check = await prisma.user.findFirst({
          where: { id: payload.userId, madrasahId: sessionUser.madrasahId },
          select: { id: true },
        });
        if (!check) {
          return { error: "Akses ditolak: Guru tidak terdaftar di madrasah Anda." };
        }
        targetUserId = check.id;
      }
    } else if (sessionUser.role === "SUPERADMIN") {
      if (payload.userId) {
        targetUserId = payload.userId;
      }
    }

    const teacher = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, madrasahId: true },
    });

    if (!teacher || !teacher.madrasahId) {
      return { error: "Guru tidak ditemukan." };
    }

    const isTeacher =
      sessionUser.role === "TEACHER" || sessionUser.role === "KEPALA_MADRASAH";
    const typeLabel =
      payload.status === "DUTY"
        ? "Dinas Luar"
        : payload.status === "SICK"
        ? "Sakit"
        : "Izin";

    const permit = await createPermitRequest({
      madrasahId: teacher.madrasahId,
      userId: teacher.id,
      type: payload.status,
      startDate: payload.startDate,
      endDate: payload.endDate,
      notes: payload.notes || `Pengajuan ${typeLabel} Mandiri`,
      attachmentUrl: payload.attachmentBase64 || null,
      autoApprove: !isTeacher,
      approvedById: !isTeacher ? sessionUser.id : undefined,
    });

    safeRevalidatePath("/guru");
    safeRevalidatePath("/admin");
    safeRevalidatePath("/admin/permits");

    return {
      success: true,
      message: isTeacher
        ? `Pengajuan ${typeLabel} berhasil dikirim ke pimpinan madrasah untuk persetujuan.`
        : `${typeLabel} untuk guru berhasil dicatat dan disetujui.`,
      data: permit,
    };
  } catch (error: any) {
    console.error("Gagal mengirim permohonan izin/dinas:", error);
    return { error: error.message || "Gagal memproses permohonan." };
  }
}
