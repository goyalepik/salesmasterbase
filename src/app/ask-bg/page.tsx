import type { Metadata } from "next";
import { headers } from "next/headers";
import { LockKeyhole } from "lucide-react";
import { WORKSPACES } from "@/features/home/workspaces";
import { ASKED_HEADER } from "@/lib/guest";
import "@/features/home/home.css";

export const metadata: Metadata = { title: "Ask BG · EPIK" };

/** What a guest sees instead of any page their code doesn't open. */
export default async function AskPage() {
  const asked = (await headers()).get(ASKED_HEADER) ?? "";
  const title = WORKSPACES.find((w) => asked === w.href || asked.startsWith(`${w.href}/`))?.title ?? "This page";
  return (
    <div className="hm">
      <main className="hm-ask">
        <span className="hm-ask-icon"><LockKeyhole size={24} strokeWidth={1.8} /></span>
        <h1>Ask BG</h1>
        <p>{title} isn&rsquo;t open on your code. Ask BG for access.</p>
        {/* A plain link: the home must load as a full page. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/">Back to home</a>
      </main>
    </div>
  );
}
