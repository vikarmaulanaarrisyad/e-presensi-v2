import React from "react";
import { ForgotPasswordView } from "@/features/auth/components/forgot-password-view";

export const metadata = {
  title: "Lupa Kata Sandi | E-Presensi GTK",
  description: "Atur ulang kata sandi akun E-Presensi Guru & Tenaga Kependidikan.",
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const params = await searchParams;
  const fromPortal = params?.from === "guru" ? "guru" : "web";

  return <ForgotPasswordView fromPortal={fromPortal} />;
}
