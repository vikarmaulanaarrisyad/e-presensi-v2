// Repository for teacher operations with EMIS GTK 4.0 support
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import crypto from "crypto";

export interface TeacherInput {
  name: string;
  gelarDepan?: string | null;
  gelarBelakang?: string | null;
  email: string;
  nip?: string | null;
  nik?: string | null;
  pegId?: string | null;
  nuptk?: string | null;
  tempatLahir?: string | null;
  tanggalLahir?: string | Date | null;
  gender?: string | null;
  statusKepegawaian?: string | null;
  jenisGtk?: string | null;
  phone?: string | null;
  fingerprintPin?: string | null;
  password?: string;
  isActive?: boolean;
  positionId?: string | null;
  role?: "TEACHER" | "KEPALA_MADRASAH";
}

export interface TeacherImportData {
  name: string;
  gelarDepan?: string | null;
  gelarBelakang?: string | null;
  email?: string | null;
  nip?: string | null;
  nik?: string | null;
  pegId?: string | null;
  nuptk?: string | null;
  tempatLahir?: string | null;
  tanggalLahir?: string | Date | null;
  gender?: string | null;
  statusKepegawaian?: string | null;
  jenisGtk?: string | null;
  phone?: string | null;
  password?: string | null;
  positionId?: string | null;
}

/**
 * Fetch all teachers for a specific madrasah with attendance counts & EMIS 4.0 GTK attributes
 */
export async function getTeachersByMadrasah(madrasahId: string) {
  let teachers: any[] = [];
  try {
    teachers = await prisma.user.findMany({
      where: {
        madrasahId,
        role: { in: ["TEACHER", "KEPALA_MADRASAH"] },
      },
      select: {
        id: true,
        role: true,
        name: true,
        gelarDepan: true,
        gelarBelakang: true,
        email: true,
        nip: true,
        nik: true,
        pegId: true,
        nuptk: true,
        tempatLahir: true,
        tanggalLahir: true,
        gender: true,
        statusKepegawaian: true,
        jenisGtk: true,
        phone: true,
        fingerprintPin: true,
        avatarUrl: true,
        isActive: true,
        positionId: true,
        position: {
          select: {
            id: true,
            name: true,
            code: true,
            isHeadmaster: true,
          },
        },
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            attendanceLogs: true,
          },
        },
      },
      orderBy: {
        name: "asc",
      },
    });
  } catch (err) {
    console.error("Error fetching teachers with full attributes:", err);
    teachers = await prisma.user.findMany({
      where: {
        madrasahId,
        role: { in: ["TEACHER", "KEPALA_MADRASAH"] },
      },
      select: {
        id: true,
        role: true,
        name: true,
        email: true,
        nip: true,
        phone: true,
        avatarUrl: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            attendanceLogs: true,
          },
        },
      },
      orderBy: {
        name: "asc",
      },
    });
  }

  const madrasah = await prisma.madrasah.findUnique({
    where: { id: madrasahId },
    select: {
      id: true,
      name: true,
      nsm: true,
      npsn: true,
      address: true,
      phone: true,
      email: true,
      settings: {
        select: {
          radiusMeters: true,
        },
      },
    },
  });

  let positions: any[] = [];
  try {
    positions = (await (prisma as any).position?.findMany?.({
      where: { madrasahId },
      orderBy: [{ isHeadmaster: "desc" }, { order: "asc" }, { name: "asc" }],
      select: { id: true, name: true, code: true, isHeadmaster: true },
    })) || [];
  } catch {
    positions = [];
  }

  return { teachers, madrasah, positions };
}

/**
 * Strips leading/trailing quotes (' or " or `) and whitespace commonly found in Excel / EMIS exports
 */
export function cleanLeadingQuote(val?: string | null): string | null {
  if (val === undefined || val === null) return null;
  const s = String(val)
    .trim()
    .replace(/^['"`\s]+/, "")
    .replace(/['"`\s]+$/, "")
    .trim();
  return s.length > 0 ? s : null;
}

/**
 * Helper to parse Date from string / Excel Date to strict UTC midnight
 */
function parseDateInput(val: string | Date | null | undefined): Date | null {
  if (!val) return null;
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    return new Date(Date.UTC(val.getUTCFullYear(), val.getUTCMonth(), val.getUTCDate(), 0, 0, 0, 0));
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(str)) {
    const [y, m, d] = str.slice(0, 10).split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  }
  if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(str)) {
    const [d, m, y] = str.split("/").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
}

/**
 * Create a new teacher with complete EMIS 4.0 fields
 */
export async function createTeacher(madrasahId: string, input: TeacherInput) {
  const passwordHash = await bcrypt.hash(input.password || "Password123!", 10);

  return await prisma.user.create({
    data: {
      madrasahId,
      name: cleanLeadingQuote(input.name) || input.name.trim(),
      gelarDepan: cleanLeadingQuote(input.gelarDepan),
      gelarBelakang: cleanLeadingQuote(input.gelarBelakang),
      email: input.email.trim().toLowerCase(),
      nip: cleanLeadingQuote(input.nip),
      nik: cleanLeadingQuote(input.nik),
      pegId: cleanLeadingQuote(input.pegId),
      nuptk: cleanLeadingQuote(input.nuptk),
      tempatLahir: cleanLeadingQuote(input.tempatLahir),
      tanggalLahir: parseDateInput(input.tanggalLahir),
      gender: cleanLeadingQuote(input.gender),
      statusKepegawaian: cleanLeadingQuote(input.statusKepegawaian),
      jenisGtk: cleanLeadingQuote(input.jenisGtk),
      phone: cleanLeadingQuote(input.phone),
      fingerprintPin: cleanLeadingQuote(input.fingerprintPin),
      passwordHash,
      role: input.role === "KEPALA_MADRASAH" ? "KEPALA_MADRASAH" : "TEACHER",
      isActive: input.isActive ?? true,
      positionId: input.positionId || null,
    },
    select: {
      id: true,
      madrasahId: true,
      positionId: true,
      name: true,
      gelarDepan: true,
      gelarBelakang: true,
      email: true,
      nip: true,
      nik: true,
      pegId: true,
      nuptk: true,
      tempatLahir: true,
      tanggalLahir: true,
      gender: true,
      statusKepegawaian: true,
      jenisGtk: true,
      role: true,
      phone: true,
      avatarUrl: true,
      fingerprintPin: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

/**
 * Update teacher details with EMIS 4.0 fields
 */
export async function updateTeacher(
  teacherId: string,
  input: Partial<TeacherInput>
) {
  const updateData: any = {
    name: input.name !== undefined ? (cleanLeadingQuote(input.name) || input.name?.trim()) : undefined,
    gelarDepan: input.gelarDepan !== undefined ? cleanLeadingQuote(input.gelarDepan) : undefined,
    gelarBelakang: input.gelarBelakang !== undefined ? cleanLeadingQuote(input.gelarBelakang) : undefined,
    email: input.email !== undefined ? input.email?.trim().toLowerCase() : undefined,
    nip: input.nip !== undefined ? cleanLeadingQuote(input.nip) : undefined,
    nik: input.nik !== undefined ? cleanLeadingQuote(input.nik) : undefined,
    pegId: input.pegId !== undefined ? cleanLeadingQuote(input.pegId) : undefined,
    nuptk: input.nuptk !== undefined ? cleanLeadingQuote(input.nuptk) : undefined,
    tempatLahir: input.tempatLahir !== undefined ? cleanLeadingQuote(input.tempatLahir) : undefined,
    tanggalLahir: input.tanggalLahir !== undefined ? parseDateInput(input.tanggalLahir) : undefined,
    gender: input.gender !== undefined ? cleanLeadingQuote(input.gender) : undefined,
    statusKepegawaian: input.statusKepegawaian !== undefined ? cleanLeadingQuote(input.statusKepegawaian) : undefined,
    jenisGtk: input.jenisGtk !== undefined ? cleanLeadingQuote(input.jenisGtk) : undefined,
    phone: input.phone !== undefined ? cleanLeadingQuote(input.phone) : undefined,
    fingerprintPin: input.fingerprintPin !== undefined ? cleanLeadingQuote(input.fingerprintPin) : undefined,
    isActive: input.isActive,
    positionId: input.positionId !== undefined ? (input.positionId || null) : undefined,
    role:
      input.role === "KEPALA_MADRASAH" || input.role === "TEACHER"
        ? input.role
        : undefined,
  };

  if (input.password && input.password.trim().length > 0) {
    updateData.passwordHash = await bcrypt.hash(input.password.trim(), 10);
  }

  // Remove undefined fields
  Object.keys(updateData).forEach(
    (key) => updateData[key] === undefined && delete updateData[key]
  );

  return await prisma.user.update({
    where: { id: teacherId },
    data: updateData,
    select: {
      id: true,
      madrasahId: true,
      positionId: true,
      name: true,
      gelarDepan: true,
      gelarBelakang: true,
      email: true,
      nip: true,
      nik: true,
      pegId: true,
      nuptk: true,
      tempatLahir: true,
      tanggalLahir: true,
      gender: true,
      statusKepegawaian: true,
      jenisGtk: true,
      role: true,
      phone: true,
      avatarUrl: true,
      fingerprintPin: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

/**
 * Toggle teacher active/inactive status
 */
export async function toggleTeacherStatus(teacherId: string, isActive: boolean) {
  return await prisma.user.update({
    where: { id: teacherId },
    data: { isActive },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      updatedAt: true,
    },
  });
}

/**
 * Generate a secure, readable random password (length 8-10 chars)
 * Excludes easily confusable characters (like 0, O, 1, l, I)
 */
export function generateRandomPassword(length = 8): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // without I, O
  const lower = "abcdefghijkmnopqrstuvwxyz"; // without l
  const numbers = "23456789"; // without 0, 1
  const symbols = "!@#$%*";

  // Cryptographically secure random selection using crypto.randomInt
  const passwordChars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    numbers[crypto.randomInt(numbers.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];

  const allChars = upper + lower + numbers + symbols;
  for (let i = passwordChars.length; i < length; i++) {
    passwordChars.push(allChars[crypto.randomInt(allChars.length)]);
  }

  // Fisher-Yates shuffle using crypto.randomInt
  for (let i = passwordChars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [passwordChars[i], passwordChars[j]] = [passwordChars[j], passwordChars[i]];
  }

  return passwordChars.join("");
}

/**
 * Reset teacher password to a generated random password or custom
 */
export async function resetTeacherPassword(
  teacherId: string,
  newPassword?: string
) {
  const passwordToUse = newPassword?.trim() || generateRandomPassword(8);
  const passwordHash = await bcrypt.hash(passwordToUse, 10);

  await prisma.user.update({
    where: { id: teacherId },
    data: { passwordHash },
  });

  return { password: passwordToUse };
}

/**
 * Delete a teacher and related logs
 */
export async function deleteTeacher(teacherId: string) {
  return await prisma.user.delete({
    where: { id: teacherId },
  });
}

/**
 * Bulk import teachers from Excel data (Supports standard template & EMIS 4.0 export)
 */
export async function bulkImportTeachers(
  madrasahId: string,
  teachersData: TeacherImportData[]
) {
  const DEFAULT_PASSWORD = "Password123!";
  const defaultPasswordHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);
  const passwordHashCache = new Map<string, string>();
  passwordHashCache.set(DEFAULT_PASSWORD, defaultPasswordHash);
  passwordHashCache.set("", defaultPasswordHash);

  // 1. Ambil data GTK (Guru & Kepala Madrasah) HANYA pada madrasah yang bersangkutan (jangan timpa akun Admin/Superadmin)
  const madrasahUsers = await prisma.user.findMany({
    where: { madrasahId, role: { in: ["TEACHER", "KEPALA_MADRASAH"] } },
    select: { id: true, email: true, pegId: true, nip: true },
  });

  const madrasahEmailMap = new Map<string, string>(); // email -> userId in this madrasah
  madrasahUsers.forEach((u) => {
    madrasahEmailMap.set(u.email.toLowerCase().trim(), u.id);
  });

  const insertedTeachers: any[] = [];
  const updatedTeachers: any[] = [];
  const skippedEmails: string[] = [];
  const failedRows: Array<{ name: string; email: string; reason: string }> = [];

  for (let idx = 0; idx < teachersData.length; idx++) {
    const item = teachersData[idx];
    const name = cleanLeadingQuote(item.name) || item.name?.trim();

    if (!name) {
      failedRows.push({
        name: "-",
        email: item.email || "-",
        reason: "Nama Guru tidak boleh kosong",
      });
      continue;
    }

    const cleanPegId = cleanLeadingQuote(item.pegId);
    const cleanNuptk = cleanLeadingQuote(item.nuptk);
    const cleanNip = cleanLeadingQuote(item.nip);
    const cleanNik = cleanLeadingQuote(item.nik);

    // Auto-generate safe email if missing from EMIS 4.0 download
    const rawEmail = item.email?.trim().toLowerCase();
    const isAutoGenerated = !rawEmail || !rawEmail.includes("@");
    let emailNormalized: string;
    if (isAutoGenerated) {
      const idPart = cleanPegId || cleanNuptk || cleanNip || `gtk_${idx + 1}`;
      emailNormalized = `${idPart.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase()}_${madrasahId.slice(0, 6)}@madrasah.id`;
    } else {
      emailNormalized = rawEmail;
    }

    // 2. Jika email sudah ada di madrasah INI, lakukan pembaruan data GTK milik guru tersebut
    if (madrasahEmailMap.has(emailNormalized)) {
      const targetUserId = madrasahEmailMap.get(emailNormalized)!;
      try {
        const updated = await prisma.user.update({
          where: { id: targetUserId },
          data: {
            name,
            gelarDepan: item.gelarDepan !== undefined ? cleanLeadingQuote(item.gelarDepan) : undefined,
            gelarBelakang: item.gelarBelakang !== undefined ? cleanLeadingQuote(item.gelarBelakang) : undefined,
            nip: item.nip !== undefined ? cleanNip : undefined,
            nik: item.nik !== undefined ? cleanNik : undefined,
            pegId: item.pegId !== undefined ? cleanPegId : undefined,
            nuptk: item.nuptk !== undefined ? cleanNuptk : undefined,
            tempatLahir: item.tempatLahir !== undefined ? cleanLeadingQuote(item.tempatLahir) : undefined,
            tanggalLahir: parseDateInput(item.tanggalLahir) || undefined,
            gender: item.gender !== undefined ? cleanLeadingQuote(item.gender) : undefined,
            statusKepegawaian: item.statusKepegawaian !== undefined ? cleanLeadingQuote(item.statusKepegawaian) : undefined,
            jenisGtk: item.jenisGtk !== undefined ? cleanLeadingQuote(item.jenisGtk) : undefined,
            phone: item.phone !== undefined ? cleanLeadingQuote(item.phone) : undefined,
          },
        });
        updatedTeachers.push(updated);
        continue;
      } catch (err: any) {
        skippedEmails.push(emailNormalized);
        continue;
      }
    }

    // 3. Cek apakah email sudah digunakan oleh akun lain (lembaga lain atau akun Admin)
    const existingOtherUser = await prisma.user.findUnique({
      where: { email: emailNormalized },
      select: { id: true, madrasahId: true, role: true },
    });

    if (existingOtherUser) {
      if (
        existingOtherUser.madrasahId === madrasahId &&
        existingOtherUser.role !== "TEACHER" &&
        existingOtherUser.role !== "KEPALA_MADRASAH"
      ) {
        failedRows.push({
          name,
          email: emailNormalized,
          reason: "Email digunakan oleh akun Administrator Madrasah dan tidak dapat ditimpa.",
        });
        continue;
      }
      if (existingOtherUser.madrasahId !== madrasahId) {
        if (isAutoGenerated) {
          emailNormalized = `gtk_${idx + 1}_${Date.now()}@madrasah.id`;
        } else {
          failedRows.push({
            name,
            email: emailNormalized,
            reason: "Email sudah terdaftar pada lembaga lain. Harap gunakan email berbeda.",
          });
          continue;
        }
      }
    }

    try {
      const rawPassword = item.password?.trim() || "";
      let passwordHash = defaultPasswordHash;
      if (rawPassword && rawPassword !== DEFAULT_PASSWORD) {
        const cached = passwordHashCache.get(rawPassword);
        if (cached) {
          passwordHash = cached;
        } else {
          passwordHash = await bcrypt.hash(rawPassword, 10);
          passwordHashCache.set(rawPassword, passwordHash);
        }
      }

      const created = await prisma.user.create({
        data: {
          madrasahId,
          name,
          gelarDepan: cleanLeadingQuote(item.gelarDepan),
          gelarBelakang: cleanLeadingQuote(item.gelarBelakang),
          email: emailNormalized,
          nip: cleanNip,
          nik: cleanNik,
          pegId: cleanPegId,
          nuptk: cleanNuptk,
          tempatLahir: cleanLeadingQuote(item.tempatLahir),
          tanggalLahir: parseDateInput(item.tanggalLahir),
          gender: cleanLeadingQuote(item.gender),
          statusKepegawaian: cleanLeadingQuote(item.statusKepegawaian),
          jenisGtk: cleanLeadingQuote(item.jenisGtk),
          phone: cleanLeadingQuote(item.phone),
          passwordHash,
          role: "TEACHER",
          isActive: true,
          positionId: item.positionId || null,
        },
      });

      madrasahEmailMap.set(emailNormalized, created.id);
      insertedTeachers.push(created);
    } catch (err: any) {
      failedRows.push({
        name,
        email: emailNormalized,
        reason: err.message || "Gagal menyimpan ke database",
      });
    }
  }

  return {
    success: true,
    totalReceived: teachersData.length,
    importedCount: insertedTeachers.length,
    updatedCount: updatedTeachers.length,
    skippedCount: skippedEmails.length,
    failedCount: failedRows.length,
    skippedEmails,
    failedRows,
  };
}
