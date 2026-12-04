import { NextRequest, NextResponse } from "next/server";
import {
  getMadrasahByApiKey,
  getTeachersForFingerprintMapping,
} from "@/server/repositories/fingerprint.repo";

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");
    const headerKey = request.headers.get("x-api-key");

    let apiKey = headerKey?.trim() || null;
    if (!apiKey && authHeader?.startsWith("Bearer ")) {
      apiKey = authHeader.replace("Bearer ", "").trim();
    }

    if (!apiKey) {
      return NextResponse.json(
        { error: "API Key diperlukan pada header 'x-api-key' atau 'Authorization: Bearer <KEY>'." },
        { status: 401 }
      );
    }

    const madrasah = await getMadrasahByApiKey(apiKey);
    if (!madrasah) {
      return NextResponse.json({ error: "API Key tidak valid." }, { status: 403 });
    }

    const teachers = await getTeachersForFingerprintMapping(madrasah.id);

    return NextResponse.json({
      success: true,
      madrasah: {
        id: madrasah.id,
        name: madrasah.name,
      },
      teachers: teachers.map((t) => ({
        id: t.id,
        name: t.name,
        nip: t.nip,
        pin: t.fingerprintPin || null,
        position: t.position?.name || "-",
      })),
    });
  } catch (error: unknown) {
    console.error("API Fingerprint Teachers Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
