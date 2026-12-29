import assert from "node:assert/strict";
import test from "node:test";
import type { Call } from "../src/features/call-rate/domain";
import { callsKit, callsMcpKey } from "../src/features/call-rate/mcp";
import { handleMcpPost } from "../src/lib/ai/mcp";

const NOW = Date.parse("2026-12-28T18:00:00+05:30"), HOUR = 3_600_000;
let n = 0;
const call = (hoursAgo: number, over: Partial<Call> = {}): Call => ({ id: `c${++n}`, at: NOW - hoursAgo * HOUR, seller: "S", store: "Kormangala Store", product: "Phone A", phone: "+919876543210", expert: "", status: "Missed", reason: "No expert online", outcome: "", seconds: 0, ...over });
const data = { readAt: new Date(NOW - 99 * HOUR).toISOString(), liveAt: new Date(NOW).toISOString(), bookings: [], calls: [
  call(1), call(1.1), call(3, { phone: "+919876500002", status: "Answered", reason: "", seconds: 60, store: "The Curioso" }), call(30, { phone: "?x" }), call(24 * 20, { phone: "+919876500003" }), call(2, { phone: "+919999999999" }),
] };
async function ask(name: string, args: object = {}, phones = false) {
  const body = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } };
  const res = await handleMcpPost(new Request("https://x.test/", { method: "POST", headers: { authorization: "Bearer key" }, body: JSON.stringify(body) }), { token: "key", context: async () => null, kit: callsKit(async () => data, phones, () => NOW) });
  const { result, error } = (await res.json()) as { result?: { content: { text: string }[]; isError: boolean }; error?: { message: string } };
  return { error, isError: result?.isError, out: result && !result.isError ? JSON.parse(result.content[0].text) : result?.content[0].text };
}

test("the rate counts requests the way the page does", async () => {
  const { out } = await ask("open_call_rate");
  assert.deepEqual([out.requests, out.answered, out.missed, out.open_call_rate, out.people_to_call_back], [3, 1, 2, "33.3%", 2]);
  assert.equal((await ask("open_call_rate", { from: "2026-12-01" })).out.requests, 4);
  assert.equal((await ask("open_call_rate", { from: "2026-12-28", store: "curioso" })).out.open_call_rate, "100%");
  assert.deepEqual((await ask("open_call_rate", { group_by: "day" })).out.rows.map((r: { name: string }) => r.name), ["2026-12-28", "2026-12-27"]);
  for (const group_by of ["store", "product", "reason", "hour", "expert"]) assert.ok(Array.isArray((await ask("open_call_rate", { group_by })).out.rows), group_by);
});

test("phone numbers are cut to the last 4 digits unless switched on", async () => {
  const hidden = (await ask("people_to_call_back")).out;
  assert.deepEqual([hidden.people, hidden.more_with_no_phone_number, hidden.list[0].phone, hidden.list[0].taps], [1, 1, "******3210", 2]);
  assert.doesNotMatch(JSON.stringify([hidden, (await ask("call_requests")).out]), /\d{5} ?\d{5}/);
  assert.equal((await ask("people_to_call_back", {}, true)).out.list[0].phone, "98765 43210");
  assert.equal((await ask("call_requests", { phone: "3210" })).out.requests, 1);
});

test("only the call tools are there, and bad input is explained", async () => {
  assert.match((await ask("search_orders")).error!.message, /Unknown tool/);
  for (const [name, args] of [["open_call_rate", { from: "2026-02-31" }], ["open_call_rate", { from: "2026-12-29", to: "2026-12-28" }], ["open_call_rate", { group_by: "x" }], ["call_requests", { phone: "12" }]] as const) assert.equal((await ask(name, args)).isError, true);
  assert.notEqual(callsMcpKey("a-long-test-code", "v1"), callsMcpKey("a-long-test-code", "v2"));
});
