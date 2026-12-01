// MCP server test against a local Postgres: PG="-h localhost -U postgres indy_test" node tests/mcp.test.mjs  (run scripts/load-wrecks.mjs first)
import assert from "node:assert/strict";
import { usePsql } from "./pg-adapter.mjs";
usePsql((process.env.PG || "-h localhost -U postgres indy_test").split(" "));
const mcp = (await import("../api/mcp.js")).default;
const { q, ensureSchema } = await import("../lib/db.js"); await ensureSchema(); for (const tb of ["indy_notes", "indy_likes", "indy_workers", "indy_sessions", "indy_users", "indy_attempts"]) await q(`truncate ${tb} cascade`);
let n = 0;
async function rpc(method, params) {
  let out, status; const res = { setHeader() {}, status: (s) => { status = s; return { json: (j) => { out = j; }, end: () => {} }; } };
  await mcp({ method: "POST", headers: { "x-forwarded-for": "9.9.9.9" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method, params }) }, res);
  return { status, out };
}
const init = await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } });
assert.equal(init.out.result.serverInfo.name, "indy-shipwrecks");
const list = await rpc("tools/list", {}); assert.equal(list.out.result.tools.length, 9);
const call = async (name, args) => { const r = await rpc("tools/call", { name, arguments: args }); assert.equal(r.status, 200, name); return r.out.result; };
let r = await call("sources", {}); assert.ok(r.structuredContent.sources.length >= 4, "sources");
r = await call("search_wrecks", { query: "laurentic" }); assert.ok(r.structuredContent.results.some((w) => w.id === "3465"), "search by name");
r = await call("search_wrecks", { cargo: "valuables", era: "pre-1850", named_only: true }); assert.ok(r.structuredContent.count > 5); assert.ok(r.structuredContent.results.every((w) => w.cargo_categories.includes("valuables")));
r = await call("search_wrecks", { bbox: [49.8, -6.5, 50.2, -4.8], treasure_leads_only: true }); assert.ok(r.structuredContent.results.some((w) => w.name === "Saint Andrew"), "bbox + leads");
r = await call("search_wrecks", { era: "nope" }); assert.equal(r.isError, true, "bad enum is a tool error");
r = await call("get_wreck", { id: "3465" }); const w = r.structuredContent; assert.equal(w.name, "HMS Laurentic"); assert.ok(w.record.length > 5); assert.ok(w.treasure_lead); assert.deepEqual(w.notes, []);
r = await call("wrecks_near", { lat: 50.038, lon: -5.276, radius_km: 5, named_only: true }); assert.ok(r.structuredContent.results[0].distance_km < 1); assert.ok(r.structuredContent.results.every((x) => x.distance_km <= 5));
r = await call("treasure_leads", { recovery: "none" }); assert.equal(r.structuredContent.count, 19);
r = await call("add_note", { token: "", wreck_id: "3465", body: "hi" }); assert.equal(r.isError, true, "needs sign-in");
r = await call("sign_in", { name: "Edward" }); const token = r.structuredContent.token; assert.ok(token);
r = await call("add_note", { token, wreck_id: "3465", kind: "source", body: "Admiralty salvage reports 1917-24 list 3,186 of 3,211 bars raised.", link: "https://example.org/laurentic" }); assert.equal(r.structuredContent.ok, true);
r = await call("claim_site", { token, wreck_id: "3465" }); assert.equal(r.structuredContent.working, true);
r = await call("get_wreck", { id: "3465" }); assert.equal(r.structuredContent.notes.length, 1); assert.equal(r.structuredContent.notes[0].author, "Edward"); assert.deepEqual(r.structuredContent.being_worked_by, ["Edward"]);
r = await call("recent_notes", {}); assert.ok(/Laurentic/.test(r.structuredContent.notes[0].wreck));
r = await call("get_wreck", { id: "GL-770" }); assert.equal(r.structuredContent.name, "Dacotah"); assert.ok(r.structuredContent.position_quality.startsWith("approximate"));
const notif = await rpc("notifications/initialized", {}); assert.equal(notif.status, 202);
console.log("mcp tests passed");
