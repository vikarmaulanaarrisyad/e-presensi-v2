import React from "react";
import { ResetPasswordView } from "@/features/auth/components/reset-password-view";

export const metadata = {
  title: "Atur Ulang Kata Sandi | E-Presensi GTK",
  description: "Buat kata sandi baru untuk akun E-Presensi Guru & Tenaga Kependidikan.",
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; from?: string }>;
}) {
  const params = await searchParams;
  const token = params?.token || "";
  const fromPortal = params?.from === "guru" ? "guru" : "web";

  return <ResetPasswordView token={token} fromPortal={fromPortal} />;
}
