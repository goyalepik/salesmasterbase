import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { FoundersOnly } from "@/components/founders-only";
import { loadCallRate } from "@/features/call-rate/storage";
import { CallRateApp } from "@/features/call-rate/ui/app";
import { canOpenFounderPages } from "@/lib/ops-ui/actor";
import "@/features/market/market.css";
import "@/features/prices/prices.css";
import "@/features/call-rate/call-rate.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = { title: "Open call rate for KAUSTABH · EPIK" };
export const dynamic = "force-dynamic";

// Call requests from the Cockpit calls page, kept up to date from PostHog. Holds shoppers' phone numbers: founders and admins only.
export default async function CallRatePage() {
  if (!(await canOpenFounderPages())) return <FoundersOnly title="Open call rate for KAUSTABH" />;
  const { snapshot, problem } = await loadCallRate();
  return (
    <div className={sans.variable}>
      {snapshot ? <CallRateApp data={snapshot} /> : <div className="mi"><div className="mi-missing"><h1>Open call rate for KAUSTABH</h1><p>{problem}</p></div></div>}
    </div>
  );
}
