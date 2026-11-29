import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "addisvenue_session";

/** Route prefixes that require a signed-in session. Role checks happen in the gates and APIs. */
const PROTECTED = [
  "/admin",
  "/vendor",
  "/manager",
  "/my-event",
  "/my-bookings",
  "/my-inquiries",
  "/my-payments",
  "/saved",
  "/profile",
  "/settings",
  "/notifications",
  "/payments",
  "/bookings",
  "/inquiries",
];

// Public sub-routes that sit under protected prefixes.
const OPEN = ["/admin/login", "/vendor/sign-in", "/vendor/apply"];

function matches(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (OPEN.some((p) => matches(pathname, p))) return NextResponse.next();
  if (!PROTECTED.some((p) => matches(pathname, p))) return NextResponse.next();
  if (req.cookies.get(SESSION_COOKIE)?.value) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?redirect=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
