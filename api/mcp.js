// Indy as an MCP server (Model Context Protocol, Streamable HTTP transport, stateless).
// Add https://<your-site>/mcp as a custom connector in Claude, Cursor or any MCP client.
// Reads need no auth. To write notes, call sign_in once and pass the token it returns.
// Implemented directly as JSON-RPC over POST so there is nothing to install beyond `postgres`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { q, ensureSchema } from "../lib/db.js";
import { str, text, clientIp, HttpError } from "../lib/http.js";
import { newId, sha, cleanName, startSession, limit } from "../lib/auth.js";
import { searchWrecks, getWreck, wrecksNear, sourceCounts, ERAS, ROLES, CARGO, SOURCES, WRECKS_SCHEMA } from "../lib/wrecks.js";

const PROTOCOL = "2025-03-26";
const KINDS = ["note", "source", "log", "question", "theory"];
const CAVEATS = "Caveats: UKHO/NOAA positions are survey or chart positions (see each record's position method); Great Lakes and Nova Scotia positions are estimated from place names and may be kilometres off. 'No recovery noted' on a lead means the record is silent, not that the wreck is untouched. Nothing here is for navigation. Recovery of material is regulated almost everywhere (UK Receiver of Wreck, US Abandoned Shipwreck Act).";

const TOOLS = [
  { name: "search_wrecks", description: "Search 112,000+ wreck and obstruction records (UKHO worldwide, NOAA US, Great Lakes, Nova Scotia, well-known wrecks). Returns up to 50 compact rows; call get_wreck for the full record. " + CAVEATS,
    inputSchema: { type: "object", properties: {
      query: { type: "string", description: "Part of the vessel name" },
      era: { type: "string", enum: ERAS }, vessel: { type: "string", enum: ROLES }, cargo: { type: "string", enum: CARGO, description: "Cargo category; 'valuables' = gold, silver, specie, bullion, ivory, cash" },
      source: { type: "string", enum: SOURCES }, year_from: { type: "integer" }, year_to: { type: "integer" },
      bbox: { type: "array", items: { type: "number" }, minItems: 4, maxItems: 4, description: "[south, west, north, east] in decimal degrees" },
      named_only: { type: "boolean", description: "Skip unnamed contacts and obstructions" },
      treasure_leads_only: { type: "boolean" }, limit: { type: "integer", minimum: 1, maximum: 50 } } } },
  { name: "get_wreck", description: "Full record for one wreck id (e.g. 3465, US-2879, GL-770, FW-1, NS-12, WD-12345): every field from the source file, plus the working notes people have posted on it.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "wrecks_near", description: "Wrecks within a radius of a point, nearest first (max 500 km, 50 rows).",
    inputSchema: { type: "object", properties: { lat: { type: "number" }, lon: { type: "number" }, radius_km: { type: "number", default: 25 }, named_only: { type: "boolean" }, limit: { type: "integer" } }, required: ["lat", "lon"] } },
  { name: "treasure_leads", description: "The hand-checked treasure leads: records whose text mentions gold, silver, specie, bullion or ivory, with what is known about recovery. recovery: none = no recovery on record, part = partly recovered, most = mostly recovered.",
    inputSchema: { type: "object", properties: { recovery: { type: "string", enum: ["none", "part", "most"] } } } },
  { name: "recent_notes", description: "The latest working notes posted by people across all wrecks.", inputSchema: { type: "object", properties: { limit: { type: "integer", default: 30 } } } },
  { name: "sources", description: "What data is loaded: each source, record counts, licence, and position-quality caveats.", inputSchema: { type: "object", properties: {} } },
  { name: "sign_in", description: "Create a posting identity (no password). Returns a token to pass to add_note and claim_site. The name shows on the website beside your notes.",
    inputSchema: { type: "object", properties: { name: { type: "string", maxLength: 30 } }, required: ["name"] } },
  { name: "add_note", description: "Post a working note on a wreck (observation, source, dive/survey log, question or theory). Needs a token from sign_in.",
    inputSchema: { type: "object", properties: { token: { type: "string" }, wreck_id: { type: "string" }, kind: { type: "string", enum: KINDS, default: "note" }, body: { type: "string", maxLength: 6000 }, link: { type: "string", description: "Optional http(s) URL" } }, required: ["token", "wreck_id", "body"] } },
  { name: "claim_site", description: "Mark yourself as working a wreck site, or stop. Needs a token from sign_in.",
    inputSchema: { type: "object", properties: { token: { type: "string" }, wreck_id: { type: "string" }, working: { type: "boolean", default: true } }, required: ["token", "wreck_id"] } },
];

const wreckId = (v) => { const id = str(v, 24); if (!/^(US-|GL-|FW-|NS-|WD-)?\d{1,12}$/.test(id)) throw new HttpError(400, "That wreck id isn't valid."); return id; };
async function userFromToken(tok) {
  const t = str(tok, 200); if (!t) throw new HttpError(401, "Call sign_in first and pass its token.");
  const [u] = await q("select u.id, u.name from indy_sessions s join indy_users u on u.id = s.user_id where s.token_hash = $1", [sha(t)]);
  if (!u) throw new HttpError(401, "That token isn't valid. Call sign_in again.");
  return u;
}
async function notesFor(wreck) {
  const rows = await q(`select n.id, n.kind, n.body, n.link, n.at, u.name as author, (select count(*) from indy_likes l where l.note_id = n.id)::int as useful
    from indy_notes n join indy_users u on u.id = n.author_id where n.wreck_id = $1 and not n.hidden order by n.at desc limit 100`, [wreck]);
  return rows.map((r) => ({ id: r.id, kind: r.kind, author: r.author, at: new Date(r.at).toISOString(), useful: r.useful, body: r.body, link: r.link || undefined }));
}

async function callTool(name, a, req) {
  a = a && typeof a === "object" ? a : {};
  switch (name) {
    case "search_wrecks": { const rows = await searchWrecks(a); return { count: rows.length, results: rows, note: rows.length === 50 ? "Capped at 50; narrow the search." : undefined }; }
    case "get_wreck": { const w = await getWreck(wreckId(a.id)); if (!w) throw new HttpError(404, "No wreck with that id."); w.notes = await notesFor(w.id);
      const workers = await q("select u.name from indy_workers w join indy_users u on u.id = w.user_id where w.wreck_id = $1", [w.id]); w.being_worked_by = workers.map((x) => x.name); return w; }
    case "wrecks_near": return { results: await wrecksNear(a.lat, a.lon, a.radius_km, a.limit, !!a.named_only) };
    case "treasure_leads": { const rows = await q(`select * from indy_wrecks where lead is not null ${a.recovery ? "and lead->>'recovery' = $1" : ""} order by year, name`, a.recovery ? [str(a.recovery, 10)] : []);
      return { count: rows.length, leads: rows.map((r) => ({ id: r.id, name: r.name, year: r.year || null, lat: r.lat, lon: r.lon, cargo: r.lead.cargo, recovery: r.lead.recovery, note: r.lead.note })) }; }
    case "recent_notes": { const rows = await q(`select n.id, n.wreck_id, n.kind, n.body, n.link, n.at, u.name as author from indy_notes n join indy_users u on u.id = n.author_id where not n.hidden order by n.at desc limit $1`, [Math.min(Number(a.limit) || 30, 100)]);
      const ids = [...new Set(rows.map((r) => r.wreck_id))]; const names = {}; if (ids.length) for (const r of await q(`select id, name from indy_wrecks where id in (${ids.map((_, i) => "$" + (i + 1)).join(",")})`, ids)) names[r.id] = r.name;
      return { notes: rows.map((r) => ({ wreck_id: r.wreck_id, wreck: names[r.wreck_id] || null, kind: r.kind, author: r.author, at: new Date(r.at).toISOString(), body: r.body, link: r.link || undefined })) }; }
    case "sources": return { sources: await sourceCounts(), caveats: CAVEATS, website: "/", wreck_page: "/wreck/<id>" };
    case "sign_in": { await limit(`guest:${clientIp(req)}`, 40, 15 * 60e3, "Too many new names from here. Wait a few minutes."); const name = cleanName(a.name); if (!name) throw new HttpError(400, "Give a name.");
      const now = Date.now(); const [u] = await q("insert into indy_users (id, name, at, seen) values ($1, $2, $3, $3) returning id, name", [newId("u"), name, now]);
      return { token: await startSession(u.id, now), name: u.name, note: "Keep the token; pass it to add_note and claim_site." }; }
    case "add_note": { const u = await userFromToken(a.token); const wreck = wreckId(a.wreck_id); const body = text(a.body, 6000); if (body.length < 3) throw new HttpError(400, "Write a note first.");
      const link = str(a.link, 500); if (link && !/^https?:\/\/\S+$/i.test(link)) throw new HttpError(400, "A link has to start with http:// or https://.");
      await limit(`note:${u.id}`, 60, 24 * 3600e3, "That's a lot of notes today."); const id = newId("n");
      await q("insert into indy_notes (id, wreck_id, author_id, kind, body, link, at) values ($1, $2, $3, $4, $5, $6, $7)", [id, wreck, u.id, KINDS.includes(a.kind) ? a.kind : "note", body, link, Date.now()]);
      return { ok: true, note_id: id, posted_as: u.name, page: `/wreck/${wreck}` }; }
    case "claim_site": { const u = await userFromToken(a.token); const wreck = wreckId(a.wreck_id);
      if (a.working === false) await q("delete from indy_workers where wreck_id = $1 and user_id = $2", [wreck, u.id]);
      else await q("insert into indy_workers (wreck_id, user_id, at) values ($1, $2, $3) on conflict do nothing", [wreck, u.id, Date.now()]);
      return { ok: true, working: a.working !== false, name: u.name }; }
    default: throw new HttpError(404, `Unknown tool: ${name}`);
  }
}

let readyP = null;
const ready = () => { if (!readyP) { readyP = (async () => { await ensureSchema(); for (const s of WRECKS_SCHEMA) await q(s); })(); readyP.catch(() => { readyP = null; }); } return readyP; };
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
async function handle(msg, req) {
  const { id, method, params } = msg || {};
  if (!method) return rpcError(id, -32600, "Invalid request");
  if (method === "initialize") return { jsonrpc: "2.0", id, result: { protocolVersion: PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: { name: "indy-shipwrecks", version: "1.0.0" }, instructions: "Indy: wreck records with community working notes. Use search_wrecks or wrecks_near to find records, get_wreck for the full text and notes, treasure_leads for the cargo leads. " + CAVEATS } };
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (method.startsWith("notifications/")) return null;
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  if (method === "tools/call") {
    try {
      const out = await callTool(params && params.name, params && params.arguments, req);
      return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out, null, 1) }], structuredContent: out } };
    } catch (e) {
      if (!(e instanceof HttpError)) { console.error(e); }
      return { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: e instanceof HttpError ? e.message : "Something went wrong on the server." }] } };
    }
  }
  return rpcError(id, -32601, "Method not found");
}

export default async function (req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method === "GET") { res.status(405).json({ error: "This MCP server is stateless: POST JSON-RPC messages here. No SSE stream is offered." }); return; }
  if (req.method !== "POST") { res.status(405).json({ error: "POST only" }); return; }
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { res.status(400).json(rpcError(null, -32700, "Parse error")); return; } }
  try { await ready(); } catch (e) { res.status(503).json(rpcError(null, -32000, e instanceof HttpError ? e.message : "Database unavailable")); return; }
  const msgs = Array.isArray(body) ? body : [body];
  const out = (await Promise.all(msgs.map((m) => handle(m, req)))).filter(Boolean);
  if (!out.length) { res.status(202).end(); return; }
  res.status(200).json(Array.isArray(body) ? out : out[0]);
}
