import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getGoogleDriveAuthUrl } from "@/lib/google-drive";

function getSafeRedirectOrigin(request: NextRequest): string {
  if (process.env.NEXTAUTH_URL && !process.env.NEXTAUTH_URL.includes("localhost")) {
    return process.env.NEXTAUTH_URL.replace(/\/$/, "");
  }
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
  if (forwardedHost && !forwardedHost.includes("0.0.0.0")) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return (process.env.NEXTAUTH_URL || new URL(request.url).origin).replace(/\/$/, "");
}

export async function GET(request: NextRequest) {
  const baseUrl = getSafeRedirectOrigin(request);
  try {
    const session = await auth();
    const user = session?.user as
      | { id: string; role: string; madrasahId?: string | null }
      | undefined;

    if (!user || (user.role !== "ADMIN_MADRASAH" && user.role !== "SUPERADMIN")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const searchParams = request.nextUrl.searchParams;
    let targetMadrasahId = user.madrasahId;

    if (user.role === "SUPERADMIN") {
      const queryMadrasahId = searchParams.get("madrasahId");
      if (queryMadrasahId && queryMadrasahId.trim().length > 0) {
        targetMadrasahId = queryMadrasahId.trim();
      }
    } else if (user.role === "ADMIN_MADRASAH") {
      targetMadrasahId = user.madrasahId;
    }

    if (!targetMadrasahId) {
      return NextResponse.json({ error: "Madrasah ID diperlukan." }, { status: 400 });
    }

    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return NextResponse.redirect(`${baseUrl}/admin/settings?drive_error=missing_credentials`);
    }

    const authUrl = getGoogleDriveAuthUrl(targetMadrasahId, user.id);
    return NextResponse.redirect(authUrl);
  } catch (error: unknown) {
    console.error("Google Drive Auth Route Error:", error);
    return NextResponse.redirect(`${baseUrl}/admin/settings?drive_error=auth_failed`);
  }
}
