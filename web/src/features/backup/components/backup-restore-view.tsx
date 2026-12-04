"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Swal from "sweetalert2";
import {
  Database,
  Download,
  Upload,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  FileJson,
  Users,
  CalendarCheck,
  BookOpen,
  ClipboardCheck,
  Building2,
  Briefcase,
  CalendarDays,
  Fingerprint,
  X,
  Info,
} from "lucide-react";
import { Badge } from "@/components/atoms/badge";
import { Button } from "@/components/atoms/button";
import { cn } from "@/lib/utils";
import type {
  BackupCounts,
  BackupMeta,
  BackupScope,
  DatabaseSummary,
  RestoreMode,
  RestoreResult,
} from "@/server/services/backup.service";

interface BackupRestoreViewProps {
  initialSummary: DatabaseSummary;
  isSuperadminView: boolean;
}

interface ParsedFilePreview {
  file: File;
  meta: BackupMeta;
  checksumVerified: boolean | null; // null if WebCrypto unavailable (e.g. non-HTTPS local IP)
}

async function verifySha256InBrowser(data: unknown, expectedHex: string): Promise<boolean | null> {
  try {
    if (typeof window === "undefined" || !window.crypto?.subtle) {
      return null;
    }
    const encoded = new TextEncoder().encode(JSON.stringify(data));
    const hashBuf = await window.crypto.subtle.digest("SHA-256", encoded);
    const hashHex = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return hashHex === expectedHex;
  } catch {
    return null;
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export function BackupRestoreView({
  initialSummary,
  isSuperadminView,
}: BackupRestoreViewProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [summary, setSummary] = useState<DatabaseSummary>(initialSummary);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Export state
  const [exportScope, setExportScope] = useState<BackupScope>(
    isSuperadminView ? "FULL" : "MADRASAH"
  );
  const [exportMadrasahId, setExportMadrasahId] = useState<string>(
    initialSummary.madrasahId || initialSummary.madrasahOptions?.[0]?.id || ""
  );
  const [isExporting, setIsExporting] = useState(false);

  // Restore state
  const [isDragging, setIsDragging] = useState(false);
  const [preview, setPreview] = useState<ParsedFilePreview | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>("MERGE");
  const [restoreTargetMadrasahId, setRestoreTargetMadrasahId] = useState<string>(
    initialSummary.madrasahId || initialSummary.madrasahOptions?.[0]?.id || ""
  );
  const [isRestoring, setIsRestoring] = useState(false);
  const [lastRestoreResult, setLastRestoreResult] = useState<RestoreResult | null>(null);

  const refreshSummary = async () => {
    setIsRefreshing(true);
    try {
      const qs = isSuperadminView
        ? "scope=FULL"
        : `scope=MADRASAH&madrasahId=${encodeURIComponent(summary.madrasahId || "")}`;
      const res = await fetch(`/api/backup/summary?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (json.success && json.data) {
        setSummary(json.data);
      }
    } catch {
      // ignore transient error
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDownloadBackup = async () => {
    setIsExporting(true);
    try {
      const params = new URLSearchParams();
      params.set("scope", isSuperadminView ? exportScope : "MADRASAH");
      const targetId = isSuperadminView ? exportMadrasahId : summary.madrasahId;
      if ((isSuperadminView ? exportScope : "MADRASAH") === "MADRASAH" && targetId) {
        params.set("madrasahId", targetId);
      }

      const res = await fetch(`/api/backup/export?${params.toString()}`, {
        method: "GET",
        cache: "no-store",
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(errJson?.error || "Gagal mengekspor database.");
      }

      const disposition = res.headers.get("Content-Disposition") || "";
      const filenameMatch = disposition.match(/filename="([^"]+)"/);
      const filename = filenameMatch?.[1] || `backup-epresensi-${Date.now()}.json`;

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      await Swal.fire({
        icon: "success",
        title: "Backup Berhasil Diunduh",
        html: `<p class="text-sm">File <strong>${filename}</strong> (${formatBytes(
          blob.size
        )}) telah tersimpan di perangkat Anda.</p><p class="text-xs text-slate-500 mt-2">Simpan file ini di tempat aman (Google Drive / flashdisk) karena berisi seluruh data termasuk hash akun.</p>`,
        confirmButtonColor: "#059669",
      });
    } catch (err) {
      await Swal.fire({
        icon: "error",
        title: "Backup Gagal",
        text: err instanceof Error ? err.message : "Terjadi kesalahan saat membuat backup.",
        confirmButtonColor: "#dc2626",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const processSelectedFile = async (file: File) => {
    setFileError(null);
    setPreview(null);
    setLastRestoreResult(null);

    if (!file.name.toLowerCase().endsWith(".json")) {
      setFileError("Hanya file backup berformat .json yang didukung.");
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setFileError("Ukuran file melebihi batas maksimal 50 MB.");
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      if (!parsed?.meta || !parsed?.data || parsed.meta.app !== "e-presensi-gtk") {
        setFileError("File ini bukan file backup resmi aplikasi E-Presensi GTK.");
        return;
      }

      if (parsed.meta.formatVersion !== 1) {
        setFileError(`Versi format backup (${parsed.meta.formatVersion}) tidak didukung.`);
        return;
      }

      if (!isSuperadminView && parsed.meta.scope === "FULL" && (parsed.data.madrasahs?.length || 0) > 1) {
        setFileError(
          "File backup ini adalah backup FULL multi-madrasah. Hanya Superadmin yang dapat me-restore file ini."
        );
        return;
      }

      const checksumOk = await verifySha256InBrowser(parsed.data, parsed.meta.checksum);
      if (checksumOk === false) {
        setFileError(
          "Verifikasi checksum SHA-256 gagal! File backup kemungkinan rusak atau telah diubah."
        );
        return;
      }

      setPreview({
        file,
        meta: parsed.meta as BackupMeta,
        checksumVerified: checksumOk,
      });
    } catch {
      setFileError("File JSON tidak dapat dibaca atau formatnya rusak.");
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  };

  const handleRestore = async () => {
    if (!preview) return;

    const isReplace = restoreMode === "REPLACE";
    const isFullScopeRestore = isSuperadminView && preview.meta.scope === "FULL";

    const confirmation = await Swal.fire({
      icon: isReplace ? "warning" : "question",
      title: isReplace ? "Konfirmasi Timpa Database?" : "Konfirmasi Restore (Gabung)?",
      html: isReplace
        ? `<div class="text-left text-sm space-y-2">
            <p class="text-rose-700 font-semibold">Mode TIMPA PENUH akan menghapus data lama ${
              isFullScopeRestore ? "di SELURUH database" : "pada madrasah ini"
            } lalu menggantinya dengan isi file backup.</p>
            <p class="text-slate-600">Akun yang sedang Anda gunakan tetap dipertahankan agar Anda tidak ter-logout.</p>
            <p class="text-xs text-slate-500">Ketik <strong>RESTORE</strong> di bawah untuk melanjutkan:</p>
          </div>`
        : `<div class="text-left text-sm space-y-2">
            <p>Mode <strong>GABUNG / PERBARUI</strong> akan menambahkan data baru dan memperbarui data yang cocok tanpa menghapus data lama lainnya.</p>
            <p class="text-xs text-slate-500">Disarankan mengunduh backup terlebih dahulu sebelum melakukan restore.</p>
          </div>`,
      ...(isReplace
        ? {
            input: "text",
            inputPlaceholder: "Ketik RESTORE",
            inputValidator: (value: string) => {
              if (value.trim().toUpperCase() !== "RESTORE") {
                return "Ketik kata RESTORE dengan benar untuk melanjutkan.";
              }
              return undefined;
            },
          }
        : {}),
      showCancelButton: true,
      confirmButtonText: isReplace ? "Ya, Timpa & Restore" : "Ya, Mulai Restore",
      cancelButtonText: "Batal",
      confirmButtonColor: isReplace ? "#dc2626" : "#059669",
    });

    if (!confirmation.isConfirmed) return;

    setIsRestoring(true);
    try {
      const formData = new FormData();
      formData.append("file", preview.file);
      formData.append("mode", restoreMode);
      formData.append("scope", isFullScopeRestore ? "FULL" : "MADRASAH");

      if (!isFullScopeRestore) {
        const targetId = isSuperadminView ? restoreTargetMadrasahId : summary.madrasahId;
        if (targetId) {
          formData.append("madrasahId", targetId);
        }
      }

      const res = await fetch("/api/backup/restore", {
        method: "POST",
        body: formData,
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal memulihkan database.");
      }

      const result = json.data as RestoreResult;
      setLastRestoreResult(result);
      setPreview(null);
      await refreshSummary();
      router.refresh();

      await Swal.fire({
        icon: "success",
        title: "Restore Database Berhasil!",
        html: `<div class="text-left text-sm space-y-1">
          <p>Data berhasil dipulihkan (Mode: <strong>${result.mode}</strong>):</p>
          <ul class="list-disc pl-5 text-xs text-slate-600 mt-2 space-y-0.5">
            <li>Madrasah: <strong>${result.restored.madrasahs}</strong></li>
            <li>User / GTK: <strong>${result.restored.users}</strong></li>
            <li>Log Presensi: <strong>${result.restored.attendanceLogs}</strong></li>
            <li>Jurnal KBM: <strong>${result.restored.teachingJournals}</strong></li>
            <li>Pengajuan Izin: <strong>${result.restored.permitRequests}</strong></li>
            <li>Jabatan: <strong>${result.restored.positions}</strong> &bull; Hari Libur: <strong>${result.restored.holidays}</strong></li>
          </ul>
        </div>`,
        confirmButtonColor: "#059669",
      });
    } catch (err) {
      await Swal.fire({
        icon: "error",
        title: "Restore Gagal",
        text: err instanceof Error ? err.message : "Terjadi kesalahan saat restore.",
        confirmButtonColor: "#dc2626",
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const statItems: Array<{
    label: string;
    value: number;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
  }> = [
    ...(isSuperadminView
      ? [
          {
            label: "Total Madrasah",
            value: summary.counts.madrasahs,
            icon: Building2,
            accent: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
          },
        ]
      : []),
    {
      label: "User & GTK",
      value: summary.counts.users,
      icon: Users,
      accent: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    },
    {
      label: "Log Presensi",
      value: summary.counts.attendanceLogs,
      icon: CalendarCheck,
      accent: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Jurnal KBM",
      value: summary.counts.teachingJournals,
      icon: BookOpen,
      accent: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    },
    {
      label: "Pengajuan Izin",
      value: summary.counts.permitRequests,
      icon: ClipboardCheck,
      accent: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    },
    {
      label: "Master Jabatan",
      value: summary.counts.positions,
      icon: Briefcase,
      accent: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
    },
    {
      label: "Hari Libur",
      value: summary.counts.holidays,
      icon: CalendarDays,
      accent: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    },
    {
      label: "Log Fingerprint",
      value: summary.counts.fingerprintSyncLogs,
      icon: Fingerprint,
      accent: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
    },
  ];

  const renderCountBadges = (counts: BackupCounts) => (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
      <div className="p-2.5 rounded-lg bg-muted/60 border border-border/60">
        <span className="text-muted-foreground block text-[11px]">Madrasah</span>
        <span className="font-bold text-foreground text-sm">{counts.madrasahs}</span>
      </div>
      <div className="p-2.5 rounded-lg bg-muted/60 border border-border/60">
        <span className="text-muted-foreground block text-[11px]">User / GTK</span>
        <span className="font-bold text-foreground text-sm">{counts.users}</span>
      </div>
      <div className="p-2.5 rounded-lg bg-muted/60 border border-border/60">
        <span className="text-muted-foreground block text-[11px]">Log Presensi</span>
        <span className="font-bold text-foreground text-sm">{counts.attendanceLogs}</span>
      </div>
      <div className="p-2.5 rounded-lg bg-muted/60 border border-border/60">
        <span className="text-muted-foreground block text-[11px]">Jurnal KBM</span>
        <span className="font-bold text-foreground text-sm">{counts.teachingJournals}</span>
      </div>
      <div className="p-2.5 rounded-lg bg-muted/60 border border-border/60">
        <span className="text-muted-foreground block text-[11px]">Pengajuan Izin</span>
        <span className="font-bold text-foreground text-sm">{counts.permitRequests}</span>
      </div>
      <div className="p-2.5 rounded-lg bg-muted/60 border border-border/60">
        <span className="text-muted-foreground block text-[11px]">Jabatan</span>
        <span className="font-bold text-foreground text-sm">{counts.positions}</span>
      </div>
      <div className="p-2.5 rounded-lg bg-muted/60 border border-border/60">
        <span className="text-muted-foreground block text-[11px]">Hari Libur</span>
        <span className="font-bold text-foreground text-sm">{counts.holidays}</span>
      </div>
      <div className="p-2.5 rounded-lg bg-muted/60 border border-border/60">
        <span className="text-muted-foreground block text-[11px]">Log Fingerprint</span>
        <span className="font-bold text-foreground text-sm">{counts.fingerprintSyncLogs}</span>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/80">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Backup & Restore Database
            </h1>
            <Badge variant={isSuperadminView ? "gold" : "default"}>
              {isSuperadminView ? "Full Database (Superadmin)" : summary.madrasahName || "Data Madrasah"}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {isSuperadminView
              ? "Cadangkan seluruh data sistem ke file JSON terverifikasi SHA-256 atau pulihkan kembali kapan saja lintas server."
              : "Cadangkan seluruh data guru, presensi, izin, jurnal KBM, dan pengaturan madrasah Anda ke file JSON aman."}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={refreshSummary}
          isLoading={isRefreshing}
          leftIcon={<RefreshCw className="size-3.5" />}
          className="cursor-pointer self-start sm:self-auto"
        >
          Muat Ulang Statistik
        </Button>
      </div>

      {/* Live Database Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
        {statItems.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="p-4 rounded-2xl bg-card border border-border/80 shadow-xs flex items-center justify-between gap-3"
            >
              <div className="flex flex-col min-w-0">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider truncate">
                  {item.label}
                </span>
                <span className="text-2xl font-extrabold text-foreground tracking-tight mt-0.5">
                  {item.value.toLocaleString("id-ID")}
                </span>
              </div>
              <div
                className={cn(
                  "size-10 rounded-xl flex items-center justify-center shrink-0",
                  item.accent
                )}
              >
                <Icon className="size-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* CARD 1: EXPORT / BACKUP */}
        <section className="rounded-2xl bg-card border border-border/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-border/70 bg-emerald-500/[0.04] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
                <Download className="size-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Unduh Backup Database
                </h2>
                <p className="text-xs text-muted-foreground">
                  Ekspor instan ke format JSON dengan verifikasi integritas SHA-256
                </p>
              </div>
            </div>
            <Badge variant="success" icon={<ShieldCheck />}>
              SHA-256
            </Badge>
          </div>

          <div className="p-5 space-y-5">
            {isSuperadminView && (
              <div className="space-y-3">
                <label className="text-xs font-semibold text-foreground block">
                  Cakupan Backup
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setExportScope("FULL")}
                    className={cn(
                      "p-3 rounded-xl border text-left transition-all cursor-pointer",
                      exportScope === "FULL"
                        ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-500/40"
                        : "border-border hover:bg-muted/50"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">Seluruh Database</span>
                      <Database className="size-4 text-emerald-600" />
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Semua madrasah, Superadmin, guru, absensi & pengaturan.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExportScope("MADRASAH")}
                    className={cn(
                      "p-3 rounded-xl border text-left transition-all cursor-pointer",
                      exportScope === "MADRASAH"
                        ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-500/40"
                        : "border-border hover:bg-muted/50"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">Per Madrasah</span>
                      <Building2 className="size-4 text-emerald-600" />
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Hanya 1 lembaga madrasah tertentu beserta datanya.
                    </p>
                  </button>
                </div>

                {exportScope === "MADRASAH" && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground block">
                      Pilih Madrasah
                    </label>
                    <select
                      value={exportMadrasahId}
                      onChange={(e) => setExportMadrasahId(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                    >
                      {(summary.madrasahOptions || []).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} (NSM: {m.nsm})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="p-4 rounded-xl bg-muted/50 border border-border/70 space-y-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <Info className="size-4 text-emerald-600 shrink-0" />
                <span>Data yang tercakup dalam file backup:</span>
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-6 list-disc">
                <li>Profil Madrasah & Pengaturan Geofence</li>
                <li>Jam Kerja, Jadwal Harian & Hari Libur</li>
                <li>Master Jabatan & Akun Guru/Admin</li>
                <li>Seluruh Riwayat Log Presensi</li>
                <li>Jurnal KBM & Pengajuan Izin/Cuti</li>
                <li>Riwayat Sinkronisasi Fingerprint</li>
              </ul>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="size-4 text-amber-600 shrink-0 mt-0.5" />
              <p>
                <strong>Keamanan File:</strong> File backup berisi hash kata sandi dan data
                kepegawaian GTK. Simpan hanya di penyimpanan pribadi/resmi madrasah dan jangan
                bagikan ke pihak tidak berwenang.
              </p>
            </div>

            <Button
              type="button"
              onClick={handleDownloadBackup}
              isLoading={isExporting}
              disabled={isSuperadminView && exportScope === "MADRASAH" && !exportMadrasahId}
              leftIcon={<Download className="size-4" />}
              size="lg"
              className="w-full cursor-pointer"
            >
              {isSuperadminView && exportScope === "FULL"
                ? "Unduh Backup Penuh (.json)"
                : "Unduh Backup Madrasah (.json)"}
            </Button>
          </div>
        </section>

        {/* CARD 2: RESTORE */}
        <section className="rounded-2xl bg-card border border-border/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-border/70 bg-blue-500/[0.04] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs shrink-0">
                <Upload className="size-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Pulihkan Database (Restore)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Unggah file backup `.json` untuk memulihkan atau memindahkan data
                </p>
              </div>
            </div>
            <Badge variant="secondary">Transaksi Atomik</Badge>
          </div>

          <div className="p-5 space-y-5">
            {/* Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                "rounded-2xl border-2 border-dashed p-6 text-center transition-all cursor-pointer",
                isDragging
                  ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/30"
                  : "border-border hover:border-blue-400 hover:bg-muted/40"
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileInputChange}
                className="hidden"
              />
              <div className="size-12 mx-auto rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3">
                <FileJson className="size-6" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                Klik untuk pilih file backup atau seret ke sini
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Format <code className="font-mono">.json</code> hasil ekspor E-Presensi GTK (Maks. 50 MB)
              </p>
            </div>

            {fileError && (
              <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                <span>{fileError}</span>
              </div>
            )}

            {/* Preview File Backup */}
            {preview && (
              <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FileJson className="size-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">
                        {preview.file.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatBytes(preview.file.size)} &bull; Dibuat{" "}
                        {formatDateTime(preview.meta.createdAt)}
                        {preview.meta.createdBy?.name
                          ? ` oleh ${preview.meta.createdBy.name}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    aria-label="Hapus file terpilih"
                    className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={preview.meta.scope === "FULL" ? "gold" : "default"}>
                    Scope: {preview.meta.scope}
                  </Badge>
                  {preview.meta.madrasahName && (
                    <Badge variant="outline">
                      {preview.meta.madrasahName}
                      {preview.meta.madrasahNsm ? ` (${preview.meta.madrasahNsm})` : ""}
                    </Badge>
                  )}
                  <Badge variant="success" icon={<CheckCircle2 />}>
                    {preview.checksumVerified === true
                      ? "Checksum SHA-256 Valid"
                      : "Checksum Diverifikasi Server"}
                  </Badge>
                </div>

                {renderCountBadges(preview.meta.counts)}

                {/* Superadmin restoring a MADRASAH backup: choose target madrasah */}
                {isSuperadminView && preview.meta.scope === "MADRASAH" && (
                  <div className="space-y-1.5 pt-1">
                    <label className="text-xs font-semibold text-foreground block">
                      Madrasah Tujuan Restore
                    </label>
                    <select
                      value={restoreTargetMadrasahId}
                      onChange={(e) => setRestoreTargetMadrasahId(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    >
                      {(summary.madrasahOptions || []).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} (NSM: {m.nsm})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Restore Mode Selector */}
                <div className="space-y-2 pt-1">
                  <label className="text-xs font-semibold text-foreground block">
                    Mode Pemulihan (Restore)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setRestoreMode("MERGE")}
                      className={cn(
                        "p-3 rounded-xl border text-left transition-all cursor-pointer",
                        restoreMode === "MERGE"
                          ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-500/40"
                          : "border-border hover:bg-muted/50"
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-foreground">
                          Gabung / Perbarui
                        </span>
                        <Badge variant="success" className="text-[10px] px-1.5 py-0">
                          Aman
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Menambah & memperbarui data tanpa menghapus data lain yang sudah ada.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRestoreMode("REPLACE")}
                      className={cn(
                        "p-3 rounded-xl border text-left transition-all cursor-pointer",
                        restoreMode === "REPLACE"
                          ? "border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 ring-1 ring-rose-500/40"
                          : "border-border hover:bg-muted/50"
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                          Timpa Penuh
                        </span>
                        <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                          Reset
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Menghapus data lama lalu menggantinya 100% sesuai file backup.
                      </p>
                    </button>
                  </div>
                </div>

                <Button
                  type="button"
                  variant={restoreMode === "REPLACE" ? "destructive" : "default"}
                  size="lg"
                  onClick={handleRestore}
                  isLoading={isRestoring}
                  leftIcon={<Upload className="size-4" />}
                  className="w-full cursor-pointer"
                >
                  {restoreMode === "REPLACE"
                    ? "Timpa & Pulihkan Database Sekarang"
                    : "Pulihkan & Gabungkan Data Sekarang"}
                </Button>
              </div>
            )}

            {/* Last Restore Summary */}
            {lastRestoreResult && (
              <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 space-y-3">
                <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-sm">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>
                    Restore Terakhir Berhasil ({lastRestoreResult.scope} &bull;{" "}
                    {lastRestoreResult.mode})
                  </span>
                </div>
                {renderCountBadges(lastRestoreResult.restored)}
                {lastRestoreResult.warnings.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                    <p className="font-semibold">Catatan ({lastRestoreResult.warnings.length}):</p>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {lastRestoreResult.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
