import { Suspense, type CSSProperties } from "react";
import { Inter, Instrument_Serif } from "next/font/google";
import { ArrowUpRight, Boxes, Gauge, ChartNoAxesCombined, ChartPie, Filter, Headset, KanbanSquare, LockKeyhole, MapPinned, PackageCheck, Plus, ScanSearch, Telescope, ShieldCheck, Sparkles, type LucideIcon, PhoneMissed, Scale } from "lucide-react";
import { EpikLogo } from "@/features/brand/epik-logo";
import { metricsFor } from "@/lib/ops-ui/cached";
import { loadOps } from "@/lib/ops-ui/load";
import { GUEST_PAGES } from "@/lib/guest";
import { CardGrid } from "./card-grid";
import { quoteOfTheDay } from "./quotes";
import { COMING_SOON, WORKSPACES, type Workspace } from "./workspaces";
import { TrackerStat } from "./tracker-stat";

const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["italic"], variable: "--font-serif" });
const sans = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-sans" });

const ICON: Record<Workspace["id"], LucideIcon> = { ops: PackageCheck, hq: Gauge, ims: Boxes, tracker: KanbanSquare, insights: ChartNoAxesCombined, mis: ChartPie, monitor: ScanSearch, market: Telescope, posthog: Filter, prices: Scale, calls: PhoneMissed, geo: MapPinned, support: Headset, assistant: Sparkles, admin: ShieldCheck };

function greeting(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(now));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** The EPIK home: a quote for the day and a card per workspace. Hover a card for a short brief. */
export async function HomePage({ name, guest = false }: { name: string; /** Signed in with the guest code: cards they can't open show a lock. */ guest?: boolean; mode: "demo" | "live" | "blocked" }) {
  const now = new Date();
  const first = name === "Dashboard" ? null : name.split(" ")[0];
  const quote = quoteOfTheDay(now);

  return (
    <div className={`hm ${serif.variable} ${sans.variable}`}>
      <main className="hm-page">
        <EpikLogo height={34} className="hm-logo" />

        <p className="hm-hello">{greeting(now)}{first ? `, ${first}` : ""}</p>
        <blockquote className="hm-quote">
          <p>&ldquo;{quote.text}&rdquo;</p>
          <cite>{quote.by ?? "Team EPIK"}</cite>
        </blockquote>

        <CardGrid>
          {WORKSPACES.map((w, i) => {
            const Icon = ICON[w.id], locked = guest && !GUEST_PAGES.includes(w.href);
            const stat = w.id === "ops" ? <Suspense fallback={null}><OpsStat /></Suspense> : w.id === "tracker" ? <TrackerStat /> : null;
            return (
              <a key={w.id} href={w.href} className={`hm-card${locked ? " is-locked" : ""}`} title={locked ? "Ask BG" : undefined} style={{ "--accent": w.accent, "--i": i } as CSSProperties}>
                <span className="hm-card-top">
                  <span className="hm-icon"><Icon size={20} strokeWidth={1.8} /></span>
                  <span className="hm-go" aria-hidden="true">{locked ? <LockKeyhole size={14} strokeWidth={2} /> : <ArrowUpRight size={16} strokeWidth={2} />}</span>
                </span>
                <span className="hm-card-body">
                  <b className="hm-card-title">{w.title}</b>
                  <span className="hm-fold hm-desc"><span>{w.description}</span></span>
                  <span className="hm-fold hm-brief">
                    <ul aria-label={`In ${w.title}`}>
                      {w.brief.map((line) => <li key={line}>{line}</li>)}
                    </ul>
                  </span>
                  {stat ? <span className="hm-stat"><i aria-hidden="true" />{stat}</span> : null}
                </span>
              </a>
            );
          })}
          <div className="hm-card is-soon" style={{ "--i": WORKSPACES.length } as CSSProperties}>
            <span className="hm-card-top"><span className="hm-icon"><Plus size={20} strokeWidth={1.8} /></span></span>
            <span className="hm-card-body">
              <b className="hm-card-title">More coming</b>
              <span className="hm-soon-list">{COMING_SOON.map((s) => <span key={s}>{s}</span>)}</span>
            </span>
          </div>
        </CardGrid>
      </main>
    </div>
  );
}

async function OpsStat() {
  const ops = await loadOps();
  if (ops.kind !== "ready") return null;
  const p = (await metricsFor(ops.store)).pipeline;
  const open = p.awaiting_payment + p.awaiting_inventory + p.awaiting_stock + p.ready_to_dispatch + p.out_for_delivery + p.on_hold;
  return <>{open} open orders</>;
}
