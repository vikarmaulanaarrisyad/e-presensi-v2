import React from "react";
import { auth } from "@/lib/auth";
import { getTeacherMobileDashboardData } from "@/server/actions/mobile-attendance.actions";
import { MobileAppShellClient } from "./components/mobile-app-shell-client";
import { SessionTimeoutWatcher } from "@/components/auth/session-timeout-watcher";
import { redirect } from "next/navigation";
import type { MobileShellData, MobileTabId } from "@/features/mobile-app/components/mobile-app-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Portal E-Presensi Guru | E-Presensi GTK",
  description: "Aplikasi presensi digital modern untuk guru dan tenaga kependidikan.",
};

export default async function GuruMobilePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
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
      <MobileAppShellClient
        initialData={initialData as MobileShellData}
        initialTab={params?.tab as MobileTabId | undefined}
      />
    </div>
  );
}
