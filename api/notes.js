// Working notes on a wreck. Reading is open; writing needs a saved name (see api/auth.js).
//   GET  /api/notes?wreck=ID                 notes, who is working the site, what the caller may do
//   GET  /api/notes?op=recent                the latest notes across every wreck
//   GET  /api/notes?op=counts                note counts per wreck (for the map's badges)
//   POST /api/notes { op: "note", wreck, kind, body, link, website }
//   POST /api/notes { op: "like", id }       toggles "useful" on a note
//   POST /api/notes { op: "work", wreck, on } says the caller is (or is no longer) working this site
//   POST /api/notes { op: "remove", id }     the author hides their own note (an admin may too)
//   POST /api/notes { op: "report", id, reason }
//   POST /api/notes { op: "mod", id, action: hide|unhide|delete }   admin only
// "website" is a field people never see: anything written in it is a bot, and the note is dropped silently.
import { route, readBody, str, text, clientIp, HttpError } from "../lib/http.js";
import { ensureSchema, q } from "../lib/db.js";
import { requireUser, currentUser, limit, newId, isAdmin } from "../lib/auth.js";

const KINDS = ["note", "source", "log", "question", "theory"];
const wreckId = (v) => { const id = str(v, 24); if (!/^(US-|GL-|FW-|NS-|WD-)?\d{1,12}$/.test(id)) throw new HttpError(400, "That wreck id isn't valid."); return id; };
const linkOf = (v) => { const l = str(v, 500); if (!l) return ""; if (!/^https?:\/\/[^\s]+$/i.test(l)) throw new HttpError(400, "A link has to start with http:// or https://."); return l; };

async function notesFor(wreck, user) {
  const rows = await q(
    `select n.id, n.kind, n.body, n.link, n.at, n.hidden, n.author_id, u.name as author,
       (select count(*) from indy_likes l where l.note_id = n.id)::int as likes,
       ${user ? "exists(select 1 from indy_likes l where l.note_id = n.id and l.user_id = $2)" : "false"} as liked
     from indy_notes n join indy_users u on u.id = n.author_id
     where n.wreck_id = $1 ${user && isAdmin(user) ? "" : "and not n.hidden"} order by n.at desc limit 500`,
    user ? [wreck, user.id] : [wreck],
  );
  return rows.map((r) => ({ id: r.id, kind: r.kind, body: r.body, link: r.link, at: r.at, author: r.author, likes: r.likes, liked: !!r.liked, hidden: !!r.hidden, mine: !!user && r.author_id === user.id }));
}

export default route(["GET", "POST"], async (req) => {
  await ensureSchema();
  if (req.method === "GET") {
    const op = str(req.query && req.query.op, 20);
    const user = await currentUser(req);
    if (op === "recent") {
      const rows = await q(`select n.id, n.wreck_id, n.kind, n.body, n.link, n.at, u.name as author from indy_notes n join indy_users u on u.id = n.author_id where not n.hidden order by n.at desc limit 60`);
      return { notes: rows.map((r) => ({ id: r.id, wreck: r.wreck_id, kind: r.kind, body: r.body.slice(0, 280), link: r.link, at: r.at, author: r.author })) };
    }
    if (op === "counts") {
      const rows = await q(`select wreck_id, count(*)::int as n from indy_notes where not hidden group by wreck_id`);
      const counts = {}; for (const r of rows) counts[r.wreck_id] = r.n; return { counts };
    }
    const wreck = wreckId(req.query && req.query.wreck);
    const workers = await q(`select u.name, w.at, w.user_id from indy_workers w join indy_users u on u.id = w.user_id where w.wreck_id = $1 order by w.at desc limit 100`, [wreck]);
    return {
      user: user ? { id: user.id, name: user.name, admin: isAdmin(user) } : null,
      notes: await notesFor(wreck, user),
      workers: workers.map((w) => ({ name: w.name, at: w.at, me: !!user && w.user_id === user.id })),
    };
  }
  const b = readBody(req), op = str(b.op, 20), user = await requireUser(req), now = Date.now();
  if (op === "note") {
    if (typeof b.website === "string" && b.website.trim()) return { ok: true };
    const wreck = wreckId(b.wreck);
    const kind = KINDS.includes(b.kind) ? b.kind : "note";
    const body = text(b.body, 6000);
    if (body.length < 3) throw new HttpError(400, "Write a note first.");
    const link = linkOf(b.link);
    await limit(`note:${user.id}`, 60, 24 * 3600e3, "That's a lot of notes today. Try again tomorrow.");
    await limit(`note-ip:${clientIp(req)}`, 120, 24 * 3600e3, "That's a lot of notes from this connection today.");
    const id = newId("n");
    await q(`insert into indy_notes (id, wreck_id, author_id, kind, body, link, at) values ($1, $2, $3, $4, $5, $6, $7)`, [id, wreck, user.id, kind, body, link, now]);
    return { ok: true, id };
  }
  if (op === "like") {
    const id = str(b.id, 40);
    const [n] = await q("select id from indy_notes where id = $1 and not hidden", [id]);
    if (!n) throw new HttpError(404, "That note isn't here anymore.");
    const had = await q("delete from indy_likes where note_id = $1 and user_id = $2 returning note_id", [id, user.id]);
    if (!had.length) await q("insert into indy_likes (note_id, user_id, at) values ($1, $2, $3)", [id, user.id, now]);
    const [c] = await q("select count(*)::int as n from indy_likes where note_id = $1", [id]);
    return { liked: !had.length, likes: c.n };
  }
  if (op === "work") {
    const wreck = wreckId(b.wreck);
    if (b.on) {
      await limit(`work:${user.id}`, 50, 24 * 3600e3, "That's a lot of sites for one day.");
      await q("insert into indy_workers (wreck_id, user_id, at) values ($1, $2, $3) on conflict do nothing", [wreck, user.id, now]);
    } else await q("delete from indy_workers where wreck_id = $1 and user_id = $2", [wreck, user.id]);
    return { ok: true };
  }
  if (op === "remove") {
    const id = str(b.id, 40);
    const r = await q(`update indy_notes set hidden = true where id = $1 and (author_id = $2 or $3) returning id`, [id, user.id, isAdmin(user)]);
    if (!r.length) throw new HttpError(403, "Only the author can remove that.");
    return { ok: true };
  }
  if (op === "report") {
    const id = str(b.id, 40);
    await limit(`report:${user.id}`, 20, 24 * 3600e3, "That's a lot of reports today.");
    await q("insert into indy_reports (id, note_id, user_id, reason, at) values ($1, $2, $3, $4, $5)", [newId("r"), id, user.id, text(b.reason, 500), now]);
    return { ok: true };
  }
  if (op === "mod") {
    if (!isAdmin(user)) throw new HttpError(403, "Only the site admin can do that.");
    const id = str(b.id, 40), a = str(b.action, 10);
    if (a === "delete") await q("delete from indy_notes where id = $1", [id]);
    else if (a === "hide" || a === "unhide") await q("update indy_notes set hidden = $2 where id = $1", [id, a === "hide"]);
    else throw new HttpError(400, "That isn't a moderation action.");
    return { ok: true };
  }
  throw new HttpError(400, "That isn't something notes do.");
});
