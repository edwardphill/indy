// Loads public/wrecks.json, public/leads.json and public/d/*.json into the indy_wrecks table.
// Run once after deploying, and again whenever the data files change:
//   POSTGRES_URL=postgres://... node scripts/load-wrecks.mjs          (Supabase or any Postgres)
//   PG="-h localhost -U postgres indy_test" node scripts/load-wrecks.mjs   (local Postgres through psql, tests)
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import { spawnSync } from "node:child_process";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { WRECKS_SCHEMA } = await import("../lib/wrecks.js");
const P = JSON.parse(fs.readFileSync(path.join(root, "public/wrecks.json"), "utf8"));
const leads = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(root, "public/leads.json"), "utf8")).map((l) => [l.id, l]));
const details = {};
for (let i = 0; i < 128; i++) {
  const f = path.join(root, "public/d", i + ".json");
  if (!fs.existsSync(f)) continue;
  for (const [id, v] of Object.entries(JSON.parse(fs.readFileSync(f, "utf8")))) details[id] = v.f ? v.f[0] : (Array.isArray(v[0]) && Array.isArray(v[0][0]) ? v[0] : v);
}
const rows = P.map((p) => ({ id: String(p[7]), name: p[4] || "", year: p[5] || 0, lat: p[0], lon: p[1], era: p[2], src: p[8] || 0, role: p[9] ?? 8, cargo_mask: p[10] || 0, cargo: p[11] || "", vtype: p[6] || "", lead: leads[String(p[7])] ? JSON.stringify({ cargo: leads[String(p[7])].c, note: leads[String(p[7])].note, recovery: leads[String(p[7])].r }) : null, details: JSON.stringify(details[String(p[7])] || []) }));
const seen = new Set(); const dedup = rows.filter((r) => !seen.has(r.id) && seen.add(r.id)); rows.length = 0; rows.push(...dedup); // the UKHO file reuses ~70 ids (bow/stern sections); keep the first
console.log("rows", rows.length);

if (process.env.PG) {
  const conn = process.env.PG.split(" ");
  const run = (sql) => { const r = spawnSync("psql", [...conn, "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }); if (r.status !== 0) throw new Error(r.stderr); };
  for (const s of WRECKS_SCHEMA) run(s);
  run("truncate indy_wrecks");
  const tsv = path.join(root, "indy_wrecks.tsv");
  const esc = (v) => String(v ?? "").replace(/\\/g, "\\\\").replace(/\t/g, " ").replace(/\n/g, " ").replace(/\r/g, "");
  fs.writeFileSync(tsv, rows.map((r) => [r.id, r.name, r.year, r.lat, r.lon, r.era, r.src, r.role, r.cargo_mask, r.cargo, r.vtype, r.lead, r.details].map((v, i) => (i === 11 && v === null) ? "\\N" : esc(v)).join("\t")).join("\n") + "\n");
  run(`\\copy indy_wrecks (id, name, year, lat, lon, era, src, role, cargo_mask, cargo, vtype, lead, details) from '${tsv}' with (format text)`);
  fs.unlinkSync(tsv);
} else {
  const raw = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!raw) { console.error("Set POSTGRES_URL (or PG for local psql)."); process.exit(1); }
  const { default: postgres } = await import("postgres");
  const url = new URL(raw); for (const k of [...url.searchParams.keys()]) url.searchParams.delete(k);
  const sql = postgres(url.toString(), { ssl: ["localhost", "127.0.0.1"].includes(url.hostname) ? false : "require", prepare: false, max: 1 });
  for (const s of WRECKS_SCHEMA) await sql.unsafe(s);
  await sql`truncate indy_wrecks`;
  for (let i = 0; i < rows.length; i += 1000) {
    const chunk = rows.slice(i, i + 1000);
    await sql`insert into indy_wrecks ${sql(chunk, "id", "name", "year", "lat", "lon", "era", "src", "role", "cargo_mask", "cargo", "vtype", "lead", "details")}`;
    if (i % 10000 === 0) console.log("loaded", i);
  }
  await sql.end();
}
console.log("done");
