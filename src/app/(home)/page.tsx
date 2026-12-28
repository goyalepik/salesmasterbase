import type { Metadata } from "next";
import { HomePage } from "@/features/home/home-page";
import { currentSession } from "@/lib/ops-ui/actor";
import { loadWorkspace } from "@/lib/workspace";
import "@/features/home/home.css";

export const metadata: Metadata = { title: "EPIK" };

export default async function Home() {
  const [workspace, session] = await Promise.all([loadWorkspace(), currentSession()]);
  return <HomePage name={session.name} guest={session.kind === "guest"} mode={workspace.kind === "ready" ? workspace.mode : "blocked"} />;
}
