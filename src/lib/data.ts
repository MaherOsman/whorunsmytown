// Loads every JSON file under data/<region>/ at build time and answers the
// questions the pages ask: who sits on this body today, who presides, how did
// this person vote. Nothing here is stored opinion; everything is computed
// from the records. The validator (npm run validate) guarantees the records
// are consistent before a build is allowed to run.

// ---------- Record shapes (mirrors schema/*.schema.json) ----------
export type Id = string;
export interface Place {
  id: Id; name: string; type: "state" | "county" | "city" | "town" | "unincorporated";
  parent_id: Id | null; state_code: string; geoid?: string; description?: string;
  population?: { count: number; year: number; source_id: Id };
  form_of_government?: string; governing_body_id?: Id; boundary_file?: string; website?: string;
  contact?: PlaceContact;
}
export interface PlaceContact { name: string; address: string; phone?: string; email?: string; report_url?: string; source_ids: Id[] }
export interface Body {
  id: Id; name: string; place_id: Id; level: string; description?: string; seat_count: number;
  election_method: "at-large" | "by-district" | "mixed" | "not-recorded"; website?: string; meetings_url?: string; minutes_url?: string; partial?: boolean;
}
export interface Seat {
  id: Id; body_id: Id; title: string; kind: "member" | "executive"; presides?: boolean;
  district_id: Id | null; selection: "elected" | "appointed"; partisan: boolean; term_years?: number;
}
export interface Person {
  id: Id; name: string; official_contact?: { page?: string; email?: string; phone?: string };
  photo?: { file: string; credit: string; license: string; license_url?: string; download_url?: string; source_id: Id };
  bio?: {
    hometown?: SourcedText; background?: SourcedText; path_to_office?: SourcedText;
    supports?: { topic: string; summary: string; source_ids: Id[] }[];
    groups?: { name: string; role?: string; source_ids: Id[] }[];
    notable_actions?: { year?: number; summary: string; source_ids: Id[] }[];
  };
}
export interface SourcedText { text: string; source_ids: Id[] }
export interface WorkItem {
  id: Id; title: string; summary: string; topic: string; body_id: Id; person_ids: Id[]; as_of: string; source_ids: Id[];
}
export type Concern = "renting" | "water" | "zoning" | "general";
export interface Help {
  id: Id; place_id: Id; concern: Concern; scope: "place" | "county-wide" | "statewide"; name: string; handles: string;
  url: string; phone?: string; email?: string; address?: string; topics?: string[]; source_ids: Id[];
}
export interface Term {
  id: Id; person_id: Id; seat_id: Id; start_date: string; end_date: string | null;
  how: "elected" | "appointed"; party: string | null; source_ids: Id[];
  start_date_estimated?: boolean; scheduled_end?: string;
}
export interface Role {
  id: Id; person_id: Id; body_id: Id; title: string; kind: "presiding" | "vice-presiding";
  start_date: string; end_date: string | null; source_ids: Id[];
}
export interface Meeting {
  id: Id; body_id: Id; date: string; time?: string; kind: string; location?: string;
  agenda_source_id?: Id; minutes_source_id?: Id; video_url?: string;
  comment?: { summary: string; url: string; source_ids: Id[] };
}
export interface AgendaItem {
  id: Id; meeting_id: Id; item_number?: string; official_title: string; summary?: string;
  topics: string[]; result: string; person_ids?: Id[]; source_ids: Id[];
}
export interface Vote { id: Id; agenda_item_id: Id; person_id: Id; value: string; source_ids: Id[] }
export interface Statement {
  id: Id; person_id: Id; context: string; election_date?: string; topic: string;
  quote: string; date: string; source_ids: Id[];
}
export interface Source { id: Id; kind: string; title: string; publisher: string; url: string; archived_url?: string; retrieved: string }
export interface District { id: Id; body_id: Id; name: string; number?: number; boundary_file?: string; source_ids?: Id[] }
export interface Election {
  id: Id; name: string; date: string; kind: "primary" | "general" | "special" | "runoff"; place_id: Id;
  voter_info_url?: string; source_ids: Id[]; certified_date?: string; results_url?: string; turnout_percent?: number;
  summary?: string; measures_note?: string;
}
export interface Candidacy {
  id: Id; election_id: Id; seat_id: Id; person_id: Id; ballot_designation?: string;
  result: "pending" | "won" | "lost" | "advanced" | "withdrawn"; votes?: number; vote_percent?: number;
  unopposed?: boolean; source_ids: Id[];
}
export interface Measure {
  id: Id; election_id: Id; number: string; title: string; type: string; origin: "legislature" | "petition" | "local-body";
  summary: string; yes_means: string; no_means: string; fiscal_effect: string; topic?: string; url: string; source_ids: Id[];
  jurisdiction?: string; place_id?: Id; threshold?: "majority" | "fifty-five-percent" | "two-thirds";
  result?: "pending" | "passed" | "failed"; yes_percent?: number; result_source_id?: Id; result_final?: boolean;
}
export interface Assignment {
  id: Id; person_id: Id; organization: string; body_id?: Id; group: "committee" | "outside";
  role: string; year: number; source_ids: Id[];
}

import { existsSync } from "node:fs";
import { join } from "node:path";

// ---------- Load ----------
// Vite finds every data file at build time. Keys look like "../../data/sample/places.json".
const files = import.meta.glob<unknown[]>("../../data/*/*.json", { eager: true, import: "default" });
// Boundary outlines are read as text and parsed, since .geojson is not a type Vite knows.
const boundaryFiles = import.meta.glob<string>("../../data/*/boundaries/**/*.geojson", {
  eager: true,
  import: "default",
  query: "?raw",
});

// The fictional sample region is for testing the data model; it is never published.
const published = (path: string) => !path.includes("/data/sample/");

function load<T>(fileName: string): T[] {
  return Object.entries(files)
    .filter(([path]) => published(path) && path.endsWith(`/${fileName}`))
    .flatMap(([, list]) => list as T[]);
}

export const places = load<Place>("places.json");
export const bodies = load<Body>("bodies.json");
export const districts = load<District>("districts.json");
export const seats = load<Seat>("seats.json");
export const people = load<Person>("people.json");
export const terms = load<Term>("terms.json");
export const roles = load<Role>("roles.json");
export const meetings = load<Meeting>("meetings.json");
export const agendaItems = load<AgendaItem>("agenda-items.json");
export const votes = load<Vote>("votes.json");
export const statements = load<Statement>("statements.json");
export const sources = load<Source>("sources.json");
export const elections = load<Election>("elections.json");
export const candidacies = load<Candidacy>("candidacies.json");
export const assignments = load<Assignment>("assignments.json");
export const measures = load<Measure>("measures.json");
export const workItems = load<WorkItem>("work.json");
export const helpContacts = load<Help>("help.json");

const index = <T extends { id: Id }>(list: T[]) => new Map(list.map((r) => [r.id, r]));
const placeById = index(places);
const bodyById = index(bodies);
const seatById = index(seats);
const personById = index(people);
const meetingById = index(meetings);
const itemById = index(agendaItems);
const sourceById = index(sources);
const electionById = index(elections);

export const getPlace = (id: Id) => placeById.get(id);
export const getBody = (id: Id) => bodyById.get(id);
export const getSeat = (id: Id) => seatById.get(id);
export const getPerson = (id: Id) => personById.get(id);
export const getSource = (id: Id) => sourceById.get(id);
export const getElection = (id: Id) => electionById.get(id);

// ---------- Dates ----------
// "Today" is the day the site was built. Rebuild the site to move it forward.
export const today = new Date().toISOString().slice(0, 10);
/** What a person is working on now: shared work items they are on, seen in sources within the last six months. */
export function workOf(person: Person) {
  const cutoff = new Date(Date.parse(today) - 183 * 864e5).toISOString().slice(0, 10);
  return workItems
    .filter((w) => w.person_ids.includes(person.id) && w.as_of >= cutoff)
    .sort((a, b) => b.as_of.localeCompare(a.as_of));
}
const covers = (span: { start_date: string; end_date: string | null }, date: string) =>
  span.start_date <= date && (span.end_date === null || date < span.end_date);

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2025-03-11" -> "Mar 11, 2025" (read from the string, so no time-zone shifts). */
export const formatDate = (d: string) => `${months[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
export const formatYear = (d: string) => d.slice(0, 4);
const longMonths = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "2026-11-03" -> "Tuesday, November 3" */
export const formatDay = (d: string) =>
  `${weekdays[new Date(`${d}T12:00:00Z`).getUTCDay()]}, ${longMonths[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;
export const formatMonthDay = (d: string) => `${months[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

// ---------- Places and URLs ----------
/** The URL piece for one place: "zz" for a state, "example-county" for a county. */
function segment(p: Place): string {
  const state = p.state_code.toLowerCase();
  if (p.parent_id === null) return state;
  return p.id.startsWith(`${state}-`) ? p.id.slice(state.length + 1) : p.id;
}
/** Outermost first: [state, county, town]. */
export function ancestry(p: Place): Place[] {
  const chain: Place[] = [];
  for (let cur: Place | undefined = p; cur; cur = cur.parent_id ? placeById.get(cur.parent_id) : undefined) {
    chain.unshift(cur);
  }
  return chain;
}
/** "zz/example-county/sampleton" (no slashes at the ends). */
export const placeSlug = (p: Place) => ancestry(p).map(segment).join("/");
export const placeUrl = (p: Place) => `/${placeSlug(p)}/`;
export const personUrl = (p: Person) => `/people/${p.id}/`;

export const childPlaces = (p: Place) =>
  places.filter((c) => c.parent_id === p.id).sort((a, b) => a.name.localeCompare(b.name));
export const states = places.filter((p) => p.type === "state").sort((a, b) => a.name.localeCompare(b.name));

export const placeTypeLabel: Record<Place["type"], string> = {
  state: "State", county: "County", city: "City", town: "Town", unincorporated: "Unincorporated area",
};
export const governmentLabel: Record<string, string> = {
  "council-manager": "The elected council makes the rules. A hired manager carries them out day to day.",
  "mayor-council": "The elected mayor runs day-to-day operations. The elected council or board makes the laws.",
  commission: "Elected commissioners set policy and each oversee a department.",
  "town-meeting": "Residents vote on major decisions at an annual town meeting.",
  "board-administrator": "The elected board makes the rules. A hired county executive carries them out day to day.",
  "board-elected-executive": "An elected board sets policy; an elected executive runs day-to-day operations.",
  other: "",
};

// ---------- Who governs ----------
export interface Member {
  seat: Seat;
  person: Person;
  term: Term;
  role?: Role; // a leadership role held on this date, if any
  presiding: boolean;
}
export interface Governance {
  body: Body;
  members: Member[]; // voting members, in seat order
  executives: Member[]; // appointed or elected executives who do not vote
  vacancies: Seat[];
}

/** Everyone holding a seat on the body on a date, with the presiding member marked. */
export function governance(body: Body, asOf = today): Governance {
  const bodySeats = seats.filter((s) => s.body_id === body.id);
  const roleOn = (personId: Id) => roles.find((r) => r.body_id === body.id && r.person_id === personId && covers(r, asOf));
  const filled: Member[] = [];
  const vacancies: Seat[] = [];
  for (const seat of bodySeats) {
    const term = terms.find((t) => t.seat_id === seat.id && covers(t, asOf));
    const person = term && personById.get(term.person_id);
    if (!term || !person) {
      vacancies.push(seat);
      continue;
    }
    const role = roleOn(person.id);
    const presiding = seat.kind === "member" && (seat.presides === true || role?.kind === "presiding");
    filled.push({ seat, person, term, role, presiding });
  }
  return {
    body,
    members: filled.filter((m) => m.seat.kind === "member"),
    executives: filled.filter((m) => m.seat.kind === "executive"),
    vacancies,
  };
}
/** What to call someone's leading job: "Mayor" for a council-chosen mayor, otherwise the seat title. */
export const leadTitle = (m: Member) => m.role?.title ?? m.seat.title;
export const bodiesOfPlace = (p: Place) => bodies.filter((b) => b.place_id === p.id);

// ---------- One person ----------
export interface Office {
  term: Term; seat: Seat; body: Body; place: Place; roles: Role[];
  current: boolean; // holding it now
  upcoming: boolean; // elected, not yet sworn in
}
export function officesOf(person: Person, asOf = today): Office[] {
  return terms
    .filter((t) => t.person_id === person.id)
    .map((term) => {
      const seat = seatById.get(term.seat_id)!;
      const body = bodyById.get(seat.body_id)!;
      const place = placeById.get(body.place_id)!;
      const held = roles.filter(
        (r) =>
          r.person_id === person.id && r.body_id === body.id && r.start_date >= term.start_date &&
          (term.end_date === null || r.start_date < term.end_date),
      );
      return { term, seat, body, place, roles: held, current: covers(term, asOf), upcoming: term.start_date > asOf };
    })
    .sort((a, b) => b.term.start_date.localeCompare(a.term.start_date));
}

/** The most recent year's committee and board assignments for a person, leadership roles first. */
export function assignmentsOf(person: Person) {
  const mine = assignments.filter((a) => a.person_id === person.id);
  const year = Math.max(0, ...mine.map((a) => a.year));
  const rank = (r: string) => (r === "Chair" ? 0 : r === "Vice Chair" ? 1 : 2);
  return {
    year: year || undefined,
    list: mine.filter((a) => a.year === year).sort((a, b) => rank(a.role) - rank(b.role) || a.organization.localeCompare(b.organization)),
  };
}

export interface TermEnd {
  /** Exact date when a source gives one. */
  date?: string;
  /** "January 2029" when only the length of the term is known. */
  month?: string;
  /** The year the seat is next on the ballot (the year before the term ends). */
  ballotYear?: number;
}
/**
 * When the current holder's term ends. Uses the recorded end date when there is one;
 * otherwise counts the seat's fixed term length from the start date. Appointed seats
 * with no fixed term return nothing.
 */
export function termEnd(term: Term, seat: Seat): TermEnd | undefined {
  // Terms that end in November or December are filled at that year's November election;
  // terms that end in January were filled the November before.
  const ballot = (y: number, m: number) => (seat.selection === "elected" ? (m >= 11 ? y : y - 1) : undefined);
  if (term.end_date) {
    return { date: term.end_date, ballotYear: ballot(Number(term.end_date.slice(0, 4)), Number(term.end_date.slice(5, 7))) };
  }
  if (term.scheduled_end) {
    const [y, m] = term.scheduled_end.split("-").map(Number);
    return { month: `${longMonths[m - 1]} ${y}`, ballotYear: ballot(y, m) };
  }
  // Counting from a start date we haven't confirmed would only guess, so say nothing instead.
  if (!seat.term_years || term.start_date_estimated) return undefined;
  const endYear = Number(term.start_date.slice(0, 4)) + seat.term_years;
  const month = Number(term.start_date.slice(5, 7));
  return { month: `${longMonths[month - 1]} ${endYear}`, ballotYear: ballot(endYear, month) };
}
/** "Jan 6, 2025", or "December 2022" when only the month is confirmed. */
export const formatStart = (span: { start_date: string; start_date_estimated?: boolean }) =>
  span.start_date_estimated
    ? `${longMonths[Number(span.start_date.slice(5, 7)) - 1]} ${span.start_date.slice(0, 4)}`
    : formatDate(span.start_date);

export interface Tally { yes: number; no: number; abstain: number; absent: number; recused: number; split: boolean }
export function tally(itemId: Id): Tally {
  const v = votes.filter((x) => x.agenda_item_id === itemId);
  const n = (value: string) => v.filter((x) => x.value === value).length;
  const yes = n("yes"), no = n("no");
  return { yes, no, abstain: n("abstain"), absent: n("absent"), recused: n("recused"), split: yes > 0 && no > 0 };
}

export interface VoteRow { vote: Vote; item: AgendaItem; meeting: Meeting; body: Body; tally: Tally }
/** A person's votes, split votes first (they say the most), then newest first. */
export function votesOf(person: Person): VoteRow[] {
  return votes
    .filter((v) => v.person_id === person.id)
    .map((vote) => {
      const item = itemById.get(vote.agenda_item_id)!;
      const meeting = meetingById.get(item.meeting_id)!;
      return { vote, item, meeting, body: bodyById.get(meeting.body_id)!, tally: tally(item.id) };
    })
    // An item shows on the site only once a person has written its plain-language summary.
    .filter((r) => r.item.summary)
    .sort((a, b) => Number(b.tally.split) - Number(a.tally.split) || b.meeting.date.localeCompare(a.meeting.date));
}

// ---------- On the table: what officials are pushing for, deciding and have voted on ----------

export interface UpcomingMeeting { meeting: Meeting; body: Body; items: AgendaItem[]; agenda?: Source; /** Items on the agenda so far, including ones still waiting for a summary. */ posted: number }
/** Meetings from today on for these bodies, soonest first, each with the items on its agenda so far. */
export function upcomingMeetings(bodyIds: Id[], perBody = 1): UpcomingMeeting[] {
  const out: UpcomingMeeting[] = [];
  for (const id of bodyIds) {
    const body = bodyById.get(id);
    if (!body) continue;
    meetings
      .filter((m) => m.body_id === id && m.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, perBody)
      .forEach((meeting) =>
        out.push({
          meeting, body,
          items: agendaItems.filter((a) => a.meeting_id === meeting.id && a.summary).sort((a, b) => (a.item_number ?? "").localeCompare(b.item_number ?? "", undefined, { numeric: true })),
          agenda: meeting.agenda_source_id ? sourceById.get(meeting.agenda_source_id) : undefined,
          posted: agendaItems.filter((a) => a.meeting_id === meeting.id).length,
        }),
      );
  }
  return out.sort((a, b) => a.meeting.date.localeCompare(b.meeting.date));
}

/** Where a body posts its meetings: its meetings portal, else its minutes page, else its website. */
export const meetingsLink = (body: Body) => body.meetings_url ?? body.minutes_url ?? body.website;

export type TableKind = "pushing" | "deciding" | "voted";
export interface TableEntry {
  kind: TableKind; title: string; text: string; date: string; source_ids: Id[];
  /** The item's title exactly as printed on the agenda, shown small under the plain-language headline. */
  official?: string;
  /** Short line under the text: the vote and result, the meeting date, or who else is on it. */
  status: string; split?: boolean; others: Person[]; body?: Body;
}
export interface TableTopic { topic: string; entries: TableEntry[] }
const voteWord: Record<string, string> = { yes: "Voted yes", no: "Voted no", abstain: "Abstained", absent: "Absent for the vote", recused: "Recused" };
const resultWord: Record<string, string> = { passed: "passed", failed: "failed", continued: "was held for later", received: "was accepted", withdrawn: "was withdrawn", "no-action": "had no action" };

/** Everything on one person's table, grouped by topic: what they're pushing for now, items they brought
 *  to an upcoming meeting, and how they voted. Split votes come before unanimous ones because they say the
 *  most. Topics with the most going on come first. */
export function onTheTable(person: Person): TableTopic[] {
  const others = (ids: Id[]) => ids.filter((id) => id !== person.id).map((id) => personById.get(id)).filter((p): p is Person => !!p);
  const entries: (TableEntry & { topic: string; rank: number })[] = [];
  for (const w of workOf(person)) {
    entries.push({ kind: "pushing", topic: w.topic, rank: 0, title: w.title, text: w.summary, date: w.as_of, source_ids: w.source_ids, status: "", others: others(w.person_ids), body: bodyById.get(w.body_id) });
  }
  for (const a of agendaItems.filter((a) => a.summary && a.result === "upcoming" && a.person_ids?.includes(person.id))) {
    const m = meetingById.get(a.meeting_id);
    if (!m || m.date < today) continue;
    entries.push({ kind: "deciding", topic: a.topics[0], rank: 1, title: a.summary!, text: "", official: a.official_title, date: m.date, source_ids: a.source_ids, status: `Up for a vote ${formatDay(m.date)}`, others: others(a.person_ids ?? []), body: bodyById.get(m.body_id) });
  }
  // Absences and recusals say nothing about where someone stands, so they stay off the list.
  for (const r of votesOf(person).filter((r) => r.vote.value !== "absent" && r.vote.value !== "recused")) {
    const t = r.tally;
    const count = `${t.yes}–${t.no}`;
    entries.push({
      kind: "voted", topic: r.item.topics[0], rank: r.tally.split ? 2 : 3, title: r.item.summary!, text: "", official: r.item.official_title, date: r.meeting.date,
      source_ids: r.item.source_ids, split: t.split, others: [], body: r.body,
      status: `${voteWord[r.vote.value] ?? r.vote.value}. It ${resultWord[r.item.result] ?? r.item.result}${t.yes + t.no > 0 ? ` ${count}` : ""} on ${formatDate(r.meeting.date)}`,
    });
  }
  const byTopic = new Map<string, typeof entries>();
  for (const e of entries) {
    if (!byTopic.has(e.topic)) byTopic.set(e.topic, []);
    byTopic.get(e.topic)!.push(e);
  }
  return [...byTopic.entries()]
    .map(([topic, list]) => ({ topic, entries: list.sort((a, b) => a.rank - b.rank || b.date.localeCompare(a.date)) }))
    .sort((a, b) => b.entries.length - a.entries.length || a.topic.localeCompare(b.topic));
}

/** A calendar file for one meeting, so people can add it with one tap. Times are Pacific. */
export function meetingIcs(m: Meeting, body: Body, url: string): string {
  const d = m.date.replace(/-/g, "");
  let start = `DTSTART;VALUE=DATE:${d}`, end = "";
  if (m.time) {
    const [, h, min, ap] = m.time.match(/^(\d{1,2}):(\d{2}) (AM|PM)$/)!;
    const hour = (Number(h) % 12) + (ap === "PM" ? 12 : 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    start = `DTSTART;TZID=America/Los_Angeles:${d}T${pad(hour)}${min}00`;
    end = `DTEND;TZID=America/Los_Angeles:${d}T${pad(Math.min(hour + 3, 23))}${min}00`;
  }
  const esc = (t: string) => t.replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Who Runs My Town//Meetings//EN", "BEGIN:VEVENT",
    `UID:${m.id}@whorunsmytown.org`, `DTSTAMP:${today.replace(/-/g, "")}T000000Z`, start, end,
    `SUMMARY:${esc(`${body.name} meeting`)}`,
    m.location ? `LOCATION:${esc(m.location)}` : "",
    `DESCRIPTION:${esc(`Agenda, how to comment and what's coming up: ${url}`)}`,
    `URL:${url}`, "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean).join("\r\n") + "\r\n";
}

export const statementsOf = (person: Person) =>
  statements.filter((s) => s.person_id === person.id).sort((a, b) => b.date.localeCompare(a.date));

export const topicLabel = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).replace(/-/g, " ");
export const contextLabel: Record<string, string> = {
  "voter-guide": "Official voter guide statement",
  questionnaire: "Candidate questionnaire",
  "campaign-site": "Campaign website",
  debate: "Candidate debate",
  "official-statement": "Official statement",
};
// ---------- Elections ----------
/** The next election on or after the date that covers this place or anywhere above it. */
export function nextElection(place: Place, asOf = today): Election | undefined {
  const chain = new Set(ancestry(place).map((p) => p.id));
  return elections
    .filter((e) => e.date >= asOf && chain.has(e.place_id))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
}
/** Days ahead an election starts being mentioned around the site. Farther off, it's just noise. */
export const ELECTION_WINDOW_DAYS = 75;
/** The next election for a place, but only once it is within ELECTION_WINDOW_DAYS. */
export function soonElection(place: Place, asOf = today): Election | undefined {
  const e = nextElection(place, asOf);
  if (!e) return undefined;
  const days = Math.round((Date.parse(e.date) - Date.parse(asOf)) / 864e5);
  return days <= ELECTION_WINDOW_DAYS ? e : undefined;
}
const ballotOrder = (a: Measure, b: Measure) => {
  const na = Number(a.number), nb = Number(b.number);
  if (!isNaN(na) && !isNaN(nb)) return na - nb;
  // Lettered local measures: the regional one (RTM) first, then A, B, C ...
  return (b.number.length - a.number.length) || a.number.localeCompare(b.number);
};
/** Statewide propositions on an election's ballot, in ballot order. */
export const measuresFor = (electionId: Id) =>
  measures.filter((m) => m.election_id === electionId && !m.jurisdiction).sort(ballotOrder);
/** Local measures (city, county, school and special districts) on an election's ballot, in ballot order. */
export const localMeasuresFor = (electionId: Id) =>
  measures.filter((m) => m.election_id === electionId && m.jurisdiction).sort(ballotOrder);
/** Local measures that belong to one place on this site. */
export const measuresForPlace = (placeId: Id) =>
  measures.filter((m) => m.place_id === placeId).sort((a, b) => b.election_id.localeCompare(a.election_id) || ballotOrder(a, b));
export const thresholdLabel: Record<string, string> = {
  majority: "Passes with more than 50% yes",
  "fifty-five-percent": "Needs 55% yes to pass",
  "two-thirds": "Needs two-thirds (66.7%) yes to pass",
};
/** "Passed, 58.2% yes" style outcome, or undefined while pending. */
/** A measure still being counted, with the share of yes votes so far. Not a result: nothing is called. */
export function measureCounting(m: Measure) {
  if (m.result && m.result !== "pending") return undefined;
  if (m.yes_percent === undefined) return undefined;
  return { label: `Still counting: ${m.yes_percent}% yes so far` };
}
export function measureOutcome(m: Measure) {
  if (!m.result || m.result === "pending") return undefined;
  return {
    passed: m.result === "passed",
    label: `${m.result === "passed" ? "Passed" : "Failed"}${m.yes_percent !== undefined ? `, ${m.yes_percent}% yes` : ""}`,
    final: m.result_final === true,
  };
}
export const measureTypeLabel: Record<string, string> = {
  "initiative-statute": "Initiative statute",
  "initiative-constitutional-amendment": "Initiative constitutional amendment",
  "initiative-constitutional-amendment-and-statute": "Initiative constitutional amendment and statute",
  "legislative-statute": "Legislative statute",
  "legislative-constitutional-amendment": "Legislative constitutional amendment",
  bond: "Bond measure",
  referendum: "Referendum",
  local: "Local measure",
};
export const originLabel: Record<string, string> = {
  legislature: "Placed on the ballot by the Legislature",
  petition: "Placed on the ballot by voter petition signatures",
  "local-body": "Placed on the ballot by the local governing body",
};
// Where ballot measures live: the page for the next statewide election that has some on record,
// or, between elections, the most recent one. (The old /propositions/ page now redirects there.)
const measureElections = elections
  .filter((e) => e.place_id === "ca" && (measuresFor(e.id).length > 0 || localMeasuresFor(e.id).length > 0))
  .sort((a, b) => a.date.localeCompare(b.date));
const measureElection = measureElections.find((e) => e.date >= today) ?? measureElections[measureElections.length - 1];
export const propositionsUrl = measureElection ? `/elections/${measureElection.id}/` : "/elections/";

/** Sort key that lists winners (and runoff qualifiers) first, for races recorded without vote counts. */
export const resultRank = (result: string) => (result === "won" || result === "advanced" ? 0 : 1);
export const candidaciesFor = (seatId: Id, electionId?: Id) =>
  candidacies
    .filter((c) => c.seat_id === seatId && (!electionId || c.election_id === electionId))
    .sort((a, b) => resultRank(a.result) - resultRank(b.result) || (b.votes ?? 0) - (a.votes ?? 0));
export const candidaciesOf = (personId: Id) =>
  candidacies
    .filter((c) => c.person_id === personId)
    .map((c) => ({ candidacy: c, election: electionById.get(c.election_id)!, seat: seatById.get(c.seat_id)! }))
    .sort((a, b) => b.election.date.localeCompare(a.election.date));
/** Candidacies in a given year's elections for the seats of a body, grouped by seat. */
export function racesFor(body: Body, year: string) {
  const bodySeats = seats.filter((s) => s.body_id === body.id);
  return bodySeats
    .map((seat) => ({
      seat,
      entries: candidacies
        .filter((c) => c.seat_id === seat.id && electionById.get(c.election_id)?.date.startsWith(year))
        .map((c) => ({ candidacy: c, person: personById.get(c.person_id)!, election: electionById.get(c.election_id)! }))
        .sort((a, b) => resultRank(a.candidacy.result) - resultRank(b.candidacy.result) || (b.candidacy.votes ?? 0) - (a.candidacy.votes ?? 0)),
    }))
    .filter((r) => r.entries.length > 0);
}

export interface SeatStatus {
  kind: "on-ballot" | "re-elected" | "successor-elected";
  label: string;
  detail: string;
}
/** What is changing for a seat: on the upcoming ballot, or already decided with a new term ahead. */
export function seatStatus(seat: Seat, holder: Person | undefined, asOf = today): SeatStatus | undefined {
  const pending = candidacies.filter((c) => c.seat_id === seat.id && c.result === "pending" && (electionById.get(c.election_id)?.date ?? "") >= asOf);
  if (pending.length) {
    const e = electionById.get(pending[0].election_id)!;
    const names = pending.map((c) => personById.get(c.person_id)!.name);
    const holderRunning = holder && pending.some((c) => c.person_id === holder.id);
    return holderRunning
      ? {
          kind: "on-ballot",
          label: `On the ${formatMonthDay(e.date)} ballot`,
          detail: `Running for re-election on ${formatDay(e.date)}. On the ballot: ${names.join(" and ")}.`,
        }
      : {
          kind: "on-ballot",
          label: `Seat on the ${formatMonthDay(e.date)} ballot`,
          detail: `${holder ? `${holder.name} is not on the ballot. ` : ""}Voters choose between ${names.join(" and ")} on ${formatDay(e.date)}.`,
        };
  }
  const next = terms
    .filter((t) => t.seat_id === seat.id && t.start_date > asOf)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  if (!next) return undefined;
  const winner = personById.get(next.person_id)!;
  const win = candidacies.find((c) => c.seat_id === seat.id && c.person_id === winner.id && c.result === "won");
  const e = win && electionById.get(win.election_id);
  const how = e ? ` in the ${formatDate(e.date)} ${e.kind}` : "";
  if (holder && holder.id === winner.id) {
    return {
      kind: "re-elected",
      label: `Re-elected, new term ${formatDate(next.start_date)}`,
      detail: `Re-elected${how}${win?.unopposed ? ", unopposed" : win?.vote_percent ? ` with ${win.vote_percent}% of the vote` : ""}. The new four-year term begins ${formatDate(next.start_date)}.`,
    };
  }
  return {
    kind: "successor-elected",
    label: `${winner.name} takes office ${formatDate(next.start_date)}`,
    detail: `${winner.name} was elected${how} and takes office ${formatDate(next.start_date)}.`,
  };
}

/** A person's photo, only if its file has been added to public/. Otherwise the site shows initials. */
export function photoOf(person: Person) {
  if (!person.photo || !existsSync(join(process.cwd(), "public", person.photo.file))) return undefined;
  const source = sourceById.get(person.photo.source_id);
  return { src: `/${person.photo.file}`, ...person.photo, page: source?.url };
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

// ---------- Map outlines ----------
interface GeoJSON {
  type: string;
  features?: { geometry: { type: string; coordinates: number[][][] | number[][][][] } }[];
  geometry?: { type: string; coordinates: number[][][] | number[][][][] };
  coordinates?: number[][][] | number[][][][];
}
/** Each shape in a boundary file with its name and Census GEOID, if the file gives them. */
export function shapes(file: string | undefined): { name?: string; geoid?: string; rings: number[][][] }[] {
  if (!file) return [];
  const entry = Object.entries(boundaryFiles).find(([path]) => path.endsWith(`/data/${file}`));
  if (!entry) return [];
  const g = JSON.parse(entry[1]) as { features: { properties?: { name?: string; geoid?: string }; geometry: { type: string; coordinates: never } }[] };
  return g.features.filter((f) => f.geometry.type !== "Point").map((f) => ({
    name: f.properties?.name,
    geoid: f.properties?.geoid,
    rings: f.geometry.type === "Polygon" ? (f.geometry.coordinates as number[][][]) : (f.geometry.coordinates as number[][][][]).flat(),
  }));
}
/** Named label points (e.g. city names) stored in a map context file. */
export function labelPoints(file: string | undefined): { name: string; geoid?: string; point: [number, number] }[] {
  if (!file) return [];
  const entry = Object.entries(boundaryFiles).find(([path]) => path.endsWith(`/data/${file}`));
  if (!entry) return [];
  const g = JSON.parse(entry[1]) as { features: { properties?: { name?: string; geoid?: string }; geometry: { type: string; coordinates: [number, number] } }[] };
  return g.features
    .filter((f) => f.geometry.type === "Point" && f.properties?.name)
    .map((f) => ({ name: f.properties!.name!, geoid: f.properties!.geoid, point: f.geometry.coordinates }));
}
export const districtsOfBody = (b: Body) =>
  districts.filter((d) => d.body_id === b.id).sort((a, c) => (a.number ?? 0) - (c.number ?? 0));

/** Places that have a governing body on record, by Census GEOID, so the map can raise them. */
export const coveredGeoids = new Set(places.filter((p) => p.geoid && p.governing_body_id).map((p) => p.geoid!));

/** All rings (lists of [lon, lat]) in a boundary file. */
export function rings(boundaryFile: string | undefined): number[][][] {
  if (!boundaryFile) return [];
  const entry = Object.entries(boundaryFiles).find(([path]) => path.endsWith(`/data/${boundaryFile}`));
  if (!entry) return [];
  const g = JSON.parse(entry[1]) as GeoJSON;
  const geoms = g.type === "FeatureCollection" ? g.features!.map((f) => f.geometry) : g.type === "Feature" ? [g.geometry!] : [g as never];
  return geoms.flatMap((geom: { type: string; coordinates: never }) =>
    geom.type === "Polygon" ? (geom.coordinates as number[][][]) : (geom.coordinates as number[][][][]).flat(),
  );
}

// ---------- Wayfinding and search ----------
import { COUNTY_COLORS, NEUTRAL_COLOR } from "./site";
/** The county a place sits in (the place itself for a county), or undefined for a state. */
export const countyOf = (p: Place): Place | undefined => ancestry(p).find((a) => a.type === "county");
/** The wayfinding colour for a place: its county's colour. */
export const colorOf = (p: Place) => COUNTY_COLORS[countyOf(p)?.geoid ?? ""] ?? NEUTRAL_COLOR;
/** Counties with a governing body on record, A to Z. */
export const coveredCounties = () =>
  places.filter((p) => p.type === "county" && p.governing_body_id).sort((a, b) => a.name.localeCompare(b.name));
/** "Santa Clara" from "Santa Clara County"; San Francisco stays as is. */
export const shortName = (p: Place) => p.name.replace(/ County$/, "");

export interface SearchEntry { k: "place" | "person"; n: string; d: string; u: string; c: string }
/** Everything the search boxes can find: every place and everyone holding a seat today. */
export function searchIndex(): SearchEntry[] {
  const out: SearchEntry[] = [];
  for (const p of places) {
    if (p.type === "state") continue;
    const county = countyOf(p);
    out.push({
      k: "place", n: p.name, u: placeUrl(p), c: colorOf(p),
      d: p.type === "county" ? (p.name === "San Francisco" ? "City and county" : "County") : `${placeTypeLabel[p.type]} in ${county?.name ?? ""}`,
    });
  }
  for (const b of bodies) {
    const place = placeById.get(b.place_id);
    if (!place) continue;
    const g = governance(b);
    for (const m of [...g.members, ...g.executives]) {
      out.push({ k: "person", n: m.person.name, u: personUrl(m.person), c: colorOf(place), d: `${leadTitle(m)}, ${place.name}` });
    }
  }
  return out;
}
