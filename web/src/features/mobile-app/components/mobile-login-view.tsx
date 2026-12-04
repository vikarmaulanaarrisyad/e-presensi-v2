"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  KeyRound,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  MapPin,
  Headphones,
  IdCard,
  Clock,
  Camera,
  BookOpen,
  AlertCircle,
  CheckCircle2,
  Building2,
  Sparkles,
} from "lucide-react";
import { loginWithCredentials } from "@/server/actions/auth.actions";
import { swalLoading, swalSuccess, swalError, swalClose } from "@/lib/swal";

const SAVED_IDENTIFIER_KEY = "epresensi_saved_guru_id";

export function MobileLoginView() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [rememberId, setRememberId] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  // Live WIB Clock
  const [timeStr, setTimeStr] = useState<string>("");
  const [dateStr, setDateStr] = useState<string>("");

  // Restore saved NIP / Email asynchronously after hydration to avoid SSR mismatch
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      try {
        const saved = localStorage.getItem(SAVED_IDENTIFIER_KEY);
        if (saved) {
          setIdentifier(saved);
        }
      } catch {
        // ignore storage restrictions
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  // Update live WIB clock
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setTimeStr(
        now.toLocaleTimeString("id-ID", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        })
      );
      setDateStr(
        now.toLocaleDateString("id-ID", {
          timeZone: "Asia/Jakarta",
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanId = identifier.trim();
    if (!cleanId) {
      const msg = "Silakan masukkan Email, NUPTK, PegID, atau NIP Anda.";
      setErrorMessage(msg);
      return;
    }
    if (!password) {
      const msg = "Silakan masukkan kata sandi akun Anda.";
      setErrorMessage(msg);
      return;
    }

    setIsLoading(true);
    swalLoading("Memverifikasi Akun...", "Memeriksa kredensial GTK pada server...");

    try {
      const res = await loginWithCredentials({
        email: cleanId,
        password,
      });

      if (res?.error) {
        swalClose();
        setErrorMessage(res.error);
        swalError("Gagal Masuk", res.error);
        setIsLoading(false);
        return;
      }

      // Persist or clear saved identifier
      try {
        if (rememberId) {
          localStorage.setItem(SAVED_IDENTIFIER_KEY, cleanId);
        } else {
          localStorage.removeItem(SAVED_IDENTIFIER_KEY);
        }
      } catch {
        // ignore storage errors
      }

      swalClose();
      await swalSuccess("Selamat Datang!", "Autentikasi berhasil. Membuka Portal Guru...", 1100);

      const targetRoute =
        res?.role === "SUPERADMIN"
          ? "/superadmin"
          : res?.role === "ADMIN_MADRASAH"
          ? "/admin"
          : "/guru";

      router.push(targetRoute);
      router.refresh();
    } catch {
      swalClose();
      const msg = "Gagal terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.";
      setErrorMessage(msg);
      swalError("Koneksi Gagal", msg);
      setIsLoading(false);
    }
  };

  const openHelpDesk = () => {
    swalSuccess(
      "Pusat Bantuan GTK",
      "Jika mengalami kendala masuk akun, data belum terdaftar, atau lupa kata sandi, silakan hubungi Operator Madrasah / Tata Usaha sekolah Anda.",
      4500
    );
  };

  return (
    <div className="min-h-screen w-full bg-slate-100 lg:bg-gradient-to-br lg:from-slate-100 lg:via-emerald-50/40 lg:to-slate-200/80 flex flex-col lg:items-center lg:justify-center lg:p-8 font-sans antialiased text-slate-900">
      {/* Main Unified Container: Fullscreen native feel on mobile, refined split-card on desktop */}
      <div className="w-full flex-1 lg:flex-none lg:max-w-5xl lg:rounded-[28px] lg:bg-white lg:shadow-[0_24px_70px_-15px_rgba(6,78,59,0.18)] lg:border lg:border-slate-200/80 lg:overflow-hidden flex flex-col lg:grid lg:grid-cols-12">
        {/* ============================================================== */}
        {/* HERO / BRAND PANEL (Top header on mobile, Left column desktop) */}
        {/* ============================================================== */}
        <div className="relative lg:col-span-5 bg-gradient-to-br from-[#022c22] via-[#065f46] to-[#047857] text-white px-6 pt-8 pb-16 lg:p-10 flex flex-col justify-between overflow-hidden shrink-0">
          {/* Subtle Architectural Grid & Ambient Glows */}
          <div
            className="absolute inset-0 opacity-[0.09] pointer-events-none"
            style={{
              backgroundImage: "radial-gradient(#fde68a 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
          />
          <div className="absolute -top-24 -right-24 size-72 rounded-full bg-emerald-400/20 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-28 -left-20 size-72 rounded-full bg-amber-300/15 blur-3xl pointer-events-none" />

          {/* Top Bar: Live WIB Time Pill + Status */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-[11px] font-medium text-emerald-50">
              <span className="size-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-mono font-semibold tracking-tight">
                {timeStr ? `${timeStr} WIB` : "Sinkronisasi WIB"}
              </span>
            </div>

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-300/30 text-amber-200 text-[10px] font-bold uppercase tracking-wider">
              <Sparkles className="size-3" />
              Portal GTK
            </span>
          </div>

          {/* Center Brand Identity */}
          <div className="relative z-10 mt-7 lg:my-auto flex flex-col gap-5">
            <div className="flex items-center gap-3.5">
              <div className="size-14 lg:size-16 rounded-2xl bg-white p-2 shadow-xl shadow-black/20 ring-4 ring-white/15 flex items-center justify-center shrink-0 overflow-hidden">
                {!imgError ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src="/icons/app-logo.png"
                    alt="Logo E-Presensi GTK"
                    className="size-full object-contain"
                    onError={() => setImgError(true)}
                  />
                ) : (
                  <Building2 className="size-8 text-emerald-700" />
                )}
              </div>

              <div className="flex flex-col">
                <span className="hidden text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-200/90">
                  Kementerian Agama
                </span>
                <h1 className="text-xl lg:text-2xl font-extrabold tracking-tight text-white leading-tight">
                  E-Presensi GTK
                </h1>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  Guru &amp; Tenaga Kependidikan
                </p>
              </div>
            </div>

            {/* Live Date (Mobile + Desktop) */}
            {dateStr && (
              <div className="inline-flex items-center gap-2 text-xs text-emerald-100/90 font-medium">
                <Clock className="size-3.5 text-amber-300 shrink-0" />
                <span>{dateStr}</span>
              </div>
            )}

            {/* Desktop Feature Highlights */}
            <div className="hidden lg:flex flex-col gap-3 pt-4 border-t border-white/15">
              <p className="text-xs text-emerald-100/80 leading-relaxed">
                Catat kehadiran harian, jurnal pembelajaran KBM, dan pengajuan izin resmi madrasah langsung dari perangkat Anda.
              </p>

              <div className="flex flex-col gap-2.5 mt-1">
                {[
                  {
                    icon: MapPin,
                    title: "Geofencing GPS Presisi",
                    desc: "Validasi radius lokasi madrasah secara real-time",
                  },
                  {
                    icon: Camera,
                    title: "Verifikasi Selfie Otomatis",
                    desc: "Dokumentasi kehadiran dengan watermark waktu & lokasi",
                  },
                  {
                    icon: BookOpen,
                    title: "Jurnal KBM & Izin Digital",
                    desc: "Terintegrasi langsung dengan laporan BAP & SPTJM",
                  },
                ].map((feat) => {
                  const Icon = feat.icon;
                  return (
                    <div
                      key={feat.title}
                      className="flex items-start gap-3 p-2.5 rounded-xl bg-white/[0.07] border border-white/10 backdrop-blur-xs"
                    >
                      <div className="size-8 rounded-lg bg-emerald-400/20 text-emerald-200 flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white leading-tight">
                          {feat.title}
                        </p>
                        <p className="text-[11px] text-emerald-100/75 leading-snug mt-0.5">
                          {feat.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Desktop Footer Security Badge */}
          <div className="relative z-10 hidden lg:flex items-center justify-between pt-6 border-t border-white/15 text-[11px] text-emerald-200/80">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-4 text-amber-300" />
              Sesi Terenkripsi &amp; Terlindungi
            </span>
            <span className="font-mono text-emerald-200/70">v2.0</span>
          </div>
        </div>

        {/* ============================================================== */}
        {/* LOGIN FORM PANEL (Overlapping sheet on mobile, Right desktop)  */}
        {/* ============================================================== */}
        <div className="relative z-20 flex-1 lg:col-span-7 -mt-9 lg:mt-0 bg-white rounded-t-[28px] lg:rounded-none px-5 pt-7 pb-8 sm:px-8 lg:p-11 flex flex-col justify-between shadow-[0_-12px_32px_rgba(2,44,34,0.12)] lg:shadow-none">
          <div className="w-full max-w-md mx-auto flex flex-col gap-6 my-auto">
            {/* Heading */}
            <div className="flex flex-col gap-1.5">
              <div className="inline-flex items-center gap-1.5 w-fit px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-[11px] font-semibold">
                <CheckCircle2 className="size-3.5 text-emerald-600" />
                <span>Masuk Akun Pendidik</span>
              </div>
              <h2 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-slate-900 mt-1">
                Assalamu&rsquo;alaikum, Bapak/Ibu Guru
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                Masuk menggunakan Email, NUPTK, PegID, atau NIP yang terdaftar di madrasah Anda.
              </p>
            </div>

            {/* Inline Error Alert */}
            {errorMessage && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-700 text-xs flex items-start gap-2.5 animate-in fade-in duration-150">
                <AlertCircle className="size-4 shrink-0 mt-0.5 text-rose-600" />
                <span className="font-medium leading-relaxed">{errorMessage}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {/* Identifier Input */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="guruIdentifier"
                  className="text-xs font-bold text-slate-700 flex items-center justify-between"
                >
                  <span>Email / NUPTK / PegID / NIP</span>
                  <span className="text-[11px] font-normal text-slate-400">Identitas GTK</span>
                </label>
                <div className="relative flex items-center group">
                  <IdCard className="size-4.5 text-slate-400 group-focus-within:text-emerald-600 transition-colors absolute left-3.5 pointer-events-none" />
                  <input
                    id="guruIdentifier"
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="Contoh: 198501012010011001 atau email"
                    disabled={isLoading}
                    required
                    className="w-full h-12 pl-11 pr-4 rounded-xl bg-slate-50 border border-slate-200/90 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:outline-none focus:ring-4 focus:ring-emerald-600/10 transition-all disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Password Input */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="guruPassword"
                    className="text-xs font-bold text-slate-700"
                  >
                    Kata Sandi
                  </label>
                  <Link
                    href="/forgot-password?from=guru"
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline transition-colors"
                  >
                    Lupa kata sandi?
                  </Link>
                </div>
                <div className="relative flex items-center group">
                  <KeyRound className="size-4.5 text-slate-400 group-focus-within:text-emerald-600 transition-colors absolute left-3.5 pointer-events-none" />
                  <input
                    id="guruPassword"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="Masukkan kata sandi akun Anda"
                    disabled={isLoading}
                    required
                    className="w-full h-12 pl-11 pr-12 rounded-xl bg-slate-50 border border-slate-200/90 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:outline-none focus:ring-4 focus:ring-emerald-600/10 transition-all disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    className="absolute right-3 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
                  </button>
                </div>
              </div>

              {/* Remember Identifier + Security Pill */}
              <div className="flex items-center justify-between pt-0.5">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberId}
                    onChange={(e) => setRememberId(e.target.checked)}
                    className="size-4 rounded border-slate-300 text-emerald-700 accent-emerald-700 cursor-pointer"
                  />
                  <span className="text-xs font-medium text-slate-600">
                    Ingat NIP / Email saya
                  </span>
                </label>

                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <ShieldCheck className="size-3.5" />
                  Aman &amp; Terenkripsi
                </span>
              </div>

              {/* Primary Submit Button */}
              <button
                id="btnLogin"
                type="submit"
                disabled={isLoading}
                className="w-full h-12 mt-2 rounded-xl bg-gradient-to-r from-[#065f46] to-[#047857] hover:from-[#064e3b] hover:to-[#065f46] active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-emerald-900/20 hover:shadow-emerald-900/30 transition-all flex items-center justify-center gap-2 group cursor-pointer disabled:opacity-65"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="size-4 animate-spin" />
                    <span>Memverifikasi Akun...</span>
                  </>
                ) : (
                  <>
                    <span>Masuk ke Portal Guru</span>
                    <ArrowRight className="size-4 group-hover:translate-x-0.5 transition-transform" />
                  </>
                )}
              </button>
            </form>

            {/* Compact Info Strip (Mobile & Desktop) */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start gap-3">
              <div className="size-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <MapPin className="size-4" />
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-bold text-slate-800">
                  Verifikasi GPS &amp; Kamera Aktif
                </span>
                <span className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                  Pastikan izin lokasi (GPS) dan kamera browser aktif saat melakukan presensi masuk dan pulang.
                </span>
              </div>
            </div>

            {/* Footer Links */}
            <div className="pt-3 border-t border-slate-100 flex flex-col gap-3 text-xs">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={openHelpDesk}
                  className="inline-flex items-center gap-1.5 text-slate-500 hover:text-emerald-700 font-medium transition-colors cursor-pointer"
                >
                  <Headphones className="size-3.5" />
                  <span>Butuh bantuan? Hubungi Operator</span>
                </button>

                <Link
                  href="/login"
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800 hover:underline transition-colors"
                >
                  <span>Portal Web Admin</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>

              <div className="pt-2 border-t border-slate-100/80 text-center text-[11px] text-slate-400">
                Created by Developer{" "}
                <span className="font-semibold text-slate-600">
                  Vikar Maulana Arrisyad, A.Md.T
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
