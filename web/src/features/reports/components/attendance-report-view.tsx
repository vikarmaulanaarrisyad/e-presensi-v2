"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { 
  Printer, 
  FileDown, 
  FileSpreadsheet, 
  Calendar, 
  User, 
  Search, 
  SlidersHorizontal, 
  ZoomIn, 
  ZoomOut, 
  Maximize2, 
  Sparkles,
  CheckCircle2,
  FileText,
  Building2,
  Clock,
  CalendarPlus,
  Palmtree,
  ScrollText,
  X
} from "lucide-react";
import { Button } from "@/components/atoms/button";
import { Badge } from "@/components/atoms/badge";
import { AttendancePrintSheet } from "./attendance-print-sheet";
import { BapSptjmView } from "./bap-sptjm-view";
import { 
  fetchAttendanceReportData, 
  saveSemesterHolidayAction,
  type AttendanceReportData 
} from "@/server/actions/report.actions";
import { exportReportToPdf, exportReportRangeToPdf, printReportPdf } from "../utils/export-pdf";
import { exportReportToExcel } from "../utils/export-excel";
import { printAttendanceReport } from "../utils/print-sheet";
import { swalLoading, swalSuccess, swalError, swalClose } from "@/lib/swal";
import { formatTeacherName } from "@/lib/excel-helpers";

interface TeacherOption {
  id: string;
  name: string;
  gelarDepan?: string | null;
  gelarBelakang?: string | null;
  nip: string | null;
  pegId?: string | null;
  nuptk?: string | null;
  email: string;
  phone: string | null;
  isActive: boolean;
}

interface AttendanceReportViewProps {
  initialData: {
    madrasah: {
      id: string;
      name: string;
      nsm: string;
      address: string | null;
    };
    teachers: TeacherOption[];
    initialTeacherId?: string;
    canManageHolidays?: boolean;
  };
}

const MONTHS = [
  { value: 1, label: "Januari" },
  { value: 2, label: "Februari" },
  { value: 3, label: "Maret" },
  { value: 4, label: "April" },
  { value: 5, label: "Mei" },
  { value: 6, label: "Juni" },
  { value: 7, label: "Juli" },
  { value: 8, label: "Agustus" },
  { value: 9, label: "September" },
  { value: 10, label: "Oktober" },
  { value: 11, label: "November" },
  { value: 12, label: "Desember" },
];

const YEARS = [2024, 2025, 2026, 2027];

const MAX_RANGE_MONTHS = 12;

function buildMonthRange(
  startMonth: number,
  startYear: number,
  endMonth: number,
  endYear: number
): { month: number; year: number }[] {
  const list: { month: number; year: number }[] = [];
  let m = startMonth;
  let y = startYear;
  while (y < endYear || (y === endYear && m <= endMonth)) {
    list.push({ month: m, year: y });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
    if (list.length > 120) break; // safety guard
  }
  return list;
}

export function AttendanceReportView({ initialData }: AttendanceReportViewProps) {
  // Mode switcher: Daily Report vs BAP & SPTJM Kemenag
  const [mainReportMode, setMainReportMode] = useState<"DAILY" | "BAP_SPTJM">("DAILY");

  // State for filters - default to real database teacher if available
  const now = new Date();
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(() => {
    if (
      initialData.initialTeacherId &&
      initialData.teachers.some((t) => t.id === initialData.initialTeacherId)
    ) {
      return initialData.initialTeacherId;
    }
    return initialData.teachers.length > 0 ? initialData.teachers[0].id : "";
  });
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [filterType, setFilterType] = useState<string>("all");
  const [dateLanguage, setDateLanguage] = useState<"en" | "id">("id");

  // Semester break modal state
  const [isSemesterModalOpen, setIsSemesterModalOpen] = useState<boolean>(false);
  const [semesterHolidayName, setSemesterHolidayName] = useState<string>("Libur Akhir Semester Ganjil");
  const [semesterStartDate, setSemesterStartDate] = useState<string>("");
  const [semesterEndDate, setSemesterEndDate] = useState<string>("");
  const [semesterDesc, setSemesterDesc] = useState<string>("Libur Semester Kalender Pendidikan Madrasah");
  const [isSavingSemester, setIsSavingSemester] = useState<boolean>(false);

  // Loading & data state
  const [reportData, setReportData] = useState<AttendanceReportData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [zoomLevel, setZoomLevel] = useState<number>(100);

  // PDF range modal state
  const [isPdfRangeModalOpen, setIsPdfRangeModalOpen] = useState<boolean>(false);
  const [pdfStartMonth, setPdfStartMonth] = useState<number>(now.getMonth() + 1);
  const [pdfStartYear, setPdfStartYear] = useState<number>(now.getFullYear());
  const [pdfEndMonth, setPdfEndMonth] = useState<number>(now.getMonth() + 1);
  const [pdfEndYear, setPdfEndYear] = useState<number>(now.getFullYear());

  const pdfMonthRange = useMemo(
    () => buildMonthRange(pdfStartMonth, pdfStartYear, pdfEndMonth, pdfEndYear),
    [pdfStartMonth, pdfStartYear, pdfEndMonth, pdfEndYear]
  );
  const isPdfRangeInvalid =
    pdfEndYear < pdfStartYear || (pdfEndYear === pdfStartYear && pdfEndMonth < pdfStartMonth);
  const isPdfRangeTooLong = pdfMonthRange.length > MAX_RANGE_MONTHS;

  const getMonthLabel = (m: number) => MONTHS.find((x) => x.value === m)?.label || String(m);

  const printSheetRef = useRef<HTMLDivElement>(null);

  // Load report data
  const loadReport = async () => {
    if (!selectedTeacherId) {
      setReportData(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const res = await fetchAttendanceReportData({
      madrasahId: initialData.madrasah.id,
      teacherId: selectedTeacherId,
      month: selectedMonth,
      year: selectedYear,
      filterType,
    });

    if (res?.data) {
      setReportData(res.data);
    } else {
      swalError("Gagal Memuat Laporan", res?.error || "Terjadi kesalahan sistem.");
    }
    setIsLoading(false);
  };

  useEffect(() => {
    loadReport();
  }, [selectedTeacherId, selectedMonth, selectedYear, filterType]);

  // Direct Print Handler with 100% PDF Fidelity (identical size to exported PDF)
  const handlePrint = async () => {
    if (!reportData) return;
    try {
      await printReportPdf(reportData, dateLanguage);
    } catch (err) {
      console.error("Fallback ke cetak DOM:", err);
      printAttendanceReport("printable-attendance-sheet");
    }
  };

  // Open PDF range modal (defaults to the currently previewed month)
  const openPdfRangeModal = () => {
    setPdfStartMonth(selectedMonth);
    setPdfStartYear(selectedYear);
    setPdfEndMonth(selectedMonth);
    setPdfEndYear(selectedYear);
    setIsPdfRangeModalOpen(true);
  };

  // PDF Export Handler (supports month/year range — one F4 page per month)
  const handleExportPdf = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!reportData) return;

    if (isPdfRangeInvalid) {
      swalError("Rentang Tidak Valid", "Bulan/tahun akhir tidak boleh lebih awal dari bulan/tahun awal.");
      return;
    }
    if (isPdfRangeTooLong) {
      swalError(
        "Rentang Terlalu Panjang",
        `Maksimal ${MAX_RANGE_MONTHS} bulan dalam satu kali unduh PDF.`
      );
      return;
    }

    const range = pdfMonthRange;

    // Tutup modal terlebih dahulu, baru tampilkan loading
    setIsPdfRangeModalOpen(false);

    try {
      setIsExportingPdf(true);
      swalLoading(
        "Menyiapkan Dokumen PDF F4...",
        range.length > 1
          ? `Mengambil data ${range.length} bulan (${getMonthLabel(range[0].month)} ${range[0].year} s/d ${getMonthLabel(range[range.length - 1].month)} ${range[range.length - 1].year})...`
          : "Merender lembar presensi format F4 Landscape dengan margin 1,5 cm..."
      );

      const dataList: AttendanceReportData[] = [];
      for (const { month, year } of range) {
        // Reuse already-loaded preview data when it matches
        if (
          reportData.period.month === month &&
          reportData.period.year === year &&
          month === selectedMonth &&
          year === selectedYear
        ) {
          dataList.push(reportData);
          continue;
        }

        const res = await fetchAttendanceReportData({
          madrasahId: initialData.madrasah.id,
          teacherId: selectedTeacherId,
          month,
          year,
          filterType,
        });

        if (!res?.data) {
          throw new Error(
            res?.error || `Gagal memuat data ${getMonthLabel(month)} ${year}.`
          );
        }
        dataList.push(res.data);
      }

      const sanitizedName = reportData.employee.name.replace(/[^a-zA-Z0-9]/g, "_");
      const first = range[0];
      const last = range[range.length - 1];
      const filename =
        range.length > 1
          ? `Laporan_Rincian_Harian_${sanitizedName}_${first.month}_${first.year}_sd_${last.month}_${last.year}.pdf`
          : `Laporan_Rincian_Harian_${sanitizedName}_${first.month}_${first.year}.pdf`;

      if (dataList.length > 1) {
        await exportReportRangeToPdf(dataList, filename, dateLanguage);
      } else {
        await exportReportToPdf(dataList[0], filename, dateLanguage);
      }

      swalClose();
      swalSuccess(
        "PDF Berhasil Diunduh",
        `File ${filename} (${dataList.length} halaman) telah tersimpan di komputer Anda.`
      );
    } catch (err: any) {
      swalClose();
      swalError("Gagal Mengunduh PDF", err?.message || "Terjadi kesalahan saat membuat PDF.");
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Excel Export Handler
  const handleExportExcel = async () => {
    if (!reportData) return;
    try {
      swalLoading("Menyiapkan Spreadsheet...", "Mengonversi rincian presensi ke format Excel...");
      await exportReportToExcel(reportData, dateLanguage);
      swalClose();
      swalSuccess("Excel Berhasil Diunduh", "File laporan rincian harian telah siap.");
    } catch (err: any) {
      swalClose();
      swalError("Gagal Mengunduh Excel", err?.message || "Terjadi kesalahan ekspor spreadsheet.");
    }
  };

  // Detect if current viewed report has semester holiday ranges
  const detectedSemesterBreaks = useMemo(() => {
    if (!reportData) return [];
    const holidayNames = new Set<string>();
    reportData.rows.forEach((r) => {
      if (
        r.isHoliday &&
        r.keterangan &&
        !r.keterangan.includes("rutin") &&
        (r.keterangan.toLowerCase().includes("semester") ||
          r.keterangan.toLowerCase().includes("kenaikan") ||
          r.keterangan.toLowerCase().includes("ajaran") ||
          r.keterangan.toLowerCase().includes("ramadhan") ||
          r.keterangan.toLowerCase().includes("lebaran"))
      ) {
        holidayNames.add(r.keterangan);
      }
    });
    return Array.from(holidayNames);
  }, [reportData]);

  // Handle Save Semester Holiday
  const handleSaveSemesterBreak = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!semesterHolidayName.trim() || !semesterStartDate || !semesterEndDate) {
      swalError("Form Belum Lengkap", "Silakan masukkan nama libur semester, tanggal mulai, dan tanggal selesai.");
      return;
    }

    if (semesterEndDate < semesterStartDate) {
      swalError("Tanggal Tidak Valid", "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.");
      return;
    }

    setIsSavingSemester(true);
    swalLoading("Menyimpan Libur Semester...", "Mendaftarkan jadwal libur ke database madrasah...");

    const res = await saveSemesterHolidayAction({
      madrasahId: initialData.madrasah.id,
      name: semesterHolidayName,
      startDate: semesterStartDate,
      endDate: semesterEndDate,
      description: semesterDesc,
    });

    setIsSavingSemester(false);
    swalClose();

    if (res?.success) {
      setIsSemesterModalOpen(false);
      swalSuccess(
        "Libur Semester Diterapkan!",
        "Seluruh tanggal dalam rentang libur semester otomatis berwarna kuning dan dikecualikan dari hari kerja KBM."
      );
      loadReport();
    } else {
      swalError("Gagal Menyimpan", res?.error || "Terjadi kesalahan.");
    }
  };


  return (
    <div className="flex flex-col gap-6 w-full select-none">
      {/* Top Mode Navigation: Daily Report vs BAP & SPTJM */}
      <div className="no-print flex items-center gap-1.5 p-1 rounded-2xl bg-muted/70 border border-border/80 w-fit">
        <button
          type="button"
          onClick={() => setMainReportMode("DAILY")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            mainReportMode === "DAILY"
              ? "bg-card text-foreground shadow-xs border border-border/60"
              : "text-muted-foreground hover:text-foreground hover:bg-card/50"
          }`}
        >
          <FileText className="size-3.5 text-primary" />
          <span>Laporan Rincian Harian (Per-Guru)</span>
        </button>

        <button
          type="button"
          onClick={() => setMainReportMode("BAP_SPTJM")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            mainReportMode === "BAP_SPTJM"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-muted-foreground hover:text-foreground hover:bg-card/50"
          }`}
        >
          <ScrollText className="size-3.5" />
          <span>SPTJM & BAP Kemenag</span>
          <span
            className={`text-[9px] px-1.5 py-0.2 rounded-full font-extrabold uppercase ${
              mainReportMode === "BAP_SPTJM"
                ? "bg-white/20 text-white"
                : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            }`}
          >
            Syarat TPG
          </span>
        </button>
      </div>

      {mainReportMode === "BAP_SPTJM" ? (
        <BapSptjmView madrasahId={initialData.madrasah.id} />
      ) : (
        <>
          {/* 1. Executive Page Header (Hidden when printing) */}
      <div className="no-print flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-3 border-b border-border/80">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <FileText className="size-6 text-primary shrink-0" />
              <span>Cetak Presensi & Rekapitulasi Rincian Harian</span>
            </h1>
            <Badge variant="gold">Format Kemenag F4</Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Cetak langsung ke printer fisik atau unduh berkas presensi dalam bentuk PDF & EXCEL sesuai standar format kertas F4 margin 1,5 cm.
          </p>
        </div>

        {/* Clean Single-Row Action Button Group */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportExcel}
            leftIcon={<FileSpreadsheet className="size-4 text-emerald-600" />}
            className="h-9 px-3.5 text-xs font-semibold border-emerald-500/30 text-emerald-800 bg-emerald-50/60 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 shadow-2xs whitespace-nowrap"
          >
            Unduh Excel
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openPdfRangeModal}
            disabled={isExportingPdf || !reportData}
            leftIcon={<FileDown className="size-4 text-rose-600" />}
            className="h-9 px-3.5 text-xs font-semibold border-rose-500/30 text-rose-800 bg-rose-50/60 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 shadow-2xs whitespace-nowrap"
          >
            {isExportingPdf ? "Memproses PDF..." : "Unduh PDF (F4)"}
          </Button>

          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handlePrint}
            leftIcon={<Printer className="size-4" />}
            className="h-9 px-4 text-xs font-bold shadow-xs whitespace-nowrap"
          >
            Cetak Printer (F4)
          </Button>
        </div>
      </div>

      {/* 2. Control Toolbar / Filter Bar (Hidden when printing) */}
      <div className="no-print p-4 sm:p-5 rounded-2xl bg-card border border-border/80 shadow-sm flex flex-col gap-4">
        {/* Toolbar Header with Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-4 text-primary" />
            <span className="text-xs font-bold uppercase tracking-wider text-foreground">
              Parameter & Filter Laporan
            </span>
          </div>

          {initialData.canManageHolidays !== false && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const y = selectedYear;
                  const m = selectedMonth.toString().padStart(2, "0");
                  const lastDay = new Date(y, selectedMonth, 0).getDate().toString().padStart(2, "0");
                  setSemesterStartDate(`${y}-${m}-20`);
                  setSemesterEndDate(`${y}-${m}-${lastDay}`);
                  setIsSemesterModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/30 transition-all cursor-pointer shadow-2xs"
                title="Atur libur semester ganjil atau genap / kenaikan kelas"
              >
                <CalendarPlus className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Atur Libur Semester</span>
              </button>

            </div>
          )}
        </div>

        {/* Semester Break Alert Banner if detected */}
        {detectedSemesterBreaks.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <Palmtree className="size-4 text-amber-600 shrink-0" />
              <span>
                <strong>Libur Semester Terdeteksi:</strong> {detectedSemesterBreaks.join(", ")}. Seluruh tanggal dalam rentang ini otomatis berwarna kuning dan dikecualikan dari kewajiban presensi (tidak dihitung alpa).
              </span>
            </div>
          </div>
        )}

        {/* 4-Column Balanced Input Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 w-full">
          {/* 1. Pilih Guru */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <User className="size-3.5 text-primary" />
              <span>Pilih Guru / Pendidik</span>
            </label>
            <select
              value={selectedTeacherId}
              onChange={(e) => setSelectedTeacherId(e.target.value)}
              className="h-9.5 px-3 rounded-xl bg-background border border-border text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none transition-all shadow-2xs"
            >
              {initialData.teachers.length === 0 ? (
                <option value="" disabled>
                  Belum ada guru terdaftar
                </option>
              ) : (
                initialData.teachers.map((t) => {
                  const idLabel = t.nuptk
                    ? `NUPTK: ${t.nuptk}`
                    : t.pegId
                    ? `PegID: ${t.pegId}`
                    : t.nip && t.nip !== "12"
                    ? `NIP: ${t.nip}`
                    : "Tanpa ID";
                  const fullName = formatTeacherName(t.name, t.gelarDepan, t.gelarBelakang);
                  return (
                    <option key={t.id} value={t.id}>
                      {fullName} ({idLabel})
                    </option>
                  );
                })
              )}
            </select>
          </div>

          {/* 2. Pilih Bulan */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Calendar className="size-3.5 text-primary" />
              <span>Bulan Periode</span>
            </label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="h-9.5 px-3 rounded-xl bg-background border border-border text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none transition-all shadow-2xs"
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {/* 3. Pilih Tahun */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Clock className="size-3.5 text-primary" />
              <span>Tahun Akademik</span>
            </label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="h-9.5 px-3 rounded-xl bg-background border border-border text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none transition-all shadow-2xs"
            >
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  Tahun {y}
                </option>
              ))}
            </select>
          </div>

          {/* 4. Filter Jenis */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <SlidersHorizontal className="size-3.5 text-primary" />
              <span>Filter Jenis Hari</span>
            </label>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="h-9.5 px-3 rounded-xl bg-background border border-border text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none transition-all shadow-2xs"
            >
              <option value="all">Semua Hari (Penuh 1 Bulan)</option>
              <option value="present">Hanya Hari Hadir</option>
              <option value="late">Hanya Hari Terlambat</option>
              <option value="holiday">Hanya Hari Libur</option>
            </select>
          </div>
        </div>

        {/* Paper Specs & Document Controls Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3.5 border-t border-border/60">
          {/* Left: Spec Pills */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mr-1">
              Spesifikasi:
            </span>
            <Badge variant="default" className="text-[11px] font-medium py-0.5">
              Kertas F4 (215 × 330 mm) Landscape
            </Badge>
            <Badge variant="secondary" className="text-[11px] font-medium py-0.5">
              Margin 1,5 cm
            </Badge>
            <Badge variant="gold" className="text-[11px] font-medium py-0.5">
              Highlight Libur Kuning
            </Badge>
          </div>

          {/* Right: Controls (Language Toggle & Zoom) */}
          <div className="flex items-center gap-3 shrink-0">
            {/* Language Segmented Control */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-muted/60 border border-border/60 text-xs">
              <button
                type="button"
                onClick={() => setDateLanguage("en")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                  dateLanguage === "en"
                    ? "bg-card text-foreground shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                English (Wednesday)
              </button>
              <button
                type="button"
                onClick={() => setDateLanguage("id")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                  dateLanguage === "id"
                    ? "bg-card text-foreground shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Indonesia (Rabu)
              </button>
            </div>

            <div className="h-4 w-px bg-border/80" />

            {/* Zoom Control Pill */}
            <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-muted/60 border border-border/60">
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.max(60, z - 10))}
                className="size-6 rounded flex items-center justify-center hover:bg-card text-muted-foreground hover:text-foreground transition-all"
                title="Perkecil Tampilan"
              >
                <ZoomOut className="size-3.5" />
              </button>
              <span className="w-11 text-center text-[11px] font-mono font-bold text-foreground">
                {zoomLevel}%
              </span>
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.min(130, z + 10))}
                className="size-6 rounded flex items-center justify-center hover:bg-card text-muted-foreground hover:text-foreground transition-all"
                title="Perbesar Tampilan"
              >
                <ZoomIn className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Live Printable Sheet Preview Container */}
      <div className="w-full flex flex-col items-center justify-center bg-slate-900/5 dark:bg-slate-950/40 p-4 sm:p-8 rounded-3xl border border-border/80 overflow-x-auto min-h-[600px] print:p-0 print:border-0 print:bg-transparent print:min-h-0 print:overflow-visible">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground no-print">
            <div className="size-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
            <span className="text-sm font-medium">Memuat Laporan Rincian Harian...</span>
          </div>
        ) : reportData ? (
          <div
            style={{
              transform: `scale(${zoomLevel / 100})`,
              transformOrigin: "top center",
              transition: "transform 0.15s ease-out",
            }}
            className="w-full flex justify-center py-2 print:transform-none print:py-0 print:w-full"
          >
            <AttendancePrintSheet
              ref={printSheetRef}
              data={reportData}
              dateLanguage={dateLanguage}
            />
          </div>
        ) : (
          <div className="text-muted-foreground text-sm py-12 no-print">
            Data laporan tidak tersedia. Silakan pilih guru dan periode yang valid.
          </div>
        )}
      </div>

      {/* 4a. PDF Range Modal */}
      {isPdfRangeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setIsPdfRangeModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-card border border-border shadow-[0_25px_60px_-15px_rgba(0,0,0,0.35)] overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between p-5 border-b border-border/80 bg-muted/30">
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center">
                  <FileDown className="size-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-foreground">Unduh PDF Rentang Periode</h3>
                  <p className="text-xs text-muted-foreground">
                    Pilih rentang bulan &amp; tahun. Setiap bulan menjadi 1 halaman F4.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPdfRangeModalOpen(false)}
                className="size-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-all cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleExportPdf} className="p-5 flex flex-col gap-4">
              {/* Teacher info */}
              <div className="p-2.5 rounded-lg bg-muted/40 border border-border/60 text-xs text-muted-foreground flex items-center gap-2">
                <User className="size-4 text-primary shrink-0" />
                <span className="truncate">
                  Guru: <strong className="text-foreground">{reportData?.employee.name || "-"}</strong>
                </span>
              </div>

              {/* Quick presets */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Pilihan Cepat:
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: "Bulan Ini", sm: selectedMonth, sy: selectedYear, em: selectedMonth, ey: selectedYear },
                    { label: `Semester Genap (Jan–Jun ${selectedYear})`, sm: 1, sy: selectedYear, em: 6, ey: selectedYear },
                    { label: `Semester Ganjil (Jul–Des ${selectedYear})`, sm: 7, sy: selectedYear, em: 12, ey: selectedYear },
                    { label: `Setahun (${selectedYear})`, sm: 1, sy: selectedYear, em: 12, ey: selectedYear },
                  ].map((p) => {
                    const active =
                      pdfStartMonth === p.sm && pdfStartYear === p.sy && pdfEndMonth === p.em && pdfEndYear === p.ey;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setPdfStartMonth(p.sm);
                          setPdfStartYear(p.sy);
                          setPdfEndMonth(p.em);
                          setPdfEndYear(p.ey);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-muted hover:bg-muted/80 text-foreground border-border"
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Range inputs */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5 p-3 rounded-xl border border-border/80 bg-muted/20">
                  <span className="text-xs font-bold text-foreground uppercase tracking-wider">Dari</span>
                  <select
                    value={pdfStartMonth}
                    onChange={(e) => setPdfStartMonth(Number(e.target.value))}
                    className="h-9 px-2.5 rounded-lg bg-background border border-border text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none"
                  >
                    {MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                  <select
                    value={pdfStartYear}
                    onChange={(e) => setPdfStartYear(Number(e.target.value))}
                    className="h-9 px-2.5 rounded-lg bg-background border border-border text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none"
                  >
                    {YEARS.map((y) => (
                      <option key={y} value={y}>Tahun {y}</option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5 p-3 rounded-xl border border-border/80 bg-muted/20">
                  <span className="text-xs font-bold text-foreground uppercase tracking-wider">Sampai</span>
                  <select
                    value={pdfEndMonth}
                    onChange={(e) => setPdfEndMonth(Number(e.target.value))}
                    className="h-9 px-2.5 rounded-lg bg-background border border-border text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none"
                  >
                    {MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                  <select
                    value={pdfEndYear}
                    onChange={(e) => setPdfEndYear(Number(e.target.value))}
                    className="h-9 px-2.5 rounded-lg bg-background border border-border text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none"
                  >
                    {YEARS.map((y) => (
                      <option key={y} value={y}>Tahun {y}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Summary */}
              {isPdfRangeInvalid ? (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-800 dark:text-rose-300">
                  Bulan/tahun akhir tidak boleh lebih awal dari bulan/tahun awal.
                </div>
              ) : isPdfRangeTooLong ? (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-900 dark:text-amber-200">
                  Rentang {pdfMonthRange.length} bulan melebihi batas maksimal {MAX_RANGE_MONTHS} bulan.
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-muted/50 border border-border/80 text-xs text-muted-foreground flex items-center gap-2">
                  <Calendar className="size-4 text-primary shrink-0" />
                  <span>
                    <strong className="text-foreground">
                      {getMonthLabel(pdfStartMonth)} {pdfStartYear} s/d {getMonthLabel(pdfEndMonth)} {pdfEndYear}
                    </strong>{" "}
                    — {pdfMonthRange.length} bulan ({pdfMonthRange.length} halaman PDF F4 Landscape)
                  </span>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border/80">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsPdfRangeModalOpen(false)}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="default"
                  size="sm"
                  disabled={isPdfRangeInvalid || isPdfRangeTooLong}
                  leftIcon={<FileDown className="size-4" />}
                >
                  Unduh PDF
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Semester Break Modal */}
      {isSemesterModalOpen && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setIsSemesterModalOpen(false)}
        >
          <div 
            className="w-full max-w-lg rounded-2xl bg-card border border-border shadow-[0_25px_60px_-15px_rgba(0,0,0,0.35)] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 border-b border-border/80 bg-muted/30">
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <Palmtree className="size-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-foreground">
                    Atur Jadwal Libur Semester
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Daftarkan rentang libur semester ke kalender akademik madrasah.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSemesterModalOpen(false)}
                className="size-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-all cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleSaveSemesterBreak} className="p-5 flex flex-col gap-4">
              {/* Quick Presets */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Pilih Contoh Preset:
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSemesterHolidayName("Libur Akhir Semester Ganjil");
                      setSemesterStartDate(`${selectedYear}-12-22`);
                      setSemesterEndDate(`${selectedYear + 1}-01-03`);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-muted hover:bg-muted/80 text-foreground border border-border transition-colors cursor-pointer"
                  >
                    Semester Ganjil (Des - Jan)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSemesterHolidayName("Libur Akhir Tahun Ajaran / Kenaikan Kelas");
                      setSemesterStartDate(`${selectedYear}-06-23`);
                      setSemesterEndDate(`${selectedYear}-07-12`);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-muted hover:bg-muted/80 text-foreground border border-border transition-colors cursor-pointer"
                  >
                    Semester Genap (Jun - Jul)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSemesterHolidayName("Libur Awal Ramadhan & Idul Fitri");
                      setSemesterStartDate(`${selectedYear}-03-24`);
                      setSemesterEndDate(`${selectedYear}-04-07`);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-muted hover:bg-muted/80 text-foreground border border-border transition-colors cursor-pointer"
                  >
                    Ramadhan / Idul Fitri
                  </button>
                </div>
              </div>

              {/* Nama Libur */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Nama Libur Semester / Keterangan
                </label>
                <input
                  type="text"
                  required
                  value={semesterHolidayName}
                  onChange={(e) => setSemesterHolidayName(e.target.value)}
                  placeholder="Contoh: Libur Akhir Semester Ganjil"
                  className="h-10 px-3 rounded-xl bg-background border border-border text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              {/* Tanggal Mulai & Tanggal Selesai */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Tanggal Mulai
                  </label>
                  <input
                    type="date"
                    required
                    value={semesterStartDate}
                    onChange={(e) => setSemesterStartDate(e.target.value)}
                    className="h-10 px-3 rounded-xl bg-background border border-border text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Tanggal Selesai
                  </label>
                  <input
                    type="date"
                    required
                    value={semesterEndDate}
                    onChange={(e) => setSemesterEndDate(e.target.value)}
                    className="h-10 px-3 rounded-xl bg-background border border-border text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* Catatan Info */}
              <div className="p-3 rounded-xl bg-muted/50 border border-border/80 text-xs text-muted-foreground">
                <p>
                  💡 <strong>Keterangan Sistem:</strong> Seluruh tanggal dalam rentang libur semester akan otomatis:
                </p>
                <ul className="list-disc list-inside mt-1 space-y-0.5">
                  <li>Disorot dengan warna kuning terang (#FFFF00)</li>
                  <li>Diberi keterangan nama libur semester & shift &quot;Libur&quot;</li>
                  <li>Dikecualikan dari hari kerja efektif (tidak dianggap alpa)</li>
                </ul>
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border/80">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsSemesterModalOpen(false)}
                  disabled={isSavingSemester}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="default"
                  size="sm"
                  disabled={isSavingSemester}
                  leftIcon={<CheckCircle2 className="size-4" />}
                >
                  {isSavingSemester ? "Menyimpan..." : "Terapkan Libur Semester"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
