"use client";

import React, { useState } from "react";
import {
  Home,
  BookOpen,
  CalendarCheck2,
  FileCheck2,
  UserCircle2,
  Bell,
  Building2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { MobileHomeView } from "./mobile-home-view";
import { MobileHistoryView } from "./mobile-history-view";
import { MobilePermitView } from "./mobile-permit-view";
import { MobileProfileView } from "./mobile-profile-view";
import { MobileJournalView } from "./mobile-journal-view";
import { getOptimizedPhotoUrl } from "@/features/attendance/lib/photo-helper";

export type MobileTabId = "home" | "journal" | "history" | "permit" | "profile";

export interface MobileShellData {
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
    latitude: number;
    longitude: number;
    radiusMeters: number;
    workStartTime: string;
    lateThreshold: string;
    workEndTime: string;
    requireSelfie: boolean;
    allowBackdatedAttendance?: boolean;
  };
  todayLog?: {
    id: string;
    status: string;
    checkInTime: string | null;
    checkInDistance: number | null;
    checkInPhotoUrl: string | null;
    checkInLat?: number | null;
    checkInLng?: number | null;
    checkOutTime: string | null;
    checkOutDistance: number | null;
    checkOutPhotoUrl: string | null;
    notes?: string | null;
  } | null;
  holiday?: {
    name: string;
    isNational: boolean;
    description?: string | null;
  } | null;
  isWeekend?: boolean;
  monthlyStats?: {
    presentMonth: number;
    lateMonth: number;
    permitMonth: number;
    sickMonth: number;
    absentMonth: number;
    totalMonth: number;
    totalWorkHours: string;
    disciplineRate: number;
  };
}

interface MobileAppShellProps {
  data: MobileShellData;
  onRefresh: () => void;
  initialTab?: MobileTabId;
}

const navItems: {
  id: MobileTabId;
  label: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: "home",
    label: "Beranda",
    title: "Beranda Presensi",
    subtitle: "Pantau jadwal, GPS, dan catat kehadiran harian",
    icon: Home,
  },
  {
    id: "journal",
    label: "Jurnal",
    title: "Jurnal KBM Harian",
    subtitle: "Dokumentasi materi, kelas, dan aktivitas mengajar",
    icon: BookOpen,
  },
  {
    id: "history",
    label: "Riwayat",
    title: "Riwayat Kehadiran",
    subtitle: "Rekapitulasi absensi dan bukti foto bulanan",
    icon: CalendarCheck2,
  },
  {
    id: "permit",
    label: "Izin",
    title: "Izin & Dinas Luar",
    subtitle: "Ajukan permohonan resmi dan pantau status persetujuan",
    icon: FileCheck2,
  },
  {
    id: "profile",
    label: "Profil",
    title: "Profil & Keamanan",
    subtitle: "Informasi kepegawaian dan pengaturan kata sandi",
    icon: UserCircle2,
  },
];

const tabOrder: MobileTabId[] = ["home", "journal", "history", "permit", "profile"];

export function MobileAppShell({ data, onRefresh, initialTab }: MobileAppShellProps) {
  const [activeTab, setActiveTab] = useState<MobileTabId>(() => {
    if (initialTab && tabOrder.includes(initialTab)) return initialTab;
    return "home";
  });
  const [animationClass, setAnimationClass] = useState<string>("animate-tab-fade-up");
  const [logoError, setLogoError] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const currentNav = navItems.find((n) => n.id === activeTab) || navItems[0];

  const handleTabChange = (nextTab: MobileTabId) => {
    if (nextTab === activeTab) return;
    const currentIndex = tabOrder.indexOf(activeTab);
    const nextIndex = tabOrder.indexOf(nextTab);
    setAnimationClass(
      nextIndex > currentIndex ? "animate-tab-slide-right" : "animate-tab-slide-left"
    );
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const hasCheckedOut = Boolean(data.todayLog?.checkOutTime);
  const hasCheckedIn = Boolean(data.todayLog?.checkInTime);

  return (
    <div className="min-h-screen w-full flex bg-slate-100/90 text-slate-900 font-sans antialiased select-none">
      {/* ================================================================= */}
      {/* DESKTOP EXECUTIVE SIDEBAR (lg+)                                   */}
      {/* ================================================================= */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 lg:fixed lg:inset-y-0 lg:left-0 z-40 bg-gradient-to-b from-[#022c22] via-[#064e3b] to-[#022c22] text-white border-r border-emerald-950/60 shadow-2xl overflow-hidden">
        {/* Subtle Architectural Dot Pattern & Glow */}
        <div
          className="absolute inset-0 opacity-[0.07] pointer-events-none"
          style={{
            backgroundImage: "radial-gradient(#fde68a 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        />
        <div className="absolute -top-24 -right-24 size-56 rounded-full bg-emerald-400/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-20 size-56 rounded-full bg-amber-300/10 blur-3xl pointer-events-none" />

        {/* Brand Header */}
        <div className="relative z-10 px-6 pt-6 pb-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="size-11 rounded-2xl bg-white p-1.5 shadow-lg shadow-black/20 ring-2 ring-white/15 flex items-center justify-center shrink-0">
              {!logoError ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src="/icons/app-logo.png"
                  alt="Logo E-Presensi GTK"
                  className="size-full object-contain"
                  onError={() => setLogoError(true)}
                />
              ) : (
                <Building2 className="size-6 text-emerald-700" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-[15px] font-extrabold tracking-tight text-white leading-tight truncate">
                  E-Presensi GTK
                </h1>
                <span className="px-1.5 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/30 text-amber-200 text-[9px] font-bold uppercase tracking-wider">
                  Guru
                </span>
              </div>
              <p className="text-[11px] text-emerald-200/80 truncate mt-0.5">
                {data.teacher.madrasahName}
              </p>
            </div>
          </div>
        </div>

        {/* Teacher Mini Card */}
        <div className="relative z-10 px-4 pt-4">
          <button
            type="button"
            onClick={() => handleTabChange("profile")}
            className="w-full p-3 rounded-2xl bg-white/[0.08] hover:bg-white/[0.12] border border-white/10 backdrop-blur-xs flex items-center gap-3 transition-all text-left cursor-pointer"
          >
            {data.teacher.avatarUrl && !avatarError ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={getOptimizedPhotoUrl(data.teacher.avatarUrl)}
                alt={data.teacher.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarError(true)}
                className="size-10 rounded-xl object-cover ring-2 ring-emerald-300/40 shrink-0"
              />
            ) : (
              <div className="size-10 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 text-emerald-950 font-extrabold text-sm flex items-center justify-center shrink-0 shadow-sm">
                {data.teacher.name.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">{data.teacher.name}</p>
              <p className="text-[10.5px] text-emerald-200/80 font-mono truncate">
                {data.teacher.nip || "GTK Aktif"}
              </p>
              <div className="mt-1 inline-flex items-center gap-1.5 text-[10px] font-semibold">
                <span
                  className={`size-1.5 rounded-full ${
                    hasCheckedOut
                      ? "bg-emerald-400"
                      : hasCheckedIn
                      ? "bg-teal-300 animate-pulse"
                      : "bg-amber-300 animate-pulse"
                  }`}
                />
                <span className="text-emerald-100/90">
                  {hasCheckedOut
                    ? "Presensi Lengkap"
                    : hasCheckedIn
                    ? "Sudah Masuk"
                    : "Belum Absen"}
                </span>
              </div>
            </div>
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="relative z-10 flex-1 px-4 py-5 flex flex-col gap-1.5 overflow-y-auto">
          <span className="px-3 mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-300/60">
            Menu Utama
          </span>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabChange(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-left transition-all cursor-pointer ${
                  isActive
                    ? "bg-white text-emerald-950 font-bold shadow-lg shadow-black/20"
                    : "text-emerald-100/80 hover:bg-white/10 hover:text-white font-medium"
                }`}
              >
                <div
                  className={`size-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    isActive ? "bg-emerald-100 text-emerald-800" : "bg-white/5 text-emerald-200"
                  }`}
                >
                  <Icon className="size-4.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[13px] block leading-tight">{item.label}</span>
                  <span
                    className={`text-[10px] block truncate mt-0.5 ${
                      isActive ? "text-emerald-700/80 font-medium" : "text-emerald-200/55"
                    }`}
                  >
                    {item.id === "home" && "Presensi & GPS"}
                    {item.id === "journal" && "Catatan Mengajar"}
                    {item.id === "history" && "Rekap Bulanan"}
                    {item.id === "permit" && "Izin, Sakit & Dinas"}
                    {item.id === "profile" && "Akun & Sandi"}
                  </span>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="relative z-10 px-5 py-4 border-t border-white/10 flex flex-col gap-2">
          <div className="flex items-center justify-between text-[11px] text-emerald-200/80">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-amber-300" />
              Sesi Terenkripsi
            </span>
            <span className="font-mono text-emerald-300/70">v2.0</span>
          </div>
          <p className="text-[10px] text-emerald-200/55 leading-snug">
            Created by Developer{" "}
            <span className="text-emerald-100/85 font-semibold">
              Vikar Maulana Arrisyad, A.Md.T
            </span>
          </p>
        </div>
      </aside>

      {/* ================================================================= */}
      {/* MAIN CONTENT SHELL (Mobile Fullscreen + Desktop Offset Container) */}
      {/* ================================================================= */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-72">
        {/* ── MOBILE TOP BAR (< lg) ── */}
        <header className="lg:hidden sticky top-0 z-40 bg-gradient-to-r from-[#022c22] via-[#065f46] to-[#047857] text-white border-b border-white/10 shadow-md">
          <div className="h-15 px-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="size-9 rounded-xl bg-white p-1 shadow-sm ring-2 ring-white/15 flex items-center justify-center shrink-0">
                {!logoError ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    alt="Logo E-Presensi"
                    className="size-full object-contain"
                    src="/icons/app-logo.png"
                    onError={() => setLogoError(true)}
                  />
                ) : (
                  <Building2 className="size-5 text-emerald-700" />
                )}
              </div>
              <div key={activeTab} className="flex flex-col min-w-0 animate-title-fade">
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-emerald-200 font-bold uppercase tracking-[0.12em] leading-none">
                    E-Presensi GTK
                  </span>
                  <Sparkles className="size-2.5 text-amber-300" />
                </div>
                <h1 className="text-[14px] font-extrabold text-white leading-tight mt-0.5 truncate">
                  {currentNav.title}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onRefresh}
                aria-label="Segarkan Data"
                title="Segarkan Data"
                className="size-9 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-50 flex items-center justify-center transition-colors active:scale-95 cursor-pointer border border-white/10"
              >
                <RefreshCw className="size-4" />
              </button>

              <button
                type="button"
                onClick={() => handleTabChange("permit")}
                aria-label="Pengajuan Izin"
                title="Pengajuan & Status Izin"
                className="size-9 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-50 flex items-center justify-center transition-colors active:scale-95 cursor-pointer border border-white/10"
              >
                <Bell className="size-4" />
              </button>

              <button
                type="button"
                onClick={() => handleTabChange("profile")}
                className={`size-9 rounded-xl overflow-hidden flex items-center justify-center transition-all active:scale-95 cursor-pointer border ${
                  activeTab === "profile"
                    ? "ring-2 ring-amber-300 border-amber-300"
                    : "border-white/25 bg-white/15"
                }`}
                title="Profil Guru"
              >
                {data.teacher.avatarUrl && !avatarError ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={getOptimizedPhotoUrl(data.teacher.avatarUrl)}
                    alt={data.teacher.name}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                    className="size-full object-cover"
                  />
                ) : (
                  <span className="text-xs font-extrabold text-white">
                    {data.teacher.name.charAt(0).toUpperCase()}
                  </span>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* ── DESKTOP TOP BAR (lg+) ── */}
        <header className="hidden lg:flex sticky top-0 z-30 h-16 px-8 bg-white/85 backdrop-blur-xl border-b border-slate-200/80 items-center justify-between gap-4">
          <div key={activeTab} className="animate-title-fade min-w-0">
            <h2 className="text-[17px] font-extrabold text-slate-900 tracking-tight leading-tight">
              {currentNav.title}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">{currentNav.subtitle}</p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-xs font-semibold">
              <Building2 className="size-3.5 text-emerald-600" />
              <span className="max-w-[220px] truncate">{data.teacher.madrasahName}</span>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200/80 text-xs font-bold transition-colors cursor-pointer"
            >
              <RefreshCw className="size-3.5" />
              <span>Segarkan</span>
            </button>
          </div>
        </header>

        {/* ── PAGE CANVAS ── */}
        <main className="flex-1 w-full max-w-5xl mx-auto px-4 pt-4 pb-28 lg:px-8 lg:py-7">
          <div key={activeTab} className={animationClass}>
            {activeTab === "home" && (
              <MobileHomeView
                data={data}
                onRefresh={onRefresh}
                onOpenPermitTab={() => handleTabChange("permit")}
              />
            )}
            {activeTab === "journal" && <MobileJournalView userId={data.teacher.id} />}
            {activeTab === "history" && <MobileHistoryView userId={data.teacher.id} />}
            {activeTab === "permit" && (
              <MobilePermitView
                userId={data.teacher.id}
                onSuccess={() => {
                  onRefresh();
                }}
              />
            )}
            {activeTab === "profile" && (
              <MobileProfileView teacher={data.teacher} settings={data.settings} />
            )}
          </div>
        </main>

        {/* ── MOBILE FLOATING GLASS DOCK (< lg) ── */}
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-50 px-3 pb-3 pt-1 pointer-events-none">
          <nav
            aria-label="Navigasi Portal Guru"
            className="pointer-events-auto max-w-md mx-auto bg-white/92 backdrop-blur-xl border border-slate-200/90 rounded-[22px] shadow-[0_12px_36px_rgba(2,44,34,0.16)] px-1.5 py-1.5"
          >
            <div className="grid grid-cols-5 gap-0.5">
              {navItems.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleTabChange(tab.id)}
                    className={`flex flex-col items-center justify-center py-1.5 rounded-2xl transition-all duration-200 active:scale-95 cursor-pointer ${
                      isActive
                        ? "bg-gradient-to-b from-emerald-50 to-emerald-100/80 text-emerald-800 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <Icon
                      className={`size-[19px] transition-transform duration-200 ${
                        isActive ? "scale-105 stroke-[2.4]" : "stroke-[1.9]"
                      }`}
                    />
                    <span
                      className={`text-[10px] mt-1 leading-none ${
                        isActive ? "font-extrabold text-emerald-900" : "font-medium text-slate-500"
                      }`}
                    >
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </div>
    </div>
  );
}
