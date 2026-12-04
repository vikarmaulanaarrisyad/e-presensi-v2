"use client";

import React, { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Clock,
  GraduationCap,
  Users,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  Trash2,
  X,
  Building2,
  Plus,
} from "lucide-react";
import {
  createTeachingJournalAction,
  updateTeachingJournalAction,
  getTeachingJournalByIdAction,
  deleteTeachingJournalAction,
  TeachingJournalPayload,
} from "@/server/actions/teaching-journal.actions";
import { getOptimizedPhotoUrl } from "@/features/attendance/lib/photo-helper";
import { swalSuccess, swalError, swalLoading, swalClose, swalConfirm } from "@/lib/swal";

interface MobileJournalFormViewProps {
  teacher: {
    id: string;
    name: string;
    nip: string;
    madrasahName: string;
    madrasahAddress?: string;
  };
  initialJournalId?: string | null;
  initialDate?: string | null;
}

const commonClasses = [
  "VII A",
  "VII B",
  "VIII A",
  "VIII B",
  "IX A",
  "IX B",
  "X MIPA 1",
  "X MIPA 2",
  "XI MIPA",
  "XII MIPA",
];

const commonSubjects = [
  "Al-Qur'an Hadits",
  "Akidah Akhlak",
  "Fiqih",
  "SKI",
  "Bahasa Arab",
  "Bahasa Indonesia",
  "Matematika",
  "IPA",
  "IPS",
  "Bahasa Inggris",
];

const commonHours = [
  "Jam 1-2 (07:30 - 09:00)",
  "Jam 3-4 (09:15 - 10:45)",
  "Jam 5-6 (11:00 - 12:30)",
  "Jam 7-8 (13:00 - 14:30)",
];

const quickActivities = [
  "Ceramah & Diskusi",
  "Tanya Jawab Interaktif",
  "Praktik Langsung",
  "Penugasan Mandiri",
  "Evaluasi / Penilaian Harian",
];

const quickPresences = [
  "Hadir lengkap (Nihil alpa)",
  "Hadir 32, Izin 1",
  "Hadir 30, Sakit 2",
  "Hadir 31, Izin 1, Sakit 1",
];

function getLocalDateStr(daysAgo = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function MobileJournalFormView({
  teacher,
  initialJournalId,
  initialDate,
}: MobileJournalFormViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const journalIdFromQuery = initialJournalId || searchParams.get("id");
  const dateFromQuery = initialDate || searchParams.get("date");

  const [isEditing, setIsEditing] = useState<boolean>(Boolean(journalIdFromQuery));
  const [isLoadingJournal, setIsLoadingJournal] = useState<boolean>(Boolean(journalIdFromQuery));
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Form State
  const [formData, setFormData] = useState<TeachingJournalPayload>({
    date: dateFromQuery || getLocalDateStr(0),
    className: "",
    subjectName: "",
    sessionHours: "Jam 1-2 (07:30 - 09:00)",
    topicTitle: "",
    activities: "",
    studentPresence: "Hadir lengkap (Nihil alpa)",
    notes: "",
    photoUrl: "",
  });

  // Fetch journal if editing
  useEffect(() => {
    if (!journalIdFromQuery) return;

    let isCancelled = false;
    const frameId = window.requestAnimationFrame(() => {
      if (isCancelled) return;
      setIsLoadingJournal(true);

      getTeachingJournalByIdAction(journalIdFromQuery)
        .then((res) => {
          if (isCancelled) return;
          if (res?.journal) {
            setFormData({
              date: res.journal.date,
              className: res.journal.className || "",
              subjectName: res.journal.subjectName || "",
              sessionHours: res.journal.sessionHours || "Jam 1-2 (07:30 - 09:00)",
              topicTitle: res.journal.topicTitle || "",
              activities: res.journal.activities || "",
              studentPresence: res.journal.studentPresence || "Hadir lengkap (Nihil alpa)",
              notes: res.journal.notes || "",
              photoUrl: res.journal.photoUrl || "",
            });
            setIsEditing(true);
          } else if (res?.error) {
            swalError("Gagal Memuat Jurnal", res.error);
          }
        })
        .catch((err: unknown) => {
          if (!isCancelled) {
            swalError(
              "Error",
              err instanceof Error ? err.message : "Gagal mengambil data jurnal."
            );
          }
        })
        .finally(() => {
          if (!isCancelled) setIsLoadingJournal(false);
        });
    });

    return () => {
      isCancelled = true;
      window.cancelAnimationFrame(frameId);
    };
  }, [journalIdFromQuery]);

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
          setFormData((prev) => ({ ...prev, photoUrl: canvas.toDataURL("image/jpeg", 0.78) }));
        } else {
          setFormData((prev) => ({ ...prev, photoUrl: dataUrl }));
        }
      };
      img.onerror = () => setFormData((prev) => ({ ...prev, photoUrl: dataUrl }));
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  // Append Activity Tag
  const handleAddActivityTag = (tag: string) => {
    setFormData((prev) => {
      const current = prev.activities.trim();
      const updated = current ? `${current}\n• ${tag}` : `• ${tag}`;
      return { ...prev, activities: updated };
    });
  };

  // Submit Form
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.className.trim()) {
      swalError("Form Belum Lengkap", "Silakan isi atau pilih Kelas / Rombel.");
      return;
    }
    if (!formData.subjectName.trim()) {
      swalError("Form Belum Lengkap", "Silakan isi atau pilih Mata Pelajaran.");
      return;
    }
    if (!formData.topicTitle.trim()) {
      swalError("Form Belum Lengkap", "Silakan masukkan Materi Pokok / Bahasan KBM.");
      return;
    }
    if (!formData.activities.trim()) {
      swalError("Form Belum Lengkap", "Silakan tuliskan ringkasan aktivitas KBM.");
      return;
    }

    setIsSaving(true);
    swalLoading(
      isEditing ? "Menyimpan Perubahan..." : "Mencatat Jurnal KBM...",
      "Menyimpan rincian aktivitas pembelajaran ke pangkalan data madrasah..."
    );

    try {
      const res =
        isEditing && journalIdFromQuery
          ? await updateTeachingJournalAction(journalIdFromQuery, formData)
          : await createTeachingJournalAction({ ...formData, userId: teacher.id });

      setIsSaving(false);
      swalClose();

      if (res?.error) {
        swalError("Gagal Menyimpan", res.error);
        return;
      }

      await swalSuccess(
        isEditing ? "Jurnal Diperbarui!" : "Jurnal Berhasil Dicatat!",
        res?.message || "Data aktivitas pembelajaran telah tersimpan resmi.",
        2000
      );

      router.push("/guru?tab=journal");
      router.refresh();
    } catch (err: unknown) {
      setIsSaving(false);
      swalClose();
      swalError(
        "Kesalahan Sistem",
        err instanceof Error ? err.message : "Gagal menghubungkan ke server."
      );
    }
  };

  // Handle Delete Journal
  const handleDelete = async () => {
    if (!journalIdFromQuery) return;

    const isConfirmed = await swalConfirm(
      "Hapus Jurnal Pembelajaran?",
      `Apakah Anda yakin ingin menghapus catatan KBM "${formData.topicTitle || "ini"}"? Tindakan ini tidak dapat dibatalkan.`,
      "Ya, Hapus Jurnal",
      "Batal"
    );

    if (!isConfirmed) return;

    swalLoading("Menghapus...", "Sedang menghapus catatan jurnal KBM...");
    try {
      const res = await deleteTeachingJournalAction(journalIdFromQuery);
      swalClose();
      if (res?.error) {
        swalError("Gagal Menghapus", res.error);
        return;
      }
      await swalSuccess("Terhapus!", "Catatan jurnal berhasil dihapus.", 1800);
      router.push("/guru?tab=journal");
      router.refresh();
    } catch (err: unknown) {
      swalClose();
      swalError(
        "Kesalahan",
        err instanceof Error ? err.message : "Gagal menghapus jurnal pembelajaran."
      );
    }
  };

  const previewPhotoSrc = formData.photoUrl
    ? formData.photoUrl.startsWith("data:")
      ? formData.photoUrl
      : getOptimizedPhotoUrl(formData.photoUrl)
    : "";

  return (
    <div
      className="min-h-screen flex flex-col bg-slate-50 text-slate-900 select-none"
      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
    >
      {/* ── TOP APP BAR ── */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-xl border-b border-slate-200/80 shadow-2xs">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.push("/guru?tab=journal")}
              className="size-9 rounded-xl bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 flex items-center justify-center transition-colors active:scale-95 cursor-pointer"
              title="Kembali ke Jurnal KBM"
            >
              <ArrowLeft className="size-5" />
            </button>
            <div>
              <h1 className="text-[15px] font-extrabold text-slate-900 leading-tight">
                {isEditing ? "Edit Jurnal KBM" : "Tulis Jurnal Baru"}
              </h1>
              <p className="text-[11px] text-slate-500">
                Catatan aktivitas &amp; materi pembelajaran
              </p>
            </div>
          </div>

          <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-bold">
            {isEditing ? "Mode Edit" : "KBM Baru"}
          </span>
        </div>
      </header>

      {/* ── MAIN SCROLLABLE CONTAINER ── */}
      <main className="flex-1 p-4 sm:p-6 pb-28 max-w-3xl mx-auto w-full flex flex-col gap-5">
        {/* Banner Guru Info */}
        <div className="relative p-5 rounded-[24px] bg-gradient-to-br from-[#022c22] via-[#065f46] to-[#047857] text-white shadow-[0_16px_40px_-16px_rgba(2,44,34,0.4)] flex items-start justify-between gap-3 overflow-hidden">
          <div
            className="absolute inset-0 opacity-[0.09] pointer-events-none"
            style={{
              backgroundImage: "radial-gradient(#fde68a 1px, transparent 1px)",
              backgroundSize: "20px 20px",
            }}
          />
          <div className="relative z-10 flex items-start gap-3.5">
            <div className="size-11 rounded-2xl bg-white/15 border border-white/15 flex items-center justify-center shrink-0 mt-0.5">
              <BookOpen className="size-5 text-white" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-extrabold leading-tight">{teacher.name}</span>
              <span className="text-[11.5px] text-emerald-100/90 font-mono mt-0.5">
                NIP: {teacher.nip || "-"}
              </span>
              <span className="text-[11px] text-emerald-200/85 flex items-center gap-1 mt-1">
                <Building2 className="size-3.5" />
                {teacher.madrasahName}
              </span>
            </div>
          </div>
          <span className="relative z-10 px-2.5 py-1 rounded-full bg-white/15 border border-white/15 text-amber-200 font-bold text-[10.5px] shrink-0">
            {isEditing ? "Edit" : "Reguler"}
          </span>
        </div>

        {/* Loading Spinner for Edit Fetch */}
        {isLoadingJournal ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-500">
            <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
            <span className="text-[13px] font-semibold">Memuat data jurnal KBM...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {/* ── 1. TANGGAL KBM ── */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col gap-3">
              <label className="text-[12px] font-bold text-slate-900 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-emerald-600" />
                  1. Tanggal Pelaksanaan KBM
                </span>
                <span className="text-[11px] text-emerald-700 font-semibold">Wajib Diisi</span>
              </label>

              <input
                type="date"
                required
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-[13px] font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
              />

              {/* Quick Date Chips */}
              <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
                {[
                  { label: "Hari Ini", offset: 0 },
                  { label: "Kemarin", offset: 1 },
                  { label: "2 Hari Lalu", offset: 2 },
                ].map((chip) => {
                  const ds = getLocalDateStr(chip.offset);
                  const isSelected = formData.date === ds;

                  return (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setFormData({ ...formData, date: ds })}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-full transition-all border cursor-pointer ${
                        isSelected
                          ? "bg-emerald-700 text-white border-emerald-700 shadow-xs"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ── 2. KELAS & MATA PELAJARAN ── */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col gap-4">
              <div className="flex items-center gap-1.5 text-[12px] font-bold text-slate-900">
                <GraduationCap className="w-4 h-4 text-emerald-600" />
                <span>2. Kelas &amp; Mata Pelajaran</span>
              </div>

              {/* Kelas */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold text-slate-600">
                  Kelas / Rombongan Belajar
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: VII A, VIII B, dsb."
                  value={formData.className}
                  onChange={(e) => setFormData({ ...formData, className: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <div className="flex flex-wrap gap-1.5 mt-0.5">
                  {commonClasses.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormData({ ...formData, className: c })}
                      className={`text-[11px] px-2 py-0.5 rounded-lg font-semibold transition-all border cursor-pointer ${
                        formData.className === c
                          ? "bg-emerald-700 text-white border-emerald-700"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              {/* Mata Pelajaran */}
              <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-100">
                <label className="text-[11px] font-bold text-slate-600">Mata Pelajaran</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Fiqih, Matematika, dsb."
                  value={formData.subjectName}
                  onChange={(e) => setFormData({ ...formData, subjectName: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <div className="flex flex-wrap gap-1.5 mt-0.5">
                  {commonSubjects.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setFormData({ ...formData, subjectName: s })}
                      className={`text-[11px] px-2 py-0.5 rounded-lg font-semibold transition-all border cursor-pointer ${
                        formData.subjectName === s
                          ? "bg-emerald-700 text-white border-emerald-700"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* ── 3. JAM PELAJARAN / WAKTU ── */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col gap-2.5">
              <label className="text-[12px] font-bold text-slate-900 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-emerald-600" />
                <span>3. Jam Pelajaran / Waktu Sesi</span>
              </label>

              <input
                type="text"
                required
                placeholder="Contoh: Jam 1-2 (07:30 - 09:00)"
                value={formData.sessionHours}
                onChange={(e) => setFormData({ ...formData, sessionHours: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />

              <div className="flex flex-wrap gap-1.5">
                {commonHours.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setFormData({ ...formData, sessionHours: h })}
                    className={`text-[11px] px-2.5 py-1 rounded-lg font-semibold transition-all border cursor-pointer ${
                      formData.sessionHours === h
                        ? "bg-emerald-700 text-white border-emerald-700"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700"
                    }`}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>

            {/* ── 4. MATERI POKOK & URAIAN AKTIVITAS ── */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col gap-3.5">
              <div className="flex items-center gap-1.5 text-[12px] font-bold text-slate-900">
                <FileText className="w-4 h-4 text-emerald-600" />
                <span>4. Materi Pokok &amp; Aktivitas KBM</span>
              </div>

              {/* Materi Pokok */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold text-slate-600">
                  Materi Pokok / Bahasan KBM
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Bab 2 - Ketentuan Sholat Berjamaah & Masbuq"
                  value={formData.topicTitle}
                  onChange={(e) => setFormData({ ...formData, topicTitle: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[13px] font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {/* Uraian Aktivitas */}
              <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-600">
                    Uraian Aktivitas Pembelajaran
                  </label>
                  <span className="text-[10px] text-emerald-700 font-semibold">
                    Klik tag untuk menambah
                  </span>
                </div>
                <textarea
                  rows={4}
                  required
                  placeholder="Jelaskan ringkasan materi yang disampaikan, metode pembelajaran, respon siswa, dan penugasan yang diberikan..."
                  value={formData.activities}
                  onChange={(e) => setFormData({ ...formData, activities: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[12px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 leading-relaxed"
                />

                {/* Quick Activity Inspiration Tags */}
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {quickActivities.map((act) => (
                    <button
                      key={act}
                      type="button"
                      onClick={() => handleAddActivityTag(act)}
                      className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 border border-slate-200 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      {act}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* ── 5. PRESENSI SISWA & CATATAN ── */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col gap-3.5">
              <div className="flex items-center gap-1.5 text-[12px] font-bold text-slate-900">
                <Users className="w-4 h-4 text-emerald-600" />
                <span>5. Presensi Siswa &amp; Catatan Evaluasi</span>
              </div>

              {/* Presensi Siswa */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold text-slate-600">
                  Presensi Siswa di Kelas
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Hadir lengkap (Nihil alpa)"
                  value={formData.studentPresence || ""}
                  onChange={(e) => setFormData({ ...formData, studentPresence: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[12px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <div className="flex flex-wrap gap-1.5">
                  {quickPresences.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => setFormData({ ...formData, studentPresence: qp })}
                      className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>

              {/* Catatan / Tindak Lanjut */}
              <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-100">
                <label className="text-[11px] font-bold text-slate-600">
                  Catatan Tindak Lanjut / Penugasan (Opsional)
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Tugas mandiri dikumpulkan hari Kamis"
                  value={formData.notes || ""}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[12px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            {/* ── 6. FOTO DOKUMENTASI KBM ── */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col gap-2.5">
              <label className="text-[12px] font-bold text-slate-900 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-emerald-600" />
                  6. Foto Dokumentasi KBM (Opsional)
                </span>
                <span className="text-[11px] text-slate-500">JPG / PNG maks. 5MB</span>
              </label>

              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="text-[11px] text-slate-600 file:mr-2 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-[11px] file:font-bold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer"
              />

              {previewPhotoSrc && (
                <div className="relative mt-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewPhotoSrc}
                    alt="Preview Dokumentasi"
                    referrerPolicy="no-referrer"
                    className="w-full h-44 object-cover rounded-xl border border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, photoUrl: "" })}
                    className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center text-xs shadow-md transition-all active:scale-95 cursor-pointer"
                    title="Hapus Foto"
                    aria-label="Hapus Foto"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* ── ACTION BUTTONS ── */}
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 text-white font-bold text-[14px] shadow-md transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isSaving ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
                <span>{isEditing ? "Simpan Perubahan Jurnal" : "Simpan Jurnal KBM"}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => router.push("/guru?tab=journal")}
                  className="flex-1 py-3 rounded-2xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 font-bold text-[13px] transition-colors flex items-center justify-center cursor-pointer"
                >
                  Batal
                </button>

                {isEditing && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="px-4 py-3 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[13px] border border-rose-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Hapus</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
