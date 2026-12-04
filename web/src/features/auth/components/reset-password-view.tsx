"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  AlertCircle,
  XCircle,
} from "lucide-react";
import {
  validateResetTokenAction,
  resetPasswordWithTokenAction,
} from "@/server/actions/auth.actions";

interface ResetPasswordViewProps {
  token: string;
  fromPortal?: "guru" | "web";
}

function getPasswordStrength(pw: string): {
  label: string;
  score: number;
  barClass: string;
  textClass: string;
} {
  if (!pw) {
    return { label: "", score: 0, barClass: "bg-slate-200", textClass: "text-slate-400" };
  }
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score += 1;

  if (score <= 1) {
    return { label: "Lemah", score: 1, barClass: "bg-rose-500", textClass: "text-rose-600" };
  }
  if (score === 2) {
    return { label: "Cukup", score: 2, barClass: "bg-amber-500", textClass: "text-amber-600" };
  }
  if (score === 3) {
    return { label: "Baik", score: 3, barClass: "bg-emerald-500", textClass: "text-emerald-700" };
  }
  return { label: "Sangat Kuat", score: 4, barClass: "bg-emerald-700", textClass: "text-emerald-800" };
}

export function ResetPasswordView({ token, fromPortal = "web" }: ResetPasswordViewProps) {
  const router = useRouter();
  const [isValidating, setIsValidating] = useState(true);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [accountInfo, setAccountInfo] = useState<{
    userName: string;
    maskedEmail: string;
    role: string;
  } | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [imgError, setImgError] = useState(false);

  const loginHref =
    fromPortal === "guru" || accountInfo?.role === "TEACHER" ? "/guru/login" : "/login";
  const forgotHref = fromPortal === "guru" ? "/forgot-password?from=guru" : "/forgot-password";

  const strength = useMemo(() => getPasswordStrength(newPassword), [newPassword]);

  useEffect(() => {
    let isCancelled = false;

    const frameId = window.requestAnimationFrame(() => {
      if (!token) {
        if (!isCancelled) {
          setTokenError("Tautan reset kata sandi tidak lengkap atau tidak ditemukan.");
          setIsValidating(false);
        }
        return;
      }

      validateResetTokenAction(token)
        .then((res) => {
          if (isCancelled) return;
          if (res.valid) {
            setAccountInfo({
              userName: res.userName,
              maskedEmail: res.maskedEmail,
              role: res.role,
            });
            setTokenError(null);
          } else {
            setTokenError(res.error || "Tautan atur ulang kata sandi tidak valid.");
          }
        })
        .catch(() => {
          if (!isCancelled) {
            setTokenError("Gagal memverifikasi tautan reset kata sandi.");
          }
        })
        .finally(() => {
          if (!isCancelled) setIsValidating(false);
        });
    });

    return () => {
      isCancelled = true;
      window.cancelAnimationFrame(frameId);
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (newPassword.length < 8) {
      setSubmitError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setSubmitError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await resetPasswordWithTokenAction({
        token,
        newPassword,
        confirmPassword,
      });

      if (res?.error) {
        setSubmitError(res.error);
        setIsSubmitting(false);
        return;
      }

      setIsSuccess(true);
      const targetLogin =
        fromPortal === "guru" || res?.role === "TEACHER" ? "/guru/login" : "/login";
      setTimeout(() => {
        router.push(targetLogin);
      }, 2200);
    } catch {
      setSubmitError("Terjadi kesalahan saat menyimpan kata sandi baru. Silakan coba lagi.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-100 lg:bg-gradient-to-br lg:from-slate-100 lg:via-emerald-50/40 lg:to-slate-200/80 flex flex-col items-center justify-center p-0 sm:p-6 font-sans antialiased text-slate-900">
      <div className="w-full flex-1 sm:flex-none sm:max-w-lg sm:rounded-[28px] bg-white sm:shadow-[0_24px_70px_-15px_rgba(6,78,59,0.18)] sm:border sm:border-slate-200/80 overflow-hidden flex flex-col">
        {/* Executive Emerald Banner */}
        <div className="relative bg-gradient-to-br from-[#022c22] via-[#065f46] to-[#047857] text-white px-6 pt-7 pb-12 overflow-hidden">
          <div
            className="absolute inset-0 opacity-[0.09] pointer-events-none"
            style={{
              backgroundImage: "radial-gradient(#fde68a 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
          />
          <div className="absolute -top-20 -right-20 size-56 rounded-full bg-emerald-400/20 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex items-center justify-between gap-2 mb-6">
            <Link
              href={loginHref}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 text-xs font-semibold text-emerald-50 transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              <span>Halaman Masuk</span>
            </Link>

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-300/30 text-amber-200 text-[10px] font-bold uppercase tracking-wider">
              <Sparkles className="size-3" />
              Reset Sandi
            </span>
          </div>

          <div className="relative z-10 flex items-center gap-3.5">
            <div className="size-13 rounded-2xl bg-white p-2 shadow-lg ring-4 ring-white/15 flex items-center justify-center shrink-0">
              {!imgError ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src="/icons/app-logo.png"
                  alt="Logo E-Presensi GTK"
                  className="size-full object-contain"
                  onError={() => setImgError(true)}
                />
              ) : (
                <Building2 className="size-7 text-emerald-700" />
              )}
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-white leading-tight">
                Buat Kata Sandi Baru
              </h1>
              <p className="text-xs text-emerald-100/85 mt-0.5">
                E-Presensi GTK &bull; Keamanan Akun
              </p>
            </div>
          </div>
        </div>

        {/* White Sheet Body */}
        <div className="relative z-20 flex-1 -mt-6 bg-white rounded-t-[26px] px-6 pt-7 pb-7 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-5">
            {isValidating ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
                <Loader2 className="size-8 animate-spin text-emerald-600" />
                <span className="text-xs font-semibold">Memverifikasi tautan reset sandi...</span>
              </div>
            ) : tokenError ? (
              <div className="flex flex-col items-center text-center gap-4 py-4">
                <div className="size-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
                  <XCircle className="size-7" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Tautan Tidak Valid atau Kedaluwarsa
                  </h2>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed max-w-sm">
                    {tokenError}
                  </p>
                </div>
                <div className="w-full flex flex-col gap-2 pt-2">
                  <Link
                    href={forgotHref}
                    className="w-full h-11 rounded-xl bg-gradient-to-r from-[#065f46] to-[#047857] hover:from-[#064e3b] hover:to-[#065f46] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md"
                  >
                    <KeyRound className="size-4" />
                    <span>Minta Tautan Reset Baru</span>
                  </Link>
                  <Link
                    href={loginHref}
                    className="w-full h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center"
                  >
                    Kembali ke Halaman Masuk
                  </Link>
                </div>
              </div>
            ) : isSuccess ? (
              <div className="flex flex-col items-center text-center gap-4 py-4">
                <div className="size-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <CheckCircle2 className="size-8" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Kata Sandi Berhasil Diperbarui!
                  </h2>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed max-w-sm">
                    Anda akan diarahkan ke halaman masuk secara otomatis. Silakan login menggunakan
                    kata sandi baru Anda.
                  </p>
                </div>
                <Link
                  href={loginHref}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-[#065f46] to-[#047857] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md"
                >
                  <span>Masuk Sekarang</span>
                </Link>
              </div>
            ) : (
              <>
                {/* Verified Account Pill */}
                {accountInfo && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200/80 flex items-center gap-3">
                    <div className="size-10 rounded-xl bg-emerald-700 text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                      {accountInfo.userName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10.5px] font-bold text-emerald-700 uppercase tracking-wider block">
                        Akun Terverifikasi
                      </span>
                      <p className="text-xs font-extrabold text-slate-900 truncate">
                        {accountInfo.userName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 truncate">
                        {accountInfo.maskedEmail}
                      </p>
                    </div>
                  </div>
                )}

                {submitError && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2.5">
                    <AlertCircle className="size-4 shrink-0 mt-0.5 text-rose-600" />
                    <span className="font-medium leading-relaxed">{submitError}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  {/* New Password */}
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="newPassword" className="text-xs font-bold text-slate-700">
                      Kata Sandi Baru
                    </label>
                    <div className="relative flex items-center group">
                      <Lock className="size-4.5 text-slate-400 group-focus-within:text-emerald-600 transition-colors absolute left-3.5 pointer-events-none" />
                      <input
                        id="newPassword"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={8}
                        disabled={isSubmitting}
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value);
                          if (submitError) setSubmitError(null);
                        }}
                        placeholder="Minimal 8 karakter"
                        className="w-full h-12 pl-11 pr-12 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:outline-none focus:ring-4 focus:ring-emerald-600/10 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Sembunyikan sandi" : "Tampilkan sandi"}
                        className="absolute right-3 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="size-4.5" />
                        ) : (
                          <Eye className="size-4.5" />
                        )}
                      </button>
                    </div>

                    {/* Strength Meter */}
                    {newPassword && (
                      <div className="flex flex-col gap-1 pt-0.5">
                        <div className="grid grid-cols-4 gap-1">
                          {[1, 2, 3, 4].map((level) => (
                            <div
                              key={level}
                              className={`h-1.5 rounded-full transition-colors ${
                                strength.score >= level ? strength.barClass : "bg-slate-200"
                              }`}
                            />
                          ))}
                        </div>
                        <span className={`text-[11px] font-bold ${strength.textClass}`}>
                          Kekuatan sandi: {strength.label}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Confirm Password */}
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="confirmPassword" className="text-xs font-bold text-slate-700">
                      Konfirmasi Kata Sandi Baru
                    </label>
                    <div className="relative flex items-center group">
                      <KeyRound className="size-4.5 text-slate-400 group-focus-within:text-emerald-600 transition-colors absolute left-3.5 pointer-events-none" />
                      <input
                        id="confirmPassword"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={8}
                        disabled={isSubmitting}
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (submitError) setSubmitError(null);
                        }}
                        placeholder="Ulangi kata sandi baru"
                        className="w-full h-12 pl-11 pr-4 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:outline-none focus:ring-4 focus:ring-emerald-600/10 transition-all"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full h-12 mt-1 rounded-xl bg-gradient-to-r from-[#065f46] to-[#047857] hover:from-[#064e3b] hover:to-[#065f46] active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-emerald-900/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        <span>Menyimpan Kata Sandi...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="size-4" />
                        <span>Simpan Kata Sandi Baru</span>
                      </>
                    )}
                  </button>
                </form>
              </>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 text-center text-[11px] text-slate-400">
            Created by Developer{" "}
            <span className="font-semibold text-slate-600">
              Vikar Maulana Arrisyad, A.Md.T
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
