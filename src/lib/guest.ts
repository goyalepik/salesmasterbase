// The guest code: someone outside the team sees the whole EPIK home, but opens only GUEST_PAGES. Everything else says "Ask BG".
// An admin makes the code in Settings. It is made from the main access code and a random version, so a new version ends the old code.
// Pure (no "server-only"): the proxy and tests use it too.

import { createHmac, timingSafeEqual } from "node:crypto";
import { personalCode } from "@/lib/team-login";

export const GUEST_COOKIE = "epik_guest";
/** Where the version is kept (integration_settings). No version = no guest can sign in. */
export const GUEST_SETTING = "guest_access";
export type GuestSetting = { version: string | null };

/** The only workspaces a guest can open. */
export const GUEST_PAGES: readonly string[] = ["/geo", "/monitor"];
/** Shown in place of any other page. The proxy passes on the page they asked for in this header. */
export const ASK_PATH = "/ask-bg";
export const ASKED_HEADER = "x-epik-asked";

export const guestCode = (master: string, version: string) => personalCode(master, `guest:${version}`);

const signature = (master: string, version: string) => createHmac("sha256", master).update(`epik-guest-session:${version}`).digest("hex");
export const guestCookieValue = (master: string, version: string) => `${version}.${signature(master, version)}`;

/** The code version inside a signed guest cookie, or null when it is missing or forged. */
export function guestFromCookie(master: string | undefined, cookie: string | undefined): string | null {
  if (!master || master.length < 8 || !cookie) return null;
  const dot = cookie.lastIndexOf(".");
  if (dot < 1) return null;
  const version = cookie.slice(0, dot), given = Buffer.from(cookie.slice(dot + 1)), expected = Buffer.from(signature(master, version));
  return given.length === expected.length && timingSafeEqual(given, expected) ? version : null;
}

/** Guests only look: reading the home and their pages. Anything not listed is refused, so new pages start closed. */
export function guestMayOpen(method: string, path: string): boolean {
  return (method === "GET" || method === "HEAD") && (path === "/" || path === "/epik-team.jpg" || GUEST_PAGES.includes(path));
}
