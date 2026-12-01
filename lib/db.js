// Postgres through postgres.js. In production this is Supabase: connecting Supabase to the Vercel
// project under Storage sets POSTGRES_URL (the pooled, transaction-mode URL). Any Postgres works
// through POSTGRES_URL or DATABASE_URL. Tests swap in a local Postgres through globalThis.__indyQuery.
// Every table is prefixed indy_ so this can share a database with the Anglers Club.
import { HttpError } from "./http.js";

let sqlPromise = null;
async function getSql() {
  const raw = process.env.POSTGRES_URL || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  if (!raw) throw new HttpError(503, "The database isn't connected yet. In Vercel, add Supabase under Storage, then redeploy.");
  if (!sqlPromise) {
    sqlPromise = import("postgres").then(({ default: postgres }) => {
      const url = new URL(raw);
      const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
      for (const key of [...url.searchParams.keys()]) url.searchParams.delete(key);
      return postgres(url.toString(), { ssl: local ? false : "require", prepare: false, max: 1, idle_timeout: 20, connect_timeout: 5 });
    });
    sqlPromise.catch(() => { sqlPromise = null; });
  }
  return sqlPromise;
}
function dropSql() { const old = sqlPromise; sqlPromise = null; if (old) old.then((sql) => sql.end({ timeout: 0 })).catch(() => {}); }
const DEAD = new Set(["CONNECT_TIMEOUT", "CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECTION_DESTROYED", "ECONNRESET", "EPIPE", "ETIMEDOUT"]);

// One parameterized statement ($1, $2, …) with a 4 s stall limit; reads retry once on a fresh connection.
export async function q(text, params = []) {
  if (globalThis.__indyQuery) return globalThis.__indyQuery(text, params);
  const read = /^\s*select\b/i.test(text);
  for (let attempt = 0; ; attempt++) {
    const sql = await getSql();
    let timer;
    const stall = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error("stalled"), { stalled: true })), 4000); });
    const run = sql.unsafe(text, params); run.catch(() => {});
    try { return await Promise.race([run, stall]); }
    catch (e) {
      if (!(e && (e.stalled || DEAD.has(e.code)))) throw e;
      dropSql();
      if (read && attempt === 0) continue;
      throw new HttpError(503, "The database is slow to answer right now. Try again in a moment.");
    } finally { clearTimeout(timer); }
  }
}

// Timestamps are epoch milliseconds in double precision so every driver returns plain numbers.
export const SCHEMA = [
  `create table if not exists indy_users (id text primary key, name text not null default '', at double precision not null, seen double precision not null default 0)`,
  `create table if not exists indy_sessions (token_hash text primary key, user_id text not null references indy_users(id) on delete cascade, at double precision not null, seen double precision not null default 0)`,
  `create table if not exists indy_attempts (key text primary key, n integer not null, since double precision not null)`,
  // A note on one wreck: an observation, a source, a dive or survey log, a question or a theory.
  `create table if not exists indy_notes (
    id text primary key,
    wreck_id text not null,
    author_id text not null references indy_users(id) on delete cascade,
    kind text not null default 'note',
    body text not null,
    link text not null default '',
    at double precision not null,
    hidden boolean not null default false
  )`,
  `create index if not exists indy_notes_wreck_idx on indy_notes (wreck_id, at desc)`,
  `create index if not exists indy_notes_at_idx on indy_notes (at desc)`,
  `create table if not exists indy_likes (note_id text not null references indy_notes(id) on delete cascade, user_id text not null references indy_users(id) on delete cascade, at double precision not null, primary key (note_id, user_id))`,
  // Who has said they are working a site.
  `create table if not exists indy_workers (wreck_id text not null, user_id text not null references indy_users(id) on delete cascade, at double precision not null, primary key (wreck_id, user_id))`,
  `create table if not exists indy_reports (id text primary key, note_id text not null references indy_notes(id) on delete cascade, user_id text not null, reason text not null default '', at double precision not null)`,
  // Supabase publishes public tables through its data API; row-level security with no policies
  // closes that door. The server connects as the table owner, which isn't subject to it.
  ...["indy_users", "indy_sessions", "indy_attempts", "indy_notes", "indy_likes", "indy_workers", "indy_reports"].map((t) => `alter table ${t} enable row level security`),
];

let ready = null;
export function ensureSchema() {
  if (!ready) {
    ready = (async () => { for (const s of SCHEMA) await q(s); })();
    ready.catch(() => { ready = null; });
  }
  return ready;
}
