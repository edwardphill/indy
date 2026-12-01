// Serves public/ and the api/ functions locally, like Vercel does. node tests/dev-server.mjs [port]
// With PG=1 it uses the local Postgres through psql (see pg-adapter.mjs); otherwise POSTGRES_URL.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (process.env.PG) { const { usePsql } = await import("./pg-adapter.mjs"); usePsql(process.env.PG.split(" ")); }
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const apis = {}; for (const f of fs.readdirSync(path.join(root, "api"))) apis[f.replace(/\.js$/, "")] = (await import(path.join(root, "api", f))).default;
http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"); let p = url.pathname;
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  const r = { setHeader: (k, v) => res.setHeader(k, v), status: (s) => ({ json: (j) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); } }) };
  if (p === "/mcp") p = "/api/mcp";
  if (p.startsWith("/api/")) { const fn = apis[p.slice(5)]; if (!fn) { res.writeHead(404); return res.end(); }
    return fn({ method: req.method, headers: req.headers, query: Object.fromEntries(url.searchParams), body: raw, socket: req.socket }, r); }
  if (/^\/wreck\/[^/]+$/.test(p)) p = "/wreck.html"; if (p === "/") p = "/index.html";
  const f = path.join(root, "public", path.normalize(p)); if (!f.startsWith(path.join(root, "public")) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("not found"); }
  res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
}).listen(Number(process.argv[2] || 3000), () => console.log("http://localhost:" + (process.argv[2] || 3000)));
