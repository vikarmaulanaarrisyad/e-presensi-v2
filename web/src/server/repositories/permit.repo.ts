import { prisma } from "@/lib/prisma";
import { toUtcMidnight } from "@/lib/date-utils";
import { Prisma, PermitStatus, PermitType, AttendanceStatus } from "@prisma/client";

/**
 * Buat permohonan izin baru
 */
export async function createPermitRequest(data: {
  madrasahId: string;
  userId: string;
  type: PermitType;
  startDate: string | Date;
  endDate?: string | Date;
  notes: string;
  attachmentUrl?: string | null;
  autoApprove?: boolean;
  approvedById?: string;
}) {
  const start = toUtcMidnight(data.startDate);
  const end = data.endDate ? toUtcMidnight(data.endDate) : start;

  if (start > end) {
    throw new Error("Tanggal mulai tidak boleh lebih dari tanggal selesai.");
  }

  const diffTime = Math.abs(end.getTime() - start.getTime());
  const rawTotalDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

  if (rawTotalDays > 30) {
    throw new Error("Rentang permohonan izin maksimal 30 hari dalam satu pengajuan.");
  }

  // Cek apakah sudah ada pengajuan PENDING atau APPROVED yang tumpang tindih
  const overlapping = await prisma.permitRequest.findFirst({
    where: {
      userId: data.userId,
      madrasahId: data.madrasahId,
      status: { in: ["PENDING", "APPROVED"] },
      startDate: { lte: end },
      endDate: { gte: start },
    },
    select: { id: true, status: true, startDate: true, endDate: true },
  });

  if (overlapping) {
    throw new Error(
      `Sudah terdapat permohonan izin berstatus ${overlapping.status} pada rentang tanggal yang sama.`
    );
  }

  // Hitung hari kerja efektif (lewati Minggu / non-hari kerja & hari libur madrasah)
  const effectiveDates = await resolveEffectivePermitDates(data.madrasahId, start, end);
  const totalDays = effectiveDates.length > 0 ? effectiveDates.length : rawTotalDays;

  const status: PermitStatus = data.autoApprove ? "APPROVED" : "PENDING";

  return await prisma.$transaction(
    async (tx) => {
      const permit = await tx.permitRequest.create({
        data: {
          madrasahId: data.madrasahId,
          userId: data.userId,
          type: data.type,
          status,
          startDate: start,
          endDate: end,
          totalDays,
          notes: data.notes,
          attachmentUrl: data.attachmentUrl || null,
          approvedById: data.autoApprove ? data.approvedById : null,
          approvedAt: data.autoApprove ? new Date() : null,
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              nip: true,
              avatarUrl: true,
              position: { select: { name: true } },
            },
          },
        },
      });

      // Jika auto-approve (misal diajukan langsung oleh Admin), langsung buat record attendance log
      if (data.autoApprove) {
        await applyPermitToAttendanceLogs(
          tx,
          {
            madrasahId: data.madrasahId,
            userId: data.userId,
            type: data.type,
            startDate: start,
            endDate: end,
            notes: data.notes,
            attachmentUrl: data.attachmentUrl || null,
          },
          effectiveDates
        );
      }

      return permit;
    },
    { maxWait: 10000, timeout: 30000 }
  );
}

/**
 * Menghitung daftar tanggal kerja efektif pada rentang izin (melewati hari libur rutin & kalender libur madrasah)
 */
async function resolveEffectivePermitDates(
  madrasahId: string,
  startDate: Date,
  endDate: Date,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<Date[]> {
  const [settings, holidays] = await Promise.all([
    db.madrasahSetting.findUnique({
      where: { madrasahId },
      select: { workDays: true, dailySchedules: true },
    }),
    db.holiday.findMany({
      where: {
        madrasahId,
        OR: [
          { endDate: null, date: { gte: startDate, lte: endDate } },
          { date: { lte: endDate }, endDate: { gte: startDate } },
        ],
      },
      select: { date: true, endDate: true },
    }),
  ]);

  const workDaysList = settings?.workDays
    ? settings.workDays.split(",").map((s) => Number(s.trim()))
    : [1, 2, 3, 4, 5, 6];

  let dailySchedules: Array<{ day: number; isActive: boolean }> = [];
  if (settings?.dailySchedules) {
    try {
      const parsed = JSON.parse(settings.dailySchedules);
      if (Array.isArray(parsed)) dailySchedules = parsed;
    } catch {
      // ignore
    }
  }

  const effectiveDates: Date[] = [];
  const cur = new Date(startDate);
  while (cur <= endDate) {
    const utcDay = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth(), cur.getUTCDate(), 0, 0, 0, 0));
    const dow = utcDay.getUTCDay();
    const isoDay = dow === 0 ? 7 : dow;
    const dayCfg = dailySchedules.find((s) => s.day === isoDay);
    const isWorkDay = dayCfg
      ? dayCfg.isActive
      : workDaysList.includes(isoDay) || (isoDay === 7 && workDaysList.includes(0));

    const dateKey = utcDay.toISOString().slice(0, 10);
    const isHoliday = holidays.some((h) => {
      const hStart = new Date(h.date).toISOString().slice(0, 10);
      const hEnd = h.endDate ? new Date(h.endDate).toISOString().slice(0, 10) : hStart;
      return dateKey >= hStart && dateKey <= hEnd;
    });

    if (isWorkDay && !isHoliday) {
      effectiveDates.push(utcDay);
    }

    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  return effectiveDates;
}

/**
 * Mengaplikasikan status izin ke AttendanceLog hanya untuk hari kerja efektif dalam rentang
 */
async function applyPermitToAttendanceLogs(
  tx: Prisma.TransactionClient,
  data: {
    madrasahId: string;
    userId: string;
    type: PermitType;
    startDate: Date;
    endDate: Date;
    notes: string;
    attachmentUrl?: string | null;
  },
  precomputedDates?: Date[]
) {
  let targetStatus: AttendanceStatus = "PERMIT";
  if (data.type === "DUTY") {
    targetStatus = "DUTY";
  } else if (data.type === "SICK") {
    targetStatus = "SICK";
  }

  let datesToProcess =
    precomputedDates ??
    (await resolveEffectivePermitDates(
      data.madrasahId,
      data.startDate,
      data.endDate,
      tx
    ));

  // Fallback jika rentang hanya 1 hari dan jatuh di hari libur namun tetap disetujui
  if (datesToProcess.length === 0) {
    datesToProcess = [
      new Date(
        Date.UTC(
          data.startDate.getUTCFullYear(),
          data.startDate.getUTCMonth(),
          data.startDate.getUTCDate(),
          0,
          0,
          0,
          0
        )
      ),
    ];
  }

  // Bulk fetch + createMany + updateMany (maks. 3 query, bukan loop 30x upsert)
  const existingLogs = await tx.attendanceLog.findMany({
    where: {
      userId: data.userId,
      date: { in: datesToProcess },
    },
    select: { id: true, date: true },
  });

  const existingDateKeys = new Set(
    existingLogs.map((log) => log.date.toISOString().slice(0, 10))
  );

  const missingDates = datesToProcess.filter(
    (d) => !existingDateKeys.has(d.toISOString().slice(0, 10))
  );

  if (missingDates.length > 0) {
    await tx.attendanceLog.createMany({
      data: missingDates.map((d) => ({
        madrasahId: data.madrasahId,
        userId: data.userId,
        date: d,
        status: targetStatus,
        notes: data.notes,
        checkInPhotoUrl: data.attachmentUrl || null,
      })),
      skipDuplicates: true,
    });
  }

  if (existingLogs.length > 0) {
    await tx.attendanceLog.updateMany({
      where: {
        id: { in: existingLogs.map((log) => log.id) },
      },
      data: {
        status: targetStatus,
        notes: data.notes,
        checkInTime: null,
        checkInLat: null,
        checkInLng: null,
        checkInDistance: null,
        checkOutTime: null,
        checkOutLat: null,
        checkOutLng: null,
        checkOutDistance: null,
        ...(data.attachmentUrl ? { checkInPhotoUrl: data.attachmentUrl } : {}),
      },
    });
  }
}

/**
 * Ambil seluruh permohonan izin berstatus PENDING untuk notifikasi navbar & modal approval
 */
export async function getPendingPermits(madrasahId: string, limit = 10) {
  const safeLimit = Math.min(50, Math.max(1, limit));
  return await prisma.permitRequest.findMany({
    where: {
      madrasahId,
      status: "PENDING",
    },
    select: {
      id: true,
      madrasahId: true,
      userId: true,
      type: true,
      status: true,
      startDate: true,
      endDate: true,
      totalDays: true,
      notes: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          nip: true,
          avatarUrl: true,
          position: { select: { name: true } },
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
    take: safeLimit,
  });
}

/**
 * Hitung jumlah permohonan izin PENDING
 */
export async function countPendingPermits(madrasahId: string): Promise<number> {
  return await prisma.permitRequest.count({
    where: {
      madrasahId,
      status: "PENDING",
    },
  });
}

/**
 * Setujui Permohonan Izin (Approve)
 */
export async function approvePermit(
  madrasahId: string | null,
  permitId: string,
  adminUserId: string
) {
  return await prisma.$transaction(
    async (tx) => {
      const permit = await tx.permitRequest.findFirst({
        where: {
          id: permitId,
          ...(madrasahId ? { madrasahId } : {}),
        },
      });

      if (!permit) {
        throw new Error("Permohonan izin tidak ditemukan.");
      }

      if (permit.status !== "PENDING") {
        throw new Error(`Permohonan sudah berstatus ${permit.status}.`);
      }

      // Atomic conditional update to prevent TOCTOU race with concurrent cancel/reject
      const claimed = await tx.permitRequest.updateMany({
        where: {
          id: permitId,
          status: "PENDING",
          ...(madrasahId ? { madrasahId } : {}),
        },
        data: {
          status: "APPROVED",
          approvedById: adminUserId,
          approvedAt: new Date(),
          rejectionReason: null,
        },
      });

      if (claimed.count !== 1) {
        throw new Error("Permohonan izin sudah diproses atau dibatalkan sebelumnya.");
      }

      const updated = await tx.permitRequest.findUniqueOrThrow({
        where: { id: permitId },
        include: {
          user: { select: { id: true, name: true } },
        },
      });

      // Terapkan ke tabel presensi (AttendanceLog) sesuai madrasah pemilik izin
      await applyPermitToAttendanceLogs(tx, {
        madrasahId: permit.madrasahId,
        userId: permit.userId,
        type: permit.type,
        startDate: permit.startDate,
        endDate: permit.endDate,
        notes: permit.notes,
        attachmentUrl: permit.attachmentUrl,
      });

      return updated;
    },
    { maxWait: 10000, timeout: 30000 }
  );
}

/**
 * Tolak Permohonan Izin (Reject)
 */
export async function rejectPermit(
  madrasahId: string | null,
  permitId: string,
  adminUserId: string,
  rejectionReason: string
) {
  return await prisma.$transaction(
    async (tx) => {
      const permit = await tx.permitRequest.findFirst({
        where: {
          id: permitId,
          ...(madrasahId ? { madrasahId } : {}),
        },
      });

      if (!permit) {
        throw new Error("Permohonan izin tidak ditemukan.");
      }

      if (permit.status !== "PENDING") {
        throw new Error(`Permohonan sudah berstatus ${permit.status}.`);
      }

      const claimed = await tx.permitRequest.updateMany({
        where: {
          id: permitId,
          status: "PENDING",
          ...(madrasahId ? { madrasahId } : {}),
        },
        data: {
          status: "REJECTED",
          approvedById: adminUserId,
          approvedAt: new Date(),
          rejectionReason: rejectionReason || "Ditolak oleh pimpinan madrasah.",
        },
      });

      if (claimed.count !== 1) {
        throw new Error("Permohonan izin sudah diproses atau dibatalkan sebelumnya.");
      }

      const updated = await tx.permitRequest.findUniqueOrThrow({
        where: { id: permitId },
        include: {
          user: { select: { id: true, name: true } },
        },
      });

      return updated;
    },
    { maxWait: 10000, timeout: 20000 }
  );
}

/**
 * Ambil riwayat permohonan izin untuk guru tertentu
 */
export async function getTeacherPermits(userId: string, limit = 20) {
  return await prisma.permitRequest.findMany({
    where: {
      userId,
    },
    include: {
      approvedBy: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
    take: limit,
  });
}

/**
 * Batalkan permohonan izin oleh guru sendiri (hanya untuk status PENDING)
 */
export async function cancelTeacherPermit(userId: string, permitId: string) {
  const deleted = await prisma.permitRequest.deleteMany({
    where: {
      id: permitId,
      userId,
      status: "PENDING",
    },
  });

  if (deleted.count !== 1) {
    throw new Error(
      "Permohonan tidak ditemukan atau sudah diproses (hanya status Menunggu yang dapat dibatalkan)."
    );
  }

  return { success: true };
}

/**
 * Ambil daftar seluruh permohonan izin untuk halaman admin (dengan filter)
 */
export async function getAllPermits(
  madrasahId: string,
  filter?: {
    status?: PermitStatus;
    searchQuery?: string;
    page?: number;
    limit?: number;
  }
) {
  const page = Math.max(1, filter?.page || 1);
  const limit = Math.min(100, Math.max(1, filter?.limit || 20));
  const skip = (page - 1) * limit;

  const whereClause: Record<string, unknown> = {
    madrasahId,
  };

  if (filter?.status) {
    whereClause.status = filter.status;
  }

  if (filter?.searchQuery && filter.searchQuery.trim().length > 0) {
    whereClause.OR = [
      { user: { name: { contains: filter.searchQuery.trim(), mode: "insensitive" } } },
      { user: { nip: { contains: filter.searchQuery.trim() } } },
      { notes: { contains: filter.searchQuery.trim(), mode: "insensitive" } },
    ];
  }

  const [data, totalCount] = await Promise.all([
    prisma.permitRequest.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            nip: true,
            avatarUrl: true,
            position: { select: { name: true } },
          },
        },
        approvedBy: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      skip,
      take: limit,
    }),
    prisma.permitRequest.count({ where: whereClause }),
  ]);

  return {
    data,
    totalCount,
    totalPages: Math.ceil(totalCount / limit),
    currentPage: page,
  };
}
