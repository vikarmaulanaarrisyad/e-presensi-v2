import { NextRequest, NextResponse } from "next/server";
import { requireMadrasahAdmin, requireSuperadmin } from "@/server/utils/auth-guard";
import { getDatabaseSummary, type BackupScope } from "@/server/services/backup.service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const scopeParam = (searchParams.get("scope") || "MADRASAH").toUpperCase();
    const requestedMadrasahId = searchParams.get("madrasahId") || undefined;
    const scope: BackupScope = scopeParam === "FULL" ? "FULL" : "MADRASAH";

    if (scope === "FULL") {
      await requireSuperadmin();
      const summary = await getDatabaseSummary("FULL");
      return NextResponse.json({ success: true, data: summary });
    }

    const { madrasahId } = await requireMadrasahAdmin(requestedMadrasahId);
    const summary = await getDatabaseSummary("MADRASAH", madrasahId);
    return NextResponse.json({ success: true, data: summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat ringkasan database.";
    const status = message.includes("Akses ditolak")
      ? 403
      : message.includes("Sesi tidak valid")
      ? 401
      : 400;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
