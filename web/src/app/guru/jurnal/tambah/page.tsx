import React from "react";
import { auth } from "@/lib/auth";
import { getTeacherMobileDashboardData } from "@/server/actions/mobile-attendance.actions";
import { MobileJournalFormView } from "@/features/mobile-app/components/mobile-journal-form-view";
import { SessionTimeoutWatcher } from "@/components/auth/session-timeout-watcher";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Tulis Jurnal Pembelajaran KBM | E-Presensi Guru",
  description: "Halaman pencatatan aktivitas, materi, dan dokumentasi mengajar guru madrasah.",
};

export default async function GuruTambahJurnalPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; date?: string }>;
}) {
  const params = await searchParams;
  const session = await auth();
  const targetUserId = session?.user?.id;

  if (!targetUserId) {
    redirect("/guru/login");
  }

  const initialData = await getTeacherMobileDashboardData(targetUserId);

  if (!initialData || "error" in initialData || !initialData.teacher) {
    redirect("/guru/login");
  }

  const expiresAt =
    session?.user?.expiresAt ||
    (session?.expires ? new Date(session.expires).getTime() : undefined);

  return (
    <div className="min-h-screen w-full bg-slate-100/90 text-slate-900">
      <SessionTimeoutWatcher expiresAt={expiresAt} redirectUrl="/guru/login" />
      <MobileJournalFormView
        teacher={initialData.teacher}
        initialJournalId={params?.id || null}
        initialDate={params?.date || null}
      />
    </div>
  );
}
