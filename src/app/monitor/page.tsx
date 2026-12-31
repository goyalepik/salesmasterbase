import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { loadIsm } from "@/features/ism/storage";
import { IsmApp } from "@/features/ism/ui/app";
import { FoundersOnly } from "@/components/founders-only";
import { AddMonth } from "@/components/add-month";
import { canOpenFounderPages, canOpenGuestPage } from "@/lib/ops-ui/actor";
import "@/features/ism/ism.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-serif" });

export const metadata: Metadata = { title: "Intelligent Sales Monitoring · EPIK" };
export const dynamic = "force-dynamic";

// Intelligent Sales Monitoring: month by month for founders and investors. Admins and the guest code: it holds margins, costs and EBITDA.
export default async function MonitorPage() {
  if (!(await canOpenGuestPage("/monitor"))) return <FoundersOnly title="Intelligent Sales Monitoring" />;
  const [{ snaps, problem }, founder] = await Promise.all([loadIsm(), canOpenFounderPages()]);
  return (
    <div className={`${sans.variable} ${mono.variable} ${serif.variable}`}>
      {snaps.length ? <IsmApp snaps={snaps} /> : (
        <div className="ism"><div className="ism-missing"><h1>Intelligent Sales Monitoring</h1><p>{problem}</p></div></div>
      )}
      {founder ? <AddMonth /> : null}
    </div>
  );
}
