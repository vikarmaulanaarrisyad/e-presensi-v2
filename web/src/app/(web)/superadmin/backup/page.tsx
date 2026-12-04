import React from "react";
import { redirect } from "next/navigation";
import { requireSuperadmin } from "@/server/utils/auth-guard";
import { getDatabaseSummary } from "@/server/services/backup.service";
import { BackupRestoreView } from "@/features/backup/components/backup-restore-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Backup & Restore Full Database | Superadmin E-Presensi GTK",
};

export default async function SuperadminBackupPage() {
  try {
    await requireSuperadmin();
  } catch {
    redirect("/admin");
  }

  const summary = await getDatabaseSummary("FULL");

  return <BackupRestoreView initialSummary={summary} isSuperadminView={true} />;
}
