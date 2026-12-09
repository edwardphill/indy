// Wikidata merge (scripts/wikidata-wrecks.mjs) on a small fixture and a throwaway data folder. No database needed: node tests/wikidata.test.mjs
import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFileSync } from "node:child_process";
import { readQueryResult, groupItems, convert, writeData, eraOf, roleOf, normName, crc } from "../scripts/wikidata-wrecks.mjs";
const here = path.dirname(new URL(import.meta.url).pathname);
const csv = fs.readFileSync(path.join(here, "fixtures/wikidata-sample.csv"), "utf8");
const items = groupItems(readQueryResult(csv));
assert.equal(items.length, 5, "one record per item");
const g = items.find((i) => i.qid === "100"); assert.deepEqual([g.year, g.types], [1782, ["East Indiaman"]], "shipwreck type label dropped");
assert.equal(items.find((i) => i.qid === "103").name, "Nuestra Señora de Atocha, the", "quoted CSV field with a comma");
assert.deepEqual([eraOf(0), eraOf(1782), eraOf(1852), eraOf(1916), eraOf(1942), eraOf(1990)], [0, 1, 2, 3, 5, 6]);
assert.deepEqual([roleOf(["troopship"]), roleOf(["galleon"]), roleOf(["frigate"]), roleOf([])], [2, 1, 0, 8]);
assert.equal(normName("HMS Birkenhead - 1852"), "birkenhead");
// JSON download gives the same items
const json = JSON.stringify({ results: { bindings: [{ item: { value: "http://www.wikidata.org/entity/Q100" }, itemLabel: { value: "Grosvenor" }, lat: { value: "-31.38" }, lon: { value: "29.9" } }] } });
assert.equal(groupItems(readQueryResult(json))[0].name, "Grosvenor");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "indy-wd-")); fs.mkdirSync(path.join(tmp, "public/d"), { recursive: true });
const existing = [[-34.6301, 19.3002, 2, 1, "Birkenhead", 1852, "troopship", "FW-9", 3, 2, 0, ""], [1.0, 2.0, 0, 1, "Other", 0, "", "77", 0, 8, 0, ""]];
const first = '[1.0,2.0,0,1,"Other",0,"","77",0,8,0,""]';
fs.writeFileSync(path.join(tmp, "public/wrecks.json"), "[\n" + JSON.stringify(existing[0]) + ",\n" + first + "\n]");
const shard = crc("77") % 128; fs.writeFileSync(path.join(tmp, "public/d", shard + ".json"), '{"77":{"m":[[1.0,2.0,"Other",0,8,0,"",""]],"f":[[["Name","Other"]]]}}');
const { rows, details, skipped } = convert(items, existing);
assert.deepEqual(rows.map((r) => r[7]), ["WD-100", "WD-103", "WD-104"]);
assert.equal(skipped.unlabelled, 1); assert.deepEqual(skipped.duplicate, [["WD-101", "FW-9"]], "Birkenhead already in Indy within 1 km");
assert.deepEqual(rows[0], [-31.38, 29.9, 1, 1, "Grosvenor", 1782, "East Indiaman", "WD-100", 5, 1, 0, ""]);
for (let run = 0; run < 2; run++) { // twice: re-running must not double the rows
  execFileSync(process.execPath, [path.join(here, "../scripts/wikidata-wrecks.mjs"), path.join(here, "fixtures/wikidata-sample.csv"), "--root", tmp], { stdio: "pipe" });
  const text = fs.readFileSync(path.join(tmp, "public/wrecks.json"), "utf8"), P = JSON.parse(text);
  assert.equal(P.length, 5); assert.ok(text.includes(first), "existing rows keep their exact text");
  const d = {}; for (const f of fs.readdirSync(path.join(tmp, "public/d"))) Object.assign(d, JSON.parse(fs.readFileSync(path.join(tmp, "public/d", f), "utf8")));
  assert.deepEqual(Object.keys(d).sort(), ["77", "WD-100", "WD-103", "WD-104"]);
  assert.equal(d["WD-100"].f[0].find(([k]) => k === "Link")[1], "https://www.wikidata.org/wiki/Q100");
  assert.ok(JSON.parse(fs.readFileSync(path.join(tmp, "public/d", crc("WD-104") % 128 + ".json"), "utf8"))["WD-104"], "detail lands in the CRC shard the pages read");
}
const dry = execFileSync(process.execPath, [path.join(here, "../scripts/wikidata-wrecks.mjs"), path.join(here, "fixtures/wikidata-sample.csv"), "--root", tmp, "--dry-run"], { encoding: "utf8" });
assert.match(dry, /dry run: nothing written/);
fs.rmSync(tmp, { recursive: true });
console.log("wikidata ok");
