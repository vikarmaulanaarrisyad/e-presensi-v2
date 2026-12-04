"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  ShieldCheck,
  Loader2,
  Camera,
  Check,
  Sparkles,
  AlertTriangle,
  X,
} from "lucide-react";
import {
  recordMobileAttendanceAction,
  getTeacherAttendanceForDateAction,
} from "@/server/actions/mobile-attendance.actions";
import { swalSuccess, swalError, swalLoading, swalClose } from "@/lib/swal";

interface ExistingDateLog {
  id?: string;
  status: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  notes: string | null;
}

interface MobileBackdatedViewProps {
  data: {
    teacher: {
      id: string;
      name: string;
      nip: string;
      email: string;
      phone: string;
      madrasahName: string;
      madrasahAddress: string;
    };
    settings: {
      latitude: number;
      longitude: number;
      radiusMeters: number;
      workStartTime: string;
      lateThreshold: string;
      workEndTime: string;
      requireSelfie: boolean;
      allowBackdatedAttendance?: boolean;
    };
  };
  onSuccess?: () => void;
}

function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getOffsetDateString(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return formatLocalDate(d);
}

function formatWibTime(isoString: string | null): string {
  if (!isoString) return "-";
  return (
    new Date(isoString).toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }) + " WIB"
  );
}

const STATUS_LABELS: Record<string, string> = {
  PRESENT: "Hadir",
  LATE: "Terlambat",
  PERMIT: "Izin",
  SICK: "Sakit",
  DUTY: "Dinas Luar",
  ABSENT: "Alpa",
};

export function MobileBackdatedView({ data, onSuccess }: MobileBackdatedViewProps) {
  const router = useRouter();
  const { teacher, settings } = data;

  const maxDateStr = useMemo(() => getOffsetDateString(1), []);
  const minDateStr = useMemo(() => getOffsetDateString(14), []);

  const [backdatedDate, setBackdatedDate] = useState<string>(() => getOffsetDateString(1));
  const [backdatedType, setBackdatedType] = useState<"FULL" | "CHECK_IN" | "CHECK_OUT">("FULL");
  const [backdatedInTime, setBackdatedInTime] = useState<string>(settings.workStartTime || "07:00");
  const [backdatedOutTime, setBackdatedOutTime] = useState<string>(settings.workEndTime || "14:30");
  const [backdatedNotes, setBackdatedNotes] = useState<string>("");
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);

  const [existingDateLog, setExistingDateLog] = useState<ExistingDateLog | null>(null);
  const [dateHolidayInfo, setDateHolidayInfo] = useState<string | null>(null);
  const [isCheckingDateStatus, setIsCheckingDateStatus] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Check existing attendance on target date whenever date changes
  useEffect(() => {
    let isCancelled = false;

    const frameId = window.requestAnimationFrame(() => {
      if (!backdatedDate || isCancelled) return;
      setIsCheckingDateStatus(true);

      getTeacherAttendanceForDateAction(backdatedDate, teacher.id)
        .then((res) => {
          if (!isCancelled && res?.success) {
            setExistingDateLog((res.log as ExistingDateLog) || null);
            setDateHolidayInfo(res.holiday?.name || null);
          }
        })
        .catch(() => {
          // ignore network hiccup
        })
        .finally(() => {
          if (!isCancelled) setIsCheckingDateStatus(false);
        });
    });

    return () => {
      isCancelled = true;
      window.cancelAnimationFrame(frameId);
    };
  }, [backdatedDate, teacher.id]);

  // Integrity lock flags matching backend rules for TEACHER role
  const isLockedByPermit =
    existingDateLog?.status === "PERMIT" ||
    existingDateLog?.status === "SICK" ||
    existingDateLog?.status === "DUTY";
  const hasExistingCheckIn = Boolean(existingDateLog?.checkInTime);
  const hasExistingCheckOut = Boolean(existingDateLog?.checkOutTime);
  const isAlreadyComplete = hasExistingCheckIn && hasExistingCheckOut;

  const isSelectedModeBlocked =
    isLockedByPermit ||
    isAlreadyComplete ||
    ((backdatedType === "FULL" || backdatedType === "CHECK_IN") && hasExistingCheckIn) ||
    (backdatedType === "CHECK_OUT" && (!hasExistingCheckIn || hasExistingCheckOut));

  // Handle Photo File Upload with client-side canvas compression
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      swalError("Ukuran Terlalu Besar", "Ukuran foto maksimal adalah 5MB.");
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 1200;
        let w = img.width;
        let h = img.height;
        if (w > MAX_DIM || h > MAX_DIM) {
          const ratio = Math.min(MAX_DIM / w, MAX_DIM / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setPhotoBase64(canvas.toDataURL("image/jpeg", 0.78));
        } else {
          setPhotoBase64(dataUrl);
        }
      };
      img.onerror = () => setPhotoBase64(dataUrl);
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  // Validate time range in FULL mode
  const isTimeRangeInvalid = useMemo(() => {
    if (backdatedType !== "FULL") return false;
    const [inH, inM] = backdatedInTime.split(":").map(Number);
    const [outH, outM] = backdatedOutTime.split(":").map(Number);
    if (isNaN(inH) || isNaN(inM) || isNaN(outH) || isNaN(outM)) return true;
    return outH * 60 + outM <= inH * 60 + inM;
  }, [backdatedType, backdatedInTime, backdatedOutTime]);

  // Calculate work duration
  const workDurationText = useMemo(() => {
    if (backdatedType !== "FULL") return null;
    const [inH, inM] = backdatedInTime.split(":").map(Number);
    const [outH, outM] = backdatedOutTime.split(":").map(Number);
    if (isNaN(inH) || isNaN(inM) || isNaN(outH) || isNaN(outM)) return null;
    const diffMins = outH * 60 + outM - (inH * 60 + inM);
    if (diffMins <= 0) return "Jam pulang harus lebih akhir";
    const h = Math.floor(diffMins / 60);
    const m = diffMins % 60;
    return `${h} jam ${m > 0 ? `${m} menit` : ""}`.trim();
  }, [backdatedType, backdatedInTime, backdatedOutTime]);

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!backdatedDate) {
      swalError("Pilih Tanggal", "Silakan pilih tanggal presensi terlebih dahulu.");
      return;
    }

    if (backdatedDate < minDateStr || backdatedDate > maxDateStr) {
      swalError(
        "Tanggal Di Luar Batas",
        "Presensi susulan hanya diperbolehkan antara kemarin hingga maksimal 14 hari yang lalu."
      );
      return;
    }

    if (isSelectedModeBlocked) {
      swalError(
        "Tidak Dapat Menimpa Data",
        "Tanggal atau jenis scan ini sudah memiliki catatan resmi dan tidak dapat ditimpa."
      );
      return;
    }

    if (isTimeRangeInvalid) {
      swalError(
        "Jam Tidak Valid",
        "Jam pulang harus lebih akhir daripada jam masuk."
      );
      return;
    }

    if (!backdatedNotes.trim()) {
      swalError("Isi Keterangan", "Mohon isi alasan atau keterangan presensi susulan.");
      return;
    }

    setIsSubmitting(true);
    swalLoading("Menyimpan Presensi Susulan...", "Sedang mencatat ke server...");

    try {
      const res = await recordMobileAttendanceAction({
        userId: teacher.id,
        type: backdatedType,
        dateStr: backdatedDate,
        customCheckInTime:
          backdatedType === "FULL" || backdatedType === "CHECK_IN" ? backdatedInTime : undefined,
        customCheckOutTime:
          backdatedType === "FULL" || backdatedType === "CHECK_OUT" ? backdatedOutTime : undefined,
        lat: settings.latitude,
        lng: settings.longitude,
        distance: 0,
        notes: backdatedNotes.trim(),
        photoBase64: photoBase64 || undefined,
      });

      swalClose();

      if (res?.error) {
        swalError("Gagal Mencatat", res.error);
        setIsSubmitting(false);
        return;
      }

      await swalSuccess(
        "Presensi Berhasil Dicatat!",
        res?.message || `Data presensi untuk tanggal ${backdatedDate} telah berhasil disimpan.`,
        2200
      );

      if (onSuccess) {
        onSuccess();
      } else {
        router.push("/guru");
        router.refresh();
      }
    } catch {
      swalClose();
      swalError("Kesalahan Server", "Gagal menghubungi database. Silakan coba lagi.");
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full flex flex-col bg-slate-50 text-slate-900 select-none"
      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
    >
      {/* ── TOP APP BAR ── */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-xl border-b border-slate-200/80 shadow-2xs">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.push("/guru")}
              className="size-9 rounded-xl bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 flex items-center justify-center transition-colors active:scale-95 cursor-pointer"
              title="Kembali ke Beranda"
            >
              <ArrowLeft className="size-5" />
            </button>
            <div>
              <h1 className="text-[15px] font-extrabold text-slate-900 leading-tight">
                Presensi Tanggal Terlewat
              </h1>
              <p className="text-[11px] text-slate-500">
                Catat kehadiran susulan mandiri guru
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-bold">
            <Sparkles className="size-3 text-emerald-600" />
            <span>Susulan</span>
          </div>
        </div>
      </header>

      {/* ── MAIN CONTENT SCROLLABLE FORM ── */}
      <main className="flex-1 p-4 sm:p-6 pb-28 max-w-3xl mx-auto w-full flex flex-col gap-5">
        {/* Banner Info */}
        <div className="relative p-5 rounded-[24px] bg-gradient-to-br from-[#022c22] via-[#065f46] to-[#047857] text-white shadow-[0_16px_40px_-16px_rgba(2,44,34,0.4)] flex items-start gap-3.5 overflow-hidden">
          <div
            className="absolute inset-0 opacity-[0.09] pointer-events-none"
            style={{
              backgroundImage: "radial-gradient(#fde68a 1px, transparent 1px)",
              backgroundSize: "20px 20px",
            }}
          />
          <div className="relative z-10 size-11 rounded-2xl bg-white/15 border border-white/15 flex items-center justify-center shrink-0 mt-0.5">
            <CalendarDays className="size-5 text-white" />
          </div>
          <div className="relative z-10 flex-1 flex flex-col gap-1">
            <span className="text-sm font-extrabold">Atur Jam Scan Masuk &amp; Pulang</span>
            <p className="text-xs text-emerald-100/90 leading-relaxed">
              Isi presensi susulan untuk tanggal yang terlewat (maksimal 14 hari terakhir). Catatan
              yang sudah lengkap atau berstatus Izin/Sakit tidak dapat ditimpa.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* ── 1. PILIH TANGGAL ── */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col gap-3">
            <label className="text-[12px] font-bold text-slate-900 flex items-center justify-between">
              <span>1. Pilih Tanggal Presensi</span>
              <span className="text-[11px] text-emerald-700 font-semibold">
                Maks. 14 Hari Lalu
              </span>
            </label>

            {/* Quick Chips */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: "Kemarin", offset: 1 },
                { label: "2 Hari Lalu", offset: 2 },
                { label: "3 Hari Lalu", offset: 3 },
              ].map((chip) => {
                const ds = getOffsetDateString(chip.offset);
                const isSelected = backdatedDate === ds;

                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => setBackdatedDate(ds)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold transition-all border cursor-pointer ${
                      isSelected
                        ? "bg-emerald-700 text-white border-emerald-700 shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {/* Date Picker Input */}
            <div className="relative">
              <input
                type="date"
                min={minDateStr}
                max={maxDateStr}
                value={backdatedDate}
                onChange={(e) => setBackdatedDate(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white cursor-pointer"
              />
            </div>

            {/* Status Tanggal Terpilih */}
            <div className="rounded-xl border p-3 flex flex-col gap-2 bg-slate-50 border-slate-200">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                  Status Database Pada Tanggal Ini
                </span>
                {isCheckingDateStatus && (
                  <div className="flex items-center gap-1 text-[11px] text-emerald-700">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Memeriksa...</span>
                  </div>
                )}
              </div>

              {dateHolidayInfo && (
                <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200 flex items-center gap-1.5">
                  <span>Hari Libur: {dateHolidayInfo}</span>
                </div>
              )}

              {existingDateLog ? (
                <div className="flex flex-col gap-1.5 text-[12px]">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      Status: {STATUS_LABELS[existingDateLog.status] || existingDateLog.status}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                      {isAlreadyComplete ? "Lengkap" : "Sebagian"}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 flex items-center gap-3">
                    <span>
                      Masuk:{" "}
                      <strong className="text-slate-900">
                        {formatWibTime(existingDateLog.checkInTime)}
                      </strong>
                    </span>
                    <span>•</span>
                    <span>
                      Pulang:{" "}
                      <strong className="text-slate-900">
                        {formatWibTime(existingDateLog.checkOutTime)}
                      </strong>
                    </span>
                  </div>
                  {existingDateLog.notes && (
                    <span className="text-[10px] text-slate-500 italic">
                      Catatan sebelumnya: {existingDateLog.notes}
                    </span>
                  )}

                  {isLockedByPermit && (
                    <div className="mt-1 flex items-start gap-2 rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-2 text-[11px] text-rose-800">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Tanggal ini sudah tercatat sebagai{" "}
                        <strong>{STATUS_LABELS[existingDateLog.status]}</strong> dan tidak dapat
                        ditimpa.
                      </span>
                    </div>
                  )}

                  {!isLockedByPermit && isAlreadyComplete && (
                    <div className="mt-1 flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2 text-[11px] text-amber-800">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Jam masuk dan pulang pada tanggal ini sudah lengkap. Hubungi Operator
                        Madrasah jika perlu koreksi.
                      </span>
                    </div>
                  )}

                  {!isLockedByPermit && hasExistingCheckIn && !hasExistingCheckOut && (
                    <div className="mt-1 flex items-start gap-2 rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-2 text-[11px] text-sky-800">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Scan masuk sudah tercatat. Pilih mode <strong>Scan Keluar</strong> di bawah
                        untuk melengkapi jam pulang saja.
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-amber-800 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200">
                  Belum ada presensi tercatat. Anda dapat mengisi jam masuk dan jam pulang susulan.
                </div>
              )}
            </div>
          </div>

          {/* ── 2. JENIS SCAN PRESENSI ── */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col gap-3">
            <label className="text-[12px] font-bold text-slate-900">
              2. Pilih Jenis Scan Yang Ingin Disetel
            </label>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={isLockedByPermit || hasExistingCheckIn}
                onClick={() => setBackdatedType("FULL")}
                className={`py-3 px-2 rounded-xl text-[11px] font-bold transition-all border flex flex-col items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  backdatedType === "FULL"
                    ? "bg-emerald-700 text-white border-emerald-700 shadow-xs ring-2 ring-emerald-600/25"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span className="leading-tight">Masuk &amp; Pulang</span>
                <span className="text-[9px] opacity-80 font-normal">Setting Lengkap</span>
              </button>

              <button
                type="button"
                disabled={isLockedByPermit || hasExistingCheckIn}
                onClick={() => setBackdatedType("CHECK_IN")}
                className={`py-3 px-2 rounded-xl text-[11px] font-bold transition-all border flex flex-col items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  backdatedType === "CHECK_IN"
                    ? "bg-emerald-700 text-white border-emerald-700 shadow-xs ring-2 ring-emerald-600/25"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span className="leading-tight">Scan Masuk</span>
                <span className="text-[9px] opacity-80 font-normal">Jam Masuk Saja</span>
              </button>

              <button
                type="button"
                disabled={isLockedByPermit || !hasExistingCheckIn || hasExistingCheckOut}
                onClick={() => setBackdatedType("CHECK_OUT")}
                className={`py-3 px-2 rounded-xl text-[11px] font-bold transition-all border flex flex-col items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  backdatedType === "CHECK_OUT"
                    ? "bg-emerald-700 text-white border-emerald-700 shadow-xs ring-2 ring-emerald-600/25"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span className="leading-tight">Scan Keluar</span>
                <span className="text-[9px] opacity-80 font-normal">
                  {hasExistingCheckIn ? "Jam Pulang Saja" : "Perlu Scan Masuk"}
                </span>
              </button>
            </div>
          </div>

          {/* ── 3. SETTING JAM MASUK / KELUAR MANDIRI ── */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[12px] font-bold text-slate-900">
                3. Atur Jam Presensi Sendiri
              </label>
              {workDurationText && (
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${
                    isTimeRangeInvalid
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                  }`}
                >
                  {isTimeRangeInvalid ? workDurationText : `Durasi: ${workDurationText}`}
                </span>
              )}
            </div>

            {/* Setting Jam Masuk */}
            {(backdatedType === "FULL" || backdatedType === "CHECK_IN") && (
              <div className="flex flex-col gap-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="text-[12px] font-bold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-emerald-600" />
                    <span>Scan Masuk (Jam Masuk)</span>
                  </label>
                  <span className="text-[11px] text-slate-500">WIB</span>
                </div>

                <input
                  type="time"
                  required
                  value={backdatedInTime}
                  onChange={(e) => setBackdatedInTime(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-[16px] font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />

                {/* Preset Chips Jam Masuk */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] text-slate-500 font-semibold">Pilih Cepat:</span>
                  {[
                    { label: "06:30 (Awal)", val: "06:30" },
                    { label: "06:45", val: "06:45" },
                    { label: "07:00 (Jadwal)", val: "07:00" },
                    { label: "07:15 (Toleransi)", val: "07:15" },
                  ].map((p) => (
                    <button
                      key={p.val}
                      type="button"
                      onClick={() => setBackdatedInTime(p.val)}
                      className={`text-[10px] px-2 py-1 rounded-lg border font-semibold transition-colors cursor-pointer ${
                        backdatedInTime === p.val
                          ? "bg-emerald-700 text-white border-emerald-700"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Setting Jam Keluar / Pulang */}
            {(backdatedType === "FULL" || backdatedType === "CHECK_OUT") && (
              <div className="flex flex-col gap-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="text-[12px] font-bold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-teal-600" />
                    <span>Scan Keluar (Jam Pulang)</span>
                  </label>
                  <span className="text-[11px] text-slate-500">WIB</span>
                </div>

                <input
                  type="time"
                  required
                  value={backdatedOutTime}
                  onChange={(e) => setBackdatedOutTime(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-[16px] font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />

                {/* Preset Chips Jam Keluar */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] text-slate-500 font-semibold">Pilih Cepat:</span>
                  {[
                    { label: "14:00", val: "14:00" },
                    { label: "14:30 (Jadwal)", val: "14:30" },
                    { label: "15:00", val: "15:00" },
                    { label: "16:00 (Lembur)", val: "16:00" },
                  ].map((p) => (
                    <button
                      key={p.val}
                      type="button"
                      onClick={() => setBackdatedOutTime(p.val)}
                      className={`text-[10px] px-2 py-1 rounded-lg border font-semibold transition-colors cursor-pointer ${
                        backdatedOutTime === p.val
                          ? "bg-teal-700 text-white border-teal-700"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ── 4. ALASAN / KETERANGAN ── */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col gap-2.5">
            <label className="text-[12px] font-bold text-slate-900">
              4. Alasan / Keterangan Terlewat
            </label>

            <div className="flex flex-wrap gap-1.5">
              {[
                "Lupa absen saat kegiatan dinas",
                "Kendala jaringan / server madrasah",
                "Tugas dinas luar / rapat dinas",
                "Mendampingi kegiatan lomba siswa",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setBackdatedNotes(preset)}
                  className="text-[10px] px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition-colors cursor-pointer font-medium"
                >
                  {preset}
                </button>
              ))}
            </div>

            <textarea
              rows={2}
              required
              placeholder="Tuliskan keterangan detail alasan presensi susulan..."
              value={backdatedNotes}
              onChange={(e) => setBackdatedNotes(e.target.value)}
              className="mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 text-[12px] focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          {/* ── 5. LAMPIRAN FOTO BUKTI (OPSIONAL) ── */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col gap-2.5">
            <label className="text-[12px] font-bold text-slate-900 flex items-center justify-between">
              <span>5. Foto Bukti Kegiatan (Opsional)</span>
              <span className="text-[10px] text-slate-500 font-normal">Kamera / Galeri</span>
            </label>

            {photoBase64 ? (
              <div className="relative rounded-xl overflow-hidden border border-slate-200 max-h-48 flex items-center justify-center bg-slate-950">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoBase64}
                  alt="Bukti Presensi"
                  className="w-full h-auto object-contain max-h-48"
                />
                <button
                  type="button"
                  onClick={() => setPhotoBase64(null)}
                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black transition-colors cursor-pointer"
                  aria-label="Hapus Foto"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="border-2 border-dashed border-slate-200 hover:border-emerald-500 rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer bg-slate-50 hover:bg-emerald-50/40 transition-all">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
                <div className="w-9 h-9 rounded-full bg-white flex items-center justify-center text-emerald-600 shadow-xs border border-slate-200">
                  <Camera className="w-5 h-5" />
                </div>
                <span className="text-[12px] font-bold text-slate-900">
                  Ambil Foto / Unggah Bukti
                </span>
                <span className="text-[10px] text-slate-500">
                  Format JPG / PNG maksimal 5MB (otomatis dikompres)
                </span>
              </label>
            )}
          </div>

          {/* Policy Notice */}
          <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 flex items-center gap-2.5 text-[11px]">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="text-slate-700 leading-relaxed">
              Presensi susulan tercatat atas akun GTK <strong>{teacher.name}</strong> di{" "}
              <strong>{teacher.madrasahName}</strong>.
            </span>
          </div>

          {/* ── SUBMIT BUTTON ── */}
          <div className="pt-2 flex flex-col gap-2">
            <button
              type="submit"
              disabled={isSubmitting || isSelectedModeBlocked || isTimeRangeInvalid}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 text-white font-bold text-[14px] shadow-md transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Check className="w-5 h-5" />
              )}
              <span>Simpan Presensi Tanggal {backdatedDate}</span>
            </button>

            <button
              type="button"
              onClick={() => router.push("/guru")}
              className="w-full py-3 rounded-2xl border border-slate-200 bg-white text-slate-600 font-bold text-[13px] hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Batal &amp; Kembali ke Beranda
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
