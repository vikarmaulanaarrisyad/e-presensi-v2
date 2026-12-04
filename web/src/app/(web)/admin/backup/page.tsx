import React from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { requireMadrasahAdmin } from "@/server/utils/auth-guard";
import { getDatabaseSummary } from "@/server/services/backup.service";
import { BackupRestoreView } from "@/features/backup/components/backup-restore-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Backup & Restore Database | E-Presensi GTK",
};

export default async function AdminBackupPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  let madrasahId: string;
  try {
    const guard = await requireMadrasahAdmin();
    madrasahId = guard.madrasahId;
  } catch {
    if (session.user.role === "SUPERADMIN") {
      redirect("/superadmin/backup");
    }
    redirect("/admin");
  }

  const summary = await getDatabaseSummary("MADRASAH", madrasahId);

  return <BackupRestoreView initialSummary={summary} isSuperadminView={false} />;
}
