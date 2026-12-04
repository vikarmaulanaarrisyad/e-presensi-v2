import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const loginSchema = z.object({
  email: z.string().min(3, "Masukkan email atau NIP valid"),
  password: z.string().min(1, "Password wajib diisi"),
  madrasahId: z.string().optional(),
});

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email / NIP", type: "text" },
        password: { label: "Password", type: "password" },
        madrasahId: { label: "Madrasah ID", type: "text" },
      },
      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) {
          return null;
        }

        const identifier = parsed.data.email.trim();
        const isPlaceholder = /^[-0\s]+$/.test(identifier);
        const orFilters: Record<string, unknown>[] = [
          { email: { equals: identifier, mode: "insensitive" } },
        ];
        if (!isPlaceholder) {
          orFilters.push(
            { nip: identifier },
            { nuptk: identifier },
            { pegId: identifier },
            { nik: identifier }
          );
        }

        const baseWhere: Record<string, unknown> = {
          OR: orFilters,
          isActive: true,
        };

        if (parsed.data.madrasahId && parsed.data.madrasahId.trim().length > 0) {
          baseWhere.madrasahId = parsed.data.madrasahId.trim();
        }

        // Multi-tenant scoped candidate resolution (capped to prevent bcrypt amplification)
        const candidateUsers = await prisma.user.findMany({
          where: baseWhere,
          include: { madrasah: true },
          take: 5,
        });

        if (!candidateUsers || candidateUsers.length === 0) {
          return null;
        }

        // Match against candidates by comparing password hash
        let matchedUser = null;
        for (const candidate of candidateUsers) {
          // Block users from deactivated madrasahs (SUPERADMIN is exempt)
          if (candidate.role !== "SUPERADMIN" && candidate.madrasah && !candidate.madrasah.isActive) {
            continue;
          }
          const isValid = await bcrypt.compare(
            parsed.data.password,
            candidate.passwordHash
          );
          if (isValid) {
            matchedUser = candidate;
            break;
          }
        }

        if (!matchedUser) {
          return null;
        }

        return {
          id: matchedUser.id,
          name: matchedUser.name,
          email: matchedUser.email,
          role: matchedUser.role,
          nip: matchedUser.nip,
          madrasahId: matchedUser.madrasahId,
          madrasahName: matchedUser.madrasah?.name ?? null,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as unknown as { role: string }).role;
        token.nip = (user as unknown as { nip: string | null }).nip;
        token.madrasahId = (user as unknown as { madrasahId: string | null }).madrasahId;
        token.madrasahName = (user as unknown as { madrasahName: string | null }).madrasahName;
        token.loginAt = Math.floor(Date.now() / 1000);
      }

      // Validasi ketat batas waktu sesi 2 jam (7.200 detik) sejak saat login
      const loginTimestamp = (token.loginAt as number) || (token.iat as number);
      if (loginTimestamp) {
        const elapsed = Math.floor(Date.now() / 1000) - loginTimestamp;
        if (elapsed > 2 * 60 * 60) {
          // Token kedaluwarsa setelah 2 jam
          return null;
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (!token) {
        return null as any;
      }
      if (session.user) {
        session.user.id = token.id as string;
        (session.user as unknown as { role: string }).role = token.role as string;
        (session.user as unknown as { nip: string | null }).nip = (token.nip as string) ?? null;
        (session.user as unknown as { madrasahId: string | null }).madrasahId =
          token.madrasahId as string | null;
        (session.user as unknown as { madrasahName: string | null }).madrasahName =
          token.madrasahName as string | null;

        const loginSec = (token.loginAt as number) || (token.iat as number) || Math.floor(Date.now() / 1000);
        session.user.loginAt = loginSec;
        session.user.expiresAt = (loginSec + 2 * 60 * 60) * 1000;
      }
      return session;
    },
    async redirect({ url, baseUrl }) {
      if (url.startsWith("/")) {
        const resolvedBase = (
          process.env.VERCEL_URL
            ? `https://${process.env.VERCEL_URL}`
            : process.env.NEXTAUTH_URL && !process.env.NEXTAUTH_URL.includes("localhost")
            ? process.env.NEXTAUTH_URL
            : baseUrl
        ).replace(/\/$/, "");
        return `${resolvedBase}${url}`;
      }
      try {
        if (new URL(url).origin === baseUrl) return url;
      } catch {}
      return baseUrl;
    },
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 2 * 60 * 60, // 2 jam = 7.200 detik
    updateAge: 24 * 60 * 60, // Mencegah sliding session agar sesi tetap hangus tepat 2 jam sejak login
  },
  jwt: {
    maxAge: 2 * 60 * 60, // 2 jam = 7.200 detik
  },
  secret: process.env.NEXTAUTH_SECRET,
});
