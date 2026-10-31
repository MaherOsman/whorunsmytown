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
/** Each official's current work and recent notable actions together, current work first, then newest. */
export function workByPerson(people: Person[], perPerson = 4): { person: Person; items: Recent[] }[] {
  const thisYear = Number(today.slice(0, 4));
  return people.map((person) => {
    const items: Recent[] = [
      ...workOf(person).map((w) => ({ person, title: w.title, text: w.summary, when: "Working on it now", sort: `9-${w.as_of}`, source_ids: w.source_ids })),
      ...(person.bio?.notable_actions ?? [])
        .filter((a) => a.year && a.year >= thisYear - 2)
        .map((a) => ({ person, text: a.summary, when: String(a.year), sort: `0-${a.year}`, source_ids: a.source_ids })),
    ];
    return { person, items: items.sort((a, b) => b.sort.localeCompare(a.sort)).slice(0, perPerson) };
  });
}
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

export const concernLabels: Record<Concern, { label: string; hint: string }> = {
  renting: { label: "Renting or housing", hint: "Rent, evictions, repairs, unfair treatment" },
  water: { label: "Water", hint: "Bills, water quality, leaks and flooding" },
  zoning: { label: "Zoning or building", hint: "Permits, construction, code violations" },
  general: { label: "Something else", hint: "Streets, trash, noise, or any other complaint" },
};
export const concerns = Object.keys(concernLabels) as Concern[];

/** The follow-up question for each concern. The answer decides who is listed first. */
export interface Topic { id: string; label: string; subject: string; what: string; ask: string }
export const topics: Record<Concern, Topic[]> = {
  renting: [
    { id: "rent", label: "Rent increase, eviction or deposit", subject: "a rent increase, eviction or deposit problem", what: "What happened (dates, amounts, and any notice you received):", ask: "What I'm asking for:" },
    { id: "repairs", label: "Repairs or unsafe conditions", subject: "repairs or unsafe conditions in my rental", what: "What needs repair, and when I asked my landlord to fix it:", ask: "What I'm asking for (for example, an inspection):" },
    { id: "unfair", label: "Treated unfairly or discriminated against", subject: "unfair treatment in housing", what: "What happened, when, and who was involved:", ask: "What I'm asking for:" },
  ],
  water: [
    { id: "bill", label: "Bill or service problem", subject: "a water bill or service problem", what: "What's wrong with my bill or service (account number if you have it):", ask: "What I'm asking for:" },
    { id: "quality", label: "Water quality or pollution", subject: "water quality or pollution", what: "What I noticed (taste, color, smell, or pollution) and where:", ask: "What I'm asking for:" },
    { id: "street", label: "Leak, break or flooding in the street", subject: "a water leak or flooding", what: "Where the water is (address or cross streets) and when it started:", ask: "What I'm asking for:" },
  ],
  zoning: [
    { id: "mine", label: "A permit or project of my own", subject: "a permit or project at my property", what: "The property address and what I want to build or change:", ask: "My question:" },
    { id: "neighbor", label: "A neighbor's project or building", subject: "a construction project near me", what: "The project address and what is being built:", ask: "What I'd like to know or ask for:" },
    { id: "violation", label: "Something unsafe or built without a permit", subject: "a possible code violation", what: "The address and what I saw (dates help):", ask: "What I'm asking for (for example, an inspection):" },
  ],
  general: [
    { id: "streets", label: "Streets, sidewalks, lights or graffiti", subject: "a street or sidewalk problem", what: "What the problem is and exactly where (address or cross streets):", ask: "What I'm asking for:" },
    { id: "trash", label: "Trash, dumping, noise or a nuisance", subject: "a trash, noise or nuisance problem", what: "What is happening, where, and how often:", ask: "What I'm asking for:" },
    { id: "other", label: "Something else", subject: "a concern", what: "What happened:", ask: "What I'm asking for:" },
  ],
};

/** One way to get help, ready to show as a card. */
export interface Route {
  key: string; name: string; handles: string; phone?: string; email?: string; address?: string;
  url?: string; urlLabel?: string; level: "local" | "county" | "office" | "state";
}
const fits = (h: Help, topic: string) => !h.topics || h.topics.includes(topic);
const asRoute = (h: Help, level: Route["level"]): Route => ({
  key: h.id, name: h.name, handles: h.handles, phone: h.phone, email: h.email, address: h.address, url: h.url, urlLabel: "Website", level,
});

/** What to tell someone calling the city or county office for each kind of problem. */
function officeAdvice(place: Place, concern: Concern, topic: string, hasLocal: boolean): string {
  const city = isCity(place);
  const plan = city ? "the Planning Division" : "the county Planning Department";
  const code = "Code Enforcement";
  const a: Record<string, string> = {
    "renting.rent": hasLocal
      ? "Call to ask about any local rules on rent increases or evictions, or how to reach the program above."
      : `We don't know of a rent program run by ${place.name}. California law limits rent increases and requires a reason for most evictions in many rentals. Call to ask whether any local tenant protections apply.`,
    "renting.repairs": `Ask your landlord for repairs in writing and keep a copy. If nothing gets fixed, call and ask for ${code} or a housing inspection. An inspector can order repairs.`,
    "renting.unfair": "Call and ask who handles fair housing complaints. You can also file with the state, listed below.",
    "water.bill": "Your water provider's name and phone number are printed on your bill, so start there. If you're not sure who provides your water, call and ask which agency serves your street.",
    "water.quality": "For tap water that looks, smells or tastes wrong, call the provider on your water bill first. Call here if you can't reach them.",
    "water.street": "Call right away and ask for Public Works. If water is flooding a building or a road and someone could get hurt, call 911.",
    "zoning.mine": `Call and ask for ${plan}. Have the property address ready. Planners can answer questions before you apply.`,
    "zoning.neighbor": `Ask ${plan} whether the project has a permit and whether there will be a public hearing where you can comment.`,
    "zoning.violation": `Ask for ${code}. Give the address and what you saw. Many offices accept complaints without your name.`,
    "general.streets": "Report it online if you can, so you get a tracking number. Otherwise call and ask for Public Works.",
    "general.trash": `Call and ask for ${code} about dumping or a nuisance. For noise happening right now, call the police non-emergency line.`,
    "general.other": `This office takes complaints and sends them to the right department. Ask for a reference number so you can follow up.`,
  };
  return a[`${concern}.${topic}`] ?? a["general.other"];
}

/** Everyone who can help with one kind of problem here, in the order to try them: local offices
 *  first, then county-wide groups, then the city or county office (which every place has), then the state. */
export function routeFor(place: Place, concern: Concern, topic: string): Route[] {
  const county = countyOf(place);
  const local = helpContacts.filter((h) => h.place_id === place.id && h.concern === concern && fits(h, topic));
  // Report lines like 311 also take leaks, flooding and code complaints.
  const crossover = (concern === "water" && topic === "street") || (concern === "zoning" && topic === "violation") || (concern === "renting" && topic === "repairs")
    ? helpContacts.filter((h) => h.place_id === place.id && h.concern === "general")
    : [];
  const wide = county && county.id !== place.id
    ? helpContacts.filter((h) => h.place_id === county.id && h.concern === concern && h.scope === "county-wide" && fits(h, topic))
    : [];
  const state = helpContacts.filter((h) => h.scope === "statewide" && h.concern === concern && fits(h, topic));
  const out: Route[] = [...local.map((h) => asRoute(h, "local")), ...crossover.map((h) => asRoute(h, "local")), ...wide.map((h) => asRoute(h, "county"))];
  const c = place.contact;
  if (c) {
    const report = c.report_url && (concern === "general" || topic === "street" || topic === "violation");
    out.push({
      key: `${place.id}-office`, name: c.name, handles: officeAdvice(place, concern, topic, local.length > 0),
      phone: c.phone, email: c.email, address: c.address,
      url: report ? c.report_url : place.website, urlLabel: report ? "Report online" : isCity(place) ? "City website" : "County website",
      level: "office",
    });
  }
  out.push(...state.map((h) => asRoute(h, "state")));
  // Statewide discrimination complaints go first when someone was treated unfairly.
  if (concern === "renting" && topic === "unfair") out.sort((a, b) => (a.level === "state" ? -1 : 0) - (b.level === "state" ? -1 : 0));
  return out;
}

/** Elections from today on that cover this place, soonest first. */
export function upcomingElections(place: Place, max = 3): Election[] {
  const chain = new Set<Id>([place.id, countyOf(place)?.id ?? "", place.parent_id ?? "", "ca"]);
  return elections.filter((e) => e.date >= today && chain.has(e.place_id)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, max);
}

/** County board seats expected on a future primary ballot. County boards elect about half their seats
 *  each cycle, so when we have the races from two years earlier, the seats not on that ballot are next. */
export function seatsUp(place: Place, election: Election): Member[] {
  if (election.kind !== "primary") return [];
  const county = countyOf(place);
  if (!county?.governing_body_id) return [];
  const prevYear = String(Number(election.date.slice(0, 4)) - 2);
  const prevIds = new Set(elections.filter((e) => e.date.startsWith(prevYear)).map((e) => e.id));
  const g = governance(getBody(county.governing_body_id)!);
  const ranBefore = new Set(candidacies.filter((c) => prevIds.has(c.election_id)).map((c) => c.seat_id));
  if (!g.members.some((m) => ranBefore.has(m.seat.id))) return [];
  return g.members.filter((m) => m.seat.selection === "elected" && m.seat.district_id && !ranBefore.has(m.seat.id));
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
