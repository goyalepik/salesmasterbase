import type { Metadata } from "next";
import { Inter_Tight } from "next/font/google";
import { loadGeo } from "@/features/geo/storage";
import { GeoApp } from "@/features/geo/ui/geo-app";
import { FoundersOnly } from "@/components/founders-only";
import { AddMonth } from "@/components/add-month";
import { canOpenFounderPages, canOpenGuestPage } from "@/lib/ops-ui/actor";
import "@/features/geo/geo.css";

const sans = Inter_Tight({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-geo" });

export const metadata: Metadata = { title: "Sales Map · EPIK" };
export const dynamic = "force-dynamic";

// Sales Map: where in India the month's sales came from, by state and city. Founders, admins and the guest code.
export default async function GeoPage() {
  if (!(await canOpenGuestPage("/geo"))) return <FoundersOnly title="Sales Map" />;
  const [{ snaps, problem }, founder] = await Promise.all([loadGeo(), canOpenFounderPages()]);
  return (
    <div className={sans.variable}>
      {snaps.length ? <GeoApp snaps={snaps} /> : (
        <div className="geo"><div className="geo-missing"><h1>Sales Map</h1><p>{problem}</p></div></div>
      )}
      {founder ? <AddMonth /> : null}
    </div>
  );
}
