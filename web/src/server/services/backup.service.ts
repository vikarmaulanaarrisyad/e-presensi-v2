import crypto from "crypto";
import { Prisma, type Role, type AttendanceStatus, type PermitType, type PermitStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AuthenticatedUser } from "@/server/utils/auth-guard";

export type BackupScope = "FULL" | "MADRASAH";
export type RestoreMode = "MERGE" | "REPLACE";

export interface BackupCounts {
  madrasahs: number;
  madrasahSettings: number;
  positions: number;
  holidays: number;
  users: number;
  attendanceLogs: number;
  teachingJournals: number;
  permitRequests: number;
  fingerprintSyncLogs: number;
}

export interface BackupMeta {
  app: "e-presensi-gtk";
  formatVersion: 1;
  scope: BackupScope;
  createdAt: string;
  createdBy: {
    name: string | null;
    email: string | null;
    role: string;
  };
  madrasahId?: string | null;
  madrasahName?: string | null;
  madrasahNsm?: string | null;
  counts: BackupCounts;
  checksum: string;
}

export interface BackupDataPayload {
  madrasahs: Array<Record<string, unknown>>;
  madrasahSettings: Array<Record<string, unknown>>;
  positions: Array<Record<string, unknown>>;
  holidays: Array<Record<string, unknown>>;
  users: Array<Record<string, unknown>>;
  attendanceLogs: Array<Record<string, unknown>>;
  teachingJournals: Array<Record<string, unknown>>;
  permitRequests: Array<Record<string, unknown>>;
  fingerprintSyncLogs: Array<Record<string, unknown>>;
}

export interface BackupFileEnvelope {
  meta: BackupMeta;
  data: BackupDataPayload;
}

export interface DatabaseSummary {
  scope: BackupScope;
  madrasahId?: string;
  madrasahName?: string;
  madrasahNsm?: string;
  counts: BackupCounts;
  madrasahOptions?: Array<{ id: string; name: string; nsm: string; isActive: boolean }>;
}

export interface RestoreResult {
  scope: BackupScope;
  mode: RestoreMode;
  restored: BackupCounts;
  warnings: string[];
}

function computeChecksum(data: BackupDataPayload): string {
  return crypto.createHash("sha256").update(JSON.stringify(data)).digest("hex");
}

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

function toRequiredDate(value: unknown, fallback = new Date()): Date {
  return toDate(value) ?? fallback;
}

function toStr(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

function toNum(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toBool(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  return fallback;
}

/**
 * Mengambil ringkasan jumlah data saat ini di database (untuk tampilan dashboard Backup & Restore).
 */
export async function getDatabaseSummary(
  scope: BackupScope,
  madrasahId?: string
): Promise<DatabaseSummary> {
  if (scope === "FULL") {
    const [
      madrasahs,
      madrasahSettings,
      positions,
      holidays,
      users,
      attendanceLogs,
      teachingJournals,
      permitRequests,
      fingerprintSyncLogs,
      madrasahOptions,
    ] = await Promise.all([
      prisma.madrasah.count(),
      prisma.madrasahSetting.count(),
      prisma.position.count(),
      prisma.holiday.count(),
      prisma.user.count(),
      prisma.attendanceLog.count(),
      prisma.teachingJournal.count(),
      prisma.permitRequest.count(),
      prisma.fingerprintSyncLog.count(),
      prisma.madrasah.findMany({
        select: { id: true, name: true, nsm: true, isActive: true },
        orderBy: { name: "asc" },
      }),
    ]);

    return {
      scope: "FULL",
      counts: {
        madrasahs,
        madrasahSettings,
        positions,
        holidays,
        users,
        attendanceLogs,
        teachingJournals,
        permitRequests,
        fingerprintSyncLogs,
      },
      madrasahOptions,
    };
  }

  if (!madrasahId) {
    throw new Error("ID Madrasah tidak ditemukan.");
  }

  const [
    madrasah,
    madrasahSettings,
    positions,
    holidays,
    users,
    attendanceLogs,
    teachingJournals,
    permitRequests,
    fingerprintSyncLogs,
  ] = await Promise.all([
    prisma.madrasah.findUnique({
      where: { id: madrasahId },
      select: { id: true, name: true, nsm: true },
    }),
    prisma.madrasahSetting.count({ where: { madrasahId } }),
    prisma.position.count({ where: { madrasahId } }),
    prisma.holiday.count({ where: { madrasahId } }),
    prisma.user.count({ where: { madrasahId, role: { not: "SUPERADMIN" } } }),
    prisma.attendanceLog.count({ where: { madrasahId } }),
    prisma.teachingJournal.count({ where: { madrasahId } }),
    prisma.permitRequest.count({ where: { madrasahId } }),
    prisma.fingerprintSyncLog.count({ where: { madrasahId } }),
  ]);

  if (!madrasah) {
    throw new Error("Data madrasah tidak ditemukan.");
  }

  return {
    scope: "MADRASAH",
    madrasahId: madrasah.id,
    madrasahName: madrasah.name,
    madrasahNsm: madrasah.nsm,
    counts: {
      madrasahs: 1,
      madrasahSettings,
      positions,
      holidays,
      users,
      attendanceLogs,
      teachingJournals,
      permitRequests,
      fingerprintSyncLogs,
    },
  };
}

/**
 * Mengekspor database menjadi objek BackupFileEnvelope lengkap dengan SHA-256 checksum.
 */
export async function exportDatabaseBackup(
  actor: AuthenticatedUser,
  scope: BackupScope,
  madrasahId?: string
): Promise<{ envelope: BackupFileEnvelope; filename: string }> {
  if (scope === "FULL" && actor.role !== "SUPERADMIN") {
    throw new Error("Akses ditolak: Backup penuh seluruh database hanya diizinkan untuk Superadmin.");
  }

  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    "-",
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0"),
  ].join("");

  if (scope === "FULL") {
    const [
      madrasahs,
      madrasahSettings,
      positions,
      holidays,
      users,
      attendanceLogs,
      teachingJournals,
      permitRequests,
      fingerprintSyncLogs,
    ] = await Promise.all([
      prisma.madrasah.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.madrasahSetting.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.position.findMany({ orderBy: [{ madrasahId: "asc" }, { order: "asc" }] }),
      prisma.holiday.findMany({ orderBy: { date: "asc" } }),
      prisma.user.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.attendanceLog.findMany({ orderBy: { date: "asc" } }),
      prisma.teachingJournal.findMany({ orderBy: { date: "asc" } }),
      prisma.permitRequest.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.fingerprintSyncLog.findMany({ orderBy: { syncedAt: "asc" } }),
    ]);

    const data: BackupDataPayload = JSON.parse(
      JSON.stringify({
        madrasahs,
        madrasahSettings,
        positions,
        holidays,
        users,
        attendanceLogs,
        teachingJournals,
        permitRequests,
        fingerprintSyncLogs,
      })
    );

    const counts: BackupCounts = {
      madrasahs: data.madrasahs.length,
      madrasahSettings: data.madrasahSettings.length,
      positions: data.positions.length,
      holidays: data.holidays.length,
      users: data.users.length,
      attendanceLogs: data.attendanceLogs.length,
      teachingJournals: data.teachingJournals.length,
      permitRequests: data.permitRequests.length,
      fingerprintSyncLogs: data.fingerprintSyncLogs.length,
    };

    const envelope: BackupFileEnvelope = {
      meta: {
        app: "e-presensi-gtk",
        formatVersion: 1,
        scope: "FULL",
        createdAt: now.toISOString(),
        createdBy: {
          name: actor.name ?? null,
          email: actor.email ?? null,
          role: actor.role,
        },
        counts,
        checksum: computeChecksum(data),
      },
      data,
    };

    return {
      envelope,
      filename: `backup-epresensi-full-${stamp}.json`,
    };
  }

  if (!madrasahId) {
    throw new Error("ID Madrasah wajib diisi untuk backup per madrasah.");
  }

  const madrasah = await prisma.madrasah.findUnique({ where: { id: madrasahId } });
  if (!madrasah) {
    throw new Error("Madrasah tidak ditemukan.");
  }

  const [
    madrasahSettings,
    positions,
    holidays,
    users,
    attendanceLogs,
    teachingJournals,
    permitRequests,
    fingerprintSyncLogs,
  ] = await Promise.all([
    prisma.madrasahSetting.findMany({ where: { madrasahId } }),
    prisma.position.findMany({ where: { madrasahId }, orderBy: { order: "asc" } }),
    prisma.holiday.findMany({ where: { madrasahId }, orderBy: { date: "asc" } }),
    prisma.user.findMany({
      where: { madrasahId, role: { not: "SUPERADMIN" } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.attendanceLog.findMany({ where: { madrasahId }, orderBy: { date: "asc" } }),
    prisma.teachingJournal.findMany({ where: { madrasahId }, orderBy: { date: "asc" } }),
    prisma.permitRequest.findMany({ where: { madrasahId }, orderBy: { createdAt: "asc" } }),
    prisma.fingerprintSyncLog.findMany({ where: { madrasahId }, orderBy: { syncedAt: "asc" } }),
  ]);

  const data: BackupDataPayload = JSON.parse(
    JSON.stringify({
      madrasahs: [madrasah],
      madrasahSettings,
      positions,
      holidays,
      users,
      attendanceLogs,
      teachingJournals,
      permitRequests,
      fingerprintSyncLogs,
    })
  );

  const counts: BackupCounts = {
    madrasahs: data.madrasahs.length,
    madrasahSettings: data.madrasahSettings.length,
    positions: data.positions.length,
    holidays: data.holidays.length,
    users: data.users.length,
    attendanceLogs: data.attendanceLogs.length,
    teachingJournals: data.teachingJournals.length,
    permitRequests: data.permitRequests.length,
    fingerprintSyncLogs: data.fingerprintSyncLogs.length,
  };

  const slug = madrasah.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40) || "madrasah";

  const envelope: BackupFileEnvelope = {
    meta: {
      app: "e-presensi-gtk",
      formatVersion: 1,
      scope: "MADRASAH",
      createdAt: now.toISOString(),
      createdBy: {
        name: actor.name ?? null,
        email: actor.email ?? null,
        role: actor.role,
      },
      madrasahId: madrasah.id,
      madrasahName: madrasah.name,
      madrasahNsm: madrasah.nsm,
      counts,
      checksum: computeChecksum(data),
    },
    data,
  };

  return {
    envelope,
    filename: `backup-epresensi-${slug}-${stamp}.json`,
  };
}

/**
 * Validasi struktur dan integritas SHA-256 file backup sebelum restore.
 */
export function validateBackupEnvelope(raw: unknown): BackupFileEnvelope {
  if (!raw || typeof raw !== "object") {
    throw new Error("Format file backup tidak valid (bukan objek JSON).");
  }

  const candidate = raw as Partial<BackupFileEnvelope>;
  if (!candidate.meta || !candidate.data) {
    throw new Error("Struktur file backup tidak lengkap (meta atau data tidak ditemukan).");
  }

  if (candidate.meta.app !== "e-presensi-gtk") {
    throw new Error("File ini bukan file backup resmi aplikasi E-Presensi GTK.");
  }

  if (candidate.meta.formatVersion !== 1) {
    throw new Error(`Versi format backup (${String(candidate.meta.formatVersion)}) tidak didukung.`);
  }

  if (candidate.meta.scope !== "FULL" && candidate.meta.scope !== "MADRASAH") {
    throw new Error("Scope backup tidak valid.");
  }

  const requiredArrays: Array<keyof BackupDataPayload> = [
    "madrasahs",
    "madrasahSettings",
    "positions",
    "holidays",
    "users",
    "attendanceLogs",
    "teachingJournals",
    "permitRequests",
    "fingerprintSyncLogs",
  ];

  for (const key of requiredArrays) {
    if (!Array.isArray(candidate.data[key])) {
      throw new Error(`Data tabel '${key}' pada file backup tidak valid.`);
    }
  }

  const expectedChecksum = computeChecksum(candidate.data as BackupDataPayload);
  if (!candidate.meta.checksum || candidate.meta.checksum !== expectedChecksum) {
    throw new Error(
      "Verifikasi checksum SHA-256 gagal! File backup kemungkinan rusak, terpotong, atau telah dimodifikasi."
    );
  }

  return candidate as BackupFileEnvelope;
}

/**
 * Mengembalikan (restore) data dari file backup secara atomik dalam transaksi database.
 */
export async function restoreDatabaseBackup(
  actor: AuthenticatedUser,
  rawEnvelope: unknown,
  options: {
    mode: RestoreMode;
    targetMadrasahId?: string;
  }
): Promise<RestoreResult> {
  const envelope = validateBackupEnvelope(rawEnvelope);
  const { mode } = options;
  const warnings: string[] = [];

  // Tentukan scope eksekusi berdasarkan role & isi backup
  const isFullRestore =
    envelope.meta.scope === "FULL" && actor.role === "SUPERADMIN" && !options.targetMadrasahId;

  if (envelope.meta.scope === "FULL" && actor.role !== "SUPERADMIN") {
    // Admin madrasah hanya boleh restore file FULL jika di dalamnya hanya ada 1 madrasah
    if (envelope.data.madrasahs.length !== 1) {
      throw new Error(
        "File backup ini berjenis FULL multi-madrasah dan hanya dapat di-restore oleh Superadmin."
      );
    }
  }

  if (!isFullRestore && !options.targetMadrasahId) {
    throw new Error("Madrasah tujuan restore tidak ditemukan.");
  }

  const restored: BackupCounts = {
    madrasahs: 0,
    madrasahSettings: 0,
    positions: 0,
    holidays: 0,
    users: 0,
    attendanceLogs: 0,
    teachingJournals: 0,
    permitRequests: 0,
    fingerprintSyncLogs: 0,
  };

  await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const madrasahIdMap = new Map<string, string>();
      const positionIdMap = new Map<string, string>();
      const userIdMap = new Map<string, string>();

      if (isFullRestore) {
        // ============================================================
        // FULL DATABASE RESTORE (SUPERADMIN ONLY)
        // ============================================================
        if (mode === "REPLACE") {
          await tx.passwordResetToken.deleteMany({});
          await tx.permitRequest.deleteMany({});
          await tx.teachingJournal.deleteMany({});
          await tx.attendanceLog.deleteMany({});
          await tx.fingerprintSyncLog.deleteMany({});
          await tx.holiday.deleteMany({});
          // Pertahankan sementara akun Superadmin yang sedang login agar tidak terkunci keluar
          await tx.user.deleteMany({
            where: { id: { not: actor.id } },
          });
          await tx.position.deleteMany({});
          await tx.madrasahSetting.deleteMany({});
          await tx.madrasah.deleteMany({});
        }

        // 1. Madrasahs
        for (const row of envelope.data.madrasahs) {
          const backupId = String(row.id || "");
          const nsm = String(row.nsm || "").trim();
          const name = String(row.name || "").trim();
          if (!backupId || !nsm || !name) continue;

          const npsn = toStr(row.npsn)?.trim() || null;
          const fingerprintApiKey = toStr(row.fingerprintApiKey)?.trim() || null;

          const existing = await tx.madrasah.findFirst({
            where: { OR: [{ id: backupId }, { nsm }] },
          });

          const safeNpsn =
            npsn &&
            !(await tx.madrasah.findFirst({
              where: { npsn, ...(existing ? { id: { not: existing.id } } : {}) },
              select: { id: true },
            }))
              ? npsn
              : existing?.npsn ?? null;

          const safeFpKey =
            fingerprintApiKey &&
            !(await tx.madrasah.findFirst({
              where: {
                fingerprintApiKey,
                ...(existing ? { id: { not: existing.id } } : {}),
              },
              select: { id: true },
            }))
              ? fingerprintApiKey
              : existing?.fingerprintApiKey ?? null;

          const payload = {
            nsm,
            npsn: safeNpsn,
            name,
            address: toStr(row.address),
            phone: toStr(row.phone),
            email: toStr(row.email),
            isActive: toBool(row.isActive, true),
            fingerprintApiKey: safeFpKey,
            fingerprintIp: toStr(row.fingerprintIp) ?? "192.168.1.201",
            fingerprintPort: toNum(row.fingerprintPort) ?? 4370,
            fingerprintLastSync: toDate(row.fingerprintLastSync),
            googleDriveEmail: toStr(row.googleDriveEmail),
            googleDriveRefreshToken: toStr(row.googleDriveRefreshToken),
            googleDriveFolderId: toStr(row.googleDriveFolderId),
            googleDriveFolderName: toStr(row.googleDriveFolderName),
            googleDriveConnectedAt: toDate(row.googleDriveConnectedAt),
            googleDriveEnabled: toBool(row.googleDriveEnabled, false),
          };

          if (existing) {
            await tx.madrasah.update({ where: { id: existing.id }, data: payload });
            madrasahIdMap.set(backupId, existing.id);
          } else {
            const created = await tx.madrasah.create({
              data: {
                id: backupId,
                ...payload,
                createdAt: toRequiredDate(row.createdAt),
              },
            });
            madrasahIdMap.set(backupId, created.id);
          }
          restored.madrasahs++;
        }

        // 2. MadrasahSettings
        for (const row of envelope.data.madrasahSettings) {
          const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
          if (!mappedMadrasahId) continue;

          const payload = {
            latitude: toNum(row.latitude) ?? -6.2615,
            longitude: toNum(row.longitude) ?? 106.8106,
            radiusMeters: toNum(row.radiusMeters) ?? 50,
            workStartTime: toStr(row.workStartTime) ?? "07:00",
            lateThreshold: toStr(row.lateThreshold) ?? "07:15",
            workEndTime: toStr(row.workEndTime) ?? "14:00",
            workDays: toStr(row.workDays) ?? "1,2,3,4,5",
            dailySchedules: toStr(row.dailySchedules),
            requireSelfie: toBool(row.requireSelfie, true),
            allowBackdatedAttendance: toBool(row.allowBackdatedAttendance, false),
          };

          await tx.madrasahSetting.upsert({
            where: { madrasahId: mappedMadrasahId },
            update: payload,
            create: {
              madrasahId: mappedMadrasahId,
              ...payload,
            },
          });
          restored.madrasahSettings++;
        }

        // 3. Positions
        for (const row of envelope.data.positions) {
          const backupId = String(row.id || "");
          const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
          const name = String(row.name || "").trim();
          if (!backupId || !mappedMadrasahId || !name) continue;

          const existing = await tx.position.findFirst({
            where: {
              OR: [
                { id: backupId },
                { madrasahId: mappedMadrasahId, name },
              ],
            },
          });

          const payload = {
            madrasahId: mappedMadrasahId,
            name,
            code: toStr(row.code),
            description: toStr(row.description),
            isHeadmaster: toBool(row.isHeadmaster, false),
            order: toNum(row.order) ?? 0,
          };

          if (existing) {
            await tx.position.update({ where: { id: existing.id }, data: payload });
            positionIdMap.set(backupId, existing.id);
          } else {
            const created = await tx.position.create({
              data: { id: backupId, ...payload },
            });
            positionIdMap.set(backupId, created.id);
          }
          restored.positions++;
        }

        // 4. Holidays
        for (const row of envelope.data.holidays) {
          const backupId = String(row.id || "");
          const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
          const name = String(row.name || "").trim();
          const date = toDate(row.date);
          if (!mappedMadrasahId || !name || !date) continue;

          const existing = await tx.holiday.findFirst({
            where: {
              OR: [
                ...(backupId ? [{ id: backupId }] : []),
                { madrasahId: mappedMadrasahId, name, date },
              ],
            },
          });

          const payload = {
            madrasahId: mappedMadrasahId,
            name,
            date,
            endDate: toDate(row.endDate),
            isNational: toBool(row.isNational, false),
            description: toStr(row.description),
          };

          if (existing) {
            await tx.holiday.update({ where: { id: existing.id }, data: payload });
          } else {
            await tx.holiday.create({
              data: { ...(backupId ? { id: backupId } : {}), ...payload },
            });
          }
          restored.holidays++;
        }

        // 5. Users (termasuk SUPERADMIN & seluruh user madrasah)
        for (const row of envelope.data.users) {
          const backupId = String(row.id || "");
          const email = String(row.email || "").trim().toLowerCase();
          const name = String(row.name || "").trim();
          const passwordHash = String(row.passwordHash || "");
          const role = (String(row.role || "TEACHER") as Role);
          if (!backupId || !email || !name || !passwordHash) continue;

          const mappedMadrasahId =
            role === "SUPERADMIN"
              ? null
              : madrasahIdMap.get(String(row.madrasahId || "")) ?? null;

          if (role !== "SUPERADMIN" && !mappedMadrasahId) {
            warnings.push(`User ${email} dilewati karena madrasahnya tidak ada di backup.`);
            continue;
          }

          const mappedPositionId = row.positionId
            ? positionIdMap.get(String(row.positionId)) ?? null
            : null;

          const existing = await tx.user.findFirst({
            where: {
              OR: [
                { id: backupId },
                { email: { equals: email, mode: "insensitive" } },
              ],
            },
          });

          const payload = {
            madrasahId: mappedMadrasahId,
            positionId: mappedPositionId,
            name,
            gelarDepan: toStr(row.gelarDepan),
            gelarBelakang: toStr(row.gelarBelakang),
            email,
            nip: toStr(row.nip),
            nik: toStr(row.nik),
            pegId: toStr(row.pegId),
            nuptk: toStr(row.nuptk),
            tempatLahir: toStr(row.tempatLahir),
            tanggalLahir: toDate(row.tanggalLahir),
            gender: toStr(row.gender),
            statusKepegawaian: toStr(row.statusKepegawaian),
            jenisGtk: toStr(row.jenisGtk),
            passwordHash,
            role,
            phone: toStr(row.phone),
            avatarUrl: toStr(row.avatarUrl),
            fingerprintPin: toStr(row.fingerprintPin),
            isActive: toBool(row.isActive, true),
          };

          if (existing) {
            await tx.user.update({ where: { id: existing.id }, data: payload });
            userIdMap.set(backupId, existing.id);
          } else {
            const created = await tx.user.create({
              data: {
                id: backupId,
                ...payload,
                createdAt: toRequiredDate(row.createdAt),
              },
            });
            userIdMap.set(backupId, created.id);
          }
          restored.users++;
        }

        // 6. AttendanceLogs
        for (const row of envelope.data.attendanceLogs) {
          const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
          const mappedUserId = userIdMap.get(String(row.userId || ""));
          const date = toDate(row.date);
          if (!mappedMadrasahId || !mappedUserId || !date) continue;

          const payload = {
            madrasahId: mappedMadrasahId,
            checkInTime: toDate(row.checkInTime),
            checkInLat: toNum(row.checkInLat),
            checkInLng: toNum(row.checkInLng),
            checkInDistance: toNum(row.checkInDistance),
            checkInPhotoUrl: toStr(row.checkInPhotoUrl),
            checkOutTime: toDate(row.checkOutTime),
            checkOutLat: toNum(row.checkOutLat),
            checkOutLng: toNum(row.checkOutLng),
            checkOutDistance: toNum(row.checkOutDistance),
            checkOutPhotoUrl: toStr(row.checkOutPhotoUrl),
            status: (String(row.status || "PRESENT") as AttendanceStatus),
            notes: toStr(row.notes),
          };

          await tx.attendanceLog.upsert({
            where: { userId_date: { userId: mappedUserId, date } },
            update: payload,
            create: {
              userId: mappedUserId,
              date,
              ...payload,
            },
          });
          restored.attendanceLogs++;
        }

        // 7. TeachingJournals
        for (const row of envelope.data.teachingJournals) {
          const backupId = String(row.id || "");
          const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
          const mappedUserId = userIdMap.get(String(row.userId || ""));
          const date = toDate(row.date);
          if (!mappedMadrasahId || !mappedUserId || !date) continue;

          const payload = {
            madrasahId: mappedMadrasahId,
            userId: mappedUserId,
            date,
            className: String(row.className || "-"),
            subjectName: String(row.subjectName || "-"),
            sessionHours: String(row.sessionHours || "-"),
            topicTitle: String(row.topicTitle || "-"),
            activities: String(row.activities || "-"),
            studentPresence: toStr(row.studentPresence),
            notes: toStr(row.notes),
            photoUrl: toStr(row.photoUrl),
          };

          const existing = backupId
            ? await tx.teachingJournal.findUnique({ where: { id: backupId } })
            : null;

          if (existing) {
            await tx.teachingJournal.update({ where: { id: existing.id }, data: payload });
          } else {
            await tx.teachingJournal.create({
              data: { ...(backupId ? { id: backupId } : {}), ...payload },
            });
          }
          restored.teachingJournals++;
        }

        // 8. PermitRequests
        for (const row of envelope.data.permitRequests) {
          const backupId = String(row.id || "");
          const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
          const mappedUserId = userIdMap.get(String(row.userId || ""));
          const startDate = toDate(row.startDate);
          const endDate = toDate(row.endDate);
          if (!mappedMadrasahId || !mappedUserId || !startDate || !endDate) continue;

          const mappedApprovedById = row.approvedById
            ? userIdMap.get(String(row.approvedById)) ?? null
            : null;

          const payload = {
            madrasahId: mappedMadrasahId,
            userId: mappedUserId,
            type: (String(row.type || "PERMIT") as PermitType),
            status: (String(row.status || "PENDING") as PermitStatus),
            startDate,
            endDate,
            totalDays: toNum(row.totalDays) ?? 1,
            notes: String(row.notes || ""),
            attachmentUrl: toStr(row.attachmentUrl),
            rejectionReason: toStr(row.rejectionReason),
            approvedById: mappedApprovedById,
            approvedAt: toDate(row.approvedAt),
          };

          const existing = backupId
            ? await tx.permitRequest.findUnique({ where: { id: backupId } })
            : null;

          if (existing) {
            await tx.permitRequest.update({ where: { id: existing.id }, data: payload });
          } else {
            await tx.permitRequest.create({
              data: { ...(backupId ? { id: backupId } : {}), ...payload },
            });
          }
          restored.permitRequests++;
        }

        // 9. FingerprintSyncLogs
        for (const row of envelope.data.fingerprintSyncLogs) {
          const backupId = String(row.id || "");
          const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
          if (!mappedMadrasahId) continue;

          const payload = {
            madrasahId: mappedMadrasahId,
            syncedAt: toRequiredDate(row.syncedAt),
            totalRecords: toNum(row.totalRecords) ?? 0,
            insertedCount: toNum(row.insertedCount) ?? 0,
            updatedCount: toNum(row.updatedCount) ?? 0,
            ignoredCount: toNum(row.ignoredCount) ?? 0,
            status: String(row.status || "SUCCESS"),
            message: toStr(row.message),
            source: String(row.source || "AGENT"),
          };

          const existing = backupId
            ? await tx.fingerprintSyncLog.findUnique({ where: { id: backupId } })
            : null;

          if (existing) {
            await tx.fingerprintSyncLog.update({ where: { id: existing.id }, data: payload });
          } else {
            await tx.fingerprintSyncLog.create({
              data: { ...(backupId ? { id: backupId } : {}), ...payload },
            });
          }
          restored.fingerprintSyncLogs++;
        }
      } else {
        // ============================================================
        // SCOPED MADRASAH RESTORE (STRICT TENANT ISOLATION + ID REMAPPING)
        // ============================================================
        const targetMadrasahId = options.targetMadrasahId!;
        const targetMadrasah = await tx.madrasah.findUnique({
          where: { id: targetMadrasahId },
        });
        if (!targetMadrasah) {
          throw new Error("Madrasah tujuan tidak ditemukan di database.");
        }

        // Pilih sumber madrasah dari file backup (ambil yang pertama jika scope MADRASAH / single-madrasah)
        const sourceMadrasah =
          envelope.data.madrasahs.find((m) => String(m.id) === targetMadrasahId) ||
          envelope.data.madrasahs.find((m) => String(m.nsm) === targetMadrasah.nsm) ||
          envelope.data.madrasahs[0];

        if (!sourceMadrasah) {
          throw new Error("File backup tidak memiliki data madrasah.");
        }

        const sourceMadrasahId = String(sourceMadrasah.id || "");
        madrasahIdMap.set(sourceMadrasahId, targetMadrasahId);

        if (mode === "REPLACE") {
          await tx.permitRequest.deleteMany({ where: { madrasahId: targetMadrasahId } });
          await tx.teachingJournal.deleteMany({ where: { madrasahId: targetMadrasahId } });
          await tx.attendanceLog.deleteMany({ where: { madrasahId: targetMadrasahId } });
          await tx.fingerprintSyncLog.deleteMany({ where: { madrasahId: targetMadrasahId } });
          await tx.holiday.deleteMany({ where: { madrasahId: targetMadrasahId } });
          // Pertahankan akun yang sedang login agar sesi admin tidak langsung rusak
          await tx.user.deleteMany({
            where: {
              madrasahId: targetMadrasahId,
              role: { not: "SUPERADMIN" },
              id: { not: actor.id },
            },
          });
          await tx.position.deleteMany({ where: { madrasahId: targetMadrasahId } });
          await tx.madrasahSetting.deleteMany({ where: { madrasahId: targetMadrasahId } });
        }

        // 1. Update profil madrasah tujuan (tetap pertahankan NSM/NPSN unik jika bentrok dengan madrasah lain)
        const backupNsm = toStr(sourceMadrasah.nsm)?.trim();
        const backupNpsn = toStr(sourceMadrasah.npsn)?.trim() || null;

        const nsmConflict = backupNsm
          ? await tx.madrasah.findFirst({
              where: { nsm: backupNsm, id: { not: targetMadrasahId } },
              select: { id: true },
            })
          : null;

        const npsnConflict = backupNpsn
          ? await tx.madrasah.findFirst({
              where: { npsn: backupNpsn, id: { not: targetMadrasahId } },
              select: { id: true },
            })
          : null;

        await tx.madrasah.update({
          where: { id: targetMadrasahId },
          data: {
            name: toStr(sourceMadrasah.name)?.trim() || targetMadrasah.name,
            nsm: backupNsm && !nsmConflict ? backupNsm : targetMadrasah.nsm,
            npsn: backupNpsn && !npsnConflict ? backupNpsn : targetMadrasah.npsn,
            address: toStr(sourceMadrasah.address),
            phone: toStr(sourceMadrasah.phone),
            email: toStr(sourceMadrasah.email),
            fingerprintIp: toStr(sourceMadrasah.fingerprintIp) ?? targetMadrasah.fingerprintIp,
            fingerprintPort: toNum(sourceMadrasah.fingerprintPort) ?? targetMadrasah.fingerprintPort,
          },
        });
        restored.madrasahs = 1;

        // 2. MadrasahSetting
        const settingRow = envelope.data.madrasahSettings.find(
          (s) => String(s.madrasahId) === sourceMadrasahId
        );
        if (settingRow) {
          const payload = {
            latitude: toNum(settingRow.latitude) ?? -6.2615,
            longitude: toNum(settingRow.longitude) ?? 106.8106,
            radiusMeters: toNum(settingRow.radiusMeters) ?? 50,
            workStartTime: toStr(settingRow.workStartTime) ?? "07:00",
            lateThreshold: toStr(settingRow.lateThreshold) ?? "07:15",
            workEndTime: toStr(settingRow.workEndTime) ?? "14:00",
            workDays: toStr(settingRow.workDays) ?? "1,2,3,4,5",
            dailySchedules: toStr(settingRow.dailySchedules),
            requireSelfie: toBool(settingRow.requireSelfie, true),
            allowBackdatedAttendance: toBool(settingRow.allowBackdatedAttendance, false),
          };
          await tx.madrasahSetting.upsert({
            where: { madrasahId: targetMadrasahId },
            update: payload,
            create: { madrasahId: targetMadrasahId, ...payload },
          });
          restored.madrasahSettings = 1;
        }

        // 3. Positions
        for (const row of envelope.data.positions) {
          if (String(row.madrasahId) !== sourceMadrasahId) continue;
          const backupId = String(row.id || "");
          const name = String(row.name || "").trim();
          if (!backupId || !name) continue;

          const existing = await tx.position.findFirst({
            where: { madrasahId: targetMadrasahId, name },
          });

          const payload = {
            madrasahId: targetMadrasahId,
            name,
            code: toStr(row.code),
            description: toStr(row.description),
            isHeadmaster: toBool(row.isHeadmaster, false),
            order: toNum(row.order) ?? 0,
          };

          if (existing) {
            await tx.position.update({ where: { id: existing.id }, data: payload });
            positionIdMap.set(backupId, existing.id);
          } else {
            const created = await tx.position.create({ data: payload });
            positionIdMap.set(backupId, created.id);
          }
          restored.positions++;
        }

        // 4. Holidays
        for (const row of envelope.data.holidays) {
          if (String(row.madrasahId) !== sourceMadrasahId) continue;
          const name = String(row.name || "").trim();
          const date = toDate(row.date);
          if (!name || !date) continue;

          const existing = await tx.holiday.findFirst({
            where: { madrasahId: targetMadrasahId, name, date },
          });

          const payload = {
            madrasahId: targetMadrasahId,
            name,
            date,
            endDate: toDate(row.endDate),
            isNational: toBool(row.isNational, false),
            description: toStr(row.description),
          };

          if (existing) {
            await tx.holiday.update({ where: { id: existing.id }, data: payload });
          } else {
            await tx.holiday.create({ data: payload });
          }
          restored.holidays++;
        }

        // 5. Users (hanya milik madrasah sumber, bukan SUPERADMIN)
        for (const row of envelope.data.users) {
          if (String(row.madrasahId) !== sourceMadrasahId) continue;
          const role = String(row.role || "TEACHER") as Role;
          if (role === "SUPERADMIN") continue;

          const backupId = String(row.id || "");
          const email = String(row.email || "").trim().toLowerCase();
          const name = String(row.name || "").trim();
          const passwordHash = String(row.passwordHash || "");
          if (!backupId || !email || !name || !passwordHash) continue;

          const existingByEmail = await tx.user.findFirst({
            where: { email: { equals: email, mode: "insensitive" } },
          });

          // Proteksi lintas tenant: jangan timpa akun milik madrasah lain atau Superadmin!
          if (
            existingByEmail &&
            (existingByEmail.role === "SUPERADMIN" ||
              existingByEmail.madrasahId !== targetMadrasahId)
          ) {
            warnings.push(
              `Akun ${email} dilewati karena sudah terdaftar di madrasah lain atau sebagai Superadmin.`
            );
            continue;
          }

          const mappedPositionId = row.positionId
            ? positionIdMap.get(String(row.positionId)) ?? null
            : null;

          const payload = {
            madrasahId: targetMadrasahId,
            positionId: mappedPositionId,
            name,
            gelarDepan: toStr(row.gelarDepan),
            gelarBelakang: toStr(row.gelarBelakang),
            email,
            nip: toStr(row.nip),
            nik: toStr(row.nik),
            pegId: toStr(row.pegId),
            nuptk: toStr(row.nuptk),
            tempatLahir: toStr(row.tempatLahir),
            tanggalLahir: toDate(row.tanggalLahir),
            gender: toStr(row.gender),
            statusKepegawaian: toStr(row.statusKepegawaian),
            jenisGtk: toStr(row.jenisGtk),
            passwordHash,
            role,
            phone: toStr(row.phone),
            avatarUrl: toStr(row.avatarUrl),
            fingerprintPin: toStr(row.fingerprintPin),
            isActive: toBool(row.isActive, true),
          };

          if (existingByEmail) {
            await tx.user.update({ where: { id: existingByEmail.id }, data: payload });
            userIdMap.set(backupId, existingByEmail.id);
          } else {
            const created = await tx.user.create({
              data: {
                ...payload,
                createdAt: toRequiredDate(row.createdAt),
              },
            });
            userIdMap.set(backupId, created.id);
          }
          restored.users++;
        }

        // 6. AttendanceLogs
        for (const row of envelope.data.attendanceLogs) {
          if (String(row.madrasahId) !== sourceMadrasahId) continue;
          const mappedUserId = userIdMap.get(String(row.userId || ""));
          const date = toDate(row.date);
          if (!mappedUserId || !date) continue;

          const payload = {
            madrasahId: targetMadrasahId,
            checkInTime: toDate(row.checkInTime),
            checkInLat: toNum(row.checkInLat),
            checkInLng: toNum(row.checkInLng),
            checkInDistance: toNum(row.checkInDistance),
            checkInPhotoUrl: toStr(row.checkInPhotoUrl),
            checkOutTime: toDate(row.checkOutTime),
            checkOutLat: toNum(row.checkOutLat),
            checkOutLng: toNum(row.checkOutLng),
            checkOutDistance: toNum(row.checkOutDistance),
            checkOutPhotoUrl: toStr(row.checkOutPhotoUrl),
            status: String(row.status || "PRESENT") as AttendanceStatus,
            notes: toStr(row.notes),
          };

          await tx.attendanceLog.upsert({
            where: { userId_date: { userId: mappedUserId, date } },
            update: payload,
            create: { userId: mappedUserId, date, ...payload },
          });
          restored.attendanceLogs++;
        }

        // 7. TeachingJournals
        for (const row of envelope.data.teachingJournals) {
          if (String(row.madrasahId) !== sourceMadrasahId) continue;
          const mappedUserId = userIdMap.get(String(row.userId || ""));
          const date = toDate(row.date);
          if (!mappedUserId || !date) continue;

          const topicTitle = String(row.topicTitle || "-");
          const className = String(row.className || "-");
          const subjectName = String(row.subjectName || "-");

          const existing =
            mode === "MERGE"
              ? await tx.teachingJournal.findFirst({
                  where: {
                    madrasahId: targetMadrasahId,
                    userId: mappedUserId,
                    date,
                    className,
                    subjectName,
                    topicTitle,
                  },
                })
              : null;

          const payload = {
            madrasahId: targetMadrasahId,
            userId: mappedUserId,
            date,
            className,
            subjectName,
            sessionHours: String(row.sessionHours || "-"),
            topicTitle,
            activities: String(row.activities || "-"),
            studentPresence: toStr(row.studentPresence),
            notes: toStr(row.notes),
            photoUrl: toStr(row.photoUrl),
          };

          if (existing) {
            await tx.teachingJournal.update({ where: { id: existing.id }, data: payload });
          } else {
            await tx.teachingJournal.create({ data: payload });
          }
          restored.teachingJournals++;
        }

        // 8. PermitRequests
        for (const row of envelope.data.permitRequests) {
          if (String(row.madrasahId) !== sourceMadrasahId) continue;
          const mappedUserId = userIdMap.get(String(row.userId || ""));
          const startDate = toDate(row.startDate);
          const endDate = toDate(row.endDate);
          if (!mappedUserId || !startDate || !endDate) continue;

          const type = String(row.type || "PERMIT") as PermitType;
          const mappedApprovedById = row.approvedById
            ? userIdMap.get(String(row.approvedById)) ?? null
            : null;

          const existing =
            mode === "MERGE"
              ? await tx.permitRequest.findFirst({
                  where: {
                    madrasahId: targetMadrasahId,
                    userId: mappedUserId,
                    startDate,
                    endDate,
                    type,
                  },
                })
              : null;

          const payload = {
            madrasahId: targetMadrasahId,
            userId: mappedUserId,
            type,
            status: String(row.status || "PENDING") as PermitStatus,
            startDate,
            endDate,
            totalDays: toNum(row.totalDays) ?? 1,
            notes: String(row.notes || ""),
            attachmentUrl: toStr(row.attachmentUrl),
            rejectionReason: toStr(row.rejectionReason),
            approvedById: mappedApprovedById,
            approvedAt: toDate(row.approvedAt),
          };

          if (existing) {
            await tx.permitRequest.update({ where: { id: existing.id }, data: payload });
          } else {
            await tx.permitRequest.create({ data: payload });
          }
          restored.permitRequests++;
        }

        // 9. FingerprintSyncLogs
        for (const row of envelope.data.fingerprintSyncLogs) {
          if (String(row.madrasahId) !== sourceMadrasahId) continue;
          const syncedAt = toRequiredDate(row.syncedAt);

          const existing =
            mode === "MERGE"
              ? await tx.fingerprintSyncLog.findFirst({
                  where: { madrasahId: targetMadrasahId, syncedAt },
                })
              : null;

          const payload = {
            madrasahId: targetMadrasahId,
            syncedAt,
            totalRecords: toNum(row.totalRecords) ?? 0,
            insertedCount: toNum(row.insertedCount) ?? 0,
            updatedCount: toNum(row.updatedCount) ?? 0,
            ignoredCount: toNum(row.ignoredCount) ?? 0,
            status: String(row.status || "SUCCESS"),
            message: toStr(row.message),
            source: String(row.source || "AGENT"),
          };

          if (existing) {
            await tx.fingerprintSyncLog.update({ where: { id: existing.id }, data: payload });
          } else {
            await tx.fingerprintSyncLog.create({ data: payload });
          }
          restored.fingerprintSyncLogs++;
        }
      }
    },
    {
      maxWait: 15000,
      timeout: 120000,
    }
  );

  return {
    scope: isFullRestore ? "FULL" : "MADRASAH",
    mode,
    restored,
    warnings,
  };
}
