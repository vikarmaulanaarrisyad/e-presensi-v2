import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// Dev-only staleness check after `prisma generate` during HMR
const isPrismaStale = (client: PrismaClient) => {
  if (!("position" in client)) return true;
  if (!("fingerprintSyncLog" in client)) return true;
  if (!("passwordResetToken" in client)) return true;
  return false;
};

if (
  process.env.NODE_ENV !== "production" &&
  globalForPrisma.prisma &&
  isPrismaStale(globalForPrisma.prisma)
) {
  globalForPrisma.prisma.$disconnect().catch(() => {});
  globalForPrisma.prisma = undefined;
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });

// Cache unconditionally to prevent duplicate connection pools across route bundles in Passenger/Node
globalForPrisma.prisma = prisma;
