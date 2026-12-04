import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireMadrasahAdmin, requireSuperadmin } from "@/server/utils/auth-guard";
import {
  restoreDatabaseBackup,
  validateBackupEnvelope,
  type RestoreMode,
} from "@/server/services/backup.service";

export const dynamic = "force-dynamic";

const MAX_BACKUP_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const modeParam = String(formData.get("mode") || "MERGE").toUpperCase();
    const scopeParam = String(formData.get("scope") || "MADRASAH").toUpperCase();
    const requestedMadrasahId = formData.get("madrasahId")
      ? String(formData.get("madrasahId")).trim()
      : undefined;

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "File backup (.json) wajib diunggah." },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { success: false, error: "File backup kosong." },
        { status: 400 }
      );
    }

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      return NextResponse.json(
        { success: false, error: "Ukuran file backup melebihi batas maksimal 50 MB." },
        { status: 413 }
      );
    }

    const mode: RestoreMode = modeParam === "REPLACE" ? "REPLACE" : "MERGE";

    let rawParsed: unknown;
    try {
      const text = await file.text();
      rawParsed = JSON.parse(text);
    } catch {
      return NextResponse.json(
        { success: false, error: "File bukan JSON yang valid atau rusak." },
        { status: 400 }
      );
    }

    // Validasi struktur & SHA-256 checksum sebelum otorisasi & transaksi
    const validated = validateBackupEnvelope(rawParsed);

    let actor;
    let targetMadrasahId: string | undefined;

    if (scopeParam === "FULL" && validated.meta.scope === "FULL") {
      actor = await requireSuperadmin();
      targetMadrasahId = undefined;
    } else {
      const guard = await requireMadrasahAdmin(requestedMadrasahId);
      actor = guard.user;
      targetMadrasahId = guard.madrasahId;
    }

    const result = await restoreDatabaseBackup(actor, validated, {
      mode,
      targetMadrasahId,
    });

    revalidatePath("/admin");
    revalidatePath("/admin/teachers");
    revalidatePath("/admin/positions");
    revalidatePath("/admin/settings");
    revalidatePath("/admin/reports");
    revalidatePath("/admin/permits");
    revalidatePath("/admin/journals");
    revalidatePath("/admin/backup");
    revalidatePath("/superadmin");
    revalidatePath("/superadmin/backup");

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (err) {
    console.error("[Backup Restore API] Error:", err);
    const message = err instanceof Error ? err.message : "Gagal melakukan restore database.";
    const status = message.includes("Akses ditolak")
      ? 403
      : message.includes("Sesi tidak valid")
      ? 401
      : 400;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
