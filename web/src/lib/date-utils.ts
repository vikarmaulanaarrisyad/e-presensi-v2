/**
 * Utility standarisasi tanggal ke format UTC Midnight untuk kolom database @db.Date di PostgreSQL / Prisma.
 * Seluruh kolom @db.Date (AttendanceLog.date, Holiday.date, TeachingJournal.date, User.tanggalLahir)
 * HARUS menggunakan Date.UTC(y, m - 1, d, 0, 0, 0, 0).
 */

function getWibTodayUtcMidnight(): Date {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate(), 0, 0, 0, 0));
}

export function toUtcMidnight(input?: string | Date | null): Date {
  if (!input) {
    return getWibTodayUtcMidnight();
  }

  if (typeof input === "string") {
    const cleanStr = input.trim();
    // Format YYYY-M-D or YYYY-MM-DD (optionally followed by time)
    const isoMatch = cleanStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = Number(isoMatch[2]);
      const d = Number(isoMatch[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
      }
    }
    // Format D/M/YYYY or DD/MM/YYYY
    const dmyMatch = cleanStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (dmyMatch) {
      const d = Number(dmyMatch[1]);
      const m = Number(dmyMatch[2]);
      const y = Number(dmyMatch[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
      }
    }
    const parsed = new Date(cleanStr);
    if (!isNaN(parsed.getTime())) {
      return new Date(
        Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 0, 0, 0, 0)
      );
    }
  }

  if (input instanceof Date && !isNaN(input.getTime())) {
    return new Date(
      Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate(), 0, 0, 0, 0)
    );
  }

  return getWibTodayUtcMidnight();
}

/**
 * Mengambil rentang tanggal UTC Midnight untuk satu bulan penuh
 */
export function getMonthUtcRange(year: number, month: number): { startDate: Date; endDate: Date } {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(year, month - 1, daysInMonth, 23, 59, 59, 999));
  return { startDate, endDate };
}

/**
 * Format string tanggal YYYY-MM-DD dari Date objek berbasis UTC
 */
export function toUtcDateString(date: Date): string {
  return date.toISOString().split("T")[0];
}

/**
 * Ambil komponen tanggal & waktu saat ini (atau Date tertentu) secara konsisten dalam zona waktu WIB (UTC+7),
 * aman dijalankan baik di server lokal WIB maupun server cloud UTC (Vercel).
 */
export function getWibDateParts(date: Date = new Date()) {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const year = wib.getUTCFullYear();
  const month = wib.getUTCMonth() + 1;
  const day = wib.getUTCDate();
  const hours = wib.getUTCHours();
  const minutes = wib.getUTCMinutes();
  const seconds = wib.getUTCSeconds();
  const dayOfWeek = wib.getUTCDay(); // 0 = Minggu, 1 = Senin, ..., 6 = Sabtu
  const isoDay = dayOfWeek === 0 ? 7 : dayOfWeek; // 1 = Senin, ..., 7 = Minggu
  const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const hhmm = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  return {
    year,
    month,
    day,
    hours,
    minutes,
    seconds,
    dayOfWeek,
    isoDay,
    dateStr,
    hhmm,
  };
}

/**
 * Parse string timestamp dari mesin fingerprint / input manual tanpa offset zona waktu
 * secara eksplisit sebagai WIB (+07:00), sambil tetap menghormati ISO string yang sudah ber-offset (Z / +HH:mm).
 */
export function parseWibTimestamp(input: string | Date): Date {
  if (input instanceof Date) return input;
  const raw = String(input).trim();
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    return new Date(raw);
  }
  const m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
  if (m) {
    const [, y, mo, d, h, mi, s = "00"] = m;
    const isoWib = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}T${h.padStart(2, "0")}:${mi.padStart(2, "0")}:${s.padStart(2, "0")}+07:00`;
    return new Date(isoWib);
  }
  return new Date(raw);
}
