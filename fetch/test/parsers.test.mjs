// Run with: node --test fetch/test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCalendar, parseOutline, parseMinutes } from "../adapters/iqm2-parse.mjs";
import { guessTopics } from "../lib/topics.mjs";
import { matchPerson } from "../lib/data.mjs";

const fx = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8");

test("IQM2 calendar rows", () => {
  const m = parseCalendar(fx("iqm2-calendar.html"));
  assert.equal(m.length, 4);
  const oct20 = m.find((x) => x.portalId === "17607");
  assert.deepEqual(
    { date: oct20.date, time: oct20.time, board: oct20.board, type: oct20.type, minutes: oct20.minutesFileId, agenda: oct20.agendaFileId },
    { date: "2026-10-20", time: "9:30 AM", board: "Board of Supervisors", type: "Regular Meeting", minutes: "11370", agenda: "16012" },
  );
  assert.equal(oct20.location, "Board of Supervisors Chambers, 70 West Hedding Street, San Jose, CA 95110");
  assert.equal(m.find((x) => x.portalId === "18014").status, "Cancelled");
  assert.equal(m.find((x) => x.portalId === "17610").minutesFileId, undefined);
});

test("IQM2 outline keeps real items outside skipped sections", () => {
  const items = parseOutline(fx("iqm2-outline.html"));
  assert.deepEqual(items.map((i) => i.number), ["8.a", "17"]);
  assert.equal(items[1].title, "Receive report relating to potential flexibility for Military Equipment Mid-Cycle purchases.");
});

test("IQM2 minutes roll calls", () => {
  const r = parseMinutes(fx("iqm2-minutes.txt"));
  assert.equal(r.length, 3);
  const i17 = r.find((x) => x.number === "17");
  assert.equal(i17.result, "received");
  assert.deepEqual(i17.votes, { yes: ["Arenas", "Duong", "Lee"], no: ["Ellenberg"], absent: ["Abe-Koga"] });
  assert.match(i17.title, /^Held from October 6, 2026 .*Military Equipment Mid-Cycle purchases\.$/);
  const i9b = r.find((x) => x.number === "9.b");
  assert.equal(i9b.result, "continued");
  assert.equal(i9b.title, "Consider recommendations relating to an appeal.");
});

test("topic guesses", () => {
  assert.deepEqual(guessTopics("Adoption of Ordinance relating to Residential Tenant Protections"), ["housing"]);
  assert.equal(guessTopics("Approve something unusual")[0], "other");
});

test("roll call names match seated people", () => {
  const seated = [{ id: "betty-duong", name: "Betty Dương" }, { id: "otto-lee", name: "Otto Lee" }, { id: "margaret-abe-koga", name: "Margaret Abe-Koga" }];
  assert.equal(matchPerson("Duong", seated)?.id, "betty-duong");
  assert.equal(matchPerson("Abe-Koga", seated)?.id, "margaret-abe-koga");
  assert.equal(matchPerson("Supervisor Lee", seated)?.id, "otto-lee");
  assert.equal(matchPerson("Smith", seated), undefined);
});

import { sectionFilter } from "../lib/sections.mjs";

test("consent calendar stays skipped through department sub-headings", () => {
  const f = sectionFilter();
  const seen = [];
  for (const [kind, text] of [
    ["h", "9:00 A.M. CALL TO ORDER"], ["i", "closed-session item"],
    ["h", "VII. 10:00 A.M. CONSENT CALENDAR"], ["i", "routine contract"],
    ["h", "Consent Calendar - Items removed from the Consent Calendar will be considered at the end of the regular agenda."], ["i", "another routine item"],
    ["h", "Santa Clara Valley Healthcare"], ["i", "department consent item"],
    ["h", "APPOINTMENTS/REAPPOINTMENTS"], ["i", "appointment"],
    ["h", "7. DISCUSSION ITEMS"], ["i", "debated item"],
    ["h", "Board of Supervisors and Board Appointees"], ["i", "report"],
    ["h", "8. Discussion items, including those pulled from consent"], ["i", "pulled item"],
  ]) {
    if (kind === "h") f.heading(text);
    else if (!f.skipping) seen.push(text);
  }
  assert.deepEqual(seen, ["debated item", "report", "pulled item"]);
});

test("housekeeping rows are left out", async () => {
  const { isProcedural } = await import("../lib/sections.mjs");
  for (const t of [
    "Language Access Instructions / Instrucciones de interpretación / Hướng dẫn diễn giải",
    "Tentative Council Meeting Agenda Calendar",
    "Board/Commission Meeting Minutes",
    "SUBJECT: City Council Comments REPORT IN BRIEF Provides an opportunity for the Mayor",
    "SUBJECT: Request to Add Item to Future Agenda REPORT IN BRIEF Provides members",
    "Presentation of the Pet of the Week. (No Fiscal Impact)",
  ]) assert.ok(isProcedural(t), t);
  for (const t of [
    "Approval of Minutes Retention Policy Update",
    "Consideration of an RV Permit Parking Program on Caribbean Drive",
    "Receive a presentation on the status of Napa County vacancies",
  ]) assert.ok(!isProcedural(t), t);
});
