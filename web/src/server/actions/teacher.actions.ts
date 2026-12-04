"use server";

import {
  getTeachersByMadrasah,
  createTeacher,
  updateTeacher,
  deleteTeacher,
  toggleTeacherStatus,
  resetTeacherPassword,
  bulkImportTeachers,
  type TeacherInput,
  type TeacherImportData,
} from "@/server/repositories/teacher.repo";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireMadrasahAdmin } from "@/server/utils/auth-guard";

/**
 * Validates that the requested user is a TEACHER or KEPALA_MADRASAH belonging to the caller's madrasah.
 * Prevents IDOR, self-lockout, and co-admin modification.
 */
async function assertTeacherBelongsToCaller(teacherId: string): Promise<{ madrasahId: string }> {
  const { user, madrasahId } = await requireMadrasahAdmin();

  const teacher = await prisma.user.findUnique({
    where: { id: teacherId },
    select: { id: true, role: true, madrasahId: true },
  });

  if (
    !teacher ||
    (teacher.role !== "TEACHER" && teacher.role !== "KEPALA_MADRASAH") ||
    !teacher.madrasahId
  ) {
    throw new Error("Akses ditolak: Data GTK tidak ditemukan atau bukan akun guru/kepala madrasah.");
  }

  if (teacher.id === user.id) {
    throw new Error("Akses ditolak: Anda tidak dapat mengubah akun Anda sendiri dari menu ini.");
  }

  if (user.role !== "SUPERADMIN" && teacher.madrasahId !== madrasahId) {
    throw new Error("Akses ditolak: Data guru tidak ditemukan di madrasah Anda.");
  }

  return { madrasahId: teacher.madrasahId };
}

async function assertPositionBelongsToMadrasah(positionId: string | null | undefined, madrasahId: string) {
  if (!positionId || !positionId.trim()) return;
  const pos = await prisma.position.findFirst({
    where: { id: positionId.trim(), madrasahId },
    select: { id: true },
  });
  if (!pos) {
    throw new Error("Jabatan yang dipilih tidak valid atau bukan milik madrasah Anda.");
  }
}

async function assertUniqueFingerprintPin(
  pin: string | null | undefined,
  madrasahId: string,
  excludeUserId?: string
) {
  const cleaned = pin?.trim();
  if (!cleaned) return;
  const duplicate = await prisma.user.findFirst({
    where: {
      madrasahId,
      fingerprintPin: cleaned,
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    },
    select: { id: true, name: true },
  });
  if (duplicate) {
    throw new Error(
      `PIN Fingerprint "${cleaned}" sudah digunakan oleh ${duplicate.name}. Harap gunakan PIN berbeda.`
    );
  }
}

export async function fetchTeachersData(madrasahId?: string) {
  try {
    const { madrasahId: targetMadrasahId } = await requireMadrasahAdmin(madrasahId);
    const data = await getTeachersByMadrasah(targetMadrasahId);
    return { data };
  } catch (error: unknown) {
    console.error("Gagal memuat data guru:", error);
    return {
      error: error instanceof Error ? error.message : "Gagal memuat daftar guru madrasah.",
    };
  }
}

export async function createTeacherAction(madrasahId: string, input: TeacherInput) {
  try {
    const { madrasahId: targetMadrasahId } = await requireMadrasahAdmin(madrasahId);

    const existing = await prisma.user.findUnique({
      where: { email: input.email.trim().toLowerCase() },
      select: { id: true },
    });

    if (existing) {
      return { error: "Email sudah terdaftar pada pengguna lain." };
    }

    await assertPositionBelongsToMadrasah(input.positionId, targetMadrasahId);
    await assertUniqueFingerprintPin(input.fingerprintPin, targetMadrasahId);

    const safeRole: "TEACHER" | "KEPALA_MADRASAH" =
      input.role === "KEPALA_MADRASAH" ? "KEPALA_MADRASAH" : "TEACHER";

    const newTeacher = await createTeacher(targetMadrasahId, {
      ...input,
      role: safeRole,
    });
    revalidatePath("/admin/teachers");
    revalidatePath("/admin/reports");
    revalidatePath("/admin");
    return { success: true, data: newTeacher };
  } catch (error: unknown) {
    console.error("Gagal menambahkan guru:", error);
    return { error: error instanceof Error ? error.message : "Gagal menambahkan guru baru." };
  }
}

export async function updateTeacherAction(teacherId: string, input: Partial<TeacherInput>) {
  try {
    const { madrasahId: teacherMadrasahId } = await assertTeacherBelongsToCaller(teacherId);

    if (input.email) {
      const existing = await prisma.user.findUnique({
        where: { email: input.email.trim().toLowerCase() },
        select: { id: true },
      });
      if (existing && existing.id !== teacherId) {
        return { error: "Email sudah digunakan oleh guru lain." };
      }
    }

    if (input.positionId !== undefined) {
      await assertPositionBelongsToMadrasah(input.positionId, teacherMadrasahId);
    }

    if (input.fingerprintPin !== undefined) {
      await assertUniqueFingerprintPin(input.fingerprintPin, teacherMadrasahId, teacherId);
    }

    const sanitizedInput: Partial<TeacherInput> = {
      ...input,
      role:
        input.role === "KEPALA_MADRASAH" || input.role === "TEACHER"
          ? input.role
          : undefined,
    };

    const updated = await updateTeacher(teacherId, sanitizedInput);
    revalidatePath("/admin/teachers");
    revalidatePath("/admin/reports");
    revalidatePath("/admin");
    return { success: true, data: updated };
  } catch (error: unknown) {
    console.error("Gagal memperbarui guru:", error);
    return {
      error: error instanceof Error ? error.message : "Gagal menyimpan perubahan data guru.",
    };
  }
}

export async function toggleTeacherStatusAction(teacherId: string, isActive: boolean) {
  try {
    await assertTeacherBelongsToCaller(teacherId);

    const updated = await toggleTeacherStatus(teacherId, isActive);
    revalidatePath("/admin/teachers");
    revalidatePath("/admin");
    return { success: true, data: updated };
  } catch (error: unknown) {
    console.error("Gagal mengubah status guru:", error);
    return {
      error: error instanceof Error ? error.message : "Gagal mengubah status aktif guru.",
    };
  }
}

export async function resetTeacherPasswordAction(teacherId: string, newPassword?: string) {
  try {
    await assertTeacherBelongsToCaller(teacherId);

    const result = await resetTeacherPassword(teacherId, newPassword);
    return { success: true, newPassword: result.password };
  } catch (error: unknown) {
    console.error("Gagal mereset password:", error);
    return {
      error: error instanceof Error ? error.message : "Gagal mereset kata sandi guru.",
    };
  }
}

export async function deleteTeacherAction(teacherId: string) {
  try {
    await assertTeacherBelongsToCaller(teacherId);

    await deleteTeacher(teacherId);
    revalidatePath("/admin/teachers");
    revalidatePath("/admin");
    return { success: true };
  } catch (error: unknown) {
    console.error("Gagal menghapus guru:", error);
    return {
      error: error instanceof Error ? error.message : "Gagal menghapus guru dari sistem.",
    };
  }
}

export async function importTeachersAction(
  madrasahId: string,
  teachersData: TeacherImportData[]
) {
  try {
    if (!teachersData || teachersData.length === 0) {
      return { success: false as const, error: "Tidak ada data guru yang diunggah." };
    }

    if (teachersData.length > 500) {
      return {
        success: false as const,
        error: "Maksimal impor adalah 500 data guru per unggahan. Bagi file Excel menjadi beberapa bagian.",
      };
    }

    const { madrasahId: targetMadrasahId } = await requireMadrasahAdmin(madrasahId);

    const result = await bulkImportTeachers(targetMadrasahId, teachersData);
    revalidatePath("/admin/teachers");
    revalidatePath("/admin");
    return { ...result, success: true as const };
  } catch (error: unknown) {
    console.error("Gagal mengimpor guru:", error);
    return {
      success: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat mengimpor data guru dari Excel.",
    };
  }
}
