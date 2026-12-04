"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import {
  Mail,
  Phone,
  Building2,
  Clock,
  ShieldCheck,
  Smartphone,
  LogOut,
  KeyRound,
  Eye,
  EyeOff,
  X,
  CheckCircle2,
  Loader2,
  ChevronRight,
  MapPin,
  Award,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/atoms/button";
import { signOut } from "next-auth/react";
import { changeOwnPasswordAction } from "@/server/actions/auth.actions";
import { getOptimizedPhotoUrl } from "@/features/attendance/lib/photo-helper";
import { swalSuccess, swalError } from "@/lib/swal";

interface MobileProfileViewProps {
  teacher: {
    id: string;
    name: string;
    nip: string;
    email: string;
    phone: string;
    avatarUrl?: string | null;
    positionName?: string;
    isHeadmaster?: boolean;
    madrasahName: string;
    madrasahAddress: string;
  };
  settings: {
    workStartTime: string;
    lateThreshold: string;
    workEndTime: string;
    radiusMeters: number;
  };
}

export function MobileProfileView({ teacher, settings }: MobileProfileViewProps) {
  const [avatarError, setAvatarError] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const handleLogout = async () => {
    swalSuccess("Sampai Jumpa!", "Anda telah keluar dari aplikasi.", 1500);
    try {
      await signOut({ redirect: false });
    } catch (e) {
      console.error("Signout error:", e);
    }
    setTimeout(() => {
      window.location.replace("/guru/login");
    }, 600);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    if (newPassword.length < 8) {
      setPasswordError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await changeOwnPasswordAction({
        currentPassword,
        newPassword,
        confirmPassword,
      });

      if (res?.error) {
        setPasswordError(res.error);
        return;
      }

      setIsPasswordModalOpen(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      swalSuccess(
        "Kata Sandi Diperbarui!",
        res.message || "Gunakan kata sandi baru Anda pada login berikutnya.",
        2500
      );
    } catch (err: unknown) {
      swalError("Gagal", err instanceof Error ? err.message : "Gagal mengganti kata sandi.");
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 font-sans">
      {/* ── 1. EXECUTIVE PROFILE COVER CARD ── */}
      <section className="rounded-[26px] bg-white border border-slate-200/80 shadow-[0_16px_40px_-18px_rgba(2,44,34,0.16)] overflow-hidden">
        {/* Deep Emerald Cover */}
        <div className="relative h-28 sm:h-32 bg-gradient-to-br from-[#022c22] via-[#065f46] to-[#047857] overflow-hidden">
          <div
            className="absolute inset-0 opacity-[0.1] pointer-events-none"
            style={{
              backgroundImage: "radial-gradient(#fde68a 1px, transparent 1px)",
              backgroundSize: "20px 20px",
            }}
          />
          <div className="absolute -top-12 -right-12 size-44 rounded-full bg-emerald-300/20 blur-3xl pointer-events-none" />
          <div className="absolute top-4 right-4 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 border border-white/15 backdrop-blur-xs text-emerald-50 text-[10px] font-bold">
            <Sparkles className="size-3 text-amber-300" />
            <span>Akun Terverifikasi</span>
          </div>
        </div>

        {/* Avatar & Identity Row */}
        <div className="px-5 sm:px-6 pb-6 -mt-12 relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <div className="relative w-fit">
              {teacher.avatarUrl && !avatarError ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={getOptimizedPhotoUrl(teacher.avatarUrl)}
                  alt={teacher.name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarError(true)}
                  className="size-24 rounded-2xl object-cover shadow-lg ring-4 ring-white bg-white"
                />
              ) : (
                <div className="size-24 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 flex items-center justify-center text-white font-extrabold text-3xl shadow-lg ring-4 ring-white">
                  {teacher.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="absolute -bottom-1 -right-1 size-7 rounded-full bg-emerald-600 ring-3 ring-white flex items-center justify-center text-white shadow-sm">
                <ShieldCheck className="size-4" />
              </div>
            </div>

            <div className="pb-0.5">
              <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 leading-tight">
                {teacher.name}
              </h3>
              <p className="text-xs text-slate-500 font-mono mt-0.5">NIP. {teacher.nip || "-"}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                    teacher.isHeadmaster
                      ? "bg-amber-50 text-amber-800 border-amber-200"
                      : "bg-emerald-50 text-emerald-800 border-emerald-200"
                  }`}
                >
                  <Award className="size-3.5" />
                  {teacher.positionName || "Guru Aktif"}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold">
                  <Building2 className="size-3" />
                  {teacher.madrasahName}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setPasswordError(null);
              setIsPasswordModalOpen(true);
            }}
            className="sm:self-end inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#065f46] to-[#047857] hover:from-[#064e3b] hover:to-[#065f46] text-white text-xs font-bold shadow-md shadow-emerald-900/15 transition-all active:scale-95 cursor-pointer"
          >
            <KeyRound className="size-3.5" />
            <span>Ubah Kata Sandi</span>
          </button>
        </div>
      </section>

      {/* ── 2. RESPONSIVE 2-COLUMN DETAILS & SECURITY ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Personal & School Info */}
        <div className="lg:col-span-7 rounded-[24px] bg-white border border-slate-200/80 p-5 shadow-2xs flex flex-col gap-3.5">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h4 className="text-sm font-extrabold text-slate-900">Informasi Satuan Kerja</h4>
            <span className="text-[10.5px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200/70">
              Data GTK
            </span>
          </div>

          <div className="flex flex-col gap-2.5 text-xs">
            <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
              <div className="size-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Building2 className="size-4.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10.5px] text-slate-400 font-semibold block">
                  Madrasah Pangkal
                </span>
                <span className="font-extrabold text-slate-900 text-[13px] block">
                  {teacher.madrasahName}
                </span>
                {teacher.madrasahAddress && (
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    {teacher.madrasahAddress}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div className="size-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Clock className="size-4.5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10.5px] text-slate-400 font-semibold block">
                    Jadwal Hari Ini
                  </span>
                  <span className="font-bold text-slate-900 font-mono block">
                    {settings.workStartTime} - {settings.workEndTime} WIB
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    Toleransi {settings.lateThreshold} WIB
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div className="size-9 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                  <MapPin className="size-4.5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10.5px] text-slate-400 font-semibold block">
                    Radius Geofence
                  </span>
                  <span className="font-bold text-slate-900 font-mono block">
                    {settings.radiusMeters} Meter
                  </span>
                  <span className="text-[10.5px] text-slate-500">Validasi GPS Aktif</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div className="size-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                  <Mail className="size-4.5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10.5px] text-slate-400 font-semibold block">
                    Email Akun
                  </span>
                  <span className="font-mono font-semibold text-slate-800 break-all text-[11.5px]">
                    {teacher.email}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div className="size-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Phone className="size-4.5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10.5px] text-slate-400 font-semibold block">
                    No. Kontak / WhatsApp
                  </span>
                  <span className="font-mono font-semibold text-slate-800 text-[11.5px]">
                    {teacher.phone || "-"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Security, App Info & Logout */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <div className="rounded-[24px] bg-white border border-slate-200/80 p-5 shadow-2xs flex flex-col gap-3">
            <h4 className="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">
              Keamanan &amp; Aplikasi
            </h4>

            <button
              type="button"
              onClick={() => {
                setPasswordError(null);
                setIsPasswordModalOpen(true);
              }}
              className="flex items-center justify-between p-3.5 rounded-2xl bg-emerald-50/70 hover:bg-emerald-100/70 border border-emerald-200/80 text-xs transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="size-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                  <KeyRound className="size-4" />
                </div>
                <div className="text-left">
                  <span className="font-extrabold text-emerald-950 block">Ubah Kata Sandi</span>
                  <span className="text-[10.5px] text-emerald-700">
                    Perbarui sandi akun secara mandiri
                  </span>
                </div>
              </div>
              <ChevronRight className="size-4 text-emerald-700 group-hover:translate-x-0.5 transition-transform" />
            </button>

            <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200/60 text-xs">
              <div className="flex items-center gap-2.5">
                <Smartphone className="size-4 text-slate-500" />
                <span className="text-slate-700 font-medium">Versi Aplikasi</span>
              </div>
              <span className="font-mono text-[11px] text-emerald-800 font-bold bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200/70">
                v2.0 (Web PWA)
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200/60 text-xs">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="size-4 text-emerald-600" />
                <span className="text-slate-700 font-medium">Status Keamanan</span>
              </div>
              <span className="text-[11px] text-emerald-700 font-bold">Sesi Terenkripsi</span>
            </div>

            <Button
              variant="outline"
              onClick={handleLogout}
              className="w-full mt-1 border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700 rounded-xl h-11 text-xs font-extrabold gap-2 cursor-pointer"
            >
              <LogOut className="size-4" />
              Keluar dari Akun Guru
            </Button>
          </div>

          <div className="text-center text-[11px] text-slate-400 px-2">
            Created by Developer{" "}
            <span className="font-semibold text-slate-600">
              Vikar Maulana Arrisyad, A.Md.T
            </span>
          </div>
        </div>
      </div>

      {/* Change Password Modal */}
      {typeof document !== "undefined" &&
        isPasswordModalOpen &&
        createPortal(
          <div
            onClick={() => !isChangingPassword && setIsPasswordModalOpen(false)}
            className="fixed inset-0 z-[999] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-white border border-slate-200 shadow-2xl p-5 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="size-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <KeyRound className="size-4.5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">Ubah Kata Sandi</h3>
                    <p className="text-[10.5px] text-slate-500">Minimal 8 karakter</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPasswordModalOpen(false)}
                  aria-label="Tutup"
                  className="size-7 rounded-lg text-slate-400 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>

              {passwordError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {passwordError}
                </div>
              )}

              <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">
                    Kata Sandi Saat Ini
                  </label>
                  <input
                    type={showPasswords ? "text" : "password"}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Masukkan kata sandi lama"
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">
                    Kata Sandi Baru
                  </label>
                  <input
                    type={showPasswords ? "text" : "password"}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">
                    Konfirmasi Kata Sandi Baru
                  </label>
                  <input
                    type={showPasswords ? "text" : "password"}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi baru"
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowPasswords((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 w-fit cursor-pointer"
                >
                  {showPasswords ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  <span>{showPasswords ? "Sembunyikan sandi" : "Tampilkan sandi"}</span>
                </button>

                <button
                  type="submit"
                  disabled={isChangingPassword}
                  className="w-full h-11 mt-1 rounded-xl bg-gradient-to-r from-[#065f46] to-[#047857] hover:from-[#064e3b] hover:to-[#065f46] text-white font-bold text-xs shadow-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isChangingPassword ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="size-4" />
                  )}
                  <span>{isChangingPassword ? "Menyimpan..." : "Simpan Kata Sandi Baru"}</span>
                </button>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
