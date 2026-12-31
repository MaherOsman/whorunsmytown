// Legistar (Granicus) public Web API, e.g. https://webapi.legistar.com/v1/contra-costa/events
//
// Structured JSON, so no page scraping: one request lists meetings, one lists a meeting's items,
// and recorded votes come per item. Consent-calendar items are skipped because they pass together
// in one vote and would bury the items the board actually debated.

import { sectionFilter } from "../lib/sections.mjs";

const API = "https://webapi.legistar.com/v1";

// Some cities now require a read-only Web API token, which their clerk issues. Store them as one
// GitHub secret, LEGISTAR_TOKENS, holding JSON like {"sanjose": "abc123", "santaclara": "def456"}.
let TOKENS = {};
try {
  TOKENS = JSON.parse(process.env.LEGISTAR_TOKENS || "{}");
} catch {
  console.error("LEGISTAR_TOKENS isn't valid JSON, so no Legistar tokens are used this run.");
}
const withToken = (url, client) =>
  TOKENS[client] ? `${url}${url.includes("?") ? "&" : "?"}token=${encodeURIComponent(TOKENS[client])}` : url;
const q = (s) => s.replace(/'/g, "''");
// "board" is one name, or a list when a city splits its meetings across names ("City Council - 2PM", "City Council - 5PM").
const boardFilter = (board, field) => {
  const names = Array.isArray(board) ? board : [board];
  const parts = names.map((n) => `${field} eq '${q(n)}'`);
  return parts.length === 1 ? parts[0] : `(${parts.join(" or ")})`;
};

const cleanLocation = (s) =>
  s
    ? s
        .split(/\||\r?\n/)
        .map((x) => x.trim())
        .filter((x) => x && !/zoom|call in|https?:/i.test(x))
        .join(", ")
        .replace(/\s{2,}/g, " ") || undefined
    : undefined;

const VALUE = { aye: "yes", yes: "yes", yea: "yes", nay: "no", no: "no", abstain: "abstain", abstained: "abstain", absent: "absent", excused: "absent", recused: "recused", conflict: "recused" };

export async function listMeetings(watch, http, { from, to }) {
  const url =
    `${API}/${watch.client}/events?$filter=` +
    encodeURIComponent(`${boardFilter(watch.board, "EventBodyName")} and EventDate ge datetime'${from}' and EventDate le datetime'${to}'`) +
    `&$orderby=EventDate`;
  const { json } = await http.get(withToken(url, watch.client), { as: "json" });
  return json.map((e) => ({
    ref: e.EventId,
    date: e.EventDate.slice(0, 10),
    time: e.EventTime?.replace(/\s+/, " ").toUpperCase(),
    kind: /special/i.test(`${e.EventComment ?? ""} ${e.EventBodyName}`) ? "special" : "regular",
    location: cleanLocation(e.EventLocation),
    // Cancelled meetings, and closed sessions the public can't attend, are left out.
    cancelled: /cancel|closed session/i.test(`${e.EventComment ?? ""} ${e.EventAgendaStatusName ?? ""}`),
    agendaUrl: e.EventInSiteURL,
    agendaPosted: Boolean(e.EventAgendaFile),
    minutesUrl: e.EventMinutesFile ?? undefined,
  }));
}

// Items in agenda order; headings (rows without a legislative file) decide which sections count.
async function items(watch, http, meeting) {
  const { json } = await http.get(withToken(`${API}/${watch.client}/events/${meeting.ref}/eventitems`, watch.client), { as: "json" });
  const filter = sectionFilter(watch.skip_sections ? { skip: new RegExp(watch.skip_sections, "i") } : undefined);
  const out = [];
  const seen = new Set(); // some agendas list the same item twice (e.g. a preview block at the top)
  for (const i of json.sort((a, b) => a.EventItemAgendaSequence - b.EventItemAgendaSequence)) {
    if (!i.EventItemMatterFile) {
      filter.heading(i.EventItemTitle ?? "");
      continue;
    }
    const key = `${i.EventItemAgendaNumber}|${i.EventItemMatterFile}`;
    if (!filter.skipping && !i.EventItemConsent && i.EventItemTitle && !seen.has(key)) {
      seen.add(key);
      out.push(i);
    }
  }
  return out;
}

const detailUrl = (watch, i) =>
  i.EventItemMatterId && i.EventItemMatterGuid
    ? `https://${watch.client}.legistar.com/LegislationDetail.aspx?ID=${i.EventItemMatterId}&GUID=${i.EventItemMatterGuid}`
    : undefined;

export async function agendaItems(watch, http, meeting) {
  return (await items(watch, http, meeting)).map((i) => ({
    number: (i.EventItemAgendaNumber ?? "").replace(/\.$/, "") || undefined,
    title: i.EventItemTitle.replace(/\s+/g, " ").trim().slice(0, 600),
    detailUrl: detailUrl(watch, i),
  }));
}

/** The staff report behind one agenda item (its Legistar page), as plain text, for drafting. */
export async function itemContext(watch, http, item) {
  if (!item.detailUrl) return "";
  const { text } = await http.get(item.detailUrl);
  const plain = text
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
  const start = plain.search(/Recommended Action|Executive Summary|Title:|Title\s/i);
  return plain.slice(Math.max(0, start), Math.max(0, start) + 2500);
}

export async function rollCalls(watch, http, meeting) {
  const out = [];
  for (const i of await items(watch, http, meeting)) {
    if (i.EventItemPassedFlag === null && !i.EventItemActionName) continue;
    const { json: votes } = await http.get(withToken(`${API}/${watch.client}/eventitems/${i.EventItemId}/votes`, watch.client), { as: "json" });
    if (!votes.length) continue;
    const byValue = {};
    for (const v of votes) {
      const value = VALUE[(v.VoteValueName ?? "").toLowerCase()] ?? "absent";
      (byValue[value] ??= []).push(v.VotePersonName);
    }
    const action = (i.EventItemActionName ?? "").toLowerCase();
    const result = /continu|defer|held/.test(action)
      ? "continued"
      : /receiv|filed|accepted/.test(action)
        ? "received"
        : i.EventItemPassedFlag === 0
          ? "failed"
          : "passed";
    out.push({
      number: (i.EventItemAgendaNumber ?? "").replace(/\.$/, "") || undefined,
      title: i.EventItemTitle.replace(/\s+/g, " ").trim().slice(0, 600),
      detailUrl: detailUrl(watch, i),
      result,
      votes: byValue,
    });
  }
  return out;
}

/** Current members as Legistar lists them, for the roster check (report only, never written). */
export async function roster(watch, http, today) {
  const url =
    `${API}/${watch.client}/officerecords?$filter=` +
    encodeURIComponent(`${boardFilter(watch.board, "OfficeRecordBodyName")} and OfficeRecordEndDate ge datetime'${today}' and OfficeRecordStartDate le datetime'${today}'`);
  const { json } = await http.get(withToken(url, watch.client), { as: "json" });
  return [...new Set(json.map((r) => r.OfficeRecordFullName).filter(Boolean))];
}
