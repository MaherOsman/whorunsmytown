// Everything the "your results" block needs for one place: who represents it, what they have done
// lately, which elections touch it, and who to contact about common problems.
import {
  getBody, getPlace, governance, countyOf, workOf, nextElection, elections, measures, candidacies,
  getSeat, getPerson, helpContacts, shortName, today,
  type Place, type Member, type Person, type Help, type Concern, type Election, type Measure, type Id,
} from "./data";
import { districtsInCity } from "./locate";

export const isCity = (p: Place) => p.type === "city" || p.type === "town";

/** The person a resident thinks of as "the mayor" (or board chair for a county without one). */
export function leaderOf(p: Place): Member | undefined {
  if (!p.governing_body_id) return undefined;
  const g = governance(getBody(p.governing_body_id)!);
  return (
    g.executives.find((m) => m.seat.title === "Mayor") ??
    g.members.find((m) => m.role?.title === "Mayor") ??
    g.members.find((m) => m.presiding) ??
    g.members[0]
  );
}

/** How the leader got the job, in a few words. */
export function howChosen(m: Member, place: Place): string {
  if (m.seat.kind === "executive") return `Elected by voters across ${place.name}`;
  if (m.role?.title === "Mayor") return "Council member chosen as mayor by the council";
  if (m.seat.presides) return `Elected by voters across ${place.name}`;
  return m.role ? `${m.role.title} of the council` : "Council member";
}

export interface Recent { person: Person; text: string; title?: string; when: string; sort: string; source_ids: Id[] }
/** Current work and recent notable actions for a list of people, newest first. */
export function recentFor(people: Person[], max = 6): Recent[] {
  const out: Recent[] = [];
  const thisYear = Number(today.slice(0, 4));
  for (const person of people) {
    for (const w of workOf(person)) {
      out.push({ person, title: w.title, text: w.summary, when: `Working on it now`, sort: w.as_of, source_ids: w.source_ids });
    }
    for (const a of person.bio?.notable_actions ?? []) {
      if (!a.year || a.year < thisYear - 2) continue;
      out.push({ person, text: a.summary, when: String(a.year), sort: `${a.year}-00-00`, source_ids: a.source_ids });
    }
  }
  // Keep the list balanced: at most two items per person before anyone gets a third.
  out.sort((a, b) => b.sort.localeCompare(a.sort));
  const seen = new Map<Id, number>();
  const picked: Recent[] = [];
  for (const round of [2, 99]) {
    for (const r of out) {
      if (picked.includes(r)) continue;
      const n = seen.get(r.person.id) ?? 0;
      if (n >= round) continue;
      picked.push(r);
      seen.set(r.person.id, n + 1);
      if (picked.length >= max) break;
    }
    if (picked.length >= max) break;
  }
  return picked.sort((a, b) => b.sort.localeCompare(a.sort));
}

/** Measures that voters in this place see: the city's own, the county's, and multi-county ones naming it. */
export function measuresHere(place: Place, election: Election): Measure[] {
  const county = countyOf(place);
  const name = county ? shortName(county) : "";
  return measures.filter(
    (m) =>
      m.election_id === election.id &&
      m.jurisdiction &&
      (m.place_id === place.id ||
        (county && m.place_id === county.id) ||
        (!m.place_id && name && new RegExp(`\\b${name}\\b`).test(m.jurisdiction) && /count(y|ies)/i.test(m.jurisdiction))),
  );
}

/** Races for this place's council and its county board in an election, grouped by seat. */
export function racesHere(place: Place, election: Election) {
  const county = countyOf(place);
  const bodyIds = new Set([place.governing_body_id, county?.governing_body_id].filter(Boolean) as Id[]);
  const bySeat = new Map<Id, { seat: NonNullable<ReturnType<typeof getSeat>>; entries: { person: Person; result: string; pct?: number }[] }>();
  for (const c of candidacies.filter((c) => c.election_id === election.id)) {
    const seat = getSeat(c.seat_id);
    if (!seat || !bodyIds.has(seat.body_id)) continue;
    const person = getPerson(c.person_id);
    if (!person) continue;
    if (!bySeat.has(seat.id)) bySeat.set(seat.id, { seat, entries: [] });
    bySeat.get(seat.id)!.entries.push({ person, result: c.result, pct: c.vote_percent });
  }
  return [...bySeat.values()].map((r) => ({ ...r, entries: r.entries.sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0)) }));
}

/** The most recent election before today that covered this place. */
export function lastElection(place: Place): Election | undefined {
  const chain = new Set<Id>([place.id, countyOf(place)?.id ?? "", place.parent_id ?? "", "ca"]);
  return elections.filter((e) => e.date < today && chain.has(e.place_id)).sort((a, b) => b.date.localeCompare(a.date))[0];
}

export const concernLabels: Record<Concern, { label: string; hint: string; subject: string }> = {
  renting: { label: "A renting problem", hint: "Rent increases, evictions, repairs, deposits", subject: "a renting problem" },
  water: { label: "A water problem", hint: "Bills, outages, water quality, flooding", subject: "a water problem" },
  zoning: { label: "Zoning or building", hint: "Permits, what can be built, code complaints", subject: "a zoning or building issue" },
  general: { label: "Something else", hint: "Streets, trash, noise, or any complaint", subject: "a concern" },
};
export const concerns = Object.keys(concernLabels) as Concern[];

/** Who to contact about a concern here, most local first. County-wide entries fill in for cities. */
export function helpFor(place: Place, concern: Concern): Help[] {
  const own = helpContacts.filter((h) => h.place_id === place.id && h.concern === concern);
  const county = countyOf(place);
  const wide = county && county.id !== place.id
    ? helpContacts.filter((h) => h.place_id === county.id && h.concern === concern && h.scope === "county-wide")
    : [];
  return [...own, ...wide];
}

export interface HereData {
  place: Place;
  county: Place;
  city: Place | undefined;
  leader: Member | undefined;
  supervisors: Member[];
  /** Districts that may be this place's, when we cannot tell from a city name alone. */
  candidates: Id[];
  next: Election | undefined;
  last: Election | undefined;
}
export function hereData(place: Place): HereData {
  const county = countyOf(place)!;
  const countyGov = governance(getBody(county.governing_body_id!)!);
  const city = isCity(place) ? place : undefined;
  return {
    place,
    county,
    city,
    leader: leaderOf(place),
    supervisors: countyGov.members,
    candidates: city ? districtsInCity(city) : countyGov.members.map((m) => m.seat.district_id).filter((d): d is Id => !!d),
    next: nextElection(place),
    last: lastElection(place),
  };
}
export { getPlace };
