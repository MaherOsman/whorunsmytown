// Downloads every person's photo from Wikimedia Commons into public/photos/.
// Run with: npm run photos
//
// Only photos recorded in the data (with credit, license and a Commons source) are fetched.
// Files that already exist are skipped, so it is safe to run again after adding people.
// To re-download every photo at the current size: npm run photos -- --refresh

import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "data");
const WIDTH = 800; // pixels; sharp on high-resolution screens at the large size on each person's page
const REFRESH = process.argv.includes("--refresh");

const read = (region, file) => {
  const p = join(dataDir, region, file);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : [];
};

const regions = readdirSync(dataDir).filter((d) => d !== "sample" && statSync(join(dataDir, d)).isDirectory());
const sources = new Map(regions.flatMap((r) => read(r, "sources.json")).map((s) => [s.id, s]));
const people = regions.flatMap((r) => read(r, "people.json")).filter((p) => p.photo);

let fetched = 0, skipped = 0, failed = 0;
for (const person of people) {
  const out = join(root, "public", person.photo.file);
  if (existsSync(out) && !REFRESH) {
    skipped++;
    continue;
  }
  const source = sources.get(person.photo.source_id);
  const file = source?.url.match(/\/wiki\/(File:.+)$/)?.[1];
  if (!file) {
    console.log(`SKIP    ${person.name}: photo source is not a Wikimedia Commons file page`);
    failed++;
    continue;
  }
  const url = `https://commons.wikimedia.org/wiki/Special:FilePath/${file.slice(5)}?width=${WIDTH}`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": "WhoRunsMyTown/0.1 (https://whorunsmytown.org)" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, Buffer.from(await res.arrayBuffer()));
    console.log(`SAVED   ${person.photo.file}  (${person.name}, ${person.photo.license})`);
    fetched++;
  } catch (e) {
    console.log(`FAILED  ${person.name}: ${e.message}`);
    failed++;
  }
}
console.log(`\n${fetched} downloaded, ${skipped} already present, ${failed} failed`);
