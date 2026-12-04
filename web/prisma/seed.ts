import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("Memulai seeding produksi (tanpa data dummy)...");

  // Password default terenkripsi (segera ganti setelah login pertama!)
  const defaultPasswordHash = await bcrypt.hash("Password123!", 10);

  // Buat / pertahankan hanya akun Superadmin Kemenag
  const superadmin = await prisma.user.upsert({
    where: { email: "superadmin@kemenag.go.id" },
    update: {},
    create: {
      name: "Super Administrator Kemenag",
      email: "superadmin@kemenag.go.id",
      passwordHash: defaultPasswordHash,
      role: "SUPERADMIN",
      nip: "198001012005011001",
      phone: "081234567890",
      isActive: true,
    },
  });

  console.log(`✓ Superadmin siap: ${superadmin.email}`);
  console.log("✓ Tidak ada data dummy madrasah/guru yang dibuat.");
  console.log("  Silakan daftarkan atau kelola MI Ikhsaniyah Lebeteng melalui dashboard.");
}

main()
  .catch((e) => {
    console.error("Gagal melakukan seeding:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
