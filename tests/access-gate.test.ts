import test from "node:test";
import assert from "node:assert/strict";
import { accessCookieValue, accessGate } from "../src/lib/access";
import { guestCode, guestCookieValue, guestFromCookie } from "../src/lib/guest";

const code = "correct-horse";

test("demo mode stays open without an access code", () => {
  assert.equal(accessGate({ mode: undefined, pathname: "/", accessCode: "", cookie: undefined }), "allow");
  assert.equal(accessGate({ mode: "demo", pathname: "/api/health", accessCode: "", cookie: undefined }), "allow");
});

test("live mode without a usable access code is refused, including pages and APIs", () => {
  assert.equal(accessGate({ mode: "live", pathname: "/", accessCode: "", cookie: undefined }), "refuse");
  assert.equal(accessGate({ mode: "live", pathname: "/api/health", accessCode: "short", cookie: undefined }), "refuse");
  assert.equal(accessGate({ mode: "live", pathname: "/api/slack/events", accessCode: "", cookie: undefined }), "allow");
  assert.equal(accessGate({ mode: "live", pathname: "/api/slack/commands", accessCode: code, cookie: undefined }), "allow");
  assert.equal(accessGate({ mode: "live", pathname: "/api/slack/interactivity", accessCode: code, cookie: undefined }), "allow");
});

test("live mode with a code challenges missing cookies and allows a matching cookie", () => {
  assert.equal(accessGate({ mode: "live", pathname: "/inbox", accessCode: code, cookie: undefined }), "challenge");
  assert.equal(accessGate({ mode: "live", pathname: "/api/ai/ask", accessCode: code, cookie: "nope" }), "challenge");
  assert.equal(accessGate({ mode: "live", pathname: "/access", accessCode: code, cookie: undefined }), "allow");
  assert.equal(accessGate({ mode: "live", pathname: "/api/live", accessCode: code, cookie: accessCookieValue(code) }), "allow");
});

test("spreadsheet downloads need the dashboard code in live mode", () => {
  const code = "long-enough-code";
  assert.equal(accessGate({ mode: "live", pathname: "/api/export/orders", accessCode: code, cookie: undefined }), "challenge");
  assert.equal(accessGate({ mode: "live", pathname: "/api/export/orders", accessCode: code, cookie: accessCookieValue(code) }), "allow");
});

test("a guest sees the home and two pages, and nothing else", () => {
  const master = "a-long-test-code", guestCookie = guestCookieValue(master, "v1");
  const go = (pathname: string, method = "GET", cookie = guestCookie) => accessGate({ mode: "live", pathname, accessCode: master, cookie: undefined, guestCookie: cookie, method });
  for (const path of ["/", "/geo", "/monitor"]) assert.equal(go(path), "allow", path);
  for (const path of ["/settings", "/hq", "/mis", "/call-rate", "/geo/x", "/monitors", "/orders/1", "/api/orders", "/api/call-rate/export", "/x.svg", "/ask-bg"]) assert.equal(go(path), "ask", path);
  for (const path of ["/", "/geo", "/monitor"]) assert.equal(go(path, "POST"), "ask", `POST ${path}`);
  assert.equal(go("/", "GET", `v2.${guestCookie.split(".")[1]}`), "challenge", "forged");
  assert.equal(accessGate({ mode: "live", pathname: "/hq", accessCode: master, cookie: accessCookieValue(master), guestCookie }), "allow", "the main code wins");
});

test("without a sign-in, public pages can be read but not posted to", () => {
  const go = (pathname: string, method: string) => accessGate({ mode: "live", pathname, accessCode: "a-long-test-code", cookie: undefined, method });
  for (const path of ["/access", "/status/abcdefgh12", "/track/abcdefgh12"]) { assert.equal(go(path, "GET"), "allow"); assert.equal(go(path, "POST"), "challenge"); }
  assert.equal(go("/api/access", "POST"), "allow");
});

test("a new guest version means a new code", () => {
  const master = "a-long-test-code";
  assert.match(guestCode(master, "v1"), /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.notEqual(guestCode(master, "v1"), guestCode(master, "v2"));
  assert.equal(guestFromCookie(master, guestCookieValue(master, "v1")), "v1");
  assert.equal(guestFromCookie("another-long-code", guestCookieValue(master, "v1")), null);
});
