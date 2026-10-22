// Checks every data file against the schemas and against the project's rules.
// Run with: npm run validate
//
// Two kinds of problems are reported:
//   ERROR   - the data is wrong or breaks a rule; must be fixed before publishing.
//   WARNING - worth a look, but may be fine.

import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const schemaDir = join(root, "schema");
const dataDir = join(root, "data");

// Each data file name maps to the record type (schema) its entries follow.
const RECORD_TYPES = {
  "places.json": "place",
  "bodies.json": "body",
  "districts.json": "district",
  "seats.json": "seat",
  "people.json": "person",
  "terms.json": "term",
  "meetings.json": "meeting",
  "agenda-items.json": "agenda-item",
  "votes.json": "vote",
  "statements.json": "statement",
  "sources.json": "source",
};

const errors = [];
const warnings = [];
const error = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

// ---------- 1. Load schemas ----------
const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);
for (const file of readdirSync(schemaDir)) {
  if (file.endsWith(".schema.json")) {
    ajv.addSchema(JSON.parse(readFileSync(join(schemaDir, file), "utf8")));
  }
}
const validators = {};
for (const type of new Set(Object.values(RECORD_TYPES))) {
  validators[type] = ajv.getSchema(`https://whorunsmytown.org/schema/${type}.schema.json`);
}

// ---------- 2. Load every region folder and check each record's shape ----------
const records = {}; // type -> array of { record, where }
for (const type of Object.values(RECORD_TYPES)) records[type] = [];
const byId = new Map(); // id -> { type, record, where }
const invalidIds = new Set(); // records that failed their schema; already reported

const regions = readdirSync(dataDir).filter((d) => statSync(join(dataDir, d)).isDirectory());
for (const region of regions) {
  for (const file of readdirSync(join(dataDir, region))) {
    if (!file.endsWith(".json")) continue;
    const type = RECORD_TYPES[file];
    const path = `data/${region}/${file}`;
    if (!type) {
      error(path, "unknown data file name; expected one of " + Object.keys(RECORD_TYPES).join(", "));
      continue;
    }
    let list;
    try {
      list = JSON.parse(readFileSync(join(dataDir, region, file), "utf8"));
    } catch (e) {
      error(path, `not valid JSON (${e.message})`);
      continue;
    }
    if (!Array.isArray(list)) {
      error(path, "must contain a JSON array of records");
      continue;
    }
    list.forEach((record, i) => {
      const where = `${path} [${i}] ${record?.id ?? "(no id)"}`;
      if (!validators[type](record)) {
        for (const e of validators[type].errors) {
          error(where, `${e.instancePath || "(record)"} ${e.message}`);
        }
        if (typeof record?.id === "string") invalidIds.add(record.id);
        return;
      }
      if (byId.has(record.id)) {
        error(where, `duplicate id, already used in ${byId.get(record.id).where}`);
        return;
      }
      byId.set(record.id, { type, record, where });
      records[type].push({ record, where });
    });
  }
}

// ---------- 3. Cross-record rules ----------
const today = new Date().toISOString().slice(0, 10);
const get = (id, type) => {
  const hit = byId.get(id);
  return hit && hit.type === type ? hit.record : undefined;
};
const mustRef = (where, field, id, type) => {
  if (invalidIds.has(id)) return; // its own errors are already listed
  if (!get(id, type)) error(where, `${field} "${id}" is not an existing ${type}`);
};
const usedSources = new Set();
const checkSources = (where, ids) => {
  for (const id of ids) {
    usedSources.add(id);
    mustRef(where, "source_ids", id, "source");
  }
};
// A term covers a date if it started on or before it and had not yet ended.
const covers = (term, date) => term.start_date <= date && (term.end_date === null || date < term.end_date);

for (const [type, list] of Object.entries(records)) {
  for (const { record } of list) {
    if (record.last_verified && record.last_verified > today) {
      error(byId.get(record.id).where, `last_verified ${record.last_verified} is in the future`);
    }
  }
}

// Places: state > county > city/town/unincorporated
// Exceptions such as Virginia's independent cities and Washington, D.C. will need their own rule when we reach them.
const expectedParent = { state: null, county: "state", city: "county", town: "county", unincorporated: "county" };
for (const { record: p, where } of records.place) {
  if (p.type === "state") {
    if (p.parent_id !== null) error(where, "a state must have parent_id null");
    continue;
  }
  if (p.parent_id === null) {
    error(where, `a ${p.type} must have a parent place`);
    continue;
  }
  const parent = get(p.parent_id, "place");
  if (!parent) {
    error(where, `parent_id "${p.parent_id}" is not an existing place`);
  } else {
    if (parent.type !== expectedParent[p.type]) {
      error(where, `a ${p.type} should sit inside a ${expectedParent[p.type]}, not a ${parent.type}`);
    }
    if (parent.state_code !== p.state_code) error(where, `state_code ${p.state_code} differs from parent's ${parent.state_code}`);
  }
}

// Bodies
const seatsByBody = new Map();
for (const { record: s } of records.seat) {
  if (!seatsByBody.has(s.body_id)) seatsByBody.set(s.body_id, []);
  seatsByBody.get(s.body_id).push(s);
}
for (const { record: b, where } of records.body) {
  mustRef(where, "place_id", b.place_id, "place");
  const seats = seatsByBody.get(b.id) ?? [];
  if (seats.length !== b.seat_count) error(where, `seat_count is ${b.seat_count} but ${seats.length} seats are listed`);
}

// Districts
for (const { record: d, where } of records.district) {
  mustRef(where, "body_id", d.body_id, "body");
  checkSources(where, d.source_ids);
  const body = get(d.body_id, "body");
  if (body && body.election_method === "at-large") error(where, "body elects at-large, so it should have no districts");
  if (!records.seat.some(({ record: s }) => s.district_id === d.id)) warn(where, "no seat represents this district");
  if (d.boundary_file && !existsSync(join(dataDir, d.boundary_file))) error(where, `boundary_file ${d.boundary_file} not found`);
}

// Seats
for (const { record: s, where } of records.seat) {
  mustRef(where, "body_id", s.body_id, "body");
  if (s.district_id !== null) {
    const d = get(s.district_id, "district");
    if (!d) error(where, `district_id "${s.district_id}" is not an existing district`);
    else if (d.body_id !== s.body_id) error(where, "its district belongs to a different body");
  }
}

// People
for (const { record: p, where } of records.person) {
  if (p.photo) checkSources(where, [p.photo.source_id]);
}

// Terms
for (const { record: t, where } of records.term) {
  mustRef(where, "person_id", t.person_id, "person");
  mustRef(where, "seat_id", t.seat_id, "seat");
  checkSources(where, t.source_ids);
  if (t.end_date !== null && t.end_date <= t.start_date) error(where, "end_date must be after start_date");
  if (t.start_date > today) warn(where, "start_date is in the future");
  const seat = get(t.seat_id, "seat");
  if (seat && !seat.partisan && t.party !== null) error(where, "party must be null because this seat is nonpartisan");
}
const overlaps = (a, b) =>
  a.start_date < (b.end_date ?? "9999-12-31") && b.start_date < (a.end_date ?? "9999-12-31");
const termList = records.term.map((x) => x.record);
for (let i = 0; i < termList.length; i++) {
  for (let j = i + 1; j < termList.length; j++) {
    const a = termList[i], b = termList[j];
    if (!overlaps(a, b)) continue;
    if (a.seat_id === b.seat_id) error(`terms ${a.id} and ${b.id}`, "two people cannot hold the same seat at the same time");
    const sa = get(a.seat_id, "seat"), sb = get(b.seat_id, "seat");
    if (a.person_id === b.person_id && sa && sb && sa.body_id === sb.body_id) {
      error(`terms ${a.id} and ${b.id}`, "one person cannot hold two seats on the same body at once");
    }
  }
}

// Meetings
for (const { record: m, where } of records.meeting) {
  mustRef(where, "body_id", m.body_id, "body");
  checkSources(where, [m.minutes_source_id]);
  const src = get(m.minutes_source_id, "source");
  if (src && src.kind !== "minutes") warn(where, `minutes_source_id points to a "${src.kind}" source, not "minutes"`);
  if (m.date > today) warn(where, "meeting date is in the future");
}

// Agenda items
for (const { record: a, where } of records["agenda-item"]) {
  mustRef(where, "meeting_id", a.meeting_id, "meeting");
  checkSources(where, a.source_ids);
}

// Votes: each voter must have held a seat on that body on the meeting date
const votesByItem = new Map();
for (const { record: v, where } of records.vote) {
  mustRef(where, "agenda_item_id", v.agenda_item_id, "agenda-item");
  mustRef(where, "person_id", v.person_id, "person");
  checkSources(where, v.source_ids);
  if (!votesByItem.has(v.agenda_item_id)) votesByItem.set(v.agenda_item_id, []);
  const list = votesByItem.get(v.agenda_item_id);
  if (list.some((x) => x.person_id === v.person_id)) error(where, "this person already has a vote on this item");
  list.push(v);

  const item = get(v.agenda_item_id, "agenda-item");
  const meeting = item && get(item.meeting_id, "meeting");
  if (!meeting) continue;
  const seated = termList.some(
    (t) => t.person_id === v.person_id && get(t.seat_id, "seat")?.body_id === meeting.body_id && covers(t, meeting.date)
  );
  if (!seated) error(where, `${v.person_id} did not hold a seat on ${meeting.body_id} on ${meeting.date}`);
}
// Roll calls should list everyone seated that day
for (const [itemId, votes] of votesByItem) {
  const item = get(itemId, "agenda-item");
  const meeting = item && get(item.meeting_id, "meeting");
  if (!meeting) continue;
  const seated = termList.filter((t) => get(t.seat_id, "seat")?.body_id === meeting.body_id && covers(t, meeting.date));
  for (const t of seated) {
    if (!votes.some((v) => v.person_id === t.person_id)) {
      warn(byId.get(itemId).where, `no vote recorded for ${t.person_id}, who held a seat that day`);
    }
  }
}

// Statements
for (const { record: s, where } of records.statement) {
  mustRef(where, "person_id", s.person_id, "person");
  checkSources(where, s.source_ids);
  if (s.quote !== s.quote.trim()) warn(where, "quote has leading or trailing spaces");
}

// Sources nobody points to
for (const { record: s, where } of records.source) {
  if (!usedSources.has(s.id)) warn(where, "no record uses this source");
}

// ---------- 4. Report ----------
const count = Object.values(records).reduce((n, l) => n + l.length, 0);
console.log(`Checked ${count} records in ${regions.length} region folder(s): ${regions.join(", ")}`);

if (process.argv.includes("--votes")) {
  // Example of a computed fact: split votes are derived from Vote records, never typed in.
  console.log("\nVote tallies (computed):");
  for (const { record: a } of records["agenda-item"]) {
    const votes = votesByItem.get(a.id) ?? [];
    const yes = votes.filter((v) => v.value === "yes").length;
    const no = votes.filter((v) => v.value === "no").length;
    const split = yes > 0 && no > 0 ? "  SPLIT" : "";
    console.log(`  ${a.official_title}: ${yes}-${no}, ${a.result}${split}`);
  }
}

for (const w of warnings) console.log(`WARNING ${w}`);
for (const e of errors) console.log(`ERROR   ${e}`);
console.log(`\n${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
