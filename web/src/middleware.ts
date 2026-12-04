import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Session cookie detection (compatible with both http and https NextAuth v5 cookies)
  const sessionToken =
    request.cookies.get("authjs.session-token")?.value ||
    request.cookies.get("__Secure-authjs.session-token")?.value ||
    request.cookies.get("next-auth.session-token")?.value ||
    request.cookies.get("__Secure-next-auth.session-token")?.value;

  const isProtectedAdminPage =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/superadmin");
  const isProtectedGuruPage =
    pathname.startsWith("/guru") && !pathname.startsWith("/guru/login");

  // If this is a Server Action request, bypass page-level redirect so Next.js receives a valid RSC payload
  // Server Actions handle authentication and return structured error messages via requireAuth()
  if (request.headers.has("next-action")) {
    return NextResponse.next();
  }

  // If visiting protected admin/superadmin page without any session cookie, redirect to /login
  if (isProtectedAdminPage && !sessionToken) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // If visiting protected guru mobile page without any session cookie, redirect to /guru/login
  if (isProtectedGuruPage && !sessionToken) {
    const loginUrl = new URL("/guru/login", request.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Note: Do NOT blindly redirect /login or /guru/login based on cookie presence alone,
  // because an expired JWT cookie would cause an infinite redirect loop with server-side auth().
  // Authenticated redirects are handled safely in /login and /guru/login Server Components via auth().

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/superadmin/:path*",
    "/guru/:path*",
    "/guru",
  ],
};
