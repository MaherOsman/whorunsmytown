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
  "roles.json": "role",
  "elections.json": "election",
  "candidacies.json": "candidacy",
  "assignments.json": "assignment",
  "measures.json": "measure",
  "work.json": "work-item",
  "help.json": "help",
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

// A boundary file must exist and hold a polygon outline.
const checkBoundary = (where, file, { allowPoints = false } = {}) => {
  const full = join(dataDir, file);
  if (!existsSync(full)) return error(where, `boundary_file ${file} not found`);
  try {
    const g = JSON.parse(readFileSync(full, "utf8"));
    const geoms = g.type === "FeatureCollection" ? g.features.map((f) => f.geometry) : g.type === "Feature" ? [g.geometry] : [g];
    const ok = (x) => x && (x.type === "Polygon" || x.type === "MultiPolygon" || (allowPoints && x.type === "Point"));
    if (!geoms.length || !geoms.every(ok)) {
      error(where, `${file} must contain Polygon or MultiPolygon shapes${allowPoints ? " (or Point labels)" : ""}`);
    }
  } catch (e) {
    error(where, `boundary_file ${file} is not valid GeoJSON (${e.message})`);
  }
};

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
for (const { record: p, where } of records.place) {
  if (p.population) checkSources(where, [p.population.source_id]);
  if (p.boundary_file) checkBoundary(where, p.boundary_file);
  else if (p.governing_body_id && p.type === "county") warn(where, "no boundary_file, so the map cannot outline this place");
  if (p.map_context_file) checkBoundary(where, p.map_context_file, { allowPoints: true });
  if (p.governing_body_id) {
    const body = get(p.governing_body_id, "body");
    if (!body) mustRef(where, "governing_body_id", p.governing_body_id, "body");
    else if (body.place_id !== p.id) error(where, `governing body ${body.id} belongs to ${body.place_id}, not this place`);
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
  const all = seatsByBody.get(b.id) ?? [];
  const members = all.filter((s) => s.kind === "member");
  if (members.length > b.seat_count || (members.length < b.seat_count && !b.partial)) {
    error(where, `seat_count is ${b.seat_count} but ${members.length} member seats are listed${b.partial ? "" : " (set partial: true while seats are still being added)"}`);
  }
  if (b.partial && members.length === b.seat_count) warn(where, "every seat is listed; remove partial");
  if (members.filter((s) => s.presides).length > 1) error(where, "only one seat can automatically preside over a body");
}

// Districts
for (const { record: d, where } of records.district) {
  mustRef(where, "body_id", d.body_id, "body");
  checkSources(where, d.source_ids);
  const body = get(d.body_id, "body");
  if (body && body.election_method === "at-large") error(where, "body elects at-large, so it should have no districts");
  if (!records.seat.some(({ record: s }) => s.district_id === d.id)) warn(where, "no seat represents this district");
  if (d.boundary_file) checkBoundary(where, d.boundary_file);
}

// Seats
for (const { record: s, where } of records.seat) {
  mustRef(where, "body_id", s.body_id, "body");
  if (s.district_id !== null) {
    const d = get(s.district_id, "district");
    if (!d) error(where, `district_id "${s.district_id}" is not an existing district`);
    else if (d.body_id !== s.body_id) error(where, "its district belongs to a different body");
  }
  if (s.kind === "executive") {
    if (s.district_id !== null) error(where, "an executive seat cannot represent a district");
    if (s.presides) error(where, "an executive does not preside over the body; only member seats can");
  }
}

// People: photos are optional until their files are added to public/
for (const { record: p, where } of records.person) {
  const b = p.bio ?? {};
  for (const part of [b.hometown, b.background, b.path_to_office, ...(b.supports ?? []), ...(b.groups ?? []), ...(b.notable_actions ?? [])]) if (part) checkSources(where, part.source_ids);
  if (!p.photo) continue;
  checkSources(where, [p.photo.source_id]);
  if (!existsSync(join(root, "public", p.photo.file))) warn(where, `photo public/${p.photo.file} not added yet; initials will show`);
}

// Help contacts: county-wide entries only make sense on a county
for (const { record: h, where } of records["help"]) {
  mustRef(where, "place_id", h.place_id, "place");
  const place = get(h.place_id, "place");
  if (h.scope === "county-wide" && place && place.type !== "county") error(where, "only a county can have county-wide help contacts");
  if (h.scope === "statewide" && place && place.type !== "state") error(where, "only a state can have statewide help contacts");
  checkSources(where, h.source_ids);
}

// Place contacts (city hall or Clerk of the Board) cite their sources too
for (const { record: p, where } of records["place"]) if (p.contact) checkSources(where, p.contact.source_ids);

// Current work: shared by everyone on it
for (const { record: w, where } of records["work-item"]) {
  mustRef(where, "body_id", w.body_id, "body");
  for (const id of w.person_ids) mustRef(where, "person_ids", id, "person");
  checkSources(where, w.source_ids);
}

// Terms
for (const { record: t, where } of records.term) {
  mustRef(where, "person_id", t.person_id, "person");
  mustRef(where, "seat_id", t.seat_id, "seat");
  checkSources(where, t.source_ids);
  if (t.end_date !== null && t.end_date <= t.start_date) error(where, "end_date must be after start_date");
  // A future start date is fine for someone already elected; it marks a seat changing hands.
  if (t.start_date > today && t.how !== "elected") warn(where, "start_date is in the future");
  const seat = get(t.seat_id, "seat");
  if (seat && !seat.partisan && t.party !== null) error(where, "party must be null because this seat is nonpartisan");
}
const overlaps = (a, b) =>
  a.start_date < (b.end_date ?? "9999-12-31") && b.start_date < (a.end_date ?? "9999-12-31");
const termList = records.term.map((x) => x.record);
// True if the term is a voting-member seat on the given body.
const memberOf = (t, bodyId) => {
  const seat = get(t.seat_id, "seat");
  return seat?.body_id === bodyId && seat.kind === "member";
};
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

// Meetings: a past meeting links its minutes; an upcoming one links its agenda or the portal listing it
const meetingPast = new Map();
for (const { record: m, where } of records.meeting) {
  mustRef(where, "body_id", m.body_id, "body");
  const past = m.date < today;
  meetingPast.set(m.id, past);
  if (m.minutes_source_id) {
    checkSources(where, [m.minutes_source_id]);
    const src = get(m.minutes_source_id, "source");
    if (src && src.kind !== "minutes") warn(where, `minutes_source_id points to a "${src.kind}" source, not "minutes"`);
    if (!past) error(where, "an upcoming meeting cannot have minutes yet");
  }
  if (m.agenda_source_id) checkSources(where, [m.agenda_source_id]);
  if (m.comment) checkSources(where, m.comment.source_ids);
  if (!m.minutes_source_id && !m.agenda_source_id) error(where, "a meeting needs its minutes or its agenda as a source");
  if (past && !m.minutes_source_id) warn(where, "this meeting has happened: add its minutes when they are posted");
}

// Agenda items: upcoming items only on upcoming meetings, and nothing past stays "upcoming"
const upcomingItems = new Set();
for (const { record: a, where } of records["agenda-item"]) {
  mustRef(where, "meeting_id", a.meeting_id, "meeting");
  checkSources(where, a.source_ids);
  (a.person_ids ?? []).forEach((id) => mustRef(where, "person_ids", id, "person"));
  if (!a.summary) warn(where, `needs a plain-language summary before it shows on the site: "${a.official_title.slice(0, 90)}"`);
  const past = meetingPast.get(a.meeting_id);
  if (a.result === "upcoming") {
    upcomingItems.add(a.id);
    if (past) warn(where, "the meeting has happened: record the result from the minutes");
  } else if (past === false) {
    error(where, `the meeting has not happened yet, so the result should be "upcoming", not "${a.result}"`);
  }
}

// Votes: each voter must have held a seat on that body on the meeting date
const votesByItem = new Map();
for (const { record: v, where } of records.vote) {
  mustRef(where, "agenda_item_id", v.agenda_item_id, "agenda-item");
  if (upcomingItems.has(v.agenda_item_id)) error(where, "votes can only be recorded after the meeting, once the item has a result");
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
    (t) => t.person_id === v.person_id && memberOf(t, meeting.body_id) && covers(t, meeting.date)
  );
  if (!seated) error(where, `${v.person_id} was not a voting member of ${meeting.body_id} on ${meeting.date}`);
}
// Roll calls should list everyone seated that day
for (const [itemId, votes] of votesByItem) {
  const item = get(itemId, "agenda-item");
  const meeting = item && get(item.meeting_id, "meeting");
  if (!meeting) continue;
  const seated = termList.filter((t) => memberOf(t, meeting.body_id) && covers(t, meeting.date));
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

// Roles: a leadership role is held by a sitting member, one holder of each kind at a time
const dayBefore = (d) => new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10);
const roleList = records.role.map((x) => x.record);
for (const { record: r, where } of records.role) {
  mustRef(where, "person_id", r.person_id, "person");
  mustRef(where, "body_id", r.body_id, "body");
  checkSources(where, r.source_ids);
  if (r.end_date !== null && r.end_date <= r.start_date) error(where, "end_date must be after start_date");
  // The holder must be a voting member on the first and last day of the role.
  const days = [r.start_date, ...(r.end_date ? [dayBefore(r.end_date)] : [])];
  for (const day of days) {
    if (!termList.some((t) => t.person_id === r.person_id && memberOf(t, r.body_id) && covers(t, day))) {
      error(where, `${r.person_id} was not a voting member of ${r.body_id} on ${day}`);
    }
  }
  if (r.kind === "presiding") {
    const autoSeat = (seatsByBody.get(r.body_id) ?? []).find((s) => s.presides);
    if (autoSeat) error(where, `${autoSeat.title} presides automatically on this body, so a presiding Role conflicts with it`);
  }
}
for (let i = 0; i < roleList.length; i++) {
  for (let j = i + 1; j < roleList.length; j++) {
    const a = roleList[i], b = roleList[j];
    if (a.body_id === b.body_id && a.kind === b.kind && overlaps(a, b)) {
      error(`roles ${a.id} and ${b.id}`, `two people cannot hold the ${a.kind} role on the same body at once`);
    }
  }
}

// Elections and candidacies
for (const { record: e, where } of records.election) {
  mustRef(where, "place_id", e.place_id, "place");
  checkSources(where, e.source_ids);
}
const candList = records.candidacy.map((x) => x.record);
for (const { record: c, where } of records.candidacy) {
  mustRef(where, "election_id", c.election_id, "election");
  mustRef(where, "seat_id", c.seat_id, "seat");
  mustRef(where, "person_id", c.person_id, "person");
  checkSources(where, c.source_ids);
  const e = get(c.election_id, "election");
  const seat = get(c.seat_id, "seat");
  if (seat && seat.selection !== "elected") error(where, `${seat.title} is not an elected seat`);
  if (e && e.date >= today && !["pending", "withdrawn"].includes(c.result)) {
    error(where, `result "${c.result}" cannot be known before the ${e.date} election`);
  }
  if (e && e.date < today && c.result === "pending") warn(where, `the ${e.date} election has passed; record the result`);
  if (c.unopposed && c.result === "lost") error(where, "an unopposed candidate cannot lose");
  if (candList.some((o) => o !== c && o.election_id === c.election_id && o.seat_id === c.seat_id && o.person_id === c.person_id)) {
    error(where, "duplicate candidacy for this person, seat and election");
  }
}
for (const e of records.election.map((x) => x.record)) {
  const bySeat = new Map();
  for (const c of candList.filter((c) => c.election_id === e.id)) {
    if (!bySeat.has(c.seat_id)) bySeat.set(c.seat_id, []);
    bySeat.get(c.seat_id).push(c);
  }
  for (const [seatId, list] of bySeat) {
    if (list.filter((c) => c.result === "won").length > 1) error(`election ${e.id}`, `more than one winner recorded for ${seatId}`);
  }
}

// Assignments: committees of a body are held by its members; one chair and one vice chair per committee a year
const asgList = records.assignment.map((x) => x.record);
for (const { record: a, where } of records.assignment) {
  mustRef(where, "person_id", a.person_id, "person");
  checkSources(where, a.source_ids);
  if (a.group === "committee" && !a.body_id) error(where, "a committee assignment needs the body_id it belongs to");
  if (a.body_id) {
    mustRef(where, "body_id", a.body_id, "body");
    const yearStart = `${a.year}-01-01`, yearEnd = `${a.year + 1}-01-01`;
    const served = termList.some(
      (t) => t.person_id === a.person_id && memberOf(t, a.body_id) && t.start_date < yearEnd && (t.end_date === null || t.end_date > yearStart),
    );
    if (!served) error(where, `${a.person_id} did not serve on ${a.body_id} in ${a.year}`);
  }
  if (a.year > Number(today.slice(0, 4))) error(where, `year ${a.year} is in the future`);
  for (const lead of ["Chair", "Vice Chair"]) {
    if (a.role === lead && asgList.some((o) => o !== a && o.organization === a.organization && o.year === a.year && o.role === lead)) {
      error(where, `two people are listed as ${lead} of ${a.organization} in ${a.year}`);
    }
  }
}

// Measures: one per number in an election
for (const { record: m, where } of records.measure) {
  mustRef(where, "election_id", m.election_id, "election");
  checkSources(where, m.source_ids);
  if (records.measure.some(({ record: o }) => o !== m && o.election_id === m.election_id && o.number === m.number && o.jurisdiction === m.jurisdiction)) {
    error(where, `two measures numbered ${m.number} in ${m.election_id}`);
  }
  if (m.place_id) mustRef(where, "place_id", m.place_id, "place");
  if (m.type === "local" && !m.jurisdiction) error(where, "a local measure needs the jurisdiction that votes on it");
  if (m.type === "local" && !m.threshold) error(where, "a local measure needs its vote threshold");
  if (m.result_source_id) checkSources(where, [m.result_source_id]);
  const e = get(m.election_id, "election");
  if (e && e.date > today && m.result && m.result !== "pending") error(where, `result "${m.result}" cannot be known before the ${e.date} election`);
  if (e && e.date < today && (m.result ?? "pending") === "pending") warn(where, `the ${e.date} election has passed; record the result`);
  if (m.result && m.result !== "pending" && !m.result_source_id) error(where, "a recorded result needs result_source_id");
  if (m.result && m.result !== "pending" && m.yes_percent !== undefined) {
    const need = { majority: 50, "fifty-five-percent": 55, "two-thirds": 66.67 }[m.threshold ?? "majority"];
    const passed = m.threshold === "majority" || !m.threshold ? m.yes_percent > need : m.yes_percent >= need;
    if (passed !== (m.result === "passed")) warn(where, `yes_percent ${m.yes_percent} does not match result "${m.result}" for a ${m.threshold ?? "majority"} threshold; double-check`);
  }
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

if (process.argv.includes("--leaders")) {
  // What the map shows "overhead" for each place today: the governing body as a group,
  // its presiding member highlighted, and any executive beneath them.
  const asOf = process.argv.find((a) => a.startsWith("--as-of="))?.slice(8) ?? today;
  console.log(`\nLeaders as of ${asOf} (computed):`);
  for (const { record: p } of records.place) {
    const body = p.governing_body_id && get(p.governing_body_id, "body");
    if (!body) continue;
    console.log(`\n  ${p.name}: ${body.name}`);
    const current = termList.filter((t) => get(t.seat_id, "seat")?.body_id === body.id && covers(t, asOf));
    const name = (id) => get(id, "person")?.name ?? id;
    const roleOf = (pid) =>
      roleList.find((r) => r.body_id === body.id && r.person_id === pid && covers(r, asOf))?.title;
    const members = current.filter((t) => get(t.seat_id, "seat").kind === "member");
    const presider =
      members.find((t) => get(t.seat_id, "seat").presides) ??
      members.find((t) => roleList.some((r) => r.body_id === body.id && r.kind === "presiding" && r.person_id === t.person_id && covers(r, asOf)));
    for (const t of members) {
      const seat = get(t.seat_id, "seat");
      const role = roleOf(t.person_id);
      const star = t === presider ? "  * " : "    ";
      console.log(`  ${star}${name(t.person_id)}, ${seat.title}${role ? ` (${role})` : ""}`);
    }
    for (const t of current.filter((t) => get(t.seat_id, "seat").kind === "executive")) {
      console.log(`      ${name(t.person_id)}, ${get(t.seat_id, "seat").title}, works with the ${body.name}`);
    }
    if (!presider) console.log("      (no presiding member recorded for this date)");
  }
}

for (const w of warnings) console.log(`WARNING ${w}`);
for (const e of errors) console.log(`ERROR   ${e}`);
console.log(`\n${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
