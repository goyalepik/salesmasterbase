import { NextResponse, type NextRequest } from "next/server";
import { accessCookieName, accessGate } from "@/lib/access";
import { ASK_PATH, ASKED_HEADER, GUEST_COOKIE } from "@/lib/guest";
import { PERSON_COOKIE } from "@/lib/team-login";

function forward(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-epik-path", request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Claude looks here for a sign-in service when it adds a connector. There is none: say so, instead of sending it to our sign-in page.
  if (path.startsWith("/.well-known/")) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const decision = accessGate({
    mode: process.env.APP_MODE,
    pathname: path,
    accessCode: process.env.DASHBOARD_ACCESS_CODE,
    cookie: request.cookies.get(accessCookieName())?.value,
    personCookie: request.cookies.get(PERSON_COOKIE)?.value,
    guestCookie: request.cookies.get(GUEST_COOKIE)?.value,
    method: request.method,
  });
  if (decision === "allow") return forward(request);
  if (decision === "refuse") {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Live access is not configured." }, { status: 503 });
    }
    return new NextResponse("Live mode is not configured. Set DASHBOARD_ACCESS_CODE to at least 8 characters before opening this workspace.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  if (decision === "ask") {
    // Only a plain page visit gets the page: a button press must never reach the app.
    if (path.startsWith("/api/") || (request.method !== "GET" && request.method !== "HEAD")) return NextResponse.json({ error: "Ask BG for access." }, { status: 403 });
    const headers = new Headers(request.headers);
    headers.set("x-epik-path", ASK_PATH);
    headers.set(ASKED_HEADER, path);
    return NextResponse.rewrite(new URL(ASK_PATH, request.url), { request: { headers } });
  }
  if (path.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/access";
  url.searchParams.set("next", `${path}${request.nextUrl.search}`);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static/|_next/image$).*)"],
};
