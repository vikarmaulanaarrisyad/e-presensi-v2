import { NextRequest, NextResponse } from "next/server";
import {
  generateSolutionUserDat,
  getMadrasahByApiKey,
} from "@/server/repositories/fingerprint.repo";
import { auth } from "@/lib/auth";

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");
    const headerKey = request.headers.get("x-api-key");

    let apiKey = headerKey?.trim() || null;
    if (!apiKey && authHeader?.startsWith("Bearer ")) {
      apiKey = authHeader.replace("Bearer ", "").trim();
    }

    let targetMadrasahId: string | null = null;

    if (apiKey) {
      const madrasah = await getMadrasahByApiKey(apiKey);
      if (!madrasah) {
        return NextResponse.json({ error: "API Key tidak valid." }, { status: 403 });
      }
      targetMadrasahId = madrasah.id;
    } else {
      const session = await auth();
      const role = session?.user?.role;
      if (session?.user) {
        if (role !== "ADMIN_MADRASAH" && role !== "SUPERADMIN") {
          return NextResponse.json(
            {
              error:
                "Akses ditolak: Hanya Administrator Madrasah yang dapat mengunduh data mesin fingerprint.",
            },
            { status: 403 }
          );
        }
        if (role === "SUPERADMIN") {
          const queryMadrasahId = request.nextUrl.searchParams.get("madrasahId")?.trim();
          targetMadrasahId = queryMadrasahId || session.user.madrasahId || null;
        } else if (session.user.madrasahId) {
          targetMadrasahId = session.user.madrasahId;
        }
      }
    }

    if (!targetMadrasahId) {
      return NextResponse.json(
        { error: "Akses ditolak: Autentikasi sesi atau API Key diperlukan." },
        { status: 401 }
      );
    }

    const content = await generateSolutionUserDat(targetMadrasahId);

    return new NextResponse(content, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": 'attachment; filename="user.dat"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error: unknown) {
    console.error("API Export Users Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
