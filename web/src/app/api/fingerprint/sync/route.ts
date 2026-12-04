import { NextRequest, NextResponse } from "next/server";
import {
  getMadrasahByApiKey,
  processFingerprintAttendanceBatch,
  recordFingerprintActivityLog,
  type FingerprintRawLog,
} from "@/server/repositories/fingerprint.repo";

const MAX_SYNC_BATCH_SIZE = 1000;
const ALLOWED_SOURCES = new Set<"AGENT" | "MANUAL_USB" | "ADMS">([
  "AGENT",
  "MANUAL_USB",
  "ADMS",
]);

function extractApiKey(request: NextRequest): string | null {
  const headerKey = request.headers.get("x-api-key");
  if (headerKey && headerKey.trim().length > 0) {
    return headerKey.trim();
  }

  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.replace("Bearer ", "").trim();
  }

  return null;
}

export async function GET(request: NextRequest) {
  try {
    const apiKey = extractApiKey(request);
    if (!apiKey) {
      return NextResponse.json(
        {
          success: false,
          error: "API Key diperlukan. Gunakan header 'x-api-key' atau 'Authorization: Bearer <KEY>'.",
        },
        { status: 401 }
      );
    }

    const madrasah = await getMadrasahByApiKey(apiKey);
    if (!madrasah) {
      return NextResponse.json(
        {
          success: false,
          error: "API Key tidak valid atau madrasah tidak ditemukan.",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Koneksi Bridge Agent ke Cloud E-Presensi Berhasil!",
      madrasah: {
        id: madrasah.id,
        name: madrasah.name,
        nsm: madrasah.nsm,
        lastSync: madrasah.fingerprintLastSync || null,
        settings: {
          workStartTime: madrasah.settings?.workStartTime || "07:00",
          lateThreshold: madrasah.settings?.lateThreshold || "07:15",
          workEndTime: madrasah.settings?.workEndTime || "14:00",
        },
      },
      serverTime: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error("API Fingerprint GET Error:", error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = extractApiKey(request);
    if (!apiKey) {
      return NextResponse.json(
        {
          success: false,
          error: "API Key diperlukan. Gunakan header 'x-api-key' atau 'Authorization: Bearer <KEY>'.",
        },
        { status: 401 }
      );
    }

    const madrasah = await getMadrasahByApiKey(apiKey);
    if (!madrasah) {
      return NextResponse.json(
        {
          success: false,
          error: "API Key tidak valid atau madrasah tidak ditemukan.",
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json(
        { success: false, error: "Payload request body JSON tidak valid." },
        { status: 400 }
      );
    }

    if (body.action === "REPORT_USER_UPLOAD" || body.source === "AGENT_UPLOAD_USERS") {
      const userCount = Math.max(0, Math.min(10000, Number(body.count || 0)));
      await recordFingerprintActivityLog(madrasah.id, {
        totalRecords: userCount,
        status: "SUCCESS",
        message:
          typeof body.message === "string" && body.message.trim()
            ? body.message.slice(0, 500)
            : `Berhasil mengunggah ${userCount} data guru ke mesin Solution via Bridge Agent`,
        source: "AGENT_UPLOAD_USERS",
      });

      return NextResponse.json({
        success: true,
        message: "Laporan upload pengguna berhasil dicatat ke sistem.",
      });
    }

    let rawLogs: FingerprintRawLog[] = [];
    let source: "AGENT" | "MANUAL_USB" | "ADMS" = "AGENT";

    if (Array.isArray(body)) {
      rawLogs = body;
    } else if (body.logs && Array.isArray(body.logs)) {
      rawLogs = body.logs;
      if (typeof body.source === "string" && ALLOWED_SOURCES.has(body.source as "AGENT" | "MANUAL_USB" | "ADMS")) {
        source = body.source as "AGENT" | "MANUAL_USB" | "ADMS";
      }
    } else if (body.pin && body.timestamp) {
      rawLogs = [body];
    }

    if (rawLogs.length > MAX_SYNC_BATCH_SIZE) {
      return NextResponse.json(
        {
          success: false,
          error: `Maksimal ${MAX_SYNC_BATCH_SIZE} log per batch sinkronisasi. Pecah pengiriman menjadi beberapa batch.`,
        },
        { status: 413 }
      );
    }

    if (rawLogs.length === 0) {
      return NextResponse.json({
        success: true,
        message: "Tidak ada data log yang perlu disinkronkan.",
        result: {
          totalRecords: 0,
          insertedCount: 0,
          updatedCount: 0,
          ignoredCount: 0,
          unmappedPins: [],
        },
      });
    }

    const result = await processFingerprintAttendanceBatch(madrasah.id, rawLogs, source);

    return NextResponse.json({
      success: true,
      message: result.message,
      result,
    });
  } catch (error: unknown) {
    console.error("API Fingerprint POST Sync Error:", error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
