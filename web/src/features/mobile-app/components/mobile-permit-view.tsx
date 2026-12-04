"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  FileText,
  Calendar,
  Send,
  CheckCircle2,
  Paperclip,
  Clock,
  XCircle,
  History,
  Trash2,
  Eye,
  Briefcase,
  Stethoscope,
  ClipboardList,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/atoms/button";
import { submitTeacherPermitAction } from "@/server/actions/mobile-attendance.actions";
import {
  getTeacherPermitHistoryAction,
  cancelTeacherPermitAction,
} from "@/server/actions/permit.actions";
import { getOptimizedPhotoUrl } from "@/features/attendance/lib/photo-helper";
import { swalSuccess, swalError, swalLoading, swalClose, swalConfirm } from "@/lib/swal";

interface PermitHistoryItem {
  id: string;
  type: "PERMIT" | "SICK" | "DUTY";
  status: "PENDING" | "APPROVED" | "REJECTED";
  startDate: string | Date;
  endDate: string | Date;
  totalDays: number;
  notes: string;
  attachmentUrl: string | null;
  rejectionReason: string | null;
  approvedAt: string | Date | null;
  approvedBy: { id: string; name: string } | null;
}

interface MobilePermitViewProps {
  userId: string;
  onSuccess: () => void;
}

const getLocalTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function MobilePermitView({ userId, onSuccess }: MobilePermitViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<"FORM" | "HISTORY">("FORM");
  const [status, setStatus] = useState<"PERMIT" | "SICK" | "DUTY">("PERMIT");
  const [startDate, setStartDate] = useState<string>(getLocalTodayStr);
  const [endDate, setEndDate] = useState<string>(getLocalTodayStr);
  const [notes, setNotes] = useState<string>("");
  const [attachmentBase64, setAttachmentBase64] = useState<string | null>(null);
  const [attachmentFileName, setAttachmentFileName] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [historyList, setHistoryList] = useState<PermitHistoryItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);
  const [previewAttachment, setPreviewAttachment] = useState<{
    url: string;
    title: string;
  } | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const loadHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const res = await getTeacherPermitHistoryAction();
      if (res?.success && res.data) {
        setHistoryList(res.data as unknown as PermitHistoryItem[]);
      }
    } catch {
      // ignore
    } finally {
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      void loadHistory();
    });
    return () => window.cancelAnimationFrame(id);
  }, [loadHistory]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      swalError("File Terlalu Besar", "Ukuran lampiran maksimal adalah 2MB.");
      return;
    }

    setAttachmentFileName(file.name);
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      if (file.type.startsWith("image/")) {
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
            setAttachmentBase64(canvas.toDataURL("image/jpeg", 0.78));
          } else {
            setAttachmentBase64(dataUrl);
          }
        };
        img.onerror = () => setAttachmentBase64(dataUrl);
        img.src = dataUrl;
      } else {
        setAttachmentBase64(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (endDate < startDate) {
      swalError("Tanggal Tidak Valid", "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.");
      return;
    }
    if (!notes.trim()) {
      swalError("Keterangan Wajib Diisi", "Silakan tuliskan alasan atau keterangan izin/sakit Anda.");
      return;
    }

    swalLoading("Mengirim Pengajuan...", "Sedang menyimpan permohonan izin ke pimpinan...");
    setIsSubmitting(true);
    try {
      const res = await submitTeacherPermitAction({
        userId,
        status,
        startDate,
        endDate,
        notes,
        attachmentBase64: attachmentBase64 || undefined,
      });

      swalClose();
      if (res?.error) {
        swalError("Gagal Mengajukan", res.error);
        return;
      }

      swalSuccess("Pengajuan Berhasil Dikirim!", res.message, 2500);
      setNotes("");
      setAttachmentBase64(null);
      setAttachmentFileName(null);
      await loadHistory();
      setActiveSubTab("HISTORY");
      onSuccess();
    } catch (err: unknown) {
      swalClose();
      swalError("Gagal Mengirim", err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelPermit = async (permitId: string) => {
    const confirmed = await swalConfirm(
      "Batalkan Pengajuan Izin?",
      "Pengajuan yang masih berstatus Menunggu akan dihapus permanen. Lanjutkan?",
      "Ya, Batalkan",
      "Tidak"
    );
    if (!confirmed) return;

    swalLoading("Membatalkan...", "Menghapus pengajuan izin...");
    try {
      const res = await cancelTeacherPermitAction(permitId);
      swalClose();
      if (res?.error) {
        swalError("Gagal Membatalkan", res.error);
        return;
      }
      swalSuccess("Dibatalkan", res.message || "Pengajuan izin berhasil dibatalkan.", 2000);
      await loadHistory();
      onSuccess();
    } catch (err: unknown) {
      swalClose();
      swalError("Gagal", err instanceof Error ? err.message : "Terjadi kesalahan.");
    }
  };

  const pendingCount = historyList.filter((h) => h.status === "PENDING").length;

  const permitFormBlock = (
    <form
      onSubmit={handleSubmit}
      className="rounded-[24px] bg-white border border-slate-200/80 p-5 shadow-[0_12px_32px_-16px_rgba(2,44,34,0.12)] flex flex-col gap-4"
    >
      <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
        <div>
          <h4 className="text-sm font-extrabold text-slate-900">Formulir Permohonan</h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Isi rincian izin, sakit, atau perjalanan dinas
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[10px] font-bold">
          Digital
        </span>
      </div>

      {/* Jenis Permohonan */}
      <div>
        <label className="text-xs font-bold text-slate-700 block mb-2">Jenis Permohonan</label>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setStatus("PERMIT")}
            className={`py-3 px-2 rounded-2xl text-xs font-bold border flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer ${
              status === "PERMIT"
                ? "bg-gradient-to-br from-[#065f46] to-[#047857] text-white border-emerald-700 shadow-md"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <ClipboardList className="size-4.5" />
            <span>Izin</span>
          </button>

          <button
            type="button"
            onClick={() => setStatus("SICK")}
            className={`py-3 px-2 rounded-2xl text-xs font-bold border flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer ${
              status === "SICK"
                ? "bg-gradient-to-br from-purple-600 to-purple-700 text-white border-purple-700 shadow-md"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <Stethoscope className="size-4.5" />
            <span>Sakit</span>
          </button>

          <button
            type="button"
            onClick={() => setStatus("DUTY")}
            className={`py-3 px-2 rounded-2xl text-xs font-bold border flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer ${
              status === "DUTY"
                ? "bg-gradient-to-br from-indigo-600 to-indigo-700 text-white border-indigo-700 shadow-md"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <Briefcase className="size-4.5" />
            <span>Dinas Luar</span>
          </button>
        </div>
        {status === "DUTY" && (
          <p className="mt-2.5 text-[11px] text-indigo-800 bg-indigo-50 p-3 rounded-xl border border-indigo-200/80 leading-relaxed">
            <strong>Catatan:</strong> Perjalanan dinas luar resmi diakui <strong>Hadir 100%</strong>{" "}
            setelah disetujui pimpinan. Lampirkan Surat Tugas (ST).
          </p>
        )}
      </div>

      {/* Date Range */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="text-[11px] font-bold text-slate-600 block mb-1">Mulai Tanggal</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              const nextStart = e.target.value;
              setStartDate(nextStart);
              if (nextStart > endDate) {
                setEndDate(nextStart);
              }
            }}
            className="w-full text-xs font-semibold px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-600 block mb-1">Sampai Tanggal</label>
          <input
            type="date"
            min={startDate}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full text-xs font-semibold px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Reason */}
      <div>
        <label className="text-xs font-bold text-slate-700 block mb-1.5">
          Keterangan / Alasan
        </label>
        <textarea
          rows={3}
          placeholder={
            status === "DUTY"
              ? "Contoh: Menghadiri Rapat Koordinasi KKM / Bimtek..."
              : status === "SICK"
              ? "Contoh: Mengalami demam dan disarankan istirahat oleh dokter..."
              : "Contoh: Ada urusan keluarga mendesak / acara penting..."
          }
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full text-xs p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
        />
      </div>

      {/* Attachment Dropzone */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/png,image/jpeg,image/webp,application/pdf"
        className="hidden"
      />
      <div
        onClick={() => fileInputRef.current?.click()}
        className={`rounded-2xl border-2 border-dashed p-4 text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
          attachmentFileName
            ? "border-emerald-500 bg-emerald-50/50"
            : "border-slate-200 bg-slate-50/70 hover:border-emerald-400 hover:bg-emerald-50/30"
        }`}
      >
        <div
          className={`size-9 rounded-xl flex items-center justify-center ${
            attachmentFileName ? "bg-emerald-100 text-emerald-700" : "bg-white text-slate-400 border border-slate-200"
          }`}
        >
          <Paperclip className="size-4.5" />
        </div>
        {attachmentFileName ? (
          <div className="flex flex-col items-center gap-0.5">
            <span className="text-xs font-bold text-emerald-800 truncate max-w-[240px]">
              {attachmentFileName}
            </span>
            <span className="text-[10.5px] text-emerald-600">
              Dokumen terlampir (Klik untuk ganti)
            </span>
          </div>
        ) : (
          <>
            <span className="text-xs font-bold text-slate-700">
              {status === "DUTY"
                ? "Lampirkan Surat Tugas (ST) / Undangan"
                : status === "SICK"
                ? "Lampirkan Surat Keterangan Dokter"
                : "Lampirkan Dokumen Pendukung (Opsional)"}
            </span>
            <span className="text-[10.5px] text-slate-400">JPG, PNG, atau PDF (Maks. 2MB)</span>
          </>
        )}
      </div>

      <Button
        type="submit"
        disabled={isSubmitting}
        className={`w-full text-white font-extrabold h-12 rounded-xl shadow-lg text-xs gap-2 cursor-pointer ${
          status === "DUTY"
            ? "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-900/20"
            : status === "SICK"
            ? "bg-purple-600 hover:bg-purple-700 shadow-purple-900/20"
            : "bg-gradient-to-r from-[#065f46] to-[#047857] hover:from-[#064e3b] hover:to-[#065f46] shadow-emerald-900/20"
        }`}
      >
        <Send className="size-4" />
        {status === "DUTY"
          ? "Kirim Pengajuan Dinas Luar"
          : status === "SICK"
          ? "Kirim Pengajuan Sakit"
          : "Kirim Pengajuan Izin"}
      </Button>
    </form>
  );

  const permitHistoryBlock = (
    <div className="flex flex-col gap-3">
      <div className="hidden lg:flex items-center justify-between px-1">
        <span className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
          Riwayat Pengajuan ({historyList.length})
        </span>
        <button
          type="button"
          onClick={() => void loadHistory()}
          className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
        >
          Muat Ulang
        </button>
      </div>

      {isLoadingHistory ? (
        <div className="py-12 text-center text-xs text-slate-400 bg-white rounded-[24px] border border-slate-200/80">
          <Clock className="size-6 animate-spin mx-auto mb-2 text-emerald-600" />
          Memuat riwayat pengajuan...
        </div>
      ) : historyList.length > 0 ? (
        historyList.map((item) => {
          const isSick = item.type === "SICK";
          const isDuty = item.type === "DUTY";
          const isPending = item.status === "PENDING";
          const isApproved = item.status === "APPROVED";
          const isRejected = item.status === "REJECTED";

          const startFmt = new Date(item.startDate).toLocaleDateString("id-ID", {
            timeZone: "UTC",
            day: "numeric",
            month: "short",
          });
          const endFmt = new Date(item.endDate).toLocaleDateString("id-ID", {
            timeZone: "UTC",
            day: "numeric",
            month: "short",
            year: "numeric",
          });
          const isSameDay =
            new Date(item.startDate).toISOString().slice(0, 10) ===
            new Date(item.endDate).toISOString().slice(0, 10);
          const dateRange = isSameDay ? endFmt : `${startFmt} - ${endFmt}`;

          return (
            <div
              key={item.id}
              className="rounded-[22px] bg-white border border-slate-200/80 p-4 shadow-2xs flex flex-col gap-3 hover:border-emerald-300/70 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[10.5px] font-extrabold px-2.5 py-1 rounded-full ${
                    isDuty
                      ? "bg-indigo-100 text-indigo-800"
                      : isSick
                      ? "bg-purple-100 text-purple-800"
                      : "bg-sky-100 text-sky-800"
                  }`}
                >
                  {isDuty ? "Dinas Luar" : isSick ? "Sakit" : "Izin"} &bull; {item.totalDays} Hari
                </span>

                {isPending && (
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                    <Clock className="size-3" /> Menunggu
                  </span>
                )}
                {isApproved && (
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
                    <CheckCircle2 className="size-3" /> Disetujui
                  </span>
                )}
                {isRejected && (
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-1 rounded-full bg-rose-100 text-rose-800">
                    <XCircle className="size-3" /> Ditolak
                  </span>
                )}
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900 mb-1">
                  <Calendar className="size-3.5 text-emerald-700" />
                  <span>{dateRange}</span>
                </div>
                <p className="text-xs text-slate-600 italic leading-relaxed">
                  &ldquo;{item.notes}&rdquo;
                </p>
              </div>

              {isRejected && item.rejectionReason && (
                <div className="bg-rose-50 p-2.5 rounded-xl border border-rose-200 text-[11px] text-rose-800">
                  <strong>Catatan Pimpinan:</strong> {item.rejectionReason}
                </div>
              )}

              {isApproved && item.approvedBy && (
                <div className="text-[10.5px] text-slate-500 flex items-center justify-between px-0.5">
                  <span>Disetujui oleh: {item.approvedBy.name}</span>
                  <span>
                    {item.approvedAt
                      ? new Date(item.approvedAt).toLocaleDateString("id-ID", {
                          timeZone: "Asia/Jakarta",
                          day: "numeric",
                          month: "short",
                        })
                      : ""}
                  </span>
                </div>
              )}

              {(item.attachmentUrl || isPending) && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  {item.attachmentUrl ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewAttachment({
                          url: item.attachmentUrl!,
                          title: `Lampiran ${isDuty ? "Dinas Luar" : isSick ? "Sakit" : "Izin"} (${dateRange})`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg border border-emerald-200/70 transition-colors cursor-pointer"
                    >
                      <Eye className="size-3.5" />
                      <span>Lihat Lampiran</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  {isPending && (
                    <button
                      type="button"
                      onClick={() => handleCancelPermit(item.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200 transition-colors cursor-pointer"
                    >
                      <Trash2 className="size-3" />
                      <span>Batalkan</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })
      ) : (
        <div className="p-10 text-center text-xs text-slate-400 rounded-[24px] bg-white border border-dashed border-slate-300 flex flex-col items-center gap-2">
          <Calendar className="size-8 text-slate-300" />
          <span className="font-bold text-slate-700 text-sm">Belum Ada Pengajuan</span>
          <span>Riwayat permohonan izin, sakit, atau dinas luar akan tampil di sini.</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-5 font-sans">
      {/* ── 1. EXECUTIVE HERO BANNER ── */}
      <section className="relative rounded-[26px] bg-gradient-to-br from-[#022c22] via-[#065f46] to-[#047857] p-5 sm:p-6 text-white shadow-[0_20px_50px_-18px_rgba(2,44,34,0.4)] overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.09] pointer-events-none"
          style={{
            backgroundImage: "radial-gradient(#fde68a 1px, transparent 1px)",
            backgroundSize: "22px 22px",
          }}
        />
        <div className="absolute -top-20 -right-20 size-52 rounded-full bg-emerald-300/20 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="size-12 rounded-2xl bg-white/15 border border-white/15 flex items-center justify-center shrink-0">
              <FileText className="size-6 text-emerald-100" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-200">
                <Sparkles className="size-3 text-amber-300" />
                <span>Layanan Ketidakhadiran Digital</span>
              </div>
              <h3 className="text-lg sm:text-xl font-extrabold text-white leading-tight">
                Pengajuan Izin, Sakit &amp; Dinas Luar
              </h3>
              <p className="text-xs text-emerald-100/85 leading-relaxed mt-1 max-w-xl">
                Ajukan permohonan resmi dengan lampiran pendukung dan pantau status persetujuan
                pimpinan secara real-time.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-3 py-1.5 rounded-full bg-white/15 border border-white/15 text-xs font-bold">
              {historyList.length} Total
            </span>
            {pendingCount > 0 && (
              <span className="px-3 py-1.5 rounded-full bg-amber-400/20 border border-amber-300/35 text-amber-200 text-xs font-bold">
                {pendingCount} Menunggu
              </span>
            )}
          </div>
        </div>
      </section>

      {/* ── 2. MOBILE SUBTAB SWITCHER (< lg) ── */}
      <div className="lg:hidden grid grid-cols-2 gap-1.5 bg-slate-200/75 p-1 rounded-2xl border border-slate-200">
        <button
          type="button"
          onClick={() => setActiveSubTab("FORM")}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSubTab === "FORM"
              ? "bg-white text-emerald-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <FileText className="size-3.5" />
          <span>Buat Pengajuan</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab("HISTORY");
            void loadHistory();
          }}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSubTab === "HISTORY"
              ? "bg-white text-emerald-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <History className="size-3.5" />
          <span>Riwayat ({historyList.length})</span>
        </button>
      </div>

      {/* ── 3. MOBILE SINGLE VIEW (< lg) ── */}
      <div className="lg:hidden">
        {activeSubTab === "FORM" ? permitFormBlock : permitHistoryBlock}
      </div>

      {/* ── 4. DESKTOP SIDE-BY-SIDE VIEW (lg+) ── */}
      <div className="hidden lg:grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6">{permitFormBlock}</div>
        <div className="lg:col-span-6">{permitHistoryBlock}</div>
      </div>

      {/* Attachment Preview Modal */}
      {typeof document !== "undefined" &&
        previewAttachment &&
        createPortal(
          <div
            onClick={() => setPreviewAttachment(null)}
            className="fixed inset-0 z-[999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border border-white/15 rounded-3xl max-w-md w-full p-4 flex flex-col gap-3 shadow-2xl"
            >
              <div className="flex items-center justify-between text-white">
                <h4 className="text-xs font-bold truncate pr-2">{previewAttachment.title}</h4>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  aria-label="Tutup"
                  className="size-7 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20 text-white cursor-pointer shrink-0"
                >
                  <X className="size-4" />
                </button>
              </div>
              {previewAttachment.url.startsWith("data:application/pdf") ? (
                <embed
                  src={previewAttachment.url}
                  type="application/pdf"
                  className="w-full h-96 rounded-xl bg-white"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={getOptimizedPhotoUrl(previewAttachment.url)}
                  alt="Lampiran Izin"
                  referrerPolicy="no-referrer"
                  className="w-full h-auto max-h-[75vh] object-contain rounded-2xl border border-white/10"
                />
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
