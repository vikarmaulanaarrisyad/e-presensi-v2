"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  FileText,
  Calendar,
  MapPin,
  X,
  CalendarCheck2,
} from "lucide-react";
import { Badge } from "@/components/atoms/badge";
import { getTeacherMonthlyHistoryAction } from "@/server/actions/mobile-attendance.actions";
import { getOptimizedPhotoUrl } from "@/features/attendance/lib/photo-helper";

interface HistoryLogItem {
  id: string;
  date: string;
  status: string;
  checkInTime: string | null;
  checkInDistance: number | null;
  checkInPhotoUrl: string | null;
  checkOutTime: string | null;
  checkOutDistance: number | null;
  checkOutPhotoUrl: string | null;
  notes: string | null;
}

interface HistoryHolidayItem {
  id: string;
  name: string;
  date: string;
  endDate: string | null;
  isNational: boolean;
}

interface MobileHistoryViewProps {
  userId: string;
}

const MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export function MobileHistoryView({ userId }: MobileHistoryViewProps) {
  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [historyData, setHistoryData] = useState<{
    logs: HistoryLogItem[];
    holidays: HistoryHolidayItem[];
    stats: {
      present: number;
      late: number;
      permit: number;
      sick: number;
      absent: number;
      total: number;
    };
  } | null>(null);

  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);

  const fetchHistory = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await getTeacherMonthlyHistoryAction(userId, selectedMonth, selectedYear);
      if (res?.success) {
        setHistoryData({
          logs: (res.logs || []) as HistoryLogItem[],
          holidays: (res.holidays || []) as HistoryHolidayItem[],
          stats: res.stats || { present: 0, late: 0, permit: 0, sick: 0, absent: 0, total: 0 },
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, [userId, selectedMonth, selectedYear]);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      void fetchHistory();
    });
    return () => window.cancelAnimationFrame(id);
  }, [fetchHistory]);

  const handlePrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const formatLogDate = (isoDate: string) => {
    const d = new Date(isoDate);
    return d.toLocaleDateString("id-ID", {
      timeZone: "UTC",
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  const formatLogTime = (isoTime: string | null) => {
    if (!isoTime) return "--:--";
    return (
      new Date(isoTime).toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }) + " WIB"
    );
  };

  const getStatusMeta = (status: string) => {
    switch (status) {
      case "DUTY":
        return {
          label: "Dinas Luar",
          badgeClass: "bg-indigo-100 text-indigo-800 border-indigo-200",
          accentClass: "bg-indigo-500",
        };
      case "LATE":
        return {
          label: "Terlambat",
          badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
          accentClass: "bg-amber-500",
        };
      case "PRESENT":
        return {
          label: "Tepat Waktu",
          badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
          accentClass: "bg-emerald-500",
        };
      case "PERMIT":
        return {
          label: "Izin",
          badgeClass: "bg-sky-100 text-sky-800 border-sky-200",
          accentClass: "bg-sky-500",
        };
      case "SICK":
        return {
          label: "Sakit",
          badgeClass: "bg-purple-100 text-purple-800 border-purple-200",
          accentClass: "bg-purple-500",
        };
      default:
        return {
          label: "Alpa / Tanpa Ket.",
          badgeClass: "bg-rose-100 text-rose-800 border-rose-200",
          accentClass: "bg-rose-500",
        };
    }
  };

  return (
    <div className="flex flex-col gap-5 font-sans">
      {/* ── 1. EXECUTIVE MONTH NAVIGATION & SUMMARY HERO ── */}
      <section className="relative rounded-[26px] bg-gradient-to-br from-[#022c22] via-[#065f46] to-[#047857] text-white p-5 sm:p-6 shadow-[0_20px_50px_-18px_rgba(2,44,34,0.4)] overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.09] pointer-events-none"
          style={{
            backgroundImage: "radial-gradient(#fde68a 1px, transparent 1px)",
            backgroundSize: "22px 22px",
          }}
        />
        <div className="absolute -top-20 -right-20 size-52 rounded-full bg-emerald-300/20 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col gap-5">
          {/* Month Switcher Row */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Bulan Sebelumnya"
              className="size-10 rounded-xl bg-white/12 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white transition-all active:scale-95 cursor-pointer"
            >
              <ChevronLeft className="size-5" />
            </button>

            <div className="text-center">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-emerald-200 font-semibold">
                <CalendarCheck2 className="size-3.5 text-amber-300" />
                <span>Rekapitulasi Kehadiran</span>
              </div>
              <h3 className="text-lg sm:text-xl font-extrabold text-white tracking-tight mt-0.5">
                {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
              </h3>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Bulan Berikutnya"
              className="size-10 rounded-xl bg-white/12 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white transition-all active:scale-95 cursor-pointer"
            >
              <ChevronRight className="size-5" />
            </button>
          </div>

          {/* 5 Glass Stat Chips */}
          {historyData && (
            <div className="grid grid-cols-5 gap-2">
              {[
                { label: "Hadir", val: historyData.stats.present, tone: "text-emerald-200" },
                { label: "Telat", val: historyData.stats.late, tone: "text-amber-200" },
                { label: "Izin", val: historyData.stats.permit, tone: "text-sky-200" },
                { label: "Sakit", val: historyData.stats.sick, tone: "text-purple-200" },
                { label: "Alpa", val: historyData.stats.absent, tone: "text-rose-200" },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl bg-white/[0.09] border border-white/12 p-2.5 text-center backdrop-blur-xs"
                >
                  <span className={`text-[10px] font-bold block ${stat.tone}`}>{stat.label}</span>
                  <span className="text-base sm:text-lg font-extrabold font-mono text-white block mt-0.5">
                    {stat.val}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── 2. HOLIDAYS BANNER ── */}
      {historyData && historyData.holidays.length > 0 && (
        <div className="rounded-2xl bg-amber-50/90 border border-amber-200/90 p-3.5 flex flex-col gap-2 shadow-2xs">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
            <Calendar className="size-4 text-amber-700" />
            <span>Hari Libur Bulan Ini ({historyData.holidays.length})</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {historyData.holidays.map((h) => (
              <span
                key={h.id}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-xl bg-white border border-amber-200 text-amber-900"
              >
                {formatLogDate(h.date)} &bull; {h.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── 3. DAILY ATTENDANCE LIST ── */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
            Catatan Harian ({historyData?.logs.length ?? 0})
          </span>
          <button
            type="button"
            onClick={fetchHistory}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-emerald-50 hover:border-emerald-200 text-[11px] text-emerald-800 font-bold transition-colors cursor-pointer"
          >
            <RefreshCw className={`size-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>Perbarui</span>
          </button>
        </div>

        {isLoading ? (
          <div className="py-14 text-center text-slate-400 flex flex-col items-center gap-2.5">
            <RefreshCw className="size-6 animate-spin text-emerald-600" />
            <span className="text-xs font-medium">Memuat riwayat kehadiran...</span>
          </div>
        ) : !historyData || historyData.logs.length === 0 ? (
          <div className="rounded-[24px] bg-white border border-dashed border-slate-300 p-10 text-center flex flex-col items-center gap-2.5">
            <div className="size-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
              <FileText className="size-7" />
            </div>
            <p className="text-sm font-bold text-slate-800">Belum Ada Catatan Kehadiran</p>
            <p className="text-xs text-slate-500 max-w-xs">
              Data presensi untuk bulan {MONTH_NAMES[selectedMonth - 1]} {selectedYear} belum
              tersedia.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {historyData.logs.map((log) => {
              const meta = getStatusMeta(log.status);

              return (
                <div
                  key={log.id}
                  className="relative rounded-[22px] bg-white border border-slate-200/80 p-4 shadow-[0_10px_28px_-16px_rgba(2,44,34,0.1)] flex flex-col gap-3 hover:border-emerald-300 transition-all overflow-hidden"
                >
                  <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${meta.accentClass}`} />

                  <div className="pl-1.5 flex items-center justify-between gap-2">
                    <span className="text-[13px] font-extrabold text-slate-900">
                      {formatLogDate(log.date)}
                    </span>
                    <Badge className={`text-[10px] px-2.5 py-0.5 font-bold ${meta.badgeClass}`}>
                      {meta.label}
                    </Badge>
                  </div>

                  <div className="ml-1.5 grid grid-cols-2 gap-2.5 bg-slate-50 rounded-2xl p-3 text-xs border border-slate-200/70">
                    <div>
                      <span className="text-slate-400 block text-[10px] font-semibold uppercase tracking-wide">
                        Masuk
                      </span>
                      <span className="font-mono font-extrabold text-slate-900 text-[13px] block mt-0.5">
                        {formatLogTime(log.checkInTime)}
                      </span>
                      {log.checkInDistance != null && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-500 mt-0.5">
                          <MapPin className="size-2.5 text-emerald-600" />
                          {log.checkInDistance.toFixed(1)}m
                        </span>
                      )}
                    </div>

                    <div className="border-l border-slate-200/80 pl-2.5">
                      <span className="text-slate-400 block text-[10px] font-semibold uppercase tracking-wide">
                        Pulang
                      </span>
                      <span className="font-mono font-extrabold text-slate-900 text-[13px] block mt-0.5">
                        {formatLogTime(log.checkOutTime)}
                      </span>
                      {log.checkOutDistance != null && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-500 mt-0.5">
                          <MapPin className="size-2.5 text-slate-500" />
                          {log.checkOutDistance.toFixed(1)}m
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Notes & Photo Preview Pills */}
                  <div className="pl-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-100">
                    <span className="text-slate-500 italic truncate max-w-[180px]">
                      {log.notes || "Tanpa catatan"}
                    </span>

                    <div className="flex items-center gap-1.5 ml-auto">
                      {log.checkInPhotoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewPhoto({
                              url: log.checkInPhotoUrl!,
                              title: `Selfie Masuk - ${formatLogDate(log.date)}`,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/70 inline-flex items-center gap-1 font-bold transition-colors cursor-pointer"
                        >
                          <Camera className="size-3" />
                          <span>Masuk</span>
                        </button>
                      )}

                      {log.checkOutPhotoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewPhoto({
                              url: log.checkOutPhotoUrl!,
                              title: `Selfie Pulang - ${formatLogDate(log.date)}`,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 inline-flex items-center gap-1 font-bold transition-colors cursor-pointer"
                        >
                          <Camera className="size-3" />
                          <span>Pulang</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Photo Preview Modal */}
      {typeof document !== "undefined" &&
        previewPhoto &&
        createPortal(
          <div
            onClick={() => setPreviewPhoto(null)}
            className="fixed inset-0 z-[999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border border-white/15 rounded-3xl max-w-md w-full p-4 flex flex-col gap-3 shadow-2xl"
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
                src={getOptimizedPhotoUrl(previewPhoto.url)}
                alt="Bukti Selfie"
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-[75vh] object-contain rounded-2xl border border-white/10"
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
