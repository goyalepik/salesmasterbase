// The cards on the EPIK home. Each workspace says which roles may open it; until personal logins exist, everyone sees every card.

export type HomeRole = "founder" | "admin" | "sales" | "revops" | "inventory" | "logistics" | "support" | "marketing";

export type Workspace = {
  id: "ops" | "hq" | "ims" | "tracker" | "insights" | "mis" | "monitor" | "market" | "posthog" | "prices" | "calls" | "geo" | "support" | "assistant" | "admin";
  title: string;
  description: string;
  /** Shown when you hover the card: what you can do there, three short lines. */
  brief: [string, string, string];
  /** The card's colour. */
  accent: string;
  href: string;
  roles: HomeRole[] | "everyone";
};

export const WORKSPACES: Workspace[] = [
  {
    id: "ops",
    title: "Post-sales Ops",
    description: "Orders from sale to installation.",
    brief: ["Sales and payment, order status", "Stock, incoming goods and POs", "Dispatch, installations, salespeople's view"],
    accent: "#00239b",
    href: "/post-sales",
    roles: ["founder", "admin", "sales", "revops", "inventory", "logistics"],
  },
  {
    id: "hq",
    title: "EPIK HQ",
    description: "Sales, margin, CAC and delivery in one place, live.",
    brief: ["GMV, NMV, NM% and NM after ads", "CAC, ROAS, demos and conversion", "CDEs, customers, delivery"],
    accent: "#f2643a",
    href: "/hq",
    roles: ["founder", "admin"],
  },
  {
    id: "ims",
    title: "Inventory Management System",
    description: "What's in stock, what's coming, and an assistant to ask.",
    brief: ["Live from the three team sheets", "Stock by serial, POs and arrivals", "Ask anything in plain words"],
    accent: "#0e7490",
    href: "/ims",
    roles: "everyone",
  },
  {
    id: "tracker",
    title: "Team Tracker",
    description: "Every team's work, and what is stuck.",
    brief: ["What, who and by when", "See what is late or blocked", "Edit the team chart"],
    accent: "#0f8a6a",
    href: "/tracker",
    roles: "everyone",
  },
  {
    id: "insights",
    title: "Customer Insights",
    description: "What turns a demo into a sale, and who closes.",
    brief: ["12,000+ demos, every cut", "Lead score and CDE skill", "What the calls really say"],
    accent: "#c2410c",
    href: "/insights",
    roles: ["founder", "admin", "sales", "marketing"],
  },
  {
    id: "mis",
    title: "MIS Dashboard",
    description: "The monthly investor MIS, every number clickable.",
    brief: ["Bookings to net revenue to EBITDA", "Category, brand, hub and POC", "Collections, delivery and demos"],
    accent: "#0b1a4d",
    href: "/mis",
    roles: ["founder", "admin"],
  },
  {
    id: "monitor",
    title: "Intelligent Sales Monitoring",
    description: "Sales, margin and team, till November.",
    brief: ["List price to EBITDA", "Category, channel, hub and CDE", "Click anything to look closer"],
    accent: "#0b2a6f",
    href: "/monitor",
    roles: ["founder", "admin"],
  },
  {
    id: "market",
    title: "Market Intel",
    description: "Which categories EPIK Life should sell, every number cited.",
    brief: ["37 categories scored for profit", "Evidence, brands and best sellers", "Ask anything about the research"],
    accent: "#c96442",
    href: "/market",
    roles: ["founder", "admin"],
  },
  {
    id: "posthog",
    title: "PostHog Analysis",
    description: "Where website shoppers drop off, and what they want.",
    brief: ["Visited, added to cart, bought", "What shoppers search for", "How video calls end"],
    accent: "#1d4aff",
    href: "/posthog",
    roles: ["founder", "admin"],
  },
  {
    id: "prices",
    title: "Price Difference Analysis",
    description: "EPIK's prices next to other shops, product by product.",
    brief: ["Where EPIK is cheaper or costs more", "Amazon, Flipkart, Vijay Sales, brand stores", "Tap a product for every price"],
    accent: "#c2410c",
    href: "/prices",
    roles: ["founder", "admin"],
  },
  {
    id: "calls",
    title: "Open call rate for KAUSTABH",
    description: "How many call requests were answered, and who to call back.",
    brief: ["Requests, answered and missed", "People still waiting for a call", "Products with nobody to answer"],
    accent: "#2647d8",
    href: "/call-rate",
    roles: ["founder", "admin"],
  },
  {
    id: "geo",
    title: "Sales Map",
    description: "Where in India our sales come from.",
    brief: ["Heatmap of India by state and city", "Tap a state or city to open it", "What sells where, and how they buy"],
    accent: "#e3241b",
    href: "/geo",
    roles: ["founder", "admin"],
  },
  // The CX ticketing pilot, shown only when NEXT_PUBLIC_CX_PILOT=true.
  ...(process.env.NEXT_PUBLIC_CX_PILOT === "true"
    ? [{
        id: "support" as const,
        title: "EPIK Support",
        description: "Every customer message as a ticket, with SLAs.",
        brief: ["Messages become tickets", "SLA timers and routing", "One view per customer"] as Workspace["brief"],
        accent: "#6d3fd8",
        href: "/cx",
        roles: "everyone" as const,
      }]
    : []),
  {
    id: "assistant",
    title: "Ask EPIK",
    description: "Questions about orders, stock and payments.",
    brief: ["Ask in plain words", "Answers from live orders and stock", "A daily briefing"],
    accent: "#b7791f",
    href: "/assistant",
    roles: "everyone",
  },
  {
    id: "admin",
    title: "Access Admin",
    description: "Team roles and setup.",
    brief: ["Add people and their roles", "Post the Slack New sale button", "Connections and setup"],
    accent: "#475569",
    href: "/settings",
    roles: ["founder", "admin"],
  },
];

/** Workspaces we plan to add. Shown as a quiet "coming soon" card so the grid has room to grow. */
export const COMING_SOON = ["Shopify orders", "Finance exports", "Returns"];

export function canSee(workspace: Workspace, role: HomeRole | null): boolean {
  if (!role || workspace.roles === "everyone") return true;
  return workspace.roles.includes(role);
}
