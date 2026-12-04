import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { loadMarket } from "@/features/market/storage";
import { MarketApp } from "@/features/market/ui/app";
import { buildShelf } from "@/features/market/shelf";
import { FoundersOnly } from "@/components/founders-only";
import { canOpenFounderPages } from "@/lib/ops-ui/actor";
import "@/features/market/market.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = { title: "Market Intel · EPIK" };
export const dynamic = "force-dynamic";

// Market Intel: which categories EPIK Life should sell through partner stores, every number cited.
export default async function MarketPage() {
  if (!(await canOpenFounderPages())) return <FoundersOnly title="Market Intel" />;
  const { report, problem } = await loadMarket();
  // The raw Amazon and Flipkart listings stay on the server; the page gets the worked-out summary.
  const shelf = buildShelf(report?.marketplaces ?? []);
  const lean = report ? { ...report, marketplaces: undefined } : null;
  return (
    <div className={sans.variable}>
      {lean ? <MarketApp report={lean} shelf={shelf} /> : (
        <div className="mi"><div className="mi-missing"><h1>Market Intel</h1><p>{problem}</p></div></div>
      )}
    </div>
  );
}
