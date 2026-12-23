import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import { FoundersOnly } from "@/components/founders-only";
import { readPeriod, type Period } from "@/features/posthog/domain";
import { loadAnalysis } from "@/features/posthog/load";
import { PostHogApp, PostHogWaiting, type Tab } from "@/features/posthog/ui/app";
import { canOpenFounderPages } from "@/lib/ops-ui/actor";
import "@/features/market/market.css";
import "@/features/posthog/posthog.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = { title: "PostHog Analysis · EPIK" };
export const dynamic = "force-dynamic";
export const maxDuration = 180;

async function Numbers({ tab, days }: { tab: Tab; days: Period }) {
  return <PostHogApp loaded={await loadAnalysis(days)} tab={tab} days={days} />;
}

// Website drop-off and what shoppers tell us, read from PostHog. Founders and admins only.
export default async function PostHogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await canOpenFounderPages())) return <FoundersOnly title="PostHog Analysis" />;
  const { r, t } = await searchParams;
  const days = readPeriod(r), tab: Tab = t === "transcripts" ? "transcripts" : "dropoff";
  return (
    <div className={sans.variable}>
      <Suspense key={days} fallback={<PostHogWaiting tab={tab} days={days} />}><Numbers tab={tab} days={days} /></Suspense>
    </div>
  );
}
