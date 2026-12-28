import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";
import { accessCookieName, cookieMatchesCode } from "@/lib/access";
import { readSetting } from "@/lib/app-setting";
import { readEnv } from "@/lib/env";
import { GUEST_COOKIE, GUEST_PAGES, GUEST_SETTING, guestFromCookie, type GuestSetting } from "@/lib/guest";
import { getOpsStore } from "@/lib/ops";
import type { Actor } from "@/lib/ops/service";
import type { Person } from "@/lib/ops/types";
import { PERSON_COOKIE, personFromCookie, spacesFor } from "@/lib/team-login";
import { appRoleForPerson, ROLE_COOKIE, roleFromCookie, serviceRolesFor, type AppRole } from "@/lib/app-roles";
import type { SpaceId } from "@/lib/spaces";

export const ACTOR_COOKIE = "epik_actor";
export const DEFAULT_ACTOR = "Dashboard";

/** Letters, digits, spaces and a little punctuation. Max 40 characters. Empty means "use the default". */
export function cleanActorName(raw: unknown): string {
  const text = typeof raw === "string" ? raw : "";
  return text.replace(/[^\p{L}\p{N} .'-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);
}

export type Session =
  /** Signed in with the main code (or demo mode): the role picked with the switch at the top, named by "Acting as". */
  | { kind: "admin"; person: null; name: string; spaces: SpaceId[]; role: AppRole }
  /** Signed in with a personal code: their name, their role (fixed), their buttons. */
  | { kind: "person"; person: Person; name: string; spaces: SpaceId[]; role: AppRole }
  /** Signed in with the guest code: the home and GUEST_PAGES, no buttons. */
  | { kind: "guest"; person: null; name: string; spaces: SpaceId[]; role: AppRole }
  /** Not signed in, a guest code that was replaced, or a personal sign-in for someone no longer on the Team roles list. */
  | { kind: "removed"; person: null; name: string; spaces: SpaceId[]; role: AppRole };

const REMOVED: Session = { kind: "removed", person: null, name: "Signed out", spaces: [], role: "sales" };

/** On the live site the main code's own cookie is what makes someone admin, never the lack of another sign-in. */
function hasMainCode(cookie: string | undefined): boolean {
  const env = readEnv();
  return (env.mode.ok && env.mode.mode === "demo") || cookieMatchesCode(cookie, env.dashboardAccessCode ?? "");
}

async function guestSession(version: string): Promise<Session> {
  const setting = await readSetting<GuestSetting>(GUEST_SETTING).catch(() => null);
  return setting?.version === version ? { kind: "guest", person: null, name: DEFAULT_ACTOR, spaces: [], role: "sales" } : REMOVED;
}

const ALL: SpaceId[] = ["command", "sales", "payments", "inventory", "delivery"];

/** Who is using the dashboard right now. Read once per request. */
export const currentSession = cache(async (): Promise<Session> => {
  const jar = await cookies();
  const label = jar.get(ACTOR_COOKIE)?.value;
  const name = cleanActorName(label ? decodeURIComponent(label) : "") || DEFAULT_ACTOR;
  const secret = roleSecret();
  const id = personFromCookie(readEnv().dashboardAccessCode ?? undefined, jar.get(PERSON_COOKIE)?.value);
  if (!id && !hasMainCode(jar.get(accessCookieName())?.value)) {
    const guest = guestFromCookie(readEnv().dashboardAccessCode ?? undefined, jar.get(GUEST_COOKIE)?.value);
    return guest ? guestSession(guest) : REMOVED;
  }
  if (!id) return { kind: "admin", person: null, name, spaces: ALL, role: roleFromCookie(secret, jar.get(ROLE_COOKIE)?.value) ?? "admin" };
  const store = await getOpsStore();
  const person = store ? (await store.people().catch(() => [])).find((p) => p.slackUserId === id) ?? null : null;
  if (!person || !person.roles.length) return REMOVED;
  return { kind: "person", person, name: person.name, spaces: spacesFor(person.roles), role: appRoleForPerson(person.roles) };
});

/** Signs the role cookie: the dashboard access code, or a fixed local key in demo mode. */
export function roleSecret(): string {
  return readEnv().dashboardAccessCode || "epik-local-demo-role";
}

export async function actorName(): Promise<string> {
  return (await currentSession()).name;
}

/**
 * The person pressing buttons on the dashboard. A personal sign-in carries their Slack ID, so the service checks
 * their roles exactly as it does for Slack buttons. The main code (admin) can press everything.
 */
export async function currentActor(): Promise<Actor> {
  const session = await currentSession();
  if (session.kind === "person") return { name: session.person.name, slackUserId: session.person.slackUserId };
  if (session.kind === "guest") return { name: "Guest", slackUserId: "GUEST", roles: [] };
  if (session.kind === "removed") return { name: "Removed user", slackUserId: "REMOVED", roles: [] };
  return { name: session.name, slackUserId: null, roles: serviceRolesFor(session.role) };
}

/**
 * Founder pages (MIS, Sales Monitoring, Market Intel): the main access code whatever the role switch shows
 * (the switch only changes the view), or a person whose personal code carries the Admin role.
 */
export async function canOpenFounderPages(): Promise<boolean> {
  const session = await currentSession();
  return session.kind === "admin" || (session.kind === "person" && session.role === "admin");
}

/** Founder pages a guest code also opens. */
export async function canOpenGuestPage(path: string): Promise<boolean> {
  return (GUEST_PAGES.includes(path) && (await currentSession()).kind === "guest") || canOpenFounderPages();
}

/** Admin pages (Settings): the main code, or a person with the Admin role. */
export async function isAdmin(): Promise<boolean> {
  const session = await currentSession();
  return session.role === "admin" && session.kind !== "removed";
}
