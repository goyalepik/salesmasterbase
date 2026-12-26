// Turns PostHog's answers into reasons people leave. A reason shows only when the numbers in these days support it. No network here, so it is easy to test.
import { duration, int, pct, rate } from "./domain";

export type Side = { label: string; part: number; whole: number };
/** seen = we watched them stop there. likely = a clear gap between similar people. hint = it fits, but other things could explain it. */
export type Sure = "seen" | "likely" | "hint";
export type Reason = {
  id: string; group: "stopped" | "never"; title: string; people: number; /** What the people number counts. */ unit: string; line: string;
  what: string; sides: Side[]; sure: Sure; doubt: string; fix: string; more: string[]; list?: { title: string; rows: { name: string; people: number; note: string }[] }; link: string;
};
export type Stop = { label: string; people: number; reason: string | null };
export type NotIt = { title: string; line: string };
export type Why = { wanted: number; paid: number; stops: Stop[]; reasons: Reason[]; not: NotIt[]; short: string[] };

export const SURE: Record<Sure, string> = { seen: "Seen directly", likely: "Likely cause", hint: "A hint" };

/** How many standard errors apart two shares are. Above 2 is unlikely to be luck, above 3 very unlikely. */
export function apart(a: Side, b: Side): number {
  if (a.whole < 30 || b.whole < 30) return 0;
  const p = (a.part + b.part) / (a.whole + b.whole), spread = Math.sqrt(p * (1 - p) * (1 / a.whole + 1 / b.whole));
  return spread > 0 ? (a.part / a.whole - b.part / b.whole) / spread : 0;
}
/** Chance of at least this many heads in fair coin tosses. */
export function luck(heads: number, tosses: number): number {
  let ways = 1, sum = 0;
  for (let k = 0; k <= tosses; k++) { if (k >= heads) sum += ways; ways = (ways * (tosses - k)) / (k + 1); }
  return sum / 2 ** tosses;
}
const share = (s: Side) => rate(s.part, s.whole) ?? 0;

type Rows = unknown[][];
export type Answers = Record<"furthest" | "numberBox" | "address" | "change" | "payment" | "landing" | "homeAds" | "idle" | "pace" | "talk" | "noCall" | "speed" | "surprise" | "soldOut" | "price", unknown>;
const rows = (v: unknown): Rows => (Array.isArray(v) ? (v as Rows) : []);
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const add = (all: Rows, column: number, keep: (r: unknown[]) => boolean = () => true) => all.filter(keep).reduce((t, r) => t + num(r[column]), 0);
const yes = (v: unknown) => v === true || v === "true" || num(v) === 1;

export function readWhy(a: Answers, links: Record<keyof Answers, string>): Why {
  const far = rows(a.furthest), at = (step: string) => add(far, 3, (r) => r[0] === step);
  const wanted = add(far, 3), paid = at("paid"), reasons: Reason[] = [], not: NotIt[] = [];
  const put = (when: boolean, r: Reason) => { if (when) reasons.push(r); };

  // Stopped on the way to paying.
  const past = (r: unknown[]) => !["none", "number", "code"].includes(String(r[0]));
  const guest: Side = { label: "Had to give a number", part: add(far, 3, (r) => !yes(r[2]) && past(r)), whole: add(far, 3, (r) => !yes(r[2])) };
  const known: Side = { label: "Already logged in", part: add(far, 3, (r) => yes(r[2]) && past(r)), whole: add(far, 3, (r) => yes(r[2])) };
  const [box] = rows(a.numberBox), seconds = num(box?.[0]), closed = num(box?.[1]);
  put(at("number") >= 20, {
    id: "number", group: "stopped", title: "The phone number box turns them away", people: at("number"), unit: "stopped here", link: links.furthest,
    line: closed >= 20 ? `Half of those who close the box do it within ${duration(seconds)}. They see it and leave.` : "They tapped Buy now, saw the box and left.",
    what: "Share who reached checkout", sides: [guest, known], sure: "seen",
    doubt: "Some only wanted to see what happens after Buy now. People already logged in know EPIK, so part of the gap is trust, not the box.",
    fix: "Show the delivery date and final price first, and ask for the number after that. Say why it is needed: “For delivery updates only”.",
    more: at("code") ? [`Another ${int(at("code"))} asked for the code but never reached checkout.`] : [],
  });

  const addr = rows(a.address), saved = (label: string, browser: string): Side => ({ label, part: add(addr, 2, (r) => r[0] === browser), whole: add(addr, 1, (r) => r[0] === browser) });
  const stuck = add(addr, 3), located = add(addr, 4), locatedStuck = add(addr, 5);
  const turn = rows(a.change), when = (after: boolean): Side => ({ label: "", part: add(turn, 3, (r) => r[0] === "true" && yes(r[1]) === after), whole: add(turn, 2, (r) => r[0] === "true" && yes(r[1]) === after) });
  const worse = apart(when(false), when(true)) >= 2;
  put(at("checkout") >= 20, {
    id: "address", group: "stopped", title: "The address step loses people ready to order", people: at("checkout"), unit: "stopped here", link: links.address,
    line: stuck ? `Since the new checkout of 19 Dec, ${int(stuck)} people pressed Place Order but never got an address saved.` : "They opened checkout and never saved an address.",
    what: "Share who saved an address", sides: [saved("Inside Instagram or Facebook", "true"), saved("Normal browser", "false"), saved("EPIK app", "app")].filter((s) => s.whole >= 30), sure: "seen",
    doubt: "Some open checkout only to see the final price or offers.",
    fix: "Ask for the pincode first and fill in the city. When Place Order is pressed with no address, open the address form and mark what is missing.",
    more: [...(worse ? [`It got worse inside Instagram and Facebook after the new checkout: ${pct(share(when(false)))} saved an address in the 6 days before it, ${pct(share(when(true)))} in the 6 days after.`] : []), ...(located ? [`${int(located)} people tapped “Use my current location”. ${int(locatedStuck)} of them (${pct(rate(locatedStuck, located))}) never got an address saved. Test that button on a phone, inside Instagram too.`] : [])],
  });

  // Payment: compare only people who came from the same ads, or the audience would explain the gap.
  const pay = rows(a.payment), money = (label: string, keep: (r: unknown[]) => boolean): Side => ({ label, part: add(pay, 6, keep), whole: add(pay, 5, keep) });
  const inside = money("Inside Instagram or Facebook", (r) => r[0] === "true" && yes(r[1])), outside = money("Same ads, normal browser", (r) => r[0] === "false" && yes(r[1]));
  const allInside = money("", (r) => r[0] === "true"), gapInside = apart(outside, inside);
  put(gapInside >= 2 && allInside.whole - allInside.part >= 20, {
    id: "inapp", group: "stopped", title: "Hardly anyone pays inside Instagram or Facebook", people: allInside.whole - allInside.part, unit: "reached the payment page, did not pay", link: links.payment,
    line: `${int(allInside.whole)} people went to pay from inside those apps. ${int(allInside.part)} paid.`,
    what: "Share who paid, visitors from Instagram and Facebook ads only", sides: [inside, outside], sure: gapInside >= 3 ? "likely" : "hint",
    doubt: "People who leave the app to use a normal browser may be keener. PostHog cannot see inside the payment page, so test one UPI payment from an Instagram ad to be sure.",
    fix: "At checkout inside Instagram or Facebook, show “Open in Chrome to pay” with the cart kept, or send the payment link on WhatsApp.",
    more: [`If they had paid as often as the same ads' visitors in a normal browser, that would be about ${int(Math.max(0, share(outside) * inside.whole - inside.part))} more buyers in these days.`, "A likely reason: UPI apps often cannot open from inside Instagram or Facebook."],
  });

  const lakh = money("Above ₹1 lakh", (r) => yes(r[2])), below = money("₹60,000 to ₹1 lakh", (r) => yes(r[3]) && !yes(r[2])), lakhEmi = add(pay, 5, (r) => yes(r[2]) && yes(r[4])), belowEmi = add(pay, 5, (r) => yes(r[3]) && !yes(r[2]) && yes(r[4]));
  put(lakh.whole >= 50 && !lakhEmi && belowEmi > 0 && share(lakh) < share(below), {
    id: "lakh", group: "stopped", title: "Above ₹1 lakh there is no easy way to pay", people: lakh.whole - lakh.part, unit: "reached the payment page, did not pay", link: links.payment,
    line: `Nobody could start an EMI above ₹1 lakh. Just below it, ${pct(rate(belowEmi, below.whole))} choose EMI.`,
    what: "Share who paid", sides: [lakh, below], sure: apart(below, lakh) >= 3 ? "likely" : "hint",
    doubt: "Costly phones also attract more people who are only looking. Few people paid in either group, so the exact gap can move.",
    fix: "Offer card or bank EMI, or a part payment, above ₹1 lakh. When someone presses pay on such an order, have a CDE call them.",
    more: ["UPI usually stops at ₹1 lakh a payment too, which leaves only cards and net banking."],
  });

  const talk = rows(a.talk), web = (label: string, had: boolean): Side => ({ label, part: add(talk, 3, (r) => r[0] === "false" && yes(r[1]) === had), whole: add(talk, 2, (r) => r[0] === "false" && yes(r[1]) === had) });
  const spoke = web("Had a call first", true), silent = web("No call", false), [asked] = rows(a.noCall), unheard = num(asked?.[1]);
  put(apart(spoke, silent) >= 2, {
    id: "talk", group: "stopped", title: "They wanted to ask someone first, and could not", people: unheard, unit: "tapped call, never had one", link: links.talk,
    line: `${pct(rate(unheard, num(asked?.[0])))} of people who tapped call never got to talk.`,
    what: "Share who paid after tapping Buy now, normal browser", sides: [silent, spoke], sure: "hint",
    doubt: "People who call are already keener, so calling is not the whole reason they buy more.",
    fix: "Let the call ring before asking for a login, and show a “Talk to us” button at checkout.", more: [],
  });

  // Never close to buying.
  const land = rows(a.landing), landed = (label: string, home: boolean): Side => ({ label, part: add(land, 4, (r) => r[0] === "meta" && yes(r[1]) === home), whole: add(land, 2, (r) => r[0] === "meta" && yes(r[1]) === home) });
  const home = landed("Ad opens the homepage", true), item = landed("Ad opens a product or list", false), homeTapped = add(land, 3, (r) => r[0] === "meta" && yes(r[1]));
  const ads = rows(a.homeAds).map((r) => ({ name: String(r[0] ?? "").trim() || "No campaign name", people: num(r[1]), note: `${int(num(r[1]))} people · ${int(num(r[2]))} added` }));
  put(apart(item, home) >= 3 && home.whole >= 200, {
    id: "home", group: "never", title: "Ads that open the homepage bring almost no buyers", people: home.whole, unit: "came from these ads", link: links.landing,
    line: `Only ${int(home.part)} of them added anything. ${pct(1 - (rate(homeTapped, home.whole) ?? 0))} tapped nothing at all.`,
    what: "Share who added to cart, Instagram and Facebook ads", sides: [home, item], sure: "likely",
    doubt: "Some of these ads are made for awareness, not sales. Then judge them on that, and leave their visitors out of the drop-off.",
    fix: "Send each ad to the product or list it shows. Check the campaigns below first.", more: [], list: ads.length ? { title: "Campaigns that open the homepage", rows: ads } : undefined,
  });

  const [idle] = rows(a.idle), everyone = num(idle?.[0]), did = num(idle?.[1]);
  const touch = (label: string, source: string): Side => ({ label, part: add(land, 3, (r) => r[0] === source), whole: add(land, 2, (r) => r[0] === source) });
  put(everyone >= 200 && did / everyone >= 0.2, {
    id: "idle", group: "never", title: "Many never really looked", people: did, unit: "opened one page and did nothing", link: links.idle,
    line: `${pct(rate(did, everyone))} of all visitors saw one page, tapped nothing and scrolled less than half of it.`,
    what: "Share who tapped anything", sides: [touch("From Google", "google"), touch("From Instagram and Facebook ads", "meta")].filter((s) => s.whole >= 30), sure: "seen",
    doubt: "Reading the top of a page and leaving is normal for some ads. PostHog cannot tell a bad match from a person who was only curious.",
    fix: "Put the price, the delivery date and the one best reason to buy on the first screen. Pause ads whose visitors tap nothing.",
    more: Math.abs(share(touch("", "google")) - share(touch("", "meta"))) < 0.05 ? ["Google and ad visitors tap about equally often, so this is not one bad source. Look at the first screen itself."] : [],
  });

  const pace = rows(a.pace), took = (label: string, key: string): Side => ({ label, part: add(pace, 2, (r) => r[0] === key), whole: add(pace, 1, (r) => r[0] === key) });
  const fast = took("Tapped within 30 seconds", "fast"), slow = took("Took 10 minutes or more", "slow"), paced = add(pace, 1);
  put(apart(slow, fast) >= 2, {
    id: "pace", group: "never", title: "Many Buy now taps are only a look", people: fast.whole, unit: "tapped Buy now within 30 seconds", link: links.pace,
    line: `${pct(rate(fast.whole, paced))} tap within 30 seconds of first seeing a product, and few of them pay.`,
    what: "Share who paid in the end", sides: [fast, slow], sure: "hint",
    doubt: "Some fast tappers knew what they wanted. People who take longer are also more serious to begin with.",
    fix: "Do not judge ads by Buy now taps. Count people who press pay, or who pay, and tell Meta and Google to aim for those.", more: [],
  });

  const [priced] = rows(a.price), changed = num(priced?.[0]), lower = num(priced?.[1]);
  if (changed >= 8 && luck(lower, changed) < 0.05) put(true, {
    id: "price", group: "never", title: "Price moves people, even on the same product", people: changed, unit: "products had more than one price", link: links.price,
    line: `On ${int(lower)} of ${int(changed)}, the lowest price got a bigger share of Buy now taps than the highest.`,
    what: "Products where that price won", sides: [{ label: "Lowest price won", part: lower, whole: changed }, { label: "Highest price won or tied", part: changed - lower, whole: changed }], sure: "hint",
    doubt: "Prices changed on different days, when different ads were running. The ads could explain part of it.",
    fix: "Check the products people open most on the Price Difference page, and fix the ones that cost more than other shops first.", more: ["Only prices seen by at least 300 people on the same site are compared."],
  });

  // What the numbers clear.
  const quick = rows(a.speed), paged = (source: string, late: boolean): Side => ({ label: source, part: add(quick, 3, (r) => r[0] === source && yes(r[1]) === late), whole: add(quick, 2, (r) => r[0] === source && yes(r[1]) === late) });
  const speeds = (["google", "meta"] as const).map((s) => ({ slow: paged(s, true), quick: paged(s, false) })).filter((s) => s.slow.whole >= 200 && s.quick.whole >= 200);
  if (speeds.length && speeds.every((s) => share(s.slow) >= share(s.quick) * 0.9)) not.push({ title: "Slow pages", line: speeds.map((s) => `${s.slow.label === "google" ? "Google" : "Instagram and Facebook"} visitors: ${pct(share(s.slow))} add to cart on slow pages (4 seconds or more), ${pct(share(s.quick))} on fast ones.`).join(" ") });
  const [bill] = rows(a.surprise), bills = num(bill?.[0]), higher = num(bill?.[1]);
  if (bills >= 50 && higher / bills < 0.1) not.push({ title: "A higher price at checkout", line: `Only ${pct(rate(higher, bills))} of people who pressed pay were asked for more than the product page showed.` });
  const [stock] = rows(a.soldOut), viewers = num(stock?.[0]), out = num(stock?.[1]);
  if (viewers >= 200 && out / viewers < 0.1) not.push({ title: "Sold out products", line: `Only ${pct(rate(out, viewers))} of people who opened a product found one they could not buy.` });
  const emi = money("EMI", (r) => r[0] === "false" && !yes(r[2]) && yes(r[4])), full = money("Full payment", (r) => r[0] === "false" && !yes(r[2]) && !yes(r[4]));
  if (emi.whole >= 100 && full.whole >= 100 && Math.abs(apart(emi, full)) < 2) not.push({ title: "EMI itself", line: `Up to ₹1 lakh in a normal browser, ${pct(share(emi))} finish an EMI and ${pct(share(full))} finish a full payment. The gap is small enough to be luck.` });

  const order = (g: Reason["group"]) => reasons.filter((r) => r.group === g).sort((x, y) => (x.id === "price" ? 1 : 0) - (y.id === "price" ? 1 : 0) || y.people - x.people);
  const shown = (id: string) => (reasons.some((r) => r.id === id) ? id : null);
  const stops: Stop[] = [
    { label: "Nothing opened after the tap", people: at("none"), reason: null }, { label: "Left at the phone number", people: at("number"), reason: shown("number") }, { label: "Left before login finished", people: at("code"), reason: shown("number") },
    { label: "Left without saving an address", people: at("checkout"), reason: shown("address") }, { label: "Saved an address, did not press pay", people: at("address"), reason: null },
    { label: "Pressed pay, did not pay", people: at("pay"), reason: shown("inapp") }, { label: "Paid", people: paid, reason: null },
  ];
  const short: string[] = [];
  if (everyone && wanted) short.push(`Most visitors were never close to buying: ${pct(rate(did, everyone))} saw one page and did nothing.`);
  if (wanted) short.push(`${int(wanted)} people did tap Buy now. ${pct(rate(at("number") + at("code"), wanted))} of them left at login, before they even saw checkout.`);
  if (shown("inapp")) short.push(`${int(add(pay, 5))} reached the payment page and ${int(add(pay, 6))} paid. ${pct(rate(allInside.whole, add(pay, 5)))} of them were inside Instagram or Facebook, where hardly anyone pays.`);
  return { wanted, paid, stops, reasons: [...order("stopped"), ...order("never")], not, short };
}
