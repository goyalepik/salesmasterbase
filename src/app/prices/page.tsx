import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { FoundersOnly } from "@/components/founders-only";
import { loadPrices } from "@/features/prices/storage";
import { PricesApp } from "@/features/prices/ui/app";
import { canOpenFounderPages } from "@/lib/ops-ui/actor";
import "@/features/market/market.css";
import "@/features/prices/prices.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = { title: "Price Difference Analysis · EPIK" };
export const dynamic = "force-dynamic";

// EPIK's website prices next to other shops, as a dated snapshot. Founders and admins only.
export default async function PricesPage() {
  if (!(await canOpenFounderPages())) return <FoundersOnly title="Price Difference Analysis" />;
  const { snapshot, problem } = await loadPrices();
  return (
    <div className={sans.variable}>
      {snapshot ? <PricesApp snapshot={snapshot} /> : <div className="mi"><div className="mi-missing"><h1>Price Difference Analysis</h1><p>{problem}</p></div></div>}
    </div>
  );
}
