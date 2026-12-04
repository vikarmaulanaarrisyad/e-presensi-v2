"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  BookOpen,
  Plus,
  Calendar,
  Clock,
  Users,
  Trash2,
  Edit3,
  Loader2,
  X,
  ZoomIn,
  Sparkles,
} from "lucide-react";
import {
  getTeacherJournalsAction,
  deleteTeachingJournalAction,
} from "@/server/actions/teaching-journal.actions";
import { getOptimizedPhotoUrl } from "@/features/attendance/lib/photo-helper";
import { swalLoading, swalSuccess, swalError, swalClose, swalConfirm } from "@/lib/swal";

interface JournalItem {
  id: string;
  date: string;
  className: string;
  subjectName: string;
  sessionHours: string;
  topicTitle: string;
  activities: string;
  studentPresence?: string | null;
  notes?: string | null;
  photoUrl?: string | null;
  createdAt?: string;
}

interface MobileJournalViewProps {
  userId: string;
}

function getLocalDateStr(daysAgo = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDateBanner(dateStr: string): string {
  if (!dateStr) return "-";
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const PAGE_SIZE = 20;

export function MobileJournalView({ userId }: MobileJournalViewProps) {
  const router = useRouter();

  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateStr(0));
  const [journals, setJournals] = useState<JournalItem[]>([]);
  const [recentJournals, setRecentJournals] = useState<JournalItem[]>([]);
  const [historyPage, setHistoryPage] = useState<number>(1);
  const [totalHistory, setTotalHistory] = useState<number>(0);
  const [hasMoreHistory, setHasMoreHistory] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<"daily" | "history">("daily");
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  const loadJournals = useCallback(
    async (dateStr: string) => {
      setIsLoading(true);
      try {
        const res = await getTeacherJournalsAction(dateStr, userId, 1, PAGE_SIZE);
        if (res?.success) {
          setJournals((res.journals as JournalItem[]) || []);
          setRecentJournals((res.recentJournals as JournalItem[]) || []);
          const total = res.pagination?.total ?? (res.recentJournals?.length || 0);
          const totalPages = res.pagination?.totalPages ?? 1;
          setTotalHistory(total);
          setHistoryPage(1);
          setHasMoreHistory(1 < totalPages);
        }
      } catch {
        // ignore transient errors
      } finally {
        setIsLoading(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      void loadJournals(selectedDate);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [selectedDate, loadJournals]);

  const handleLoadMoreHistory = async () => {
    if (isLoadingMore || !hasMoreHistory) return;
    const nextPage = historyPage + 1;
    setIsLoadingMore(true);
    try {
      const res = await getTeacherJournalsAction(selectedDate, userId, nextPage, PAGE_SIZE);
      if (res?.success) {
        const nextItems = (res.recentJournals as JournalItem[]) || [];
        setRecentJournals((prev) => {
          const existingIds = new Set(prev.map((item) => item.id));
          return [...prev, ...nextItems.filter((item) => !existingIds.has(item.id))];
        });
        const totalPages = res.pagination?.totalPages ?? nextPage;
        setHistoryPage(nextPage);
        setHasMoreHistory(nextPage < totalPages);
      }
    } catch {
      swalError("Gagal Memuat", "Tidak dapat memuat halaman riwayat jurnal berikutnya.");
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleOpenAdd = () => {
    router.push(`/guru/jurnal/tambah?date=${selectedDate}`);
  };

  const handleOpenEdit = (journal: JournalItem) => {
    router.push(`/guru/jurnal/tambah?id=${journal.id}`);
  };

  const handleDelete = async (journalId: string, topic: string) => {
    const isConfirmed = await swalConfirm(
      "Hapus Jurnal Pembelajaran?",
      `Apakah Anda yakin ingin menghapus catatan KBM "${topic}"?`,
      "Ya, Hapus Jurnal",
      "Batal"
    );

    if (!isConfirmed) return;

    swalLoading("Menghapus...", "Sedang menghapus catatan KBM...");
    try {
      const res = await deleteTeachingJournalAction(journalId);
      swalClose();
      if (res?.error) {
        swalError("Gagal Menghapus", res.error);
        return;
      }
      swalSuccess("Terhapus!", "Catatan jurnal berhasil dihapus.", 1800);
      void loadJournals(selectedDate);
    } catch (err: unknown) {
      swalClose();
      swalError("Kesalahan", err instanceof Error ? err.message : "Gagal menghapus jurnal.");
    }
  };

  const displayedList = viewMode === "daily" ? journals : recentJournals;

  return (
    <div className="flex flex-col gap-5 font-sans">
      {/* ── 1. EXECUTIVE HERO BANNER ── */}
      <section className="relative rounded-[26px] bg-gradient-to-br from-[#022c22] via-[#065f46] to-[#047857] text-white p-5 sm:p-6 shadow-[0_20px_50px_-18px_rgba(2,44,34,0.4)] overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.09] pointer-events-none"
          style={{
            backgroundImage: "radial-gradient(#fde68a 1px, transparent 1px)",
            backgroundSize: "22px 22px",
          }}
        />
        <div className="absolute -top-20 -right-20 size-52 rounded-full bg-emerald-300/20 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="size-12 rounded-2xl bg-white/15 border border-white/15 flex items-center justify-center text-white backdrop-blur-xs shrink-0">
                <BookOpen className="size-6" />
              </div>
              <div>
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-200">
                  <Sparkles className="size-3 text-amber-300" />
                  <span>Aktivitas Mengajar</span>
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-white leading-tight">
                  Jurnal Pembelajaran KBM
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenAdd}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-emerald-50 text-emerald-950 font-extrabold text-xs shadow-lg shadow-black/15 flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <Plus className="size-4 text-emerald-700" />
              <span>Tulis Jurnal Baru</span>
            </button>
          </div>

          <div className="pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-emerald-100 font-medium">
              <Calendar className="size-4 text-amber-300" />
              <span>{formatDateBanner(selectedDate)}</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-white/15 border border-white/15 text-white font-bold text-[11px]">
                {journals.length} Sesi Tanggal Ini
              </span>
              <span className="px-3 py-1 rounded-full bg-amber-400/15 border border-amber-300/30 text-amber-200 font-bold text-[11px]">
                Total {totalHistory || recentJournals.length} Jurnal
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ── 2. FILTER TOOLBAR ── */}
      <div className="bg-white rounded-[22px] p-3.5 border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented Mode Switch */}
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => setViewMode("daily")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === "daily"
                  ? "bg-white text-emerald-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Per Tanggal
            </button>
            <button
              type="button"
              onClick={() => setViewMode("history")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === "history"
                  ? "bg-white text-emerald-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Semua Riwayat ({totalHistory || recentJournals.length})
            </button>
          </div>

          {/* Quick Local Date Chips */}
          {viewMode === "daily" && (
            <div className="flex items-center gap-1.5">
              {[
                { label: "Hari Ini", offset: 0 },
                { label: "Kemarin", offset: 1 },
                { label: "2 Hari Lalu", offset: 2 },
              ].map((chip) => {
                const ds = getLocalDateStr(chip.offset);
                const isSelected = selectedDate === ds;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => setSelectedDate(ds)}
                    className={`text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition-all border cursor-pointer ${
                      isSelected
                        ? "bg-emerald-700 text-white border-emerald-700 shadow-2xs"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Date Picker */}
        {viewMode === "daily" && (
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
          />
        )}
      </div>

      {/* ── 3. JOURNALS GRID ── */}
      {isLoading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-slate-500">
          <Loader2 className="size-7 animate-spin text-emerald-600" />
          <span className="text-xs font-medium">Memuat jurnal pembelajaran...</span>
        </div>
      ) : displayedList.length === 0 ? (
        <div className="bg-white rounded-[24px] p-10 shadow-2xs border border-dashed border-slate-300 flex flex-col items-center text-center gap-3">
          <div className="size-16 rounded-2xl bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center">
            <BookOpen className="size-8" />
          </div>
          <div>
            <h4 className="text-[15px] font-extrabold text-slate-900">Belum Ada Jurnal KBM</h4>
            <p className="text-xs text-slate-500 mt-1 max-w-xs leading-relaxed">
              {viewMode === "daily"
                ? `Belum ada catatan aktivitas mengajar pada tanggal ${selectedDate}.`
                : "Belum ada riwayat jurnal mengajar yang tersimpan."}
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="mt-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#065f46] to-[#047857] hover:from-[#064e3b] hover:to-[#065f46] text-white font-bold text-xs shadow-md flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
          >
            <Plus className="size-4" />
            <span>Tulis Jurnal Sekarang</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {displayedList.map((journal) => {
              const optimizedPhoto = journal.photoUrl
                ? journal.photoUrl.startsWith("data:")
                  ? journal.photoUrl
                  : getOptimizedPhotoUrl(journal.photoUrl)
                : null;

              return (
                <article
                  key={journal.id}
                  className="bg-white rounded-[22px] p-4 sm:p-5 shadow-[0_10px_28px_-16px_rgba(2,44,34,0.12)] border border-slate-200/80 flex flex-col gap-3 hover:border-emerald-300/80 transition-all relative overflow-hidden"
                >
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-700 via-emerald-500 to-teal-400" />

                  {/* Header Badges & Actions */}
                  <div className="flex items-start justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-extrabold text-[11px] border border-emerald-200/80">
                        {journal.className}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold text-[11px] border border-slate-200/80">
                        {journal.subjectName}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(journal)}
                        className="size-8 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 flex items-center justify-center transition-colors cursor-pointer"
                        title="Edit Jurnal"
                      >
                        <Edit3 className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(journal.id, journal.topicTitle)}
                        className="size-8 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center transition-colors cursor-pointer"
                        title="Hapus Jurnal"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Session Time & Date */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3.5 text-emerald-600" />
                      {journal.sessionHours}
                    </span>
                    {viewMode === "history" && (
                      <>
                        <span className="text-slate-300">&bull;</span>
                        <span className="font-mono text-slate-700">{journal.date}</span>
                      </>
                    )}
                  </div>

                  {/* Topic & Activities */}
                  <div className="flex-1">
                    <h4 className="text-[14.5px] font-extrabold text-slate-900 leading-snug">
                      {journal.topicTitle}
                    </h4>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed whitespace-pre-line">
                      {journal.activities}
                    </p>
                  </div>

                  {/* Student Presence & Notes */}
                  {(journal.studentPresence || journal.notes) && (
                    <div className="pt-2.5 border-t border-slate-100 flex flex-col gap-1.5 text-[11px]">
                      {journal.studentPresence && (
                        <div className="flex items-center gap-1.5 text-emerald-900 bg-emerald-50/80 border border-emerald-200/60 px-2.5 py-1.5 rounded-xl">
                          <Users className="size-3.5 shrink-0 text-emerald-700" />
                          <span>
                            Presensi Siswa: <strong>{journal.studentPresence}</strong>
                          </span>
                        </div>
                      )}

                      {journal.notes && (
                        <div className="text-amber-950 bg-amber-50/80 border border-amber-200/60 px-2.5 py-1.5 rounded-xl">
                          <span>Catatan: {journal.notes}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Photo Thumbnail */}
                  {optimizedPhoto && (
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto(optimizedPhoto)}
                      className="group relative mt-1 rounded-2xl overflow-hidden border border-slate-200 cursor-pointer block text-left"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={optimizedPhoto}
                        alt="Dokumentasi KBM"
                        referrerPolicy="no-referrer"
                        className="w-full h-40 object-cover group-hover:scale-[1.02] transition-transform duration-300"
                      />
                      <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-black/65 backdrop-blur-xs text-white text-[10px] font-bold inline-flex items-center gap-1">
                        <ZoomIn className="size-3" />
                        Perbesar
                      </span>
                    </button>
                  )}
                </article>
              );
            })}
          </div>

          {/* Load More Pagination in History Mode */}
          {viewMode === "history" && hasMoreHistory && (
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={handleLoadMoreHistory}
              className="w-full sm:w-fit sm:mx-auto px-6 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-emerald-50 hover:border-emerald-200 text-emerald-800 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 shadow-2xs"
            >
              {isLoadingMore ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Memuat riwayat...</span>
                </>
              ) : (
                <span>
                  Muat Lebih Banyak ({recentJournals.length} dari {totalHistory})
                </span>
              )}
            </button>
          )}
        </div>
      )}

      {/* ── 4. FULL PHOTO PREVIEW MODAL ── */}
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
                <h4 className="text-xs font-bold">Dokumentasi Pembelajaran</h4>
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(null)}
                  className="size-7 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20 text-white cursor-pointer"
                  aria-label="Tutup pratinjau"
                >
                  <X className="size-4" />
                </button>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewPhoto}
                alt="Dokumentasi KBM"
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
