import React from "react";
import { MobileLoginView } from "@/features/mobile-app/components/mobile-login-view";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Login Guru | E-Presensi GTK",
  description: "Portal masuk presensi digital terintegrasi untuk guru dan tenaga kependidikan.",
};

export default async function GuruLoginPage() {
  const session = await auth();
  if (session?.user) {
    if (session.user.role === "TEACHER") {
      redirect("/guru");
    } else if (session.user.role === "SUPERADMIN") {
      redirect("/superadmin");
    } else if (session.user.role === "KEPALA_MADRASAH") {
      redirect("/admin/reports");
    } else {
      redirect("/admin");
    }
  }

  return <MobileLoginView />;
}
