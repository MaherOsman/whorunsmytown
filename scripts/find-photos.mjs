// Looks for freely licensed photos of every official and candidate who doesn't have one yet.
// Run with: npm run find-photos
//
// It searches three places, by name plus the office they hold or seek:
//   1. Wikidata: the person's main image (most Wikipedia articles have one)
//   2. Wikimedia Commons: files whose title or description names the person
//   3. Openverse: Creative Commons photos on Flickr and other sites, where many
//      cities, counties, campaigns and local papers post event photos
//
// Nothing is added to the site until you look at it. The script writes
// photo-candidates/review.html: open it in a browser, check that each face is the
// right person, and copy the command under any photo you want to keep, e.g.
//   npm run find-photos -- --accept luis-alejo 2
// Accepting adds the photo and its source to the data. Then run npm run photos to
// download it (Commons files get their license checked again at that step).
//
// Options:
//   --only <region>   search one region, e.g. --only ca-merced
//   --auto            also accept Wikidata matches whose description names the place
//                     or office (still worth a glance at review.html afterward)
//   --limit <n>       stop after n people (handy for a quick test)

import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "data");
const outDir = join(root, "photo-candidates");
const UA = { "User-Agent": "WhoRunsMyTown/0.1 (https://whorunsmytown.org; photo search)" };
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const today = new Date().toISOString().slice(0, 10);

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
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const isFree = (license) => /^(public domain|pd|cc0|cc[ -]by)/i.test(license ?? "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (res.status === 429) {
        await sleep(5000 * (attempt + 1));
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      await sleep(1000);
    }
  }
  return null;
}

const regions = readdirSync(dataDir).filter((d) => d !== "sample" && statSync(join(dataDir, d)).isDirectory());

// ---------- accept a candidate ----------
if (args[0] === "--accept") {
  const [, personId, nStr] = args;
  const candidates = JSON.parse(readFileSync(join(outDir, "candidates.json"), "utf8"));
  const entry = candidates.find((c) => c.person_id === personId);
  const pick = entry?.found?.[Number(nStr) - 1];
  if (!pick) {
    console.log(`No candidate ${nStr} for ${personId}. Check photo-candidates/review.html.`);
    process.exit(1);
  }
  const people = read(entry.region, "people.json");
  const sources = read(entry.region, "sources.json");
  const person = people.find((p) => p.id === personId);
  const sourceId = `src-photo-${personId}`;
  const ext = (pick.ext || "jpg").replace("jpeg", "jpg");
  const others = sources.filter((s) => s.id !== sourceId);
  others.push({
    id: sourceId,
    kind: "other",
    title: pick.title,
    publisher: pick.from === "openverse" ? pick.provider || "Openverse" : "Wikimedia Commons",
    url: pick.page,
    retrieved: today,
  });
  person.photo = {
    file: `photos/${personId}.${ext}`,
    credit: pick.credit || "Unknown",
    license: pick.license,
    ...(pick.license_url ? { license_url: pick.license_url } : {}),
    ...(pick.from === "openverse" ? { download_url: pick.image } : {}),
    source_id: sourceId,
  };
  write(entry.region, "people.json", people);
  write(entry.region, "sources.json", others);
  console.log(`Added photo for ${person.name}. Now run: npm run photos`);
  process.exit(0);
}

// ---------- who needs a photo ----------
const only = opt("--only");
const limit = Number(opt("--limit") ?? Infinity);
const wanted = [];
for (const region of regions) {
  if (only && region !== only) continue;
  const people = read(region, "people.json");
  const terms = read(region, "terms.json");
  const cands = read(region, "candidacies.json");
  const seats = new Map(read(region, "seats.json").map((s) => [s.id, s]));
  const bodies = new Map(read(region, "bodies.json").map((b) => [b.id, b]));
  const places = new Map(read(region, "places.json").map((p) => [p.id, p]));
  for (const person of people) {
    if (person.photo) continue;
    const term =
      terms.find((t) => t.person_id === person.id && (!t.end_date || t.end_date >= today)) ??
      terms.find((t) => t.person_id === person.id);
    const cand = cands.find((c) => c.person_id === person.id);
    const seat = seats.get(term?.seat_id ?? cand?.seat_id);
    const body = seat && bodies.get(seat.body_id);
    const place = body && places.get(body.place_id);
    wanted.push({
      region,
      person,
      office: [seat?.title, body?.name].filter(Boolean).join(", "),
      place: place?.name ?? "",
      current: Boolean(term && (!term.end_date || term.end_date >= today)),
    });
  }
}
wanted.sort((a, b) => Number(b.current) - Number(a.current));

// Words that suggest a search result is about this person and not someone with the same name.
const contextWords = (w) => {
  const words = new Set(["california", "politician", "mayor", "supervisor", "council", "assembly", "senator"]);
  for (const s of [w.place, w.office]) for (const x of s.toLowerCase().split(/[^a-z]+/)) if (x.length > 3) words.add(x);
  for (const x of ["county", "city", "board", "district", "member", "town", "seat", "vice"]) words.delete(x);
  return [...words];
};
const placeWords = (w) =>
  w.place
    .toLowerCase()
    .replace(/\b(county|city|town|of)\b/g, "")
    .trim();

// ---------- Wikidata ----------
async function wikidata(w) {
  const search = await getJson(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=7&search=${encodeURIComponent(w.person.name)}`,
  );
  const ids = (search?.search ?? []).map((s) => s.id);
  if (!ids.length) return [];
  const ents = await getJson(
    `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims|descriptions|labels&languages=en&ids=${ids.join("|")}`,
  );
  const out = [];
  for (const id of ids) {
    const e = ents?.entities?.[id];
    const human = e?.claims?.P31?.some((c) => c.mainsnak?.datavalue?.value?.id === "Q5");
    const image = e?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (!human || !image) continue;
    const desc = e.descriptions?.en?.value ?? "";
    const pw = placeWords(w);
    const strong = (pw && desc.toLowerCase().includes(pw)) || /california/i.test(desc);
    out.push({ from: "wikidata", file: `File:${image}`, note: `Wikidata ${id}: ${desc || "no description"}`, strong });
  }
  return out;
}

// ---------- Commons search ----------
async function commonsSearch(w) {
  const q = `"${w.person.name}" ${placeWords(w)}`.trim();
  const res = await getJson(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=6&srsearch=${encodeURIComponent(q + " filetype:bitmap")}`,
  );
  let hits = res?.query?.search ?? [];
  if (!hits.length) {
    const res2 = await getJson(
      `https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=6&srsearch=${encodeURIComponent(`"${w.person.name}" filetype:bitmap`)}`,
    );
    hits = res2?.query?.search ?? [];
  }
  return hits.map((h) => ({ from: "commons", file: h.title, note: stripHtml(h.snippet).slice(0, 160) }));
}

// Fill in license, author, thumbnail for Commons files.
async function commonsDetails(list) {
  if (!list.length) return [];
  const titles = [...new Set(list.map((c) => c.file))];
  const res = await getJson(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=extmetadata|url|mime&iiurlwidth=320&titles=${encodeURIComponent(titles.join("|"))}`,
  );
  const byTitle = new Map(Object.values(res?.query?.pages ?? {}).map((p) => [p.title, p.imageinfo?.[0]]));
  const norm = (t) => t.replace(/_/g, " ");
  const out = [];
  for (const c of list) {
    const info = byTitle.get(norm(c.file));
    if (!info) continue;
    const m = info.extmetadata ?? {};
    const license = stripHtml(m.LicenseShortName?.value);
    if (!isFree(license)) continue;
    out.push({
      ...c,
      title: norm(c.file),
      page: `https://commons.wikimedia.org/wiki/${encodeURIComponent(norm(c.file).replace(/ /g, "_")).replace(/%3A/, ":")}`,
      thumb: info.thumburl,
      license,
      license_url: stripHtml(m.LicenseUrl?.value) || undefined,
      credit: stripHtml(m.Artist?.value) || stripHtml(m.Credit?.value),
      ext: (info.mime ?? "image/jpeg").split("/")[1],
    });
  }
  return out;
}

// ---------- Openverse (Flickr and others, CC only) ----------
async function openverse(w) {
  const res = await getJson(
    `https://api.openverse.org/v1/images/?page_size=6&license=by,by-sa,cc0,pdm&q=${encodeURIComponent(`"${w.person.name}"`)}`,
  );
  const words = contextWords(w);
  return (res?.results ?? [])
    .map((r) => {
      const text = `${r.title} ${(r.tags ?? []).map((t) => t.name).join(" ")}`.toLowerCase();
      const license =
        r.license === "cc0" ? "CC0" : r.license === "pdm" ? "Public domain" : `CC ${r.license.toUpperCase()} ${r.license_version ?? ""}`.trim();
      return {
        from: "openverse",
        provider: r.source ? r.source[0].toUpperCase() + r.source.slice(1) : undefined,
        title: r.title || "Untitled",
        page: r.foreign_landing_url,
        image: r.url,
        thumb: r.thumbnail || r.url,
        license,
        license_url: r.license_url,
        credit: r.creator || r.source,
        ext: (r.filetype || r.url.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z]/g, "").slice(0, 4),
        note: (r.tags ?? []).slice(0, 8).map((t) => t.name).join(", "),
        context: words.filter((x) => text.includes(x)).length,
      };
    })
    .filter((r) => r.page && r.image && /^(jpg|jpeg|png|webp)$/.test(r.ext))
    .sort((a, b) => b.context - a.context);
}

// ---------- run ----------
mkdirSync(outDir, { recursive: true });
const results = [];
let n = 0, autoAdded = 0;
for (const w of wanted.slice(0, limit)) {
  n++;
  process.stdout.write(`[${n}/${Math.min(wanted.length, limit)}] ${w.person.name} ... `);
  const [wd, cs, ov] = await Promise.all([wikidata(w), commonsSearch(w), openverse(w)]);
  const commons = await commonsDetails([...wd, ...cs.filter((c) => !wd.some((d) => d.file === c.file))]);
  const found = [...commons, ...ov];
  console.log(found.length ? `${found.length} found` : "nothing");
  results.push({ person_id: w.person.id, region: w.region, name: w.person.name, office: w.office, place: w.place, found });

  if (args.includes("--auto")) {
    const best = commons.find((c) => c.from === "wikidata" && c.strong);
    if (best) {
      const people = read(w.region, "people.json");
      const sources = read(w.region, "sources.json");
      const person = people.find((p) => p.id === w.person.id);
      const sourceId = `src-photo-${w.person.id}`;
      if (!sources.some((s) => s.id === sourceId))
        sources.push({ id: sourceId, kind: "other", title: best.title, publisher: "Wikimedia Commons", url: best.page, retrieved: today });
      person.photo = {
        file: `photos/${w.person.id}.${best.ext.replace("jpeg", "jpg")}`,
        credit: best.credit || "Unknown",
        license: best.license,
        ...(best.license_url ? { license_url: best.license_url } : {}),
        source_id: sourceId,
      };
      write(w.region, "people.json", people);
      write(w.region, "sources.json", sources);
      autoAdded++;
    }
  }
  await sleep(300);
}

writeFileSync(join(outDir, "candidates.json"), JSON.stringify(results, null, 2) + "\n");

// Review page: one card per person, thumbnails with license and an accept command.
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const withHits = results.filter((r) => r.found.length);
const html = `<!doctype html><meta charset="utf-8"><title>Photo candidates</title>
<style>
body{font:15px/1.4 system-ui,sans-serif;margin:24px;max-width:1200px;color:#222}
h2{margin:32px 0 4px;font-size:18px} .sub{color:#666;margin:0 0 8px}
.row{display:flex;gap:12px;flex-wrap:wrap} .c{width:200px;border:1px solid #ddd;border-radius:8px;padding:8px;font-size:12px}
.c img{width:100%;height:200px;object-fit:cover;border-radius:4px;background:#eee}
code{display:block;background:#f4f4f4;padding:4px;margin-top:6px;user-select:all;word-break:break-all}
.tag{display:inline-block;background:#e8f0fe;border-radius:3px;padding:0 4px;margin-right:4px}
</style>
<h1>Photo candidates</h1>
<p>${withHits.length} of ${results.length} people have possible photos. Check each face is the right person and that it reads as a portrait.
Copy the command under a photo to add it, then run <b>npm run photos</b>. Licenses shown are the ones listed by the source.</p>
${withHits
  .map(
    (r) => `<h2>${esc(r.name)}</h2><p class="sub">${esc(r.office)} ${r.place ? "· " + esc(r.place) : ""}</p><div class="row">
${r.found
  .map(
    (c, i) => `<div class="c"><a href="${esc(c.page)}" target="_blank"><img loading="lazy" src="${esc(c.thumb)}"></a>
<div><span class="tag">${esc(c.from)}</span>${esc(c.license)}</div><div>${esc(c.title)}</div><div style="color:#666">${esc(c.credit)}</div>
<div style="color:#888">${esc(c.note)}</div><code>npm run find-photos -- --accept ${esc(r.person_id)} ${i + 1}</code></div>`,
  )
  .join("\n")}</div>`,
  )
  .join("\n")}
<h2>No photo found</h2><p>${results
  .filter((r) => !r.found.length)
  .map((r) => esc(r.name))
  .join(", ")}</p>
<p>For these, see docs/photo-outreach.md: ask the office for a headshot.</p>`;
writeFileSync(join(outDir, "review.html"), html);

console.log(`\n${withHits.length} of ${results.length} people have possible photos. Open photo-candidates/review.html to choose.`);
if (autoAdded) console.log(`${autoAdded} Wikidata matches were added automatically. Run npm run photos, then npm run validate.`);
