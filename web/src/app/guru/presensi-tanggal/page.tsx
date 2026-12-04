import React from "react";
import { auth } from "@/lib/auth";
import { getTeacherMobileDashboardData } from "@/server/actions/mobile-attendance.actions";
import { MobileBackdatedView } from "@/features/mobile-app/components/mobile-backdated-view";
import { SessionTimeoutWatcher } from "@/components/auth/session-timeout-watcher";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Presensi Tanggal Terlewat | E-Presensi Guru",
  description: "Form khusus pengisian presensi susulan mandiri guru madrasah.",
};

export default async function GuruPresensiTanggalPage() {
  const session = await auth();
  const targetUserId = session?.user?.id;

  if (!targetUserId) {
    redirect("/guru/login");
  }

  const initialData = await getTeacherMobileDashboardData(targetUserId);

  if (!initialData || "error" in initialData || !initialData.teacher) {
    redirect("/guru/login");
  }

  if (!initialData.settings?.allowBackdatedAttendance) {
    redirect("/guru");
  }

  const expiresAt =
    session?.user?.expiresAt ||
    (session?.expires ? new Date(session.expires).getTime() : undefined);

  return (
    <div className="min-h-screen w-full bg-slate-100/90 text-slate-900">
      <SessionTimeoutWatcher expiresAt={expiresAt} redirectUrl="/guru/login" />
      <MobileBackdatedView data={initialData} />
    </div>
  );
}
