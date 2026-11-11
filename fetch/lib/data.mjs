// Reading and writing the site's data files from the fetcher.
//
// The fetcher only ever adds or fills in records: new meetings, agenda items, minutes links and
// split votes. It never edits people, bios, terms or anything a person wrote, and everything it
// adds is marked "fetched": true so a reviewer can see what came from a machine.

import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../../data/", import.meta.url).pathname;

export const todayIso = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());

export const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Lazily loads data/<region>/<file>.json and writes back only the files that changed. */
export class DataStore {
  constructor() {
    this.files = new Map(); // path -> { records, dirty }
  }

  path(region, file) {
    return join(ROOT, region, file);
  }

  list(region, file) {
    const p = this.path(region, file);
    if (!this.files.has(p)) {
      const records = existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : [];
      this.files.set(p, { records, dirty: false });
    }
    return this.files.get(p).records;
  }

  touch(region, file) {
    this.list(region, file);
    this.files.get(this.path(region, file)).dirty = true;
  }

  /** Every record of one kind across all regions, e.g. all("people.json"). */
  all(file) {
    return readdirSync(ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== "sample")
      .flatMap((d) => this.list(d.name, file));
  }

  /** Adds a source if its URL isn't already one, and returns its id. */
  source(region, { id, kind, title, publisher, url }) {
    const sources = this.list(region, "sources.json");
    const existing = sources.find((s) => s.url === url) ?? this.all("sources.json").find((s) => s.url === url);
    if (existing) return existing.id;
    let sid = id, n = 2;
    while (this.all("sources.json").some((s) => s.id === sid)) sid = `${id}-${n++}`;
    sources.push({ id: sid, kind, title, publisher, url, retrieved: todayIso() });
    this.touch(region, "sources.json");
    return sid;
  }

  save() {
    const written = [];
    for (const [p, f] of this.files) {
      if (!f.dirty) continue;
      writeFileSync(p, JSON.stringify(f.records, null, 2) + "\n");
      written.push(p.slice(p.indexOf("data/")));
    }
    return written;
  }
}

/** Item numbers like "D.4" or "8.b" become id-safe "d-4" / "8-b". */
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Voting members seated on a body on a date, with a normalized last name for matching roll calls. */
export function seatedOn(store, bodyId, date) {
  const seats = new Set(store.all("seats.json").filter((s) => s.body_id === bodyId && s.kind === "member").map((s) => s.id));
  const people = new Map(store.all("people.json").map((p) => [p.id, p]));
  return store
    .all("terms.json")
    .filter((t) => seats.has(t.seat_id) && t.start_date <= date && (!t.end_date || t.end_date > date))
    .map((t) => people.get(t.person_id))
    .filter(Boolean);
}

export const normName = (s) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z\s-]/g, "")
    .trim();

/** Matches a name from a roll call ("Duong", "Betty Duong", "Supervisor Duong") to a seated person. */
export function matchPerson(name, seated) {
  const n = normName(name).replace(/^(supervisor|councilmember|council member|mayor|vice mayor|president|vice president|chair|vice chair)\s+/, "");
  const full = seated.find((p) => normName(p.name) === n);
  if (full) return full;
  const last = n.split(/\s+/).pop();
  const byLast = seated.filter((p) => normName(p.name).split(/\s+/).pop() === last || normName(p.name).endsWith(n));
  return byLast.length === 1 ? byLast[0] : undefined;
}
