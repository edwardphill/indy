// Queries over the wreck records, which scripts/load-wrecks.mjs loads into Postgres from public/wrecks.json and public/d/.
import { q } from "./db.js";
import { HttpError, str } from "./http.js";

export const ERAS = ["unknown", "pre-1850", "1850-1913", "wwi", "1919-1938", "wwii", "post-1945"];
export const ROLES = ["military", "trade", "passenger", "fishing", "leisure", "work", "aircraft", "obstruction", "unknown"];
export const CARGO = ["valuables", "metals", "coal", "oil-chemicals", "munitions", "food", "general", "timber-building", "people", "ballast"];
export const SOURCES = ["ukho", "noaa", "greatlakes", "famous", "novascotia", "wikidata"];
export const SOURCE_NAMES = {
  ukho: "UK Hydrographic Office wrecks and obstructions (worldwide, Open Government Licence)",
  noaa: "NOAA AWOIS, US coastal wrecks (2013 snapshot, public domain)",
  greatlakes: "Great Lakes Shipwreck File (Swayze), positions mostly estimated from place names",
  famous: "Open-Wrecks list of well-known wrecks worldwide",
  novascotia: "Nova Scotia Marine Heritage Shipwrecks Database, positions estimated from place names",
  wikidata: "Wikidata shipwreck items (CC0), mostly well-known historical wrecks; positions as given on Wikidata",
};

export const WRECKS_SCHEMA = [
  `create table if not exists indy_wrecks (
    id text primary key,
    name text not null default '',
    year integer not null default 0,
    lat double precision not null,
    lon double precision not null,
    era smallint not null default 0,
    src smallint not null default 0,
    role smallint not null default 8,
    cargo_mask integer not null default 0,
    cargo text not null default '',
    vtype text not null default '',
    lead jsonb,
    details jsonb not null default '[]'
  )`,
  `create index if not exists indy_wrecks_pos_idx on indy_wrecks (lat, lon)`,
  `create index if not exists indy_wrecks_name_idx on indy_wrecks (lower(name))`,
  `create index if not exists indy_wrecks_year_idx on indy_wrecks (year)`,
  `alter table indy_wrecks enable row level security`,
];

const idx = (list, v, what) => {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v === "number") return v;
  const i = list.indexOf(String(v).toLowerCase());
  if (i < 0) throw new HttpError(400, `${what} must be one of: ${list.join(", ")}`);
  return i;
};

const fixName = (n) => n ? n.replace(/\b(Hms|Hmt|Hmy|Hmcs|Hmas|Uss|Usat|Sms|Rms|Ss|Mv|Ms|Mfv|Hnlms|Uc|Ub)\b/g, (m) => m.toUpperCase()).replace(/\bU-(\d)/g, "U-$1") : n;
export function rowOut(r, full = false) {
  const o = {
    id: r.id, name: fixName(r.name) || null, year: r.year || null, lat: r.lat, lon: r.lon,
    era: ERAS[r.era], vessel: ROLES[r.role], type: r.vtype || null, cargo: r.cargo || null,
    cargo_categories: CARGO.filter((_, i) => r.cargo_mask >> i & 1),
    source: SOURCES[r.src],
    position_quality: r.src === 2 || r.src === 4 ? "approximate (estimated from place name)" : r.src === 0 ? "see record: position_method and status" : "see record",
  };
  if (r.lead) o.treasure_lead = r.lead;
  if (full) o.record = r.details;
  if (r.distance_km !== undefined) o.distance_km = Math.round(r.distance_km * 10) / 10;
  return o;
}

export async function searchWrecks(a) {
  const where = [], params = [];
  const add = (sql, v) => { params.push(v); where.push(sql.replace("?", "$" + params.length)); };
  const text = str(a.query, 100);
  if (text) add("lower(name) like ?", "%" + text.toLowerCase() + "%");
  const era = idx(ERAS, a.era, "era"); if (era !== null) add("era = ?", era);
  const role = idx(ROLES, a.vessel, "vessel"); if (role !== null) add("role = ?", role);
  const src = idx(SOURCES, a.source, "source"); if (src !== null) add("src = ?", src);
  const cargo = idx(CARGO, a.cargo, "cargo"); if (cargo !== null) add("(cargo_mask & ?) <> 0", 1 << cargo);
  if (a.year_from) add("year >= ?", Number(a.year_from)); if (a.year_to) add("year <= ? and year > 0", Number(a.year_to));
  if (a.named_only) where.push("name <> ''");
  if (a.treasure_leads_only) where.push("lead is not null");
  if (a.bbox) {
    const b = Array.isArray(a.bbox) ? a.bbox.map(Number) : String(a.bbox).split(",").map(Number);
    if (b.length !== 4 || b.some((x) => !Number.isFinite(x))) throw new HttpError(400, "bbox must be [south, west, north, east]");
    add("lat >= ?", b[0]); add("lon >= ?", b[1]); add("lat <= ?", b[2]); add("lon <= ?", b[3]);
  }
  const limit = Math.min(Math.max(Number(a.limit) || 25, 1), 50);
  params.push(limit);
  const rows = await q(`select * from indy_wrecks ${where.length ? "where " + where.join(" and ") : ""}
    order by (lead is not null) desc, (name <> '') desc, year desc, id limit $${params.length}`, params);
  return rows.map((r) => rowOut(r));
}

export async function getWreck(id) {
  const [r] = await q("select * from indy_wrecks where id = $1", [str(id, 24)]);
  return r ? rowOut(r, true) : null;
}

export async function wrecksNear(lat, lon, km, limit = 25, namedOnly = false) {
  lat = Number(lat); lon = Number(lon); km = Math.min(Number(km) || 25, 500);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new HttpError(400, "lat and lon must be numbers");
  const dlat = km / 111, dlon = km / (111 * Math.max(Math.cos(lat * Math.PI / 180), 0.05));
  const rows = await q(
    `select *, 6371 * acos(least(1, greatest(-1, cos(radians($1)) * cos(radians(lat)) * cos(radians(lon) - radians($2)) + sin(radians($1)) * sin(radians(lat))))) as distance_km
     from indy_wrecks where lat between $3 and $4 and lon between $5 and $6 ${namedOnly ? "and name <> ''" : ""}
     order by distance_km limit $7`,
    [lat, lon, lat - dlat, lat + dlat, lon - dlon, lon + dlon, Math.min(Math.max(Number(limit) || 25, 1), 50)],
  );
  return rows.filter((r) => r.distance_km <= km).map((r) => rowOut(r));
}

export async function sourceCounts() {
  const rows = await q("select src, count(*)::int as n, sum(case when name <> '' then 1 else 0 end)::int as named, sum(case when year > 0 then 1 else 0 end)::int as dated from indy_wrecks group by src order by src");
  return rows.map((r) => ({ source: SOURCES[r.src], description: SOURCE_NAMES[SOURCES[r.src]], records: r.n, named: r.named, dated: r.dated }));
}
