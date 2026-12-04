/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Script pembersihan data dummy produksi di cPanel DomaiNesia.
 * Mempertahankan:
 *   1. Semua akun SUPERADMIN
 *   2. Madrasah "MI Ikhsaniyah Lebeteng" beserta seluruh guru, absensi, izin, jurnal & pengaturannya
 * Menghapus (CASCADE):
 *   - Semua madrasah dummy lain (misal MIN 1 Jakarta Selatan) beserta guru, absensi, izin, jurnal, libur & pengaturannya.
 *
 * Cara pakai di Terminal cPanel (setelah masuk virtual environment):
 *   1) Cek dulu (aman, tidak menghapus apa pun):
 *      node prisma/cleanup-dummy.js
 *   2) Eksekusi penghapusan:
 *      node prisma/cleanup-dummy.js --execute
 */

const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const shouldExecute = process.argv.includes("--execute");

function isTargetMadrasah(name) {
  const lower = (name || "").toLowerCase();
  return (
    lower.includes("ikhsaniyah") ||
    lower.includes("ihsaniyah") ||
    lower.includes("lebeteng")
  );
}

async function main() {
  const madrasahs = await prisma.madrasah.findMany({
    include: {
      _count: {
        select: {
          users: true,
          attendanceLogs: true,
          holidays: true,
          permitRequests: true,
          teachingJournals: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const superadmins = await prisma.user.findMany({
    where: { role: "SUPERADMIN" },
    select: { id: true, name: true, email: true },
  });

  const keepList = madrasahs.filter((m) => isTargetMadrasah(m.name));
  const deleteList = madrasahs.filter((m) => !isTargetMadrasah(m.name));

  console.log("==================================================");
  console.log(shouldExecute ? "MODE: EKSEKUSI PENGHAPUSAN" : "MODE: PREVIEW (DRY-RUN, BELUM MENGHAPUS)");
  console.log("==================================================");

  console.log(`\n[DIPERTAHANKAN] Akun SUPERADMIN (${superadmins.length}):`);
  superadmins.forEach((u) => console.log(`  - ${u.name} <${u.email}>`));

  console.log(`\n[DIPERTAHANKAN] Madrasah Target (${keepList.length}):`);
  if (keepList.length === 0) {
    console.log("  (PERINGATAN: Belum ditemukan madrasah dengan nama 'Ikhsaniyah' / 'Lebeteng'!)");
  } else {
    keepList.forEach((m) =>
      console.log(
        `  - ${m.name} (NSM: ${m.nsm}) | User: ${m._count.users}, Absensi: ${m._count.attendanceLogs}, Libur: ${m._count.holidays}`
      )
    );
  }

  console.log(`\n[AKAN DIHAPUS] Madrasah Dummy / Lainnya (${deleteList.length}):`);
  if (deleteList.length === 0) {
    console.log("  (Tidak ada data dummy madrasah yang perlu dihapus.)");
    return;
  }
  deleteList.forEach((m) =>
    console.log(
      `  - ${m.name} (NSM: ${m.nsm}) | User: ${m._count.users}, Absensi: ${m._count.attendanceLogs}, Libur: ${m._count.holidays}`
    )
  );

  if (!shouldExecute) {
    console.log("\nJalankan ulang dengan flag --execute untuk benar-benar menghapus:");
    console.log("  node prisma/cleanup-dummy.js --execute");
    return;
  }

  const deleteIds = deleteList.map((m) => m.id);
  const result = await prisma.madrasah.deleteMany({
    where: { id: { in: deleteIds } },
  });

  // Pastikan juga tidak ada user non-SUPERADMIN yatim (madrasahId null)
  const orphanUsers = await prisma.user.deleteMany({
    where: {
      role: { not: "SUPERADMIN" },
      madrasahId: null,
    },
  });

  console.log(`\n✓ Selesai! ${result.count} madrasah dummy (+ seluruh guru, absensi, izin, jurnal & hari liburnya) berhasil dihapus.`);
  if (orphanUsers.count > 0) {
    console.log(`✓ ${orphanUsers.count} user non-superadmin tanpa madrasah juga dibersihkan.`);
  }
}

main()
  .catch((err) => {
    console.error("Gagal membersihkan data dummy:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
