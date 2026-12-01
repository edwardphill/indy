// GET  /api/auth                                 who this device is (null when it has no name yet)
// POST /api/auth { type: "guest", name }         gives this device a saved name and a session
// POST /api/auth { type: "rename", name }        changes the name this device posts under
// POST /api/auth { type: "signout" }             ends this device's session
import { route, readBody, clientIp, HttpError } from "../lib/http.js";
import { q, ensureSchema } from "../lib/db.js";
import { currentUser, newId, sha, limit, cleanName, startSession, isAdmin } from "../lib/auth.js";

const bearer = (req) => String(req.headers?.authorization || "").replace(/^Bearer\s+/i, "").trim();
const out = (u) => ({ id: u.id, name: u.name, admin: isAdmin(u) });

export default route(["GET", "POST"], async (req) => {
  await ensureSchema();
  if (req.method === "GET") { const u = await currentUser(req); return { user: u ? out(u) : null }; }
  const b = readBody(req), now = Date.now();
  if (b.type === "signout") { const t = bearer(req); if (t) await q("delete from indy_sessions where token_hash = $1", [sha(t)]); return {}; }
  if (b.type === "rename") {
    const u = await currentUser(req);
    if (!u) throw new HttpError(401, "Add your name to continue.");
    const name = cleanName(b.name);
    if (!name) throw new HttpError(400, "Enter a name.");
    await limit(`rename:${u.id}`, 30, 3600e3, "That's a lot of name changes. Try again later.");
    await q("update indy_users set name = $2 where id = $1", [u.id, name]);
    return { user: out({ ...u, name }) };
  }
  if (b.type === "guest") {
    await limit(`guest:${clientIp(req)}`, 40, 15 * 60e3, "Too many new names from here. Wait a few minutes and try again.");
    const name = cleanName(b.name);
    if (!name) throw new HttpError(400, "Enter a name to continue.");
    const [user] = await q("insert into indy_users (id, name, at, seen) values ($1, $2, $3, $3) returning id, name", [newId("u"), name, now]);
    const token = await startSession(user.id, now);
    return { token, user: out(user) };
  }
  throw new HttpError(400, "That sign-in type isn't supported.");
});
