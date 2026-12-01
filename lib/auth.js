// Sessions: a saved name per device (no password), the same model as the Anglers Club.
import crypto from "node:crypto";
import { q } from "./db.js";
import { HttpError } from "./http.js";

export const newToken = () => crypto.randomBytes(32).toString("base64url");
export const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
export const newId = (prefix, bytes = 8) => prefix + crypto.randomBytes(bytes).toString("hex");
export const cleanName = (v) => String(typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 30);
const bearer = (req) => String(req.headers?.authorization || "").replace(/^Bearer\s+/i, "").trim();

export async function currentUser(req) {
  const token = bearer(req);
  if (!token) return null;
  const rows = await q(`select u.id, u.name, s.seen from indy_sessions s join indy_users u on u.id = s.user_id where s.token_hash = $1`, [sha(token)]);
  if (!rows.length) return null;
  const now = Date.now();
  if (!(rows[0].seen > now - 6 * 3600e3)) await q("update indy_sessions set seen = $2 where token_hash = $1", [sha(token), now]);
  return rows[0];
}

export async function requireUser(req) {
  const u = await currentUser(req);
  if (!u) throw new HttpError(401, "Add your name to continue.");
  return u;
}

// Admins are listed by user id in ADMIN_IDS (comma-separated). Your id shows in GET /api/auth.
export function isAdmin(user) {
  if (!user) return false;
  return String(process.env.ADMIN_IDS || "").split(/[,\s]+/).filter(Boolean).includes(user.id);
}

export async function startSession(userId, now) {
  const token = newToken();
  await q("insert into indy_sessions (token_hash, user_id, at, seen) values ($1, $2, $3, $3)", [sha(token), userId, now]);
  return token;
}

// Counts attempts per key inside a rolling window and refuses past `max`.
export async function limit(key, max, windowMs, message) {
  const now = Date.now();
  const rows = await q(
    `insert into indy_attempts (key, n, since) values ($1, 1, $2)
     on conflict (key) do update set n = case when indy_attempts.since < $3 then 1 else indy_attempts.n + 1 end,
       since = case when indy_attempts.since < $3 then $2 else indy_attempts.since end returning n`,
    [key, now, now - windowMs],
  );
  if (rows[0] && rows[0].n > max) throw new HttpError(429, message || "Too many tries. Wait a few minutes and try again.");
}
