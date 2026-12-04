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

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const BULK_CREATE_CHUNK_SIZE = 500;
const BATCH_UPDATE_CHUNK_SIZE = 25;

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

  const madrasahIdMap = new Map<string, string>();
  const positionIdMap = new Map<string, string>();
  const userIdMap = new Map<string, string>();
  let scopedSourceMadrasahId = "";

  // =========================================================================
  // FASE 1: Metadata & Struktur Utama (Transaksi pendek & cepat)
  // Menghindari interactive transaction panjang pada tabel besar (AttendanceLog)
  // agar tidak terkena Prisma P2028 "Transaction not found" / timeout PgBouncer.
  // =========================================================================
  await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      if (isFullRestore) {
        // ============================================================
        // FULL DATABASE RESTORE (SUPERADMIN ONLY) - FASE 1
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

        // 3. Positions (pre-fetch existing untuk hindari N+1)
        const existingPositions = await tx.position.findMany({
          select: { id: true, madrasahId: true, name: true },
        });
        const posById = new Map(existingPositions.map((p) => [p.id, p]));
        const posByKey = new Map(existingPositions.map((p) => [`${p.madrasahId}|${p.name}`, p]));
        const positionsToCreate: Prisma.PositionCreateManyInput[] = [];

        for (const row of envelope.data.positions) {
          const backupId = String(row.id || "");
          const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
          const name = String(row.name || "").trim();
          if (!backupId || !mappedMadrasahId || !name) continue;

          const key = `${mappedMadrasahId}|${name}`;
          const existing = posById.get(backupId) ?? posByKey.get(key);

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
            positionsToCreate.push({ id: backupId, ...payload });
            positionIdMap.set(backupId, backupId);
            const synthetic = { id: backupId, madrasahId: mappedMadrasahId, name };
            posById.set(backupId, synthetic);
            posByKey.set(key, synthetic);
          }
          restored.positions++;
        }

        for (const chunk of chunkArray(positionsToCreate, BULK_CREATE_CHUNK_SIZE)) {
          await tx.position.createMany({ data: chunk, skipDuplicates: true });
        }

        // 4. Holidays (pre-fetch existing + bulk createMany)
        const existingHolidays = await tx.holiday.findMany({
          select: { id: true, madrasahId: true, name: true, date: true },
        });
        const holById = new Map(existingHolidays.map((h) => [h.id, h]));
        const holByKey = new Map(
          existingHolidays.map((h) => [`${h.madrasahId}|${h.name}|${toDateKey(h.date)}`, h])
        );
        const holidaysToCreate: Prisma.HolidayCreateManyInput[] = [];

        for (const row of envelope.data.holidays) {
          const backupId = String(row.id || "");
          const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
          const name = String(row.name || "").trim();
          const date = toDate(row.date);
          if (!mappedMadrasahId || !name || !date) continue;

          const key = `${mappedMadrasahId}|${name}|${toDateKey(date)}`;
          const existing = (backupId ? holById.get(backupId) : undefined) ?? holByKey.get(key);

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
            holidaysToCreate.push({ ...(backupId ? { id: backupId } : {}), ...payload });
            const synthetic = { id: backupId || key, madrasahId: mappedMadrasahId, name, date };
            if (backupId) holById.set(backupId, synthetic);
            holByKey.set(key, synthetic);
          }
          restored.holidays++;
        }

        for (const chunk of chunkArray(holidaysToCreate, BULK_CREATE_CHUNK_SIZE)) {
          await tx.holiday.createMany({ data: chunk, skipDuplicates: true });
        }

        // 5. Users (pre-fetch existing + bulk createMany untuk user baru)
        const existingUsers = await tx.user.findMany({
          select: { id: true, email: true },
        });
        const userById = new Map(existingUsers.map((u) => [u.id, u]));
        const userByEmail = new Map(existingUsers.map((u) => [u.email.toLowerCase(), u]));
        const usersToCreate: Prisma.UserCreateManyInput[] = [];

        for (const row of envelope.data.users) {
          const backupId = String(row.id || "");
          const email = String(row.email || "").trim().toLowerCase();
          const name = String(row.name || "").trim();
          const passwordHash = String(row.passwordHash || "");
          const role = String(row.role || "TEACHER") as Role;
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

          const existing = userById.get(backupId) ?? userByEmail.get(email);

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
            usersToCreate.push({
              id: backupId,
              ...payload,
              createdAt: toRequiredDate(row.createdAt),
            });
            userIdMap.set(backupId, backupId);
            const synthetic = { id: backupId, email };
            userById.set(backupId, synthetic);
            userByEmail.set(email, synthetic);
          }
          restored.users++;
        }

        for (const chunk of chunkArray(usersToCreate, 200)) {
          await tx.user.createMany({ data: chunk, skipDuplicates: true });
        }
      } else {
        // ============================================================
        // SCOPED MADRASAH RESTORE (STRICT TENANT ISOLATION + ID REMAPPING) - FASE 1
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
        scopedSourceMadrasahId = sourceMadrasahId;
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

        // 3. Positions (pre-fetch existing + bulk createMany dengan UUID baru)
        const existingPositions = await tx.position.findMany({
          where: { madrasahId: targetMadrasahId },
          select: { id: true, name: true },
        });
        const posByName = new Map(existingPositions.map((p) => [p.name, p]));
        const positionsToCreate: Prisma.PositionCreateManyInput[] = [];

        for (const row of envelope.data.positions) {
          if (String(row.madrasahId) !== sourceMadrasahId) continue;
          const backupId = String(row.id || "");
          const name = String(row.name || "").trim();
          if (!backupId || !name) continue;

          const existing = posByName.get(name);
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
            const newId = crypto.randomUUID();
            positionsToCreate.push({ id: newId, ...payload });
            positionIdMap.set(backupId, newId);
            posByName.set(name, { id: newId, name });
          }
          restored.positions++;
        }

        for (const chunk of chunkArray(positionsToCreate, BULK_CREATE_CHUNK_SIZE)) {
          await tx.position.createMany({ data: chunk, skipDuplicates: true });
        }

        // 4. Holidays (pre-fetch existing + bulk createMany)
        const existingHolidays = await tx.holiday.findMany({
          where: { madrasahId: targetMadrasahId },
          select: { id: true, name: true, date: true },
        });
        const holByKey = new Map(
          existingHolidays.map((h) => [`${h.name}|${toDateKey(h.date)}`, h])
        );
        const holidaysToCreate: Prisma.HolidayCreateManyInput[] = [];

        for (const row of envelope.data.holidays) {
          if (String(row.madrasahId) !== sourceMadrasahId) continue;
          const name = String(row.name || "").trim();
          const date = toDate(row.date);
          if (!name || !date) continue;

          const key = `${name}|${toDateKey(date)}`;
          const existing = holByKey.get(key);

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
            holidaysToCreate.push(payload);
            holByKey.set(key, { id: key, name, date });
          }
          restored.holidays++;
        }

        for (const chunk of chunkArray(holidaysToCreate, BULK_CREATE_CHUNK_SIZE)) {
          await tx.holiday.createMany({ data: chunk, skipDuplicates: true });
        }

        // 5. Users (hanya milik madrasah sumber, bukan SUPERADMIN; pre-fetch email conflict dalam batch)
        const scopedUserRows = envelope.data.users.filter((row) => {
          if (String(row.madrasahId) !== sourceMadrasahId) return false;
          return String(row.role || "TEACHER") !== "SUPERADMIN";
        });

        const uniqueEmails = Array.from(
          new Set(
            scopedUserRows
              .map((row) => String(row.email || "").trim().toLowerCase())
              .filter(Boolean)
          )
        );

        const existingEmailMap = new Map<
          string,
          { id: string; email: string; role: Role; madrasahId: string | null }
        >();
        for (const emailChunk of chunkArray(uniqueEmails, 100)) {
          const found = await tx.user.findMany({
            where: {
              OR: emailChunk.map((email) => ({
                email: { equals: email, mode: "insensitive" },
              })),
            },
            select: { id: true, email: true, role: true, madrasahId: true },
          });
          for (const u of found) {
            existingEmailMap.set(u.email.toLowerCase(), u);
          }
        }

        const usersToCreate: Prisma.UserCreateManyInput[] = [];

        for (const row of scopedUserRows) {
          const role = String(row.role || "TEACHER") as Role;
          const backupId = String(row.id || "");
          const email = String(row.email || "").trim().toLowerCase();
          const name = String(row.name || "").trim();
          const passwordHash = String(row.passwordHash || "");
          if (!backupId || !email || !name || !passwordHash) continue;

          const existingByEmail = existingEmailMap.get(email);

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
            const newId = crypto.randomUUID();
            usersToCreate.push({
              id: newId,
              ...payload,
              createdAt: toRequiredDate(row.createdAt),
            });
            userIdMap.set(backupId, newId);
            existingEmailMap.set(email, {
              id: newId,
              email,
              role,
              madrasahId: targetMadrasahId,
            });
          }
          restored.users++;
        }

        for (const chunk of chunkArray(usersToCreate, 200)) {
          await tx.user.createMany({ data: chunk, skipDuplicates: true });
        }
      }
    },
    {
      maxWait: 20000,
      timeout: 60000,
    }
  );

  // =========================================================================
  // FASE 2: Tabel Transaksional Bervolume Besar (Bulk createMany + Batch Update)
  // Dijalankan di luar interactive transaction tunggal agar cepat & kebal timeout
  // pada jaringan remote database / PgBouncer cPanel DomaiNesia.
  // =========================================================================
  if (isFullRestore) {
    // 6. AttendanceLogs (deduplikasi per userId + date, lalu bulk insert / chunked update)
    const dedupedLogs = new Map<
      string,
      {
        userId: string;
        date: Date;
        payload: {
          madrasahId: string;
          checkInTime: Date | null;
          checkInLat: number | null;
          checkInLng: number | null;
          checkInDistance: number | null;
          checkInPhotoUrl: string | null;
          checkOutTime: Date | null;
          checkOutLat: number | null;
          checkOutLng: number | null;
          checkOutDistance: number | null;
          checkOutPhotoUrl: string | null;
          status: AttendanceStatus;
          notes: string | null;
        };
      }
    >();

    for (const row of envelope.data.attendanceLogs) {
      const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
      const mappedUserId = userIdMap.get(String(row.userId || ""));
      const date = toDate(row.date);
      if (!mappedMadrasahId || !mappedUserId || !date) continue;

      const key = `${mappedUserId}|${toDateKey(date)}`;
      dedupedLogs.set(key, {
        userId: mappedUserId,
        date,
        payload: {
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
          status: String(row.status || "PRESENT") as AttendanceStatus,
          notes: toStr(row.notes),
        },
      });
    }

    if (mode === "REPLACE") {
      const toCreate: Prisma.AttendanceLogCreateManyInput[] = Array.from(dedupedLogs.values()).map(
        (item) => ({
          userId: item.userId,
          date: item.date,
          ...item.payload,
        })
      );
      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.attendanceLog.createMany({ data: chunk, skipDuplicates: true });
      }
      restored.attendanceLogs = toCreate.length;
    } else if (dedupedLogs.size > 0) {
      const involvedUserIds = Array.from(new Set(Array.from(dedupedLogs.values()).map((i) => i.userId)));
      const existingLogMap = new Map<string, string>();
      for (const userChunk of chunkArray(involvedUserIds, 500)) {
        const found = await prisma.attendanceLog.findMany({
          where: { userId: { in: userChunk } },
          select: { id: true, userId: true, date: true },
        });
        for (const f of found) {
          existingLogMap.set(`${f.userId}|${toDateKey(f.date)}`, f.id);
        }
      }

      const toCreate: Prisma.AttendanceLogCreateManyInput[] = [];
      const toUpdate: Array<{ id: string; data: Prisma.AttendanceLogUncheckedUpdateInput }> = [];

      for (const [key, item] of dedupedLogs.entries()) {
        const existingId = existingLogMap.get(key);
        if (existingId) {
          toUpdate.push({ id: existingId, data: item.payload });
        } else {
          toCreate.push({ userId: item.userId, date: item.date, ...item.payload });
        }
      }

      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.attendanceLog.createMany({ data: chunk, skipDuplicates: true });
      }
      for (const batch of chunkArray(toUpdate, BATCH_UPDATE_CHUNK_SIZE)) {
        await prisma.$transaction(
          batch.map((item) =>
            prisma.attendanceLog.update({ where: { id: item.id }, data: item.data })
          )
        );
      }
      restored.attendanceLogs = toCreate.length + toUpdate.length;
    }

    // 7. TeachingJournals (Full Restore)
    const preparedJournals: Array<{
      backupId: string;
      payload: Omit<Prisma.TeachingJournalCreateManyInput, "id">;
    }> = [];
    for (const row of envelope.data.teachingJournals) {
      const backupId = String(row.id || "");
      const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
      const mappedUserId = userIdMap.get(String(row.userId || ""));
      const date = toDate(row.date);
      if (!mappedMadrasahId || !mappedUserId || !date) continue;

      preparedJournals.push({
        backupId,
        payload: {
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
        },
      });
    }

    if (mode === "REPLACE") {
      const toCreate: Prisma.TeachingJournalCreateManyInput[] = preparedJournals.map((j) => ({
        ...(j.backupId ? { id: j.backupId } : {}),
        ...j.payload,
      }));
      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.teachingJournal.createMany({ data: chunk, skipDuplicates: true });
      }
      restored.teachingJournals = toCreate.length;
    } else if (preparedJournals.length > 0) {
      const ids = preparedJournals.map((j) => j.backupId).filter(Boolean);
      const existingIds = new Set<string>();
      for (const idChunk of chunkArray(ids, 500)) {
        const found = await prisma.teachingJournal.findMany({
          where: { id: { in: idChunk } },
          select: { id: true },
        });
        for (const f of found) existingIds.add(f.id);
      }

      const toCreate: Prisma.TeachingJournalCreateManyInput[] = [];
      const toUpdate: Array<{ id: string; data: Prisma.TeachingJournalUncheckedUpdateInput }> = [];

      for (const j of preparedJournals) {
        if (j.backupId && existingIds.has(j.backupId)) {
          toUpdate.push({ id: j.backupId, data: j.payload });
        } else {
          toCreate.push({ ...(j.backupId ? { id: j.backupId } : {}), ...j.payload });
        }
      }

      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.teachingJournal.createMany({ data: chunk, skipDuplicates: true });
      }
      for (const batch of chunkArray(toUpdate, BATCH_UPDATE_CHUNK_SIZE)) {
        await prisma.$transaction(
          batch.map((item) =>
            prisma.teachingJournal.update({ where: { id: item.id }, data: item.data })
          )
        );
      }
      restored.teachingJournals = toCreate.length + toUpdate.length;
    }

    // 8. PermitRequests (Full Restore)
    const preparedPermits: Array<{
      backupId: string;
      payload: Omit<Prisma.PermitRequestCreateManyInput, "id">;
    }> = [];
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

      preparedPermits.push({
        backupId,
        payload: {
          madrasahId: mappedMadrasahId,
          userId: mappedUserId,
          type: String(row.type || "PERMIT") as PermitType,
          status: String(row.status || "PENDING") as PermitStatus,
          startDate,
          endDate,
          totalDays: toNum(row.totalDays) ?? 1,
          notes: String(row.notes || ""),
          attachmentUrl: toStr(row.attachmentUrl),
          rejectionReason: toStr(row.rejectionReason),
          approvedById: mappedApprovedById,
          approvedAt: toDate(row.approvedAt),
        },
      });
    }

    if (mode === "REPLACE") {
      const toCreate: Prisma.PermitRequestCreateManyInput[] = preparedPermits.map((p) => ({
        ...(p.backupId ? { id: p.backupId } : {}),
        ...p.payload,
      }));
      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.permitRequest.createMany({ data: chunk, skipDuplicates: true });
      }
      restored.permitRequests = toCreate.length;
    } else if (preparedPermits.length > 0) {
      const ids = preparedPermits.map((p) => p.backupId).filter(Boolean);
      const existingIds = new Set<string>();
      for (const idChunk of chunkArray(ids, 500)) {
        const found = await prisma.permitRequest.findMany({
          where: { id: { in: idChunk } },
          select: { id: true },
        });
        for (const f of found) existingIds.add(f.id);
      }

      const toCreate: Prisma.PermitRequestCreateManyInput[] = [];
      const toUpdate: Array<{ id: string; data: Prisma.PermitRequestUncheckedUpdateInput }> = [];

      for (const p of preparedPermits) {
        if (p.backupId && existingIds.has(p.backupId)) {
          toUpdate.push({ id: p.backupId, data: p.payload });
        } else {
          toCreate.push({ ...(p.backupId ? { id: p.backupId } : {}), ...p.payload });
        }
      }

      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.permitRequest.createMany({ data: chunk, skipDuplicates: true });
      }
      for (const batch of chunkArray(toUpdate, BATCH_UPDATE_CHUNK_SIZE)) {
        await prisma.$transaction(
          batch.map((item) =>
            prisma.permitRequest.update({ where: { id: item.id }, data: item.data })
          )
        );
      }
      restored.permitRequests = toCreate.length + toUpdate.length;
    }

    // 9. FingerprintSyncLogs (Full Restore)
    const preparedFpLogs: Array<{
      backupId: string;
      payload: Omit<Prisma.FingerprintSyncLogCreateManyInput, "id">;
    }> = [];
    for (const row of envelope.data.fingerprintSyncLogs) {
      const backupId = String(row.id || "");
      const mappedMadrasahId = madrasahIdMap.get(String(row.madrasahId || ""));
      if (!mappedMadrasahId) continue;

      preparedFpLogs.push({
        backupId,
        payload: {
          madrasahId: mappedMadrasahId,
          syncedAt: toRequiredDate(row.syncedAt),
          totalRecords: toNum(row.totalRecords) ?? 0,
          insertedCount: toNum(row.insertedCount) ?? 0,
          updatedCount: toNum(row.updatedCount) ?? 0,
          ignoredCount: toNum(row.ignoredCount) ?? 0,
          status: String(row.status || "SUCCESS"),
          message: toStr(row.message),
          source: String(row.source || "AGENT"),
        },
      });
    }

    if (mode === "REPLACE") {
      const toCreate: Prisma.FingerprintSyncLogCreateManyInput[] = preparedFpLogs.map((l) => ({
        ...(l.backupId ? { id: l.backupId } : {}),
        ...l.payload,
      }));
      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.fingerprintSyncLog.createMany({ data: chunk, skipDuplicates: true });
      }
      restored.fingerprintSyncLogs = toCreate.length;
    } else if (preparedFpLogs.length > 0) {
      const ids = preparedFpLogs.map((l) => l.backupId).filter(Boolean);
      const existingIds = new Set<string>();
      for (const idChunk of chunkArray(ids, 500)) {
        const found = await prisma.fingerprintSyncLog.findMany({
          where: { id: { in: idChunk } },
          select: { id: true },
        });
        for (const f of found) existingIds.add(f.id);
      }

      const toCreate: Prisma.FingerprintSyncLogCreateManyInput[] = [];
      const toUpdate: Array<{ id: string; data: Prisma.FingerprintSyncLogUncheckedUpdateInput }> = [];

      for (const l of preparedFpLogs) {
        if (l.backupId && existingIds.has(l.backupId)) {
          toUpdate.push({ id: l.backupId, data: l.payload });
        } else {
          toCreate.push({ ...(l.backupId ? { id: l.backupId } : {}), ...l.payload });
        }
      }

      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.fingerprintSyncLog.createMany({ data: chunk, skipDuplicates: true });
      }
      for (const batch of chunkArray(toUpdate, BATCH_UPDATE_CHUNK_SIZE)) {
        await prisma.$transaction(
          batch.map((item) =>
            prisma.fingerprintSyncLog.update({ where: { id: item.id }, data: item.data })
          )
        );
      }
      restored.fingerprintSyncLogs = toCreate.length + toUpdate.length;
    }
  } else {
    const targetMadrasahId = options.targetMadrasahId!;
    const sourceMadrasahId = scopedSourceMadrasahId;

    // 6. AttendanceLogs (Scoped Restore)
    const dedupedLogs = new Map<
      string,
      {
        userId: string;
        date: Date;
        payload: {
          madrasahId: string;
          checkInTime: Date | null;
          checkInLat: number | null;
          checkInLng: number | null;
          checkInDistance: number | null;
          checkInPhotoUrl: string | null;
          checkOutTime: Date | null;
          checkOutLat: number | null;
          checkOutLng: number | null;
          checkOutDistance: number | null;
          checkOutPhotoUrl: string | null;
          status: AttendanceStatus;
          notes: string | null;
        };
      }
    >();

    for (const row of envelope.data.attendanceLogs) {
      if (String(row.madrasahId) !== sourceMadrasahId) continue;
      const mappedUserId = userIdMap.get(String(row.userId || ""));
      const date = toDate(row.date);
      if (!mappedUserId || !date) continue;

      const key = `${mappedUserId}|${toDateKey(date)}`;
      dedupedLogs.set(key, {
        userId: mappedUserId,
        date,
        payload: {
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
        },
      });
    }

    if (mode === "REPLACE") {
      const toCreate: Prisma.AttendanceLogCreateManyInput[] = Array.from(dedupedLogs.values()).map(
        (item) => ({
          userId: item.userId,
          date: item.date,
          ...item.payload,
        })
      );
      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.attendanceLog.createMany({ data: chunk, skipDuplicates: true });
      }
      restored.attendanceLogs = toCreate.length;
    } else if (dedupedLogs.size > 0) {
      const involvedUserIds = Array.from(new Set(Array.from(dedupedLogs.values()).map((i) => i.userId)));
      const existingLogMap = new Map<string, string>();
      for (const userChunk of chunkArray(involvedUserIds, 500)) {
        const found = await prisma.attendanceLog.findMany({
          where: { userId: { in: userChunk } },
          select: { id: true, userId: true, date: true },
        });
        for (const f of found) {
          existingLogMap.set(`${f.userId}|${toDateKey(f.date)}`, f.id);
        }
      }

      const toCreate: Prisma.AttendanceLogCreateManyInput[] = [];
      const toUpdate: Array<{ id: string; data: Prisma.AttendanceLogUncheckedUpdateInput }> = [];

      for (const [key, item] of dedupedLogs.entries()) {
        const existingId = existingLogMap.get(key);
        if (existingId) {
          toUpdate.push({ id: existingId, data: item.payload });
        } else {
          toCreate.push({ userId: item.userId, date: item.date, ...item.payload });
        }
      }

      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.attendanceLog.createMany({ data: chunk, skipDuplicates: true });
      }
      for (const batch of chunkArray(toUpdate, BATCH_UPDATE_CHUNK_SIZE)) {
        await prisma.$transaction(
          batch.map((item) =>
            prisma.attendanceLog.update({ where: { id: item.id }, data: item.data })
          )
        );
      }
      restored.attendanceLogs = toCreate.length + toUpdate.length;
    }

    // 7. TeachingJournals (Scoped Restore)
    const preparedJournals: Array<{
      key: string;
      payload: Prisma.TeachingJournalCreateManyInput;
    }> = [];
    for (const row of envelope.data.teachingJournals) {
      if (String(row.madrasahId) !== sourceMadrasahId) continue;
      const mappedUserId = userIdMap.get(String(row.userId || ""));
      const date = toDate(row.date);
      if (!mappedUserId || !date) continue;

      const topicTitle = String(row.topicTitle || "-");
      const className = String(row.className || "-");
      const subjectName = String(row.subjectName || "-");

      preparedJournals.push({
        key: `${mappedUserId}|${toDateKey(date)}|${className}|${subjectName}|${topicTitle}`,
        payload: {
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
        },
      });
    }

    if (mode === "REPLACE") {
      const toCreate = preparedJournals.map((j) => j.payload);
      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.teachingJournal.createMany({ data: chunk, skipDuplicates: true });
      }
      restored.teachingJournals = toCreate.length;
    } else if (preparedJournals.length > 0) {
      const existingJournals = await prisma.teachingJournal.findMany({
        where: { madrasahId: targetMadrasahId },
        select: {
          id: true,
          userId: true,
          date: true,
          className: true,
          subjectName: true,
          topicTitle: true,
        },
      });
      const existingJournalMap = new Map(
        existingJournals.map((j) => [
          `${j.userId}|${toDateKey(j.date)}|${j.className}|${j.subjectName}|${j.topicTitle}`,
          j.id,
        ])
      );

      const toCreate: Prisma.TeachingJournalCreateManyInput[] = [];
      const toUpdate: Array<{ id: string; data: Prisma.TeachingJournalUncheckedUpdateInput }> = [];

      for (const j of preparedJournals) {
        const existingId = existingJournalMap.get(j.key);
        if (existingId) {
          toUpdate.push({ id: existingId, data: j.payload });
        } else {
          toCreate.push(j.payload);
        }
      }

      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.teachingJournal.createMany({ data: chunk, skipDuplicates: true });
      }
      for (const batch of chunkArray(toUpdate, BATCH_UPDATE_CHUNK_SIZE)) {
        await prisma.$transaction(
          batch.map((item) =>
            prisma.teachingJournal.update({ where: { id: item.id }, data: item.data })
          )
        );
      }
      restored.teachingJournals = toCreate.length + toUpdate.length;
    }

    // 8. PermitRequests (Scoped Restore)
    const preparedPermits: Array<{
      key: string;
      payload: Prisma.PermitRequestCreateManyInput;
    }> = [];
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

      preparedPermits.push({
        key: `${mappedUserId}|${toDateKey(startDate)}|${toDateKey(endDate)}|${type}`,
        payload: {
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
        },
      });
    }

    if (mode === "REPLACE") {
      const toCreate = preparedPermits.map((p) => p.payload);
      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.permitRequest.createMany({ data: chunk, skipDuplicates: true });
      }
      restored.permitRequests = toCreate.length;
    } else if (preparedPermits.length > 0) {
      const existingPermits = await prisma.permitRequest.findMany({
        where: { madrasahId: targetMadrasahId },
        select: { id: true, userId: true, startDate: true, endDate: true, type: true },
      });
      const existingPermitMap = new Map(
        existingPermits.map((p) => [
          `${p.userId}|${toDateKey(p.startDate)}|${toDateKey(p.endDate)}|${p.type}`,
          p.id,
        ])
      );

      const toCreate: Prisma.PermitRequestCreateManyInput[] = [];
      const toUpdate: Array<{ id: string; data: Prisma.PermitRequestUncheckedUpdateInput }> = [];

      for (const p of preparedPermits) {
        const existingId = existingPermitMap.get(p.key);
        if (existingId) {
          toUpdate.push({ id: existingId, data: p.payload });
        } else {
          toCreate.push(p.payload);
        }
      }

      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.permitRequest.createMany({ data: chunk, skipDuplicates: true });
      }
      for (const batch of chunkArray(toUpdate, BATCH_UPDATE_CHUNK_SIZE)) {
        await prisma.$transaction(
          batch.map((item) =>
            prisma.permitRequest.update({ where: { id: item.id }, data: item.data })
          )
        );
      }
      restored.permitRequests = toCreate.length + toUpdate.length;
    }

    // 9. FingerprintSyncLogs (Scoped Restore)
    const preparedFpLogs: Array<{
      key: string;
      payload: Prisma.FingerprintSyncLogCreateManyInput;
    }> = [];
    for (const row of envelope.data.fingerprintSyncLogs) {
      if (String(row.madrasahId) !== sourceMadrasahId) continue;
      const syncedAt = toRequiredDate(row.syncedAt);

      preparedFpLogs.push({
        key: String(syncedAt.getTime()),
        payload: {
          madrasahId: targetMadrasahId,
          syncedAt,
          totalRecords: toNum(row.totalRecords) ?? 0,
          insertedCount: toNum(row.insertedCount) ?? 0,
          updatedCount: toNum(row.updatedCount) ?? 0,
          ignoredCount: toNum(row.ignoredCount) ?? 0,
          status: String(row.status || "SUCCESS"),
          message: toStr(row.message),
          source: String(row.source || "AGENT"),
        },
      });
    }

    if (mode === "REPLACE") {
      const toCreate = preparedFpLogs.map((l) => l.payload);
      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.fingerprintSyncLog.createMany({ data: chunk, skipDuplicates: true });
      }
      restored.fingerprintSyncLogs = toCreate.length;
    } else if (preparedFpLogs.length > 0) {
      const existingFpLogs = await prisma.fingerprintSyncLog.findMany({
        where: { madrasahId: targetMadrasahId },
        select: { id: true, syncedAt: true },
      });
      const existingFpMap = new Map(
        existingFpLogs.map((l) => [String(l.syncedAt.getTime()), l.id])
      );

      const toCreate: Prisma.FingerprintSyncLogCreateManyInput[] = [];
      const toUpdate: Array<{ id: string; data: Prisma.FingerprintSyncLogUncheckedUpdateInput }> = [];

      for (const l of preparedFpLogs) {
        const existingId = existingFpMap.get(l.key);
        if (existingId) {
          toUpdate.push({ id: existingId, data: l.payload });
        } else {
          toCreate.push(l.payload);
        }
      }

      for (const chunk of chunkArray(toCreate, BULK_CREATE_CHUNK_SIZE)) {
        await prisma.fingerprintSyncLog.createMany({ data: chunk, skipDuplicates: true });
      }
      for (const batch of chunkArray(toUpdate, BATCH_UPDATE_CHUNK_SIZE)) {
        await prisma.$transaction(
          batch.map((item) =>
            prisma.fingerprintSyncLog.update({ where: { id: item.id }, data: item.data })
          )
        );
      }
      restored.fingerprintSyncLogs = toCreate.length + toUpdate.length;
    }
  }

  return {
    scope: isFullRestore ? "FULL" : "MADRASAH",
    mode,
    restored,
    warnings,
  };
}
