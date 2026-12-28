import { NextResponse, type NextRequest } from "next/server";
import { callsCsv, callsWorkbook } from "@/features/call-rate/export";
import { loadAllCalls } from "@/features/call-rate/storage";
import { canOpenFounderPages } from "@/lib/ops-ui/actor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Every call, fresh, as Excel (default) or ?type=csv. Holds shoppers' phone numbers: founders and admins only. */
export async function GET(request: NextRequest): Promise<Response> {
  if (!(await canOpenFounderPages())) return NextResponse.json({ error: "Only founders and admins can download this." }, { status: 403 });
  const { data, problem } = await loadAllCalls();
  if (!data) return NextResponse.json({ error: problem }, { status: 503 });
  const asCsv = request.nextUrl.searchParams.get("type") === "csv", day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const body = asCsv ? callsCsv(data) : new Uint8Array(await callsWorkbook(data).xlsx.writeBuffer());
  return new Response(body, { headers: {
    "content-type": asCsv ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "content-disposition": `attachment; filename="epik-calls-${day}.${asCsv ? "csv" : "xlsx"}"`,
    "cache-control": "private, no-store",
  } });
}
