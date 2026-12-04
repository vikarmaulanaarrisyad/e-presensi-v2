"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  RefreshCw,
  Camera,
  CheckCircle2,
  Lock,
  Fingerprint,
  BarChart3,
  Megaphone,
  Headphones,
  ChevronRight,
  Navigation,
  ShieldCheck,
  Info,
  Clock,
  FileText,
  BadgeCheck,
  Loader2,
  CalendarDays,
  BookOpen,
  MapPin,
  Sparkles,
  CalendarClock,
  X,
} from "lucide-react";
import { MobileCameraModal } from "./mobile-camera-modal";
import { calculateDistanceMeters } from "@/lib/geo";
import { recordMobileAttendanceAction } from "@/server/actions/mobile-attendance.actions";
import { getOptimizedPhotoUrl } from "@/features/attendance/lib/photo-helper";
import { swalSuccess, swalError, swalLoading, swalClose, swalConfirm } from "@/lib/swal";
import type { MobileShellData } from "./mobile-app-shell";

interface MobileHomeViewProps {
  data: MobileShellData;
  onRefresh: () => void;
  onOpenPermitTab: () => void;
}

function getWibHour(): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 7);
  return isNaN(h) ? 7 : h;
}

function getGreeting(): string {
  const h = getWibHour();
  if (h < 10) return "Selamat Pagi";
  if (h < 15) return "Selamat Siang";
  if (h < 18) return "Selamat Sore";
  return "Selamat Malam";
}

export function MobileHomeView({ data, onRefresh, onOpenPermitTab }: MobileHomeViewProps) {
  const router = useRouter();
  const { teacher, settings, todayLog, holiday, isWeekend, monthlyStats } = data;

  const [timeStr, setTimeStr] = useState<string>("");
  const [dateStr, setDateStr] = useState<string>("");
  const [imgError, setImgError] = useState(false);

  // Real Geolocation State
  const [currentLat, setCurrentLat] = useState<number | null>(null);
  const [currentLng, setCurrentLng] = useState<number | null>(null);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [isGpsLoading, setIsGpsLoading] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Camera Modal State
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(false);
  const [cameraType, setCameraType] = useState<"CHECK_IN" | "CHECK_OUT">("CHECK_IN");

  // Photo preview modal
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);

  // Live WIB Clock
  useEffect(() => {
    const updateTime = () => {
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
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const requestRealGps = useCallback(() => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      setGpsError(
        "GPS tidak didukung pada browser ini. Gunakan perangkat dengan layanan lokasi aktif."
      );
      return;
    }
    setIsGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setIsGpsLoading(false);
        setCurrentLat(lat);
        setCurrentLng(lng);
        setGpsAccuracy(typeof pos.coords.accuracy === "number" ? Math.round(pos.coords.accuracy) : null);
        setDistanceMeters(
          calculateDistanceMeters(lat, lng, settings.latitude, settings.longitude)
        );
        setGpsError(null);
      },
      (err) => {
        setIsGpsLoading(false);
        setCurrentLat(null);
        setCurrentLng(null);
        setDistanceMeters(null);
        setGpsAccuracy(null);
        if (err.code === 1) {
          setGpsError(
            "Izin lokasi GPS ditolak. Aktifkan izin lokasi browser/HP lalu tekan tombol Perbarui GPS."
          );
        } else if (err.code === 3) {
          setGpsError(
            "Waktu tunggu sinyal GPS habis. Pastikan GPS aktif dan coba tekan Perbarui GPS."
          );
        } else {
          setGpsError(
            "Lokasi GPS belum dapat dideteksi. Pastikan layanan lokasi perangkat aktif."
          );
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }, [settings.latitude, settings.longitude]);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      requestRealGps();
    });
    return () => window.cancelAnimationFrame(id);
  }, [requestRealGps]);

  const hasValidGps = currentLat !== null && currentLng !== null && distanceMeters !== null;
  const isInsideRadius = hasValidGps && distanceMeters <= settings.radiusMeters + 15;
  const isOnApprovedLeave =
    todayLog?.status === "PERMIT" ||
    todayLog?.status === "SICK" ||
    todayLog?.status === "DUTY";
  const leaveLabel =
    todayLog?.status === "DUTY"
      ? "Dinas Luar"
      : todayLog?.status === "SICK"
      ? "Sakit"
      : "Izin Resmi";
  const hasCheckedIn = !!todayLog?.checkInTime;
  const hasCheckedOut = !!todayLog?.checkOutTime;

  const isOffDay = Boolean(holiday) || Boolean(isWeekend);
  const dayBadgeLabel = holiday ? "Hari Libur" : isWeekend ? "Akhir Pekan" : "Hari Kerja";
  const hasMonthlyLogs = (monthlyStats?.totalMonth ?? 0) > 0;
  const disciplineRate = monthlyStats?.disciplineRate ?? 0;

  const handleSubmitDirect = async (type: "CHECK_IN" | "CHECK_OUT") => {
    if (!hasValidGps || currentLat === null || currentLng === null || distanceMeters === null) {
      swalError(
        "Lokasi GPS Belum Terdeteksi",
        "Aktifkan GPS perangkat Anda lalu tekan tombol Perbarui GPS terlebih dahulu."
      );
      return;
    }
    swalLoading(
      type === "CHECK_IN" ? "Merekam Presensi Masuk..." : "Merekam Presensi Pulang...",
      "Memverifikasi koordinat GPS dan mencatat kehadiran Anda..."
    );
    try {
      const res = await recordMobileAttendanceAction({
        userId: teacher.id,
        type,
        lat: currentLat,
        lng: currentLng,
        distance: distanceMeters,
        notes: "Presensi mandiri langsung (Verifikasi GPS)",
      });
      swalClose();
      if (res?.error) {
        swalError("Gagal Presensi", res.error);
        return;
      }
      swalSuccess(
        type === "CHECK_IN" ? "Presensi Masuk Berhasil!" : "Presensi Pulang Berhasil!",
        res.message || "Data kehadiran Anda telah tercatat secara resmi.",
        2200
      );
      onRefresh();
    } catch (err: unknown) {
      swalClose();
      swalError(
        "Kesalahan Sistem",
        err instanceof Error ? err.message : "Gagal menghubungkan ke server."
      );
    }
  };

  const handleStartAttendance = async (type: "CHECK_IN" | "CHECK_OUT") => {
    if (isOnApprovedLeave) {
      swalError(
        `Status ${leaveLabel}`,
        `Hari ini Anda sudah tercatat berstatus ${leaveLabel} sehingga tidak perlu melakukan presensi masuk/pulang.`
      );
      return;
    }

    if (!hasValidGps || distanceMeters === null) {
      swalError(
        "GPS Belum Aktif",
        "Lokasi perangkat belum terdeteksi. Silakan izinkan akses lokasi GPS lalu tekan 'Perbarui GPS'."
      );
      requestRealGps();
      return;
    }

    if (!isInsideRadius) {
      swalError(
        "Di Luar Radius Madrasah",
        `Jarak Anda saat ini ${distanceMeters.toFixed(1)}m. Presensi hanya diperbolehkan dalam radius ${settings.radiusMeters}m dari madrasah.`
      );
      return;
    }

    if (type === "CHECK_OUT" && settings.workEndTime) {
      const wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
      const nowMins = wibNow.getUTCHours() * 60 + wibNow.getUTCMinutes();
      const [endH, endM] = settings.workEndTime.split(":").map(Number);
      const endMins = endH * 60 + endM;

      if (!isNaN(endMins) && nowMins < endMins - 15) {
        const confirmed = await swalConfirm(
          "Presensi Pulang Lebih Awal?",
          `Jadwal jam pulang hari ini adalah ${settings.workEndTime} WIB. Anda akan tercatat pulang lebih awal. Lanjutkan presensi pulang sekarang?`,
          "Ya, Lanjutkan Pulang",
          "Batal"
        );
        if (!confirmed) return;
      }
    }

    if (!settings.requireSelfie) {
      setCameraType(type);
      await handleSubmitDirect(type);
      return;
    }

    setCameraType(type);
    setIsCameraOpen(true);
  };

  const handleSubmitAttendance = async (photoBase64: string, notes?: string): Promise<boolean> => {
    if (!hasValidGps || currentLat === null || currentLng === null || distanceMeters === null) {
      swalError(
        "Lokasi GPS Tidak Valid",
        "Koordinat GPS tidak tersedia. Muat ulang GPS dan coba kembali."
      );
      return false;
    }
    swalLoading(
      "Merekam Presensi...",
      "Memverifikasi koordinat GPS dan menyimpan foto ke server..."
    );
    try {
      const res = await recordMobileAttendanceAction({
        userId: teacher.id,
        type: cameraType,
        lat: currentLat,
        lng: currentLng,
        distance: distanceMeters,
        photoBase64,
        notes,
      });
      swalClose();
      if (res?.error) {
        swalError("Gagal Presensi", res.error);
        return false;
      }
      swalSuccess(
        cameraType === "CHECK_IN" ? "Presensi Masuk Berhasil!" : "Presensi Pulang Berhasil!",
        res.message || "Data kehadiran Anda telah tercatat secara resmi.",
        2200
      );
      onRefresh();
      return true;
    } catch (err: unknown) {
      swalClose();
      swalError(
        "Kesalahan Sistem",
        err instanceof Error ? err.message : "Gagal menghubungkan ke server."
      );
      return false;
    }
  };

  const formatWibShort = (iso: string) =>
    new Date(iso).toLocaleTimeString("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

  return (
    <div className="flex flex-col gap-5 font-sans">
      {/* ================================================================= */}
      {/* 1. EXECUTIVE HERO COMMAND BANNER                                  */}
      {/* ================================================================= */}
      <section className="relative rounded-[26px] bg-gradient-to-br from-[#022c22] via-[#065f46] to-[#047857] text-white p-5 sm:p-6 shadow-[0_20px_50px_-18px_rgba(2,44,34,0.45)] overflow-hidden">
        {/* Architectural Dot Pattern & Ambient Orbs */}
        <div
          className="absolute inset-0 opacity-[0.09] pointer-events-none"
          style={{
            backgroundImage: "radial-gradient(#fde68a 1px, transparent 1px)",
            backgroundSize: "22px 22px",
          }}
        />
        <div className="absolute -top-24 -right-24 size-64 rounded-full bg-emerald-300/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-16 size-64 rounded-full bg-amber-300/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col gap-5">
          {/* Top Row: Teacher Identity + Status Pills */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative shrink-0">
                {teacher.avatarUrl && !imgError ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={getOptimizedPhotoUrl(teacher.avatarUrl)}
                    alt="Foto Profil"
                    referrerPolicy="no-referrer"
                    className="size-14 rounded-2xl object-cover shadow-lg ring-2 ring-white/25"
                    onError={() => setImgError(true)}
                  />
                ) : (
                  <div className="size-14 rounded-2xl bg-gradient-to-br from-emerald-300 to-teal-400 text-emerald-950 flex items-center justify-center font-extrabold text-xl shadow-lg ring-2 ring-white/25">
                    {teacher.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="absolute -bottom-1 -right-1 size-5 rounded-full bg-emerald-400 ring-2 ring-[#022c22] flex items-center justify-center text-[#022c22]">
                  <BadgeCheck className="size-3.5 stroke-[2.6]" />
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200">
                  <Sparkles className="size-3 text-amber-300" />
                  <span>{getGreeting()}</span>
                </div>
                <h2 className="text-[17px] sm:text-xl font-extrabold text-white tracking-tight truncate leading-snug">
                  {teacher.name}
                </h2>
                <p className="text-xs text-emerald-100/80 truncate">
                  {teacher.positionName || "Guru Aktif"} &bull; {teacher.madrasahName}
                </p>
              </div>
            </div>

            {/* Live Attendance & Day Status Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border backdrop-blur-xs ${
                  isOnApprovedLeave
                    ? "bg-sky-400/20 border-sky-300/40 text-sky-50"
                    : hasCheckedOut
                    ? "bg-emerald-400/20 border-emerald-300/40 text-emerald-50"
                    : hasCheckedIn
                    ? "bg-teal-400/20 border-teal-300/40 text-teal-50"
                    : "bg-amber-400/20 border-amber-300/40 text-amber-100"
                }`}
              >
                <span
                  className={`size-2 rounded-full ${
                    isOnApprovedLeave
                      ? "bg-sky-300"
                      : hasCheckedOut
                      ? "bg-emerald-300"
                      : hasCheckedIn
                      ? "bg-teal-300 animate-pulse"
                      : "bg-amber-300 animate-pulse"
                  }`}
                />
                {isOnApprovedLeave
                  ? leaveLabel
                  : hasCheckedOut
                  ? "Presensi Lengkap"
                  : hasCheckedIn
                  ? "Sudah Absen Masuk"
                  : "Belum Presensi"}
              </span>

              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  isOffDay
                    ? "bg-amber-400/15 border-amber-300/30 text-amber-200"
                    : "bg-white/10 border-white/15 text-emerald-100"
                }`}
              >
                {dayBadgeLabel}
              </span>
            </div>
          </div>

          {/* Middle Row: Digital WIB Clock + Schedule Grid */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center pt-4 border-t border-white/12">
            <div className="md:col-span-7 flex flex-col">
              <span className="text-xs font-medium text-emerald-100/85">
                {dateStr || "Memuat tanggal..."}
              </span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-[36px] sm:text-[42px] font-extrabold tracking-tight leading-none font-mono tabular-nums text-white">
                  {timeStr || "00:00:00"}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/15 text-emerald-100 text-[11px] font-bold">
                  WIB
                </span>
              </div>
              <span className="text-[11px] font-mono text-emerald-200/75 mt-1.5">
                NIP. {teacher.nip || "-"}
              </span>
            </div>

            {/* 3 Mini Schedule Chips */}
            <div className="md:col-span-5 grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-white/[0.09] border border-white/12 p-2.5 backdrop-blur-xs">
                <span className="text-[10px] text-emerald-200/80 block font-medium">Masuk</span>
                <span className="text-sm font-extrabold font-mono text-white mt-0.5 block">
                  {settings.workStartTime}
                </span>
              </div>
              <div className="rounded-2xl bg-amber-400/15 border border-amber-300/25 p-2.5 backdrop-blur-xs">
                <span className="text-[10px] text-amber-200 block font-medium">Batas Telat</span>
                <span className="text-sm font-extrabold font-mono text-amber-200 mt-0.5 block">
                  {settings.lateThreshold}
                </span>
              </div>
              <div className="rounded-2xl bg-white/[0.09] border border-white/12 p-2.5 backdrop-blur-xs">
                <span className="text-[10px] text-emerald-200/80 block font-medium">Pulang</span>
                <span className="text-sm font-extrabold font-mono text-white mt-0.5 block">
                  {settings.workEndTime}
                </span>
              </div>
            </div>
          </div>

          {/* Bottom Integrated Geofence Radar Strip */}
          <div className="rounded-2xl bg-black/20 border border-white/12 px-3.5 py-2.5 backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`size-8 rounded-xl flex items-center justify-center shrink-0 ${
                  !hasValidGps
                    ? "bg-amber-400/20 text-amber-300"
                    : isInsideRadius
                    ? "bg-emerald-400/25 text-emerald-300"
                    : "bg-rose-400/25 text-rose-300"
                }`}
              >
                <MapPin className="size-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-white truncate">
                    {isGpsLoading
                      ? "Mencari Sinyal GPS..."
                      : !hasValidGps
                      ? "Lokasi GPS Belum Aktif"
                      : isInsideRadius
                      ? "Dalam Radius Sekolah"
                      : "Di Luar Radius Sekolah"}
                  </span>
                  {isInsideRadius && <BadgeCheck className="size-3.5 text-emerald-300 shrink-0" />}
                </div>
                <p className="text-[11px] text-emerald-100/75 truncate">
                  {hasValidGps && distanceMeters !== null
                    ? `${distanceMeters.toFixed(0)}m dari titik presensi (Batas ${settings.radiusMeters}m)${
                        gpsAccuracy !== null ? ` • Akurasi ±${gpsAccuracy}m` : ""
                      }`
                    : `Radius aktif ${settings.radiusMeters} meter`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={requestRealGps}
              disabled={isGpsLoading}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-emerald-950 hover:bg-emerald-50 text-[11px] font-bold shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-60"
            >
              {isGpsLoading ? (
                <Loader2 className="size-3.5 animate-spin text-emerald-700" />
              ) : (
                <Navigation className="size-3.5 text-emerald-700" />
              )}
              <span>{isGpsLoading ? "Mencari..." : "Perbarui GPS"}</span>
            </button>
          </div>
        </div>
      </section>

      {/* GPS Error Alert */}
      {gpsError && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200/90 text-amber-900 text-xs flex items-start gap-2.5 shadow-2xs">
          <Info className="size-4 text-amber-600 shrink-0 mt-0.5" />
          <span className="leading-relaxed font-medium">{gpsError}</span>
        </div>
      )}

      {/* Approved Permit / Sick / Duty Status Banner */}
      {isOnApprovedLeave && (
        <div className="rounded-2xl bg-sky-50 border border-sky-200/90 p-4 flex items-start gap-3 text-sky-950 shadow-2xs">
          <div className="size-10 rounded-xl bg-sky-100 border border-sky-200 flex items-center justify-center shrink-0 text-sky-700">
            <FileText className="size-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-[13px] font-extrabold leading-tight">
              Status Hari Ini: {leaveLabel}
            </h4>
            <p className="text-xs text-sky-800/90 mt-0.5 leading-relaxed">
              {todayLog?.notes ||
                `Anda tercatat ${leaveLabel} untuk hari ini. Tombol presensi masuk dan pulang dinonaktifkan otomatis agar data resmi tidak tertimpa.`}
            </p>
          </div>
        </div>
      )}

      {/* Holiday / Weekend Alert */}
      {(holiday || isWeekend) && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50/60 border border-amber-200/90 p-4 flex items-start gap-3 text-amber-950 shadow-2xs">
          <div className="size-10 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0 text-amber-700">
            <CalendarDays className="size-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-[13px] font-extrabold leading-tight">
              {holiday ? holiday.name : "Hari Libur Rutin (Akhir Pekan)"}
            </h4>
            <p className="text-xs text-amber-800/90 mt-0.5 leading-relaxed">
              {holiday?.description ||
                "Hari ini merupakan hari non-kerja/libur resmi madrasah. Presensi bersifat opsional."}
            </p>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 2. RESPONSIVE EXECUTIVE BENTO GRID (1-col Mobile / 12-col Desktop)*/}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* ── LEFT COLUMN (Primary Attendance & Quick Actions) ── */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Main Attendance Action Card */}
          <div className="bg-white rounded-[24px] p-5 border border-slate-200/80 shadow-[0_12px_32px_-16px_rgba(2,44,34,0.12)] flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-2xl bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
                  <Fingerprint className="size-5" />
                </div>
                <div>
                  <h3 className="text-[15px] font-extrabold text-slate-900 leading-tight">
                    Presensi Kehadiran Hari Ini
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {settings.requireSelfie
                      ? "Verifikasi Selfie Kamera Live & GPS"
                      : "Presensi Instan 1-Klik dengan GPS"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onRefresh}
                aria-label="Segarkan Status"
                className="size-9 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 flex items-center justify-center transition-colors cursor-pointer"
              >
                <RefreshCw className="size-4" />
              </button>
            </div>

            {/* Dual Tactile Check-In & Check-Out Cards */}
            <div className="grid grid-cols-2 gap-3.5">
              {/* CHECK IN */}
              <button
                id="btn-presensi-masuk"
                type="button"
                onClick={() => !hasCheckedIn && !isOnApprovedLeave && handleStartAttendance("CHECK_IN")}
                disabled={hasCheckedIn || isOnApprovedLeave}
                className={`relative group overflow-hidden flex flex-col items-center justify-center gap-2 p-4 sm:p-5 rounded-2xl transition-all duration-200 ${
                  isOnApprovedLeave
                    ? "bg-slate-100 text-slate-400 border border-slate-200/80 cursor-not-allowed"
                    : hasCheckedIn
                    ? "bg-emerald-50/80 text-emerald-950 border border-emerald-200 cursor-default"
                    : "bg-gradient-to-br from-[#065f46] to-[#047857] hover:from-[#064e3b] hover:to-[#065f46] text-white shadow-lg shadow-emerald-900/20 hover:shadow-emerald-900/30 active:scale-[0.98] cursor-pointer"
                }`}
              >
                <div
                  className={`size-12 rounded-2xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                    isOnApprovedLeave
                      ? "bg-slate-200/80 text-slate-400"
                      : hasCheckedIn
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-white/15 ring-1 ring-white/25 text-white"
                  }`}
                >
                  {isOnApprovedLeave ? (
                    <Lock className="size-5" />
                  ) : hasCheckedIn ? (
                    <CheckCircle2 className="size-6" />
                  ) : settings.requireSelfie ? (
                    <Camera className="size-6" />
                  ) : (
                    <Fingerprint className="size-6" />
                  )}
                </div>
                <div className="text-center">
                  <span className="text-sm font-extrabold block leading-tight">
                    {isOnApprovedLeave ? leaveLabel : hasCheckedIn ? "Sudah Masuk" : "Presensi Masuk"}
                  </span>
                  {isOnApprovedLeave ? (
                    <span className="text-[11px] text-slate-400 mt-1 block">
                      Presensi dikunci
                    </span>
                  ) : hasCheckedIn && todayLog?.checkInTime ? (
                    <span className="text-xs text-emerald-700 font-mono font-bold mt-1 block">
                      {formatWibShort(todayLog.checkInTime)} WIB
                    </span>
                  ) : (
                    <span className="text-[11px] text-emerald-100/90 mt-1 block">
                      {settings.requireSelfie ? "Buka Kamera Live" : "Klik Langsung"}
                    </span>
                  )}
                </div>
              </button>

              {/* CHECK OUT */}
              <button
                type="button"
                onClick={() =>
                  hasCheckedIn &&
                  !hasCheckedOut &&
                  !isOnApprovedLeave &&
                  handleStartAttendance("CHECK_OUT")
                }
                disabled={!hasCheckedIn || hasCheckedOut || isOnApprovedLeave}
                className={`relative group overflow-hidden flex flex-col items-center justify-center gap-2 p-4 sm:p-5 rounded-2xl transition-all duration-200 ${
                  hasCheckedOut
                    ? "bg-emerald-50/80 text-emerald-950 border border-emerald-200 cursor-default"
                    : hasCheckedIn
                    ? "bg-gradient-to-br from-slate-800 to-slate-950 hover:from-slate-900 hover:to-black text-white shadow-lg shadow-slate-900/20 active:scale-[0.98] cursor-pointer"
                    : "bg-slate-100 text-slate-400 border border-slate-200/80 cursor-not-allowed"
                }`}
              >
                <div
                  className={`size-12 rounded-2xl flex items-center justify-center transition-transform ${
                    hasCheckedOut
                      ? "bg-emerald-100 text-emerald-700"
                      : hasCheckedIn
                      ? "bg-white/15 ring-1 ring-white/20 text-white group-hover:scale-105"
                      : "bg-slate-200/80 text-slate-400"
                  }`}
                >
                  {hasCheckedOut ? (
                    <CheckCircle2 className="size-6" />
                  ) : hasCheckedIn ? (
                    settings.requireSelfie ? (
                      <Camera className="size-6" />
                    ) : (
                      <Fingerprint className="size-6" />
                    )
                  ) : (
                    <Lock className="size-5" />
                  )}
                </div>
                <div className="text-center">
                  <span className="text-sm font-extrabold block leading-tight">
                    {hasCheckedOut ? "Sudah Pulang" : "Presensi Pulang"}
                  </span>
                  {hasCheckedOut && todayLog?.checkOutTime ? (
                    <span className="text-xs text-emerald-700 font-mono font-bold mt-1 block">
                      {formatWibShort(todayLog.checkOutTime)} WIB
                    </span>
                  ) : (
                    <span className="text-[11px] opacity-85 mt-1 block">
                      {hasCheckedIn ? `Jadwal ${settings.workEndTime} WIB` : "Absen masuk dulu"}
                    </span>
                  )}
                </div>
              </button>
            </div>

            {/* Today's Photo Evidence Preview Pills */}
            {(todayLog?.checkInPhotoUrl || todayLog?.checkOutPhotoUrl) && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                {todayLog.checkInPhotoUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewPhoto({
                        url: getOptimizedPhotoUrl(todayLog.checkInPhotoUrl!),
                        title: "Bukti Foto Presensi Masuk Hari Ini",
                      })
                    }
                    className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-slate-50 hover:bg-emerald-50 border border-slate-200/80 text-slate-700 hover:text-emerald-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Camera className="size-3.5 text-emerald-600" />
                    <span>Foto Masuk</span>
                  </button>
                )}
                {todayLog.checkOutPhotoUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewPhoto({
                        url: getOptimizedPhotoUrl(todayLog.checkOutPhotoUrl!),
                        title: "Bukti Foto Presensi Pulang Hari Ini",
                      })
                    }
                    className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-slate-50 hover:bg-emerald-50 border border-slate-200/80 text-slate-700 hover:text-emerald-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Camera className="size-3.5 text-slate-600" />
                    <span>Foto Pulang</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Quick Action Bento Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => router.push("/guru/jurnal/tambah")}
              className="group bg-white hover:bg-emerald-50/50 rounded-2xl p-3.5 border border-slate-200/80 hover:border-emerald-300 shadow-2xs transition-all text-left flex flex-col gap-2.5 cursor-pointer active:scale-[0.98]"
            >
              <div className="size-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center group-hover:scale-105 transition-transform">
                <BookOpen className="size-5" />
              </div>
              <div>
                <span className="text-xs font-extrabold text-slate-900 block leading-tight">
                  Tulis Jurnal
                </span>
                <span className="text-[10.5px] text-slate-500 mt-0.5 block">Catat KBM harian</span>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenPermitTab}
              className="group bg-white hover:bg-sky-50/50 rounded-2xl p-3.5 border border-slate-200/80 hover:border-sky-300 shadow-2xs transition-all text-left flex flex-col gap-2.5 cursor-pointer active:scale-[0.98]"
            >
              <div className="size-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center group-hover:scale-105 transition-transform">
                <FileText className="size-5" />
              </div>
              <div>
                <span className="text-xs font-extrabold text-slate-900 block leading-tight">
                  Ajukan Izin
                </span>
                <span className="text-[10.5px] text-slate-500 mt-0.5 block">Izin, sakit &amp; dinas</span>
              </div>
            </button>

            {settings.allowBackdatedAttendance ? (
              <button
                type="button"
                onClick={() => router.push("/guru/presensi-tanggal")}
                className="group bg-white hover:bg-amber-50/60 rounded-2xl p-3.5 border border-slate-200/80 hover:border-amber-300 shadow-2xs transition-all text-left flex flex-col gap-2.5 cursor-pointer active:scale-[0.98]"
              >
                <div className="size-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <CalendarDays className="size-5" />
                </div>
                <div>
                  <span className="text-xs font-extrabold text-slate-900 block leading-tight">
                    Presensi Susulan
                  </span>
                  <span className="text-[10.5px] text-slate-500 mt-0.5 block">
                    Tanggal terlewat
                  </span>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  swalSuccess(
                    "Pusat Bantuan GTK",
                    `Jika mengalami kendala presensi, lupa kata sandi, atau titik GPS belum sesuai, silakan hubungi Operator Madrasah / Tata Usaha ${teacher.madrasahName}.`,
                    4500
                  )
                }
                className="group bg-white hover:bg-teal-50/60 rounded-2xl p-3.5 border border-slate-200/80 hover:border-teal-300 shadow-2xs transition-all text-left flex flex-col gap-2.5 cursor-pointer active:scale-[0.98]"
              >
                <div className="size-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Headphones className="size-5" />
                </div>
                <div>
                  <span className="text-xs font-extrabold text-slate-900 block leading-tight">
                    Bantuan GTK
                  </span>
                  <span className="text-[10.5px] text-slate-500 mt-0.5 block">Hubungi operator</span>
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                swalSuccess(
                  "Jadwal Kerja Hari Ini",
                  `Madrasah: ${teacher.madrasahName}\nJam Masuk: ${settings.workStartTime} WIB\nBatas Terlambat: ${settings.lateThreshold} WIB\nJam Pulang: ${settings.workEndTime} WIB\nRadius Geofence: ${settings.radiusMeters} meter`,
                  5000
                )
              }
              className="group bg-white hover:bg-slate-100/80 rounded-2xl p-3.5 border border-slate-200/80 hover:border-slate-300 shadow-2xs transition-all text-left flex flex-col gap-2.5 cursor-pointer active:scale-[0.98]"
            >
              <div className="size-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center group-hover:scale-105 transition-transform">
                <CalendarClock className="size-5" />
              </div>
              <div>
                <span className="text-xs font-extrabold text-slate-900 block leading-tight">
                  Info Jadwal
                </span>
                <span className="text-[10.5px] text-slate-500 mt-0.5 block">
                  {settings.workStartTime}–{settings.workEndTime} WIB
                </span>
              </div>
            </button>
          </div>

          {/* Backdated Attendance Featured Strip (when enabled) */}
          {settings.allowBackdatedAttendance && (
            <div className="rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white border border-emerald-200/80 p-4 flex items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-center gap-3 min-w-0">
                <div className="size-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <CalendarDays className="size-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-[13px] font-extrabold text-slate-900 truncate">
                      Presensi Tanggal Terlewat
                    </h4>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      Aktif
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 truncate mt-0.5">
                    Lupa absen maksimal 14 hari terakhir? Isi susulan mandiri
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => router.push("/guru/presensi-tanggal")}
                className="shrink-0 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition-all active:scale-95 flex items-center gap-1 cursor-pointer"
              >
                <span>Isi</span>
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* ── RIGHT COLUMN (Monthly Discipline & Madrasah Policy) ── */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Monthly Performance Card */}
          <div className="bg-white rounded-[24px] p-5 border border-slate-200/80 shadow-[0_12px_32px_-16px_rgba(2,44,34,0.12)] flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="size-4.5 text-emerald-700" />
                <h3 className="text-sm font-extrabold text-slate-900">Kehadiran Bulan Ini</h3>
              </div>
              <span className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200/70 px-2.5 py-0.5 rounded-full font-bold">
                {new Date().toLocaleDateString("id-ID", {
                  timeZone: "Asia/Jakarta",
                  month: "long",
                  year: "numeric",
                })}
              </span>
            </div>

            {/* Discipline Ring + Progress */}
            <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative size-13 flex items-center justify-center shrink-0">
                    <svg className="size-13 -rotate-90" viewBox="0 0 36 36">
                      <path
                        className="text-slate-200"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3.5"
                      />
                      <path
                        className="text-emerald-600"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        fill="none"
                        stroke="currentColor"
                        strokeDasharray={`${disciplineRate}, 100`}
                        strokeLinecap="round"
                        strokeWidth="3.5"
                      />
                    </svg>
                    <span className="absolute text-[11px] font-extrabold font-mono text-slate-900">
                      {disciplineRate}%
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[13px] font-extrabold text-slate-900">
                        Disiplin Kehadiran
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        {!hasMonthlyLogs
                          ? "Belum Ada Data"
                          : disciplineRate >= 85
                          ? "Sangat Baik"
                          : disciplineRate >= 65
                          ? "Cukup Baik"
                          : "Perlu Ditingkatkan"}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 block mt-0.5">
                      Akumulasi: <strong>{monthlyStats?.totalWorkHours ?? "0.0"} Jam Kerja</strong>
                    </span>
                  </div>
                </div>
                <div className="size-9 rounded-xl bg-emerald-100/80 text-emerald-700 flex items-center justify-center shrink-0">
                  <ShieldCheck className="size-4.5" />
                </div>
              </div>
              <div className="w-full bg-slate-200/80 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-emerald-600 to-teal-500 h-2 rounded-full transition-all duration-700"
                  style={{ width: `${disciplineRate}%` }}
                />
              </div>
            </div>

            {/* 4 KPI Stat Tiles */}
            <div className="grid grid-cols-2 gap-2.5">
              {[
                {
                  label: "Tepat Waktu",
                  value: monthlyStats?.presentMonth ?? (hasCheckedIn ? 1 : 0),
                  color: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
                  icon: <CheckCircle2 className="size-4" />,
                },
                {
                  label: "Terlambat",
                  value: monthlyStats?.lateMonth ?? 0,
                  color: "bg-amber-50 text-amber-700 border-amber-200/70",
                  icon: <Clock className="size-4" />,
                },
                {
                  label: "Izin / Sakit",
                  value: (monthlyStats?.permitMonth ?? 0) + (monthlyStats?.sickMonth ?? 0),
                  color: "bg-sky-50 text-sky-700 border-sky-200/70",
                  icon: <FileText className="size-4" />,
                },
                {
                  label: "Tanpa Ket.",
                  value: monthlyStats?.absentMonth ?? 0,
                  color: "bg-rose-50 text-rose-700 border-rose-200/70",
                  icon: <Info className="size-4" />,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl bg-slate-50/80 border border-slate-200/70 p-3 flex items-center gap-2.5"
                >
                  <div
                    className={`size-9 rounded-xl border flex items-center justify-center shrink-0 ${stat.color}`}
                  >
                    {stat.icon}
                  </div>
                  <div className="min-w-0">
                    <span className="text-lg font-extrabold font-mono text-slate-900 leading-none block">
                      {stat.value}
                    </span>
                    <span className="text-[10.5px] font-medium text-slate-500 truncate block mt-1">
                      {stat.label}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Policy & Operator Help Card */}
          <div className="bg-white rounded-[24px] p-5 border border-slate-200/80 shadow-2xs flex flex-col gap-3.5 relative overflow-hidden">
            <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-gradient-to-b from-emerald-600 to-teal-500" />
            <div className="pl-2 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-emerald-700">
                  <Megaphone className="size-4" />
                  <span className="text-xs font-extrabold">Kebijakan Presensi Madrasah</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200/70">
                  Aktif
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Pastikan GPS aktif dalam radius{" "}
                <strong className="text-slate-900">{settings.radiusMeters} meter</strong> saat
                presensi masuk (sebelum{" "}
                <strong className="text-slate-900">{settings.lateThreshold} WIB</strong>) dan pulang
                (<strong className="text-slate-900">{settings.workEndTime} WIB</strong>).
              </p>

              <div className="pt-2.5 mt-1 border-t border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-slate-600 min-w-0">
                  <Headphones className="size-4 text-emerald-700 shrink-0" />
                  <span className="text-[11.5px] font-medium truncate">
                    Kendala presensi atau GPS?
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    swalSuccess(
                      "Pusat Bantuan GTK",
                      `Jika mengalami kendala presensi, lupa kata sandi, atau titik GPS belum sesuai, silakan hubungi Operator Madrasah / Tata Usaha ${teacher.madrasahName}.`,
                      4500
                    )
                  }
                  className="text-[11px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 px-3 py-1.5 rounded-xl shrink-0 transition-colors cursor-pointer"
                >
                  Hubungi Operator
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── CAMERA MODAL ── */}
      <MobileCameraModal
        isOpen={isCameraOpen}
        type={cameraType}
        teacherName={teacher.name}
        teacherNip={teacher.nip}
        madrasahName={teacher.madrasahName}
        currentLat={currentLat ?? settings.latitude}
        currentLng={currentLng ?? settings.longitude}
        distanceMeters={distanceMeters ?? 0}
        isInsideRadius={isInsideRadius}
        onClose={() => setIsCameraOpen(false)}
        onSubmit={handleSubmitAttendance}
      />

      {/* ── PHOTO PREVIEW MODAL ── */}
      {typeof document !== "undefined" &&
        previewPhoto &&
        createPortal(
          <div
            onClick={() => setPreviewPhoto(null)}
            className="fixed inset-0 z-[999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border border-white/15 rounded-3xl max-w-sm w-full p-4 flex flex-col gap-3 shadow-2xl"
            >
              <div className="flex items-center justify-between text-white">
                <h4 className="text-xs font-bold">{previewPhoto.title}</h4>
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(null)}
                  aria-label="Tutup"
                  className="size-7 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewPhoto.url}
                alt="Bukti Selfie"
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-[70vh] object-contain rounded-2xl border border-white/10"
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
