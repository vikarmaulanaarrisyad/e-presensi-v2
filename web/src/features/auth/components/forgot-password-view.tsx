"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  IdCard,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  AlertCircle,
  ExternalLink,
  Copy,
  Check,
} from "lucide-react";
import { requestPasswordResetAction } from "@/server/actions/auth.actions";

interface ForgotPasswordViewProps {
  fromPortal?: "guru" | "web";
}

export function ForgotPasswordView({ fromPortal = "web" }: ForgotPasswordViewProps) {
  const [identifier, setIdentifier] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [imgError, setImgError] = useState(false);

  const backHref = fromPortal === "guru" ? "/guru/login" : "/login";
  const backLabel = fromPortal === "guru" ? "Kembali ke Login Guru" : "Kembali ke Halaman Masuk";

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanId = identifier.trim();
    if (cleanId.length < 3) {
      setErrorMessage("Silakan masukkan Email, NIP, NUPTK, atau PegID akun Anda.");
      return;
    }

    setIsLoading(true);
    try {
      const res = await requestPasswordResetAction({
        identifier: cleanId,
        fromPortal,
      });

      if (res?.error) {
        setErrorMessage(res.error);
        setIsLoading(false);
        return;
      }

      setSuccessMessage(
        res?.message ||
          "Jika akun terdaftar, tautan atur ulang kata sandi telah dikirim ke email Anda."
      );
      setMaskedEmail(res?.maskedEmail || null);
      setDevResetUrl(res?.devResetUrl || null);
      setCooldown(60);
    } catch {
      setErrorMessage("Gagal terhubung ke server. Silakan periksa koneksi Anda lalu coba lagi.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyDevUrl = async () => {
    if (!devResetUrl) return;
    try {
      await navigator.clipboard.writeText(devResetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-100 lg:bg-gradient-to-br lg:from-slate-100 lg:via-emerald-50/40 lg:to-slate-200/80 flex flex-col items-center justify-center p-0 sm:p-6 font-sans antialiased text-slate-900">
      <div className="w-full flex-1 sm:flex-none sm:max-w-lg sm:rounded-[28px] bg-white sm:shadow-[0_24px_70px_-15px_rgba(6,78,59,0.18)] sm:border sm:border-slate-200/80 overflow-hidden flex flex-col">
        {/* Executive Emerald Top Banner */}
        <div className="relative bg-gradient-to-br from-[#022c22] via-[#065f46] to-[#047857] text-white px-6 pt-7 pb-12 overflow-hidden">
          <div
            className="absolute inset-0 opacity-[0.09] pointer-events-none"
            style={{
              backgroundImage: "radial-gradient(#fde68a 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
          />
          <div className="absolute -top-20 -right-20 size-56 rounded-full bg-emerald-400/20 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-16 size-56 rounded-full bg-amber-300/15 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex items-center justify-between gap-2 mb-6">
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 text-xs font-semibold text-emerald-50 transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              <span>{backLabel}</span>
            </Link>

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-300/30 text-amber-200 text-[10px] font-bold uppercase tracking-wider">
              <Sparkles className="size-3" />
              Pemulihan Akun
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
                Lupa Kata Sandi
              </h1>
              <p className="text-xs text-emerald-100/85 mt-0.5">
                E-Presensi GTK &bull; Atur Ulang Akses Akun
              </p>
            </div>
          </div>
        </div>

        {/* Overlapping White Form Sheet */}
        <div className="relative z-20 flex-1 -mt-6 bg-white rounded-t-[26px] px-6 pt-7 pb-7 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-5">
            {!successMessage ? (
              <>
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-[11px] font-semibold">
                    <KeyRound className="size-3.5 text-emerald-600" />
                    <span>Verifikasi Identitas Akun</span>
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 mt-2 leading-tight">
                    Kirim Tautan Atur Ulang Sandi
                  </h2>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Masukkan Email, NIP, NUPTK, PegID, atau NIK yang terdaftar. Kami akan
                    mengirimkan tautan aman (berlaku 30 menit) ke email akun Anda.
                  </p>
                </div>

                {errorMessage && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2.5">
                    <AlertCircle className="size-4 shrink-0 mt-0.5 text-rose-600" />
                    <span className="font-medium leading-relaxed">{errorMessage}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="resetIdentifier"
                      className="text-xs font-bold text-slate-700 flex items-center justify-between"
                    >
                      <span>Email / NUPTK / PegID / NIP</span>
                      <span className="text-[11px] font-normal text-slate-400">Wajib diisi</span>
                    </label>
                    <div className="relative flex items-center group">
                      <IdCard className="size-4.5 text-slate-400 group-focus-within:text-emerald-600 transition-colors absolute left-3.5 pointer-events-none" />
                      <input
                        id="resetIdentifier"
                        type="text"
                        autoComplete="username"
                        required
                        disabled={isLoading}
                        value={identifier}
                        onChange={(e) => {
                          setIdentifier(e.target.value);
                          if (errorMessage) setErrorMessage(null);
                        }}
                        placeholder="Contoh: fauzi@madrasah.sch.id atau NIP"
                        className="w-full h-12 pl-11 pr-4 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:outline-none focus:ring-4 focus:ring-emerald-600/10 transition-all disabled:opacity-60"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full h-12 rounded-xl bg-gradient-to-r from-[#065f46] to-[#047857] hover:from-[#064e3b] hover:to-[#065f46] active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-emerald-900/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isLoading ? (
                      <>
                        <RefreshCw className="size-4 animate-spin" />
                        <span>Memproses Permintaan...</span>
                      </>
                    ) : (
                      <>
                        <span>Kirim Tautan Reset Sandi</span>
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </button>
                </form>
              </>
            ) : (
              /* Confirmation State */
              <div className="flex flex-col gap-4">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-start gap-3">
                  <div className="size-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <CheckCircle2 className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-emerald-950">
                      Permintaan Reset Diproses
                    </h3>
                    <p className="text-xs text-emerald-800 mt-1 leading-relaxed">
                      {successMessage}
                    </p>
                    {maskedEmail && (
                      <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-mono font-bold text-emerald-900">
                        <Mail className="size-3.5 text-emerald-600" />
                        <span>{maskedEmail}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Local Development Mode Direct Reset Preview */}
                {devResetUrl && (
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200/90 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900">
                        Mode Lokal (Dev Preview)
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200/70 text-amber-900">
                        Berlaku 30 Menit
                      </span>
                    </div>
                    <p className="text-[11.5px] text-amber-900/90 leading-relaxed">
                      Karena <code className="font-mono font-bold">RESEND_API_KEY</code> belum
                      diisi di <code className="font-mono font-bold">.env</code>, klik tombol di
                      bawah untuk langsung menguji halaman atur ulang kata sandi:
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Link
                        href={devResetUrl}
                        className="flex-1 h-10 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-colors"
                      >
                        <ExternalLink className="size-3.5" />
                        <span>Buka Halaman Reset Sandi</span>
                      </Link>
                      <button
                        type="button"
                        onClick={handleCopyDevUrl}
                        className="h-10 px-3.5 rounded-xl bg-white hover:bg-amber-100/70 border border-amber-300 text-amber-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                        <span>{copied ? "Tersalin" : "Salin Link"}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={cooldown > 0}
                    onClick={() => {
                      setSuccessMessage(null);
                      setDevResetUrl(null);
                    }}
                    className="w-full h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                  >
                    {cooldown > 0
                      ? `Kirim ulang tersedia dalam ${cooldown} detik`
                      : "Coba Kirim Ulang / Ganti Akun"}
                  </button>

                  <Link
                    href={backHref}
                    className="w-full h-11 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ArrowLeft className="size-3.5" />
                    <span>{backLabel}</span>
                  </Link>
                </div>
              </div>
            )}

            {/* Security Notice */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start gap-3">
              <div className="size-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="size-4" />
              </div>
              <div className="text-[11px] text-slate-500 leading-relaxed">
                <strong className="text-slate-700 block mb-0.5">
                  Tidak memiliki akses ke email terdaftar?
                </strong>
                Hubungi Operator Madrasah / Tata Usaha sekolah Anda untuk reset kata sandi langsung
                melalui panel Admin Madrasah.
              </div>
            </div>
          </div>

          {/* Footer Credit */}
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
