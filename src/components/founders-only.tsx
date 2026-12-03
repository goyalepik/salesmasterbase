import Link from "next/link";

/** Shown instead of a founder page (MIS, Sales Monitoring, Market Intel) to someone signed in without the Admin role. */
export function FoundersOnly({ title }: { title: string }) {
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 16, background: "#faf9f5", color: "#1f1e1c", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: 460 }}>
        <h1 style={{ fontSize: 26, fontWeight: 600, margin: "0 0 10px" }}>{title}</h1>
        <p style={{ fontSize: 15, lineHeight: 1.55, color: "#5c5a54", margin: "0 0 16px" }}>
          This page is for founders and admins. Sign in with the main access code, or ask an admin to give you the Admin role in Settings, Team roles.
        </p>
        <Link href="/" style={{ color: "#c96442", fontWeight: 500 }}>Back to home</Link>
      </div>
    </main>
  );
}
