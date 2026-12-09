// Merges Wikidata shipwrecks (CC0) into public/wrecks.json and public/d/*.json as source 5 ("wikidata"), ids WD-<Q number>.
// 1. Run scripts/wikidata-wrecks.rq on https://query.wikidata.org and download the result as CSV (or JSON).
// 2. node scripts/wikidata-wrecks.mjs path/to/query.csv --dry-run     counts only, writes nothing
//    node scripts/wikidata-wrecks.mjs path/to/query.csv               writes the data files
// 3. Review the diff, then npm run load.
// Items with no English label are skipped, and so is any item whose name matches a record already
// within 1 km (any source), so famous wrecks UKHO or Open-Wrecks already carry are not doubled.
// Re-running replaces the earlier Wikidata rows rather than adding them twice.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";

export const SRC_WIKIDATA = 5;
const ROLE = { military: 0, trade: 1, passenger: 2, fishing: 3, leisure: 4, work: 5, aircraft: 6, unknown: 8 };
const ROLE_WORDS = [
  [ROLE.aircraft, /aircraft|airplane|aeroplane|bomber|fighter|seaplane|flying boat/],
  [ROLE.military, /warship|war ship|frigate|ship of the line|man-of-war|man of war|corvette|destroyer|cruiser|battleship|submarine|u-boat|gunboat|sloop-of-war|naval|minesweeper|aircraft carrier|torpedo/],
  [ROLE.passenger, /liner|passenger|ferry|steamboat|troopship/],
  [ROLE.fishing, /fishing|trawler|whaler|whaling/],
  [ROLE.leisure, /yacht/],
  [ROLE.work, /tug|dredger|lightship|cable ship|research vessel/],
  [ROLE.trade, /east indiaman|indiaman|dhow|merchant|cargo|galleon|carrack|junk|fluyt|tanker|bulk carrier|freighter|schooner|brig|barque|bark|clipper|packet|collier|container|steamship|full-rigged|ship/],
];

export const eraOf = (y) => !y ? 0 : y < 1850 ? 1 : y < 1914 ? 2 : y < 1919 ? 3 : y < 1939 ? 4 : y < 1946 ? 5 : 6;
export const roleOf = (types) => { const t = types.join(" ").toLowerCase(); for (const [r, re] of ROLE_WORDS) if (re.test(t)) return r; return ROLE.unknown; };
const PREFIX = /^(hms|hmt|hmy|hmcs|hmas|hnlms|uss|usat|sms|rms|ss|mv|ms|mfv|sv|ps|fv|voc|the)\s+/;
export const normName = (n) => String(n || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .replace(/\s*[-–]\s*\d{4}\s*$/, "").replace(/\(.*?\)/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().replace(PREFIX, "").trim();
const km = (a, b, c, d) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return 6371 * Math.hypot(x, y); };

// CRC32 as public/index.html and public/wreck.html use it to pick the detail shard.
const CT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export const crc = (s) => { let c = 0xFFFFFFFF; for (const b of new TextEncoder().encode(s)) c = CT[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

function parseCsv(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(f); f = ""; if (row.some((x) => x !== "")) rows.push(row); row = []; }
    else f += ch;
  }
  row.push(f); if (row.some((x) => x !== "")) rows.push(row);
  const [head, ...body] = rows; return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ""])));
}

// Reads the query.wikidata.org CSV or SPARQL JSON download into plain {item, itemLabel, lat, lon, date, typeLabel} rows.
export function readQueryResult(text) {
  const t = text.replace(/^﻿/, "").trimStart();
  if (t.startsWith("{")) return JSON.parse(t).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
  if (t.startsWith("[")) return JSON.parse(t).map((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "object" && v ? v.value : v])));
  return parseCsv(t);
}

// One record per Wikidata item: earliest dated event as the year, every type label kept for the vessel type.
export function groupItems(rows) {
  const by = new Map();
  for (const r of rows) {
    const q = String(r.item || "").match(/Q(\d+)$/); if (!q) continue;
    const lat = Number(r.lat), lon = Number(r.lon); if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const label = String(r.itemLabel || "").trim();
    const y = (String(r.date || "").match(/^(-?\d{1,4})-/) || [])[1];
    const g = by.get(q[1]) || { qid: q[1], name: label, lat, lon, year: 0, types: new Set() };
    if (y && Number(y) > 0 && (!g.year || Number(y) < g.year)) g.year = Number(y);
    const type = String(r.typeLabel || "").trim();
    if (type && !/^Q\d+$/.test(type) && type.toLowerCase() !== "shipwreck") g.types.add(type);
    by.set(q[1], g);
  }
  return [...by.values()].map((g) => ({ ...g, types: [...g.types].sort() }));
}

// Returns {rows: wrecks.json rows to add, details: {id: shard entry}, skipped: {unlabelled, duplicate: [[WD id, matching id]]}}.
export function convert(items, existing) {
  const grid = new Map(), cell = (la, lo) => Math.floor(la * 50) + ":" + Math.floor(lo * 50); // ~2 km cells
  for (const p of existing) { if (p[8] === SRC_WIKIDATA || !p[4]) continue; const k = cell(p[0], p[1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); }
  const near = (la, lo) => { const out = []; const a = Math.floor(la * 50), b = Math.floor(lo * 50); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(grid.get((a + i) + ":" + (b + j)) || [])); return out; };
  const rows = [], details = {}, skipped = { unlabelled: 0, duplicate: [] };
  for (const g of items.sort((a, b) => Number(a.qid) - Number(b.qid))) {
    if (!g.name || /^Q\d+$/.test(g.name)) { skipped.unlabelled++; continue; }
    const n = normName(g.name);
    const dup = near(g.lat, g.lon).find((p) => normName(p[4]) === n && km(g.lat, g.lon, p[0], p[1]) <= 1);
    if (dup) { skipped.duplicate.push(["WD-" + g.qid, dup[7]]); continue; }
    const id = "WD-" + g.qid, lat = Math.round(g.lat * 1e4) / 1e4, lon = Math.round(g.lon * 1e4) / 1e4;
    const vtype = g.types.join(", ").slice(0, 80), role = roleOf(g.types), era = eraOf(g.year);
    rows.push([lat, lon, era, 1, g.name, g.year, vtype, id, SRC_WIKIDATA, role, 0, ""]);
    const f = [["Name", g.name]];
    if (g.types.length) f.push(["Type", g.types.join(", ")]);
    if (g.year) f.push(["Year of loss", String(g.year)]);
    f.push(["Position", `${g.lat}, ${g.lon} (as given on Wikidata; check the cited sources before relying on it)`]);
    f.push(["Link", "https://www.wikidata.org/wiki/Q" + g.qid]);
    f.push(["Record source", "Wikidata (CC0)"]);
    details[id] = { m: [[lat, lon, g.name, g.year, role, SRC_WIKIDATA, vtype, ""]], f: [f] };
  }
  return { rows, details, skipped };
}

// Rewrites wrecks.json line by line (the file is one row per line) so existing rows keep their exact text.
export function writeData(root, rows, details) {
  const wf = path.join(root, "public/wrecks.json");
  const lines = fs.readFileSync(wf, "utf8").split("\n");
  if (lines[0] !== "[" || lines.at(-1) !== "]") throw new Error("public/wrecks.json is not in the one-row-per-line layout this script expects");
  const kept = lines.slice(1, -1).map((l) => l.replace(/,$/, "")).filter((l) => !l.includes(',"WD-'));
  const all = kept.concat(rows.map((r) => JSON.stringify(r)));
  fs.writeFileSync(wf, "[\n" + all.join(",\n") + "\n]");
  const byShard = {};
  for (const [id, v] of Object.entries(details)) (byShard[crc(id) % 128] ||= {})[id] = v;
  for (let i = 0; i < 128; i++) {
    const f = path.join(root, "public/d", i + ".json");
    const add = byShard[i] || {};
    let text = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "{}";
    if (text.includes('"WD-')) { const o = JSON.parse(text); for (const k of Object.keys(o)) if (k.startsWith("WD-")) delete o[k]; text = JSON.stringify(o); }
    else if (!Object.keys(add).length) continue;
    const body = Object.entries(add).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",");
    if (body) text = text.replace(/}\s*$/, "") + (text.trim() === "{}" ? "" : ",") + body + "}";
    fs.writeFileSync(f, text.trim() === "{" ? "{}" : text);
  }
}

const REGIONS = { Africa: [-36, 38, -20, 52], Caribbean: [9, 27, -90, -59], India: [5, 25, 66, 92], China: [18, 41, 105, 125] };
const regionOf = (la, lo) => Object.keys(REGIONS).find((k) => { const [s, n, w, e] = REGIONS[k]; return la > s && la < n && lo > w && lo < e; }) || "other";

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2), dry = args.includes("--dry-run");
  const rootArg = args.indexOf("--root"), root = rootArg >= 0 ? path.resolve(args[rootArg + 1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const file = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--root");
  if (!file) { console.error("Usage: node scripts/wikidata-wrecks.mjs <query result .csv or .json> [--dry-run] [--root dir]"); process.exit(1); }
  const items = groupItems(readQueryResult(fs.readFileSync(file, "utf8")));
  const existing = JSON.parse(fs.readFileSync(path.join(root, "public/wrecks.json"), "utf8"));
  const { rows, details, skipped } = convert(items, existing);
  const per = {}; for (const r of rows) { const k = regionOf(r[0], r[1]); per[k] = per[k] || { added: 0, pre1900: 0 }; per[k].added++; if (r[5] && r[5] < 1900) per[k].pre1900++; }
  console.log(JSON.stringify({ items: items.length, added: rows.length, unlabelled: skipped.unlabelled, duplicates: skipped.duplicate.length, by_region: per }, null, 1));
  if (skipped.duplicate.length) console.log("already in Indy:", skipped.duplicate.slice(0, 20).map(([a, b]) => a + "=" + b).join(" "), skipped.duplicate.length > 20 ? "…" : "");
  if (dry) console.log("dry run: nothing written");
  else { writeData(root, rows, details); console.log("wrote public/wrecks.json and public/d/. Next: review the diff, then npm run load"); }
}
