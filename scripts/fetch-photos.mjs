// Downloads every person's photo into public/photos/.
// Run with: npm run photos
//
// Only photos recorded in the data (with credit, license and source) are fetched:
//   - Wikimedia Commons files, whose license is checked first (see below)
//   - photos with a download_url, such as Creative Commons photos found on Flickr
//     through npm run find-photos, or a headshot an office gave permission to use
// A photo used with permission and no download_url is skipped: save the file the
// office sent into public/photos/ under the name recorded in the data.
// Files that already exist are skipped, so it is safe to run again after adding people.
// To re-download every photo at the current size: npm run photos -- --refresh
//
// Before downloading a photo for the first time, the script asks Commons for the file's
// license and author. If they differ from what is recorded, people.json is corrected.
// If the file is not public domain or Creative Commons, the photo is removed from the data
// and nothing is downloaded, so the site keeps showing initials.

import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "data");
const WIDTH = 800; // pixels; sharp on high-resolution screens at the large size on each person's page
const REFRESH = process.argv.includes("--refresh");
const UA = { "User-Agent": "WhoRunsMyTown/0.1 (https://whorunsmytown.org)" };

const read = (region, file) => {
  const p = join(dataDir, region, file);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : [];
};
const write = (region, file, rows) =>
  writeFileSync(join(dataDir, region, file), JSON.stringify(rows, null, 2) + "\n");

const stripHtml = (s) =>
  String(s ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

// Ask Commons for a file's license and author. Returns null if Commons can't be reached.
async function commonsInfo(fileTitle) {
  const api =
    "https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=extmetadata&titles=" +
    encodeURIComponent(fileTitle);
  const res = await fetch(api, { headers: UA });
  if (!res.ok) return null;
  const json = await res.json();
  const page = Object.values(json?.query?.pages ?? {})[0];
  const meta = page?.imageinfo?.[0]?.extmetadata;
  if (!meta) return null;
  return {
    license: stripHtml(meta.LicenseShortName?.value),
    license_url: stripHtml(meta.LicenseUrl?.value) || undefined,
    credit: stripHtml(meta.Artist?.value) || stripHtml(meta.Credit?.value),
  };
}

const isFree = (license) => /^(public domain|pd|cc0|cc[ -]by)/i.test(license ?? "");
const isPermission = (license) => /^used with permission/i.test(license ?? "");

const regions = readdirSync(dataDir).filter((d) => d !== "sample" && statSync(join(dataDir, d)).isDirectory());
const sources = new Map(regions.flatMap((r) => read(r, "sources.json")).map((s) => [s.id, s]));

let fetched = 0, skipped = 0, failed = 0, corrected = 0, removed = 0;
for (const region of regions) {
  const people = read(region, "people.json");
  let changed = false;

  for (const person of people) {
    if (!person.photo) continue;
    const out = join(root, "public", person.photo.file);
    if (existsSync(out) && !REFRESH) {
      skipped++;
      continue;
    }
    const source = sources.get(person.photo.source_id);
    const file = source?.url.match(/commons\.wikimedia\.org\/wiki\/(File:.+)$/)?.[1];
    if (!file) {
      if (person.photo.download_url) {
        try {
          const res = await fetch(person.photo.download_url, { headers: UA });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          mkdirSync(dirname(out), { recursive: true });
          writeFileSync(out, Buffer.from(await res.arrayBuffer()));
          console.log(`SAVED   ${person.photo.file}  (${person.name}, ${person.photo.license})`);
          fetched++;
        } catch (e) {
          console.log(`FAILED  ${person.name}: ${e.message}`);
          failed++;
        }
      } else if (isPermission(person.photo.license)) {
        console.log(`WAITING ${person.name}: used with permission; save the file you were sent as public/${person.photo.file}`);
        skipped++;
      } else {
        console.log(`SKIP    ${person.name}: photo source is not a Commons file page and has no download_url`);
        failed++;
      }
      continue;
    }

    // Check the license and author against Commons. A photo is only downloaded once this check works.
    let info = null;
    try {
      info = await commonsInfo(decodeURIComponent(file).replace(/_/g, " "));
    } catch {}
    if (!info) {
      console.log(`SKIP    ${person.name}: could not check the license on Commons, try again later`);
      failed++;
      continue;
    }
    if (!isFree(info.license)) {
      console.log(`REMOVED ${person.name}: Commons lists the license as "${info.license}"`);
      delete person.photo;
      changed = true;
      removed++;
      continue;
    }
    const fix = {};
    if (info.license && info.license !== person.photo.license) fix.license = info.license;
    if (info.credit && info.credit !== person.photo.credit) fix.credit = info.credit;
    if (info.license_url && info.license_url !== person.photo.license_url) fix.license_url = info.license_url;
    if (Object.keys(fix).length) {
      Object.assign(person.photo, fix);
      if (!info.license_url) delete person.photo.license_url;
      console.log(`FIXED   ${person.name}: ${Object.entries(fix).map(([k, v]) => `${k} = ${v}`).join("; ")}`);
      changed = true;
      corrected++;
    }

    const url = `https://commons.wikimedia.org/wiki/Special:FilePath/${file.slice(5)}?width=${WIDTH}`;
    try {
      const res = await fetch(url, { headers: UA });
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

  if (changed) write(region, "people.json", people);
}

console.log(
  `\n${fetched} downloaded, ${skipped} already present, ${failed} failed, ${corrected} credit or license corrected, ${removed} removed (not freely licensed)`,
);
if (corrected || removed) console.log("people.json was updated. Run npm run validate before committing.");
