import { createHash, timingSafeEqual } from "node:crypto";
import { CALLS_MCP_SETTING, callsKit, callsMcpKey, type CallsMcpSetting } from "@/features/call-rate/mcp";
import { loadAllCalls } from "@/features/call-rate/storage";
import { handleMcpPost, mcpMethodNotAllowed } from "@/lib/ai/mcp";
import { allowAsk } from "@/lib/ai/rate-limit";
import { readSetting } from "@/lib/app-setting";
import { readEnv } from "@/lib/env";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const digest = (text: string) => createHash("sha256").update(text).digest();

/** The open call rate for Claude. The whole link is the password; an admin makes, replaces or turns it off in Settings → Call rate in Claude. */
export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params, forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowAsk(`calls-mcp:${forwarded}`, Date.now(), 240)) return Response.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
  const master = readEnv().dashboardAccessCode, setting = await readSetting<CallsMcpSetting>(CALLS_MCP_SETTING).catch(() => null);
  // 404, not 401: Claude would answer a 401 by asking the person to sign in, and there is no sign-in here.
  if (!master || master.length < 8 || !setting?.version || !timingSafeEqual(digest(key), digest(callsMcpKey(master, setting.version)))) return Response.json({ error: "This link no longer works. Ask BG for a new one." }, { status: 404 });
  const headers = new Headers(request.headers);
  headers.set("authorization", `Bearer ${key}`);
  return handleMcpPost(new Request(request.url, { method: "POST", headers, body: await request.text() }), { token: key, context: async () => null, kit: callsKit(async () => (await loadAllCalls()).data, setting.phones) });
}

export const GET = () => mcpMethodNotAllowed();
export const DELETE = () => mcpMethodNotAllowed();
