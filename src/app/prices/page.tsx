import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { FoundersOnly } from "@/components/founders-only";
import { CHOICES_KEY, type Choices } from "@/features/prices/domain";
import { loadPrices } from "@/features/prices/storage";
import { PricesApp } from "@/features/prices/ui/app";
import { readSetting } from "@/lib/app-setting";
import { canOpenFounderPages } from "@/lib/ops-ui/actor";
import "@/features/market/market.css";
import "@/features/prices/prices.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = { title: "Price Difference Analysis · EPIK" };
export const dynamic = "force-dynamic";

// EPIK's website prices next to other shops, as a dated snapshot. Founders and admins only.
export default async function PricesPage() {
  if (!(await canOpenFounderPages())) return <FoundersOnly title="Price Difference Analysis" />;
  const [{ snapshot, problem }, choices] = await Promise.all([loadPrices(), readSetting<Choices>(CHOICES_KEY).catch(() => null)]);
  return (
    <div className={sans.variable}>
      {snapshot ? <PricesApp snapshot={snapshot} saved={choices ?? {}} /> : <div className="mi"><div className="mi-missing"><h1>Price Difference Analysis</h1><p>{problem}</p></div></div>}
    </div>
  );
}
