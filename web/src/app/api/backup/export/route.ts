import { NextRequest, NextResponse } from "next/server";
import { requireMadrasahAdmin, requireSuperadmin } from "@/server/utils/auth-guard";
import { exportDatabaseBackup, type BackupScope } from "@/server/services/backup.service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const scopeParam = (searchParams.get("scope") || "MADRASAH").toUpperCase();
    const requestedMadrasahId = searchParams.get("madrasahId") || undefined;

    const scope: BackupScope = scopeParam === "FULL" ? "FULL" : "MADRASAH";

    let actor;
    let resolvedMadrasahId: string | undefined;

    if (scope === "FULL") {
      actor = await requireSuperadmin();
    } else {
      const guard = await requireMadrasahAdmin(requestedMadrasahId);
      actor = guard.user;
      resolvedMadrasahId = guard.madrasahId;
    }

    const { envelope, filename } = await exportDatabaseBackup(
      actor,
      scope,
      resolvedMadrasahId
    );

    const body = JSON.stringify(envelope, null, 2);

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Backup-Checksum": envelope.meta.checksum,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal mengekspor backup database.";
    const status = message.includes("Akses ditolak")
      ? 403
      : message.includes("Sesi tidak valid")
      ? 401
      : 400;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
