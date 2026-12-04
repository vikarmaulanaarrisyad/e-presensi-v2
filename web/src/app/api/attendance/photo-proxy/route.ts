import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getGoogleOAuth2Client } from "@/lib/google-drive";
import { auth } from "@/lib/auth";
import { google } from "googleapis";

export const dynamic = "force-dynamic";

const ALLOWED_IMAGE_HOSTS = new Set([
  "lh3.googleusercontent.com",
  "drive.google.com",
]);

function extractDriveFileId(rawUrl: string): string | null {
  const lh3Match = rawUrl.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
  const driveMatch = rawUrl.match(
    /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([a-zA-Z0-9_-]+)/
  );
  if (lh3Match) return lh3Match[1];
  if (driveMatch) return driveMatch[1];
  return null;
}

/**
 * Proxy route for attendance selfie photos
 * Enforces authentication, domain allowlisting (SSRF prevention), and strict multi-tenant authorization
 */
export async function GET(req: NextRequest) {
  try {
    // 0. Strict authentication check
    const session = await auth();
    const sessionUser = session?.user as
      | {
          id: string;
          role: "SUPERADMIN" | "ADMIN_MADRASAH" | "KEPALA_MADRASAH" | "TEACHER";
          madrasahId?: string | null;
        }
      | undefined;

    if (!sessionUser || !sessionUser.id) {
      return new NextResponse("Unauthorized: Sesi login diperlukan untuk mengakses foto.", {
        status: 401,
      });
    }

    const { searchParams } = new URL(req.url);
    const targetUrl = searchParams.get("url");
    const isDownload = searchParams.get("download") === "true";

    if (!targetUrl) {
      return new NextResponse("Parameter URL tidak ditemukan.", { status: 400 });
    }

    // 1. Handle Data URL (Base64 raster images only; reject SVG to prevent XSS)
    if (targetUrl.startsWith("data:image/")) {
      const matches = targetUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
      if (!matches) {
        return new NextResponse("Format base64 gambar tidak valid.", { status: 400 });
      }

      const ext = matches[1] === "jpeg" ? "jpg" : matches[1];
      const mimeType = `image/${matches[1] === "jpg" ? "jpeg" : matches[1]}`;
      const imageBuffer = Buffer.from(matches[2], "base64");

      return new NextResponse(imageBuffer, {
        status: 200,
        headers: {
          "Content-Type": mimeType,
          "Content-Length": String(imageBuffer.length),
          "Cache-Control": "private, max-age=3600",
          "X-Content-Type-Options": "nosniff",
          ...(isDownload && {
            "Content-Disposition": `attachment; filename="presensi-${Date.now()}.${ext}"`,
          }),
        },
      });
    }

    // 2. Strict URL & Host Allowlist (SSRF prevention)
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(targetUrl);
    } catch {
      return new NextResponse("URL foto tidak valid.", { status: 400 });
    }

    if (parsedUrl.protocol !== "https:" || !ALLOWED_IMAGE_HOSTS.has(parsedUrl.hostname)) {
      return new NextResponse("Domain URL foto tidak diizinkan.", { status: 403 });
    }

    const fileId = extractDriveFileId(targetUrl);
    if (!fileId || fileId.length < 15) {
      return new NextResponse("ID file Google Drive tidak valid.", { status: 400 });
    }

    // 3. Multi-tenant ownership & authorization check for the requested fileId (attendance, permits & journals)
    let ownerMadrasahId: string | null = sessionUser.madrasahId ?? null;

    if (sessionUser.role === "TEACHER") {
      const [ownLog, ownPermit, ownJournal] = await Promise.all([
        prisma.attendanceLog.findFirst({
          where: {
            userId: sessionUser.id,
            OR: [
              { checkInPhotoUrl: { contains: fileId } },
              { checkOutPhotoUrl: { contains: fileId } },
            ],
          },
          select: { madrasahId: true },
        }),
        prisma.permitRequest.findFirst({
          where: {
            userId: sessionUser.id,
            attachmentUrl: { contains: fileId },
          },
          select: { madrasahId: true },
        }),
        prisma.teachingJournal.findFirst({
          where: {
            userId: sessionUser.id,
            photoUrl: { contains: fileId },
          },
          select: { madrasahId: true },
        }),
      ]);

      if (!ownLog && !ownPermit && !ownJournal) {
        return new NextResponse("Akses ditolak: Foto bukan milik akun Anda.", { status: 403 });
      }
      ownerMadrasahId =
        ownLog?.madrasahId ?? ownPermit?.madrasahId ?? ownJournal?.madrasahId ?? ownerMadrasahId;
    } else if (sessionUser.role === "ADMIN_MADRASAH") {
      if (!sessionUser.madrasahId) {
        return new NextResponse("Akses ditolak: Madrasah tidak ditemukan.", { status: 403 });
      }
      const [tenantLog, tenantPermit, tenantJournal] = await Promise.all([
        prisma.attendanceLog.findFirst({
          where: {
            madrasahId: sessionUser.madrasahId,
            OR: [
              { checkInPhotoUrl: { contains: fileId } },
              { checkOutPhotoUrl: { contains: fileId } },
            ],
          },
          select: { madrasahId: true },
        }),
        prisma.permitRequest.findFirst({
          where: {
            madrasahId: sessionUser.madrasahId,
            attachmentUrl: { contains: fileId },
          },
          select: { madrasahId: true },
        }),
        prisma.teachingJournal.findFirst({
          where: {
            madrasahId: sessionUser.madrasahId,
            photoUrl: { contains: fileId },
          },
          select: { madrasahId: true },
        }),
      ]);

      if (!tenantLog && !tenantPermit && !tenantJournal) {
        return new NextResponse("Akses ditolak: Foto tidak ditemukan pada madrasah Anda.", {
          status: 403,
        });
      }
      ownerMadrasahId = sessionUser.madrasahId;
    } else if (sessionUser.role === "SUPERADMIN") {
      const [anyLog, anyPermit, anyJournal] = await Promise.all([
        prisma.attendanceLog.findFirst({
          where: {
            OR: [
              { checkInPhotoUrl: { contains: fileId } },
              { checkOutPhotoUrl: { contains: fileId } },
            ],
          },
          select: { madrasahId: true },
        }),
        prisma.permitRequest.findFirst({
          where: {
            attachmentUrl: { contains: fileId },
          },
          select: { madrasahId: true },
        }),
        prisma.teachingJournal.findFirst({
          where: {
            photoUrl: { contains: fileId },
          },
          select: { madrasahId: true },
        }),
      ]);
      ownerMadrasahId = anyLog?.madrasahId ?? anyPermit?.madrasahId ?? anyJournal?.madrasahId ?? null;
    }

    const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB cap to prevent OOM on shared hosting

    // 4. Try fetching from Google CDN without Referer
    try {
      const cdnUrl = `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`;

      const fetchRes = await fetch(cdnUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(10000),
      });

      if (fetchRes.ok) {
        const contentType = fetchRes.headers.get("content-type") || "image/jpeg";
        const contentLen = Number(fetchRes.headers.get("content-length") || 0);
        if (
          contentType.startsWith("image/") &&
          !contentType.includes("svg") &&
          contentLen <= MAX_IMAGE_BYTES
        ) {
          const arrayBuffer = await fetchRes.arrayBuffer();
          if (arrayBuffer.byteLength <= MAX_IMAGE_BYTES) {
            const buffer = Buffer.from(arrayBuffer);

            return new NextResponse(buffer, {
              status: 200,
              headers: {
                "Content-Type": contentType,
                "Content-Length": String(buffer.length),
                "Cache-Control": "private, max-age=3600",
                "X-Content-Type-Options": "nosniff",
                ...(isDownload && {
                  "Content-Disposition": `attachment; filename="presensi-${Date.now()}.jpg"`,
                }),
              },
            });
          }
        }
      }
    } catch (cdnErr) {
      console.warn("Direct CDN fetch failed, trying Drive API fallback:", cdnErr);
    }

    // 5. Fallback: Google Drive API scoped STRICTLY to the owning madrasah's OAuth token
    if (ownerMadrasahId) {
      try {
        const madrasah = await prisma.madrasah.findFirst({
          where: {
            id: ownerMadrasahId,
            googleDriveEnabled: true,
            googleDriveRefreshToken: { not: null },
          },
          select: {
            googleDriveRefreshToken: true,
          },
        });

        if (madrasah?.googleDriveRefreshToken) {
          const oauth2Client = getGoogleOAuth2Client();
          oauth2Client.setCredentials({
            refresh_token: madrasah.googleDriveRefreshToken,
          });

          const drive = google.drive({ version: "v3", auth: oauth2Client });
          const fileRes = await drive.files.get(
            { fileId, alt: "media" },
            { responseType: "arraybuffer" }
          );

          const resContentType =
            (fileRes.headers?.["content-type"] as string | undefined) || "image/jpeg";

          if (fileRes.data && resContentType.startsWith("image/") && !resContentType.includes("svg")) {
            const buffer = Buffer.from(fileRes.data as ArrayBuffer);
            return new NextResponse(buffer, {
              status: 200,
              headers: {
                "Content-Type": resContentType,
                "Content-Length": String(buffer.length),
                "Cache-Control": "private, max-age=3600",
                "X-Content-Type-Options": "nosniff",
                ...(isDownload && {
                  "Content-Disposition": `attachment; filename="presensi-${Date.now()}.jpg"`,
                }),
              },
            });
          }
        }
      } catch (driveApiErr) {
        console.warn("Drive API fallback failed:", driveApiErr);
      }
    }

    // 6. Fallback 2: Google Drive direct view endpoint
    try {
      const ucUrl = `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`;
      const ucRes = await fetch(ucUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(10000),
      });
      const contentType = ucRes.headers.get("content-type") || "";
      const contentLen = Number(ucRes.headers.get("content-length") || 0);
      if (
        ucRes.ok &&
        contentType.startsWith("image/") &&
        !contentType.includes("svg") &&
        contentLen <= MAX_IMAGE_BYTES
      ) {
        const arrayBuffer = await ucRes.arrayBuffer();
        if (arrayBuffer.byteLength <= MAX_IMAGE_BYTES) {
          const buffer = Buffer.from(arrayBuffer);
          return new NextResponse(buffer, {
            status: 200,
            headers: {
              "Content-Type": contentType,
              "Content-Length": String(buffer.length),
              "Cache-Control": "private, max-age=3600",
              "X-Content-Type-Options": "nosniff",
              ...(isDownload && {
                "Content-Disposition": `attachment; filename="presensi-${Date.now()}.jpg"`,
              }),
            },
          });
        }
      }
    } catch {
      // ignore
    }

    return new NextResponse("Foto tidak dapat dimuat dari Google Drive.", { status: 404 });
  } catch (error: unknown) {
    console.error("Error in photo-proxy route:", error);
    return new NextResponse("Internal Server Error saat memuat foto.", { status: 500 });
  }
}
