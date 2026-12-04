"use server";

import { signIn } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendPasswordResetEmail } from "@/lib/mailer";
import { requireAuth } from "@/server/utils/auth-guard";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { z } from "zod";

const loginSchema = z.object({
  email: z.string().min(3, "Masukkan email atau NIP valid"),
  password: z.string().min(1, "Kata sandi wajib diisi"),
  madrasahId: z.string().optional(),
});

export type LoginFormData = z.infer<typeof loginSchema>;

export async function loginWithCredentials(data: LoginFormData) {
  const parsed = loginSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  try {
    const result = await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      ...(parsed.data.madrasahId ? { madrasahId: parsed.data.madrasahId } : {}),
      redirect: false,
    });

    const identifier = parsed.data.email.trim();
    const candidates = await prisma.user.findMany({
      where: {
        OR: [
          { email: { equals: identifier, mode: "insensitive" } },
          { nip: identifier },
          { nuptk: identifier },
          { pegId: identifier },
          { nik: identifier },
        ],
        isActive: true,
        ...(parsed.data.madrasahId ? { madrasahId: parsed.data.madrasahId } : {}),
      },
      select: { role: true, passwordHash: true, madrasah: { select: { isActive: true } } },
    });

    let matchedRole: string | undefined;
    for (const candidate of candidates) {
      if (candidate.role !== "SUPERADMIN" && candidate.madrasah && !candidate.madrasah.isActive) {
        continue;
      }
      if (await bcrypt.compare(parsed.data.password, candidate.passwordHash)) {
        matchedRole = candidate.role;
        break;
      }
    }

    return { success: true, result, role: matchedRole };
  } catch (error: unknown) {
    const maybeRedirect = error as { digest?: string; message?: string };
    if (
      maybeRedirect?.digest?.startsWith("NEXT_REDIRECT") ||
      maybeRedirect?.message === "NEXT_REDIRECT"
    ) {
      throw error;
    }
    if (error instanceof AuthError) {
      switch (error.type) {
        case "CredentialsSignin":
          return { error: "Email, NUPTK, NIP, atau kata sandi salah. Silakan periksa kembali." };
        default:
          return { error: "Gagal memproses autentikasi. Silakan coba lagi." };
      }
    }
    return { error: "Terjadi kesalahan sistem saat proses masuk." };
  }
}

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Kata sandi saat ini wajib diisi"),
    newPassword: z.string().min(8, "Kata sandi baru minimal 8 karakter"),
    confirmPassword: z.string().min(1, "Konfirmasi kata sandi wajib diisi"),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Konfirmasi kata sandi baru tidak cocok.",
    path: ["confirmPassword"],
  })
  .refine((d) => d.currentPassword !== d.newPassword, {
    message: "Kata sandi baru harus berbeda dari kata sandi saat ini.",
    path: ["newPassword"],
  });

export async function changeOwnPasswordAction(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}) {
  try {
    const sessionUser = await requireAuth();
    const parsed = changePasswordSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message || "Data kata sandi tidak valid." };
    }

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, passwordHash: true },
    });

    if (!user) {
      return { error: "Akun pengguna tidak ditemukan." };
    }

    const isCurrentValid = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
    if (!isCurrentValid) {
      return { error: "Kata sandi saat ini tidak sesuai." };
    }

    const newHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });

    return {
      success: true,
      message: "Kata sandi Anda berhasil diperbarui.",
    };
  } catch (err: unknown) {
    console.error("Gagal mengganti kata sandi:", err);
    return {
      error: err instanceof Error ? err.message : "Gagal memperbarui kata sandi.",
    };
  }
}

// =========================================================================
// FORGOT PASSWORD & RESET PASSWORD FLOW (SHA-256 Single-Use Token, 30 min)
// =========================================================================

const RESET_TOKEN_TTL_MINUTES = 30;
const RESET_COOLDOWN_SECONDS = 60;

function hashResetToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}${"*".repeat(Math.max(3, Math.min(local.length - visible.length, 6)))}@${domain}`;
}

async function resolveAppBaseUrl(): Promise<string> {
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    const proto = h.get("x-forwarded-proto") || (host?.includes("localhost") ? "http" : "https");
    if (host) {
      return `${proto}://${host}`;
    }
  } catch {
    // fallback to env vars outside request headers
  }

  if (process.env.NEXTAUTH_URL) {
    return process.env.NEXTAUTH_URL.replace(/\/$/, "");
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL.replace(/\/$/, "")}`;
  }
  return "http://localhost:3000";
}

const requestResetSchema = z.object({
  identifier: z.string().trim().min(3, "Masukkan Email, NIP, NUPTK, atau PegID Anda."),
  fromPortal: z.enum(["guru", "web"]).optional(),
});

export async function requestPasswordResetAction(input: {
  identifier: string;
  fromPortal?: "guru" | "web";
}) {
  try {
    const parsed = requestResetSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message || "Identitas akun tidak valid." };
    }

    const identifier = parsed.data.identifier.trim();
    const candidates = await prisma.user.findMany({
      where: {
        OR: [
          { email: { equals: identifier, mode: "insensitive" } },
          { nip: identifier },
          { nuptk: identifier },
          { pegId: identifier },
          { nik: identifier },
        ],
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        madrasah: { select: { isActive: true } },
      },
      take: 3,
    });

    const activeCandidates = candidates.filter(
      (c) => c.role === "SUPERADMIN" || !c.madrasah || c.madrasah.isActive
    );

    // If multiple tenants share the same NIP/NUPTK, ask for unique email
    if (activeCandidates.length > 1) {
      return {
        error:
          "Ditemukan lebih dari satu akun dengan nomor identitas tersebut. Silakan masukkan alamat Email akun Anda secara langsung.",
      };
    }

    const genericSuccessMessage =
      "Jika akun Anda terdaftar dan aktif, tautan atur ulang kata sandi telah dikirim ke email terdaftar (berlaku 30 menit).";

    // Prevent account enumeration when no active account matches
    if (activeCandidates.length === 0) {
      return {
        success: true,
        deliveredByEmail: true,
        message: genericSuccessMessage,
      };
    }

    const user = activeCandidates[0];

    // Per-user cooldown check (60 seconds)
    const latestToken = await prisma.passwordResetToken.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });

    if (latestToken) {
      const elapsedSec = Math.floor((Date.now() - latestToken.createdAt.getTime()) / 1000);
      if (elapsedSec < RESET_COOLDOWN_SECONDS) {
        const waitSec = RESET_COOLDOWN_SECONDS - elapsedSec;
        return {
          error: `Permintaan reset baru saja dikirim. Silakan tunggu ${waitSec} detik sebelum mencoba kembali.`,
        };
      }
    }

    // Generate cryptographically random token and store only its SHA-256 hash
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000);

    await prisma.$transaction([
      prisma.passwordResetToken.deleteMany({
        where: {
          userId: user.id,
          usedAt: null,
        },
      }),
      prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      }),
    ]);

    const baseUrl = await resolveAppBaseUrl();
    const portalQuery =
      parsed.data.fromPortal === "guru" || user.role === "TEACHER" ? "&from=guru" : "";
    const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}${portalQuery}`;

    const mailResult = await sendPasswordResetEmail({
      to: user.email,
      recipientName: user.name,
      resetUrl,
      expiresMinutes: RESET_TOKEN_TTL_MINUTES,
    });

    const isDev = process.env.NODE_ENV !== "production";

    if (mailResult.delivered) {
      return {
        success: true,
        deliveredByEmail: true,
        maskedEmail: maskEmail(user.email),
        message: genericSuccessMessage,
      };
    }

    if (isDev) {
      console.info(
        `\n[DEV PASSWORD RESET] Akun: ${user.email}\nLink Reset (30 menit): ${resetUrl}\n`
      );
      return {
        success: true,
        deliveredByEmail: false,
        maskedEmail: maskEmail(user.email),
        devResetUrl: resetUrl,
        message:
          "Mode pengembangan lokal aktif (RESEND_API_KEY belum disetel). Gunakan tautan pratinjau di bawah untuk melanjutkan atur ulang kata sandi.",
      };
    }

    console.warn(
      `[PasswordReset] RESEND_API_KEY tidak dikonfigurasi di production. Permintaan reset untuk ${user.id} tidak terkirim via email.`
    );
    return {
      error:
        "Layanan pengiriman email reset otomatis belum diaktifkan pada server ini. Silakan hubungi Operator Madrasah Anda untuk reset kata sandi.",
    };
  } catch (err: unknown) {
    console.error("Gagal memproses permintaan lupa kata sandi:", err);
    return {
      error: "Gagal memproses permintaan atur ulang kata sandi. Periksa koneksi database atau coba lagi.",
    };
  }
}

export async function validateResetTokenAction(rawToken: string) {
  try {
    const cleanToken = (rawToken || "").trim();
    if (!cleanToken || cleanToken.length < 32) {
      return { valid: false as const, error: "Tautan atur ulang kata sandi tidak valid." };
    }

    const tokenHash = hashResetToken(cleanToken);
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true,
          },
        },
      },
    });

    if (!record || !record.user || !record.user.isActive) {
      return {
        valid: false as const,
        error: "Tautan atur ulang kata sandi tidak ditemukan atau sudah tidak berlaku.",
      };
    }

    if (record.usedAt) {
      return {
        valid: false as const,
        error: "Tautan ini sudah pernah digunakan. Silakan ajukan permintaan lupa kata sandi baru.",
      };
    }

    if (record.expiresAt.getTime() < Date.now()) {
      return {
        valid: false as const,
        error: "Tautan atur ulang kata sandi telah kedaluwarsa (melebihi 30 menit). Silakan minta tautan baru.",
      };
    }

    return {
      valid: true as const,
      userName: record.user.name,
      maskedEmail: maskEmail(record.user.email),
      role: record.user.role,
    };
  } catch (err: unknown) {
    console.error("Gagal memvalidasi token reset:", err);
    return {
      valid: false as const,
      error: "Gagal memverifikasi tautan reset kata sandi.",
    };
  }
}

const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(32, "Token reset tidak valid."),
    newPassword: z.string().min(8, "Kata sandi baru minimal 8 karakter."),
    confirmPassword: z.string().min(1, "Konfirmasi kata sandi wajib diisi."),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Konfirmasi kata sandi baru tidak cocok.",
    path: ["confirmPassword"],
  });

export async function resetPasswordWithTokenAction(input: {
  token: string;
  newPassword: string;
  confirmPassword: string;
}) {
  try {
    const parsed = resetPasswordSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message || "Data reset kata sandi tidak valid." };
    }

    const tokenHash = hashResetToken(parsed.data.token);
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            role: true,
            isActive: true,
          },
        },
      },
    });

    if (!record || !record.user || !record.user.isActive) {
      return { error: "Tautan reset kata sandi tidak valid atau akun tidak aktif." };
    }

    if (record.usedAt) {
      return { error: "Tautan reset ini sudah digunakan sebelumnya." };
    }

    if (record.expiresAt.getTime() < Date.now()) {
      return { error: "Tautan reset telah kedaluwarsa. Silakan ajukan permintaan baru." };
    }

    const newHash = await bcrypt.hash(parsed.data.newPassword, 10);
    const now = new Date();

    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.user.id },
        data: { passwordHash: newHash },
      }),
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: now },
      }),
      prisma.passwordResetToken.deleteMany({
        where: {
          userId: record.user.id,
          id: { not: record.id },
        },
      }),
    ]);

    return {
      success: true,
      role: record.user.role,
      message: "Kata sandi Anda berhasil diatur ulang. Silakan masuk dengan kata sandi baru.",
    };
  } catch (err: unknown) {
    console.error("Gagal mereset kata sandi:", err);
    return {
      error: "Terjadi kesalahan saat menyimpan kata sandi baru. Silakan coba kembali.",
    };
  }
}
