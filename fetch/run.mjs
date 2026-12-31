#!/usr/bin/env node
// The data fetcher. Runs once a day (see .github/workflows/fetch-data.yml), works out which
// watched bodies actually need a check today, and proposes changes as a pull request for a person
// to review. Nothing it writes reaches the site until that pull request is merged, and agenda
// items stay hidden until a reviewer writes their plain-language summary.
//
//   node fetch/run.mjs              do whatever is due today
//   node fetch/run.mjs --force      check every watched body now
//   node fetch/run.mjs --only ca-pacifica-city-council
//   node fetch/run.mjs --dry-run    report what would change without writing files
//
// What gets checked, and when (all in fetch/watchlist.json + fetch/state.json):
//   meeting calendar   every `calendar_every_days` days (default 7)
//   agenda             daily from 5 days before each known meeting until its items are in
//   minutes and votes  every 3 days for 60 days after each meeting until the minutes are in
//   roster             every 30 days, report only (Legistar bodies)

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { DataStore, todayIso, addDays, seatedOn, matchPerson, slug } from "./lib/data.mjs";
import { makeHttp, stats } from "./lib/http.mjs";
import { guessTopics } from "./lib/topics.mjs";
import { isProcedural } from "./lib/sections.mjs";
import { draftSummaries, draftsEnabled, draftStats } from "./lib/draft.mjs";
import * as iqm2 from "./adapters/iqm2.mjs";
import * as legistar from "./adapters/legistar.mjs";

const ADAPTERS = { iqm2, legistar };
const args = process.argv.slice(2);
const FORCE = args.includes("--force");
const DRY = args.includes("--dry-run");
const ONLY = args.includes("--only") ? args[args.indexOf("--only") + 1] : undefined;

const here = (f) => new URL(f, import.meta.url).pathname;
const watchlist = JSON.parse(readFileSync(here("watchlist.json"), "utf8"));
const statePath = here("state.json");
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : {};
// Bump when the meaning of saved state changes; an old state is dropped and rebuilt.
const STATE_VERSION = 2;
if (state.version !== STATE_VERSION) {
  state.meetings = {};
  state.version = STATE_VERSION;
}
state.bodies ??= {};
state.meetings ??= {};

const today = todayIso();
const http = makeHttp(state);
const store = new DataStore();
const report = []; // { body, lines: [], review: [], problems: [] }
const toDraft = []; // new items that get a draft summary at the end of the run
const daysSince = (iso) => (iso ? (Date.parse(today) - Date.parse(iso)) / 86_400_000 : Infinity);
const pretty = (iso) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

for (const watch of watchlist.filter((w) => !ONLY || w.body_id === ONLY)) {
  const adapter = ADAPTERS[watch.platform];
  const body = store.all("bodies.json").find((b) => b.id === watch.body_id);
  const entry = { name: body?.name ?? watch.body_id, lines: [], review: [], problems: [] };
  if (!adapter || !body) {
    entry.problems.push(!body ? `No body with id ${watch.body_id} in the data.` : `Unknown platform "${watch.platform}".`);
    report.push(entry);
    continue;
  }
  if (watch.paused) continue; // see the "paused" note on the entry in watchlist.json
  const bs = (state.bodies[watch.body_id] ??= {});
  const meetings = store.list(watch.region, "meetings.json");
  const items = store.list(watch.region, "agenda-items.json");
  const ours = meetings.filter((m) => m.body_id === watch.body_id);
  const itemsOf = (mid) => items.filter((a) => a.meeting_id === mid);
  // Item ids must be unique. Agendas reuse letters across sections (two "A" items) and some rows
  // have no number at all, so a plain position could land on another item's number. Fall back to
  // the Legistar file id, then a counter.
  const itemId = (mid, number, position, url) => {
    const taken = new Set(items.map((a) => a.id));
    const matter = url?.match(/[?&]ID=(\d+)/i)?.[1];
    const base = `${mid}-item-${slug(number ?? (matter ? `m${matter}` : String(position)))}`;
    if (!taken.has(base)) return base;
    if (matter && !taken.has(`${base}-m${matter}`)) return `${base}-m${matter}`;
    let n = 2;
    while (taken.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  };

  // ---- Is anything due? If not, this body costs nothing today.
  const calendarDue = daysSince(bs.calendar) >= (watch.calendar_every_days ?? 7);
  const agendaDue = ours.some((m) => m.date >= today && m.date <= addDays(today, 5) && !itemsOf(m.id).length && !state.meetings[m.id]?.agenda_done);
  const minutesDue = ours.some(
    (m) => m.date < today && m.date >= addDays(today, -60) && !m.minutes_source_id && daysSince(state.meetings[m.id]?.minutes_checked) >= 3,
  );
  const rosterDue = adapter.roster && daysSince(bs.roster) >= 30;
  if (!FORCE && !calendarDue && !agendaDue && !minutesDue && !rosterDue) continue;

  try {
    const listed = await adapter.listMeetings(watch, http, { from: addDays(today, -60), to: addDays(today, 60) });
    bs.calendar = today;
    const byDate = new Map(ours.map((m) => [m.date, m]));
    const publisher = watch.publisher;

    for (const lm of listed) {
      let m = byDate.get(lm.date);
      const st = (state.meetings[`${watch.id_prefix}-${lm.date}`] ??= {});

      // ---- Upcoming meetings: add new ones, drop fetched ones that were cancelled.
      if (lm.date >= today) {
        if (lm.cancelled) {
          if (m?.fetched && !itemsOf(m.id).length) {
            meetings.splice(meetings.indexOf(m), 1);
            store.touch(watch.region, "meetings.json");
            entry.lines.push(`Removed the ${pretty(lm.date)} meeting: the portal now lists it as cancelled.`);
          } else if (m) entry.review.push(`The ${pretty(lm.date)} meeting is listed as **cancelled** on the portal. Remove it if that's right.`);
          continue;
        }
        if (!m) {
          const sid = store.source(watch.region, {
            id: `src-agenda-${watch.id_prefix}-${lm.date}`,
            kind: "agenda",
            title: `${body.name} meeting, ${pretty(lm.date)}`,
            publisher,
            url: lm.agendaUrl,
          });
          m = {
            id: `${watch.id_prefix}-${lm.date}`,
            body_id: watch.body_id,
            date: lm.date,
            ...(lm.time && /^\d{1,2}:\d{2} (AM|PM)$/.test(lm.time) ? { time: lm.time } : {}),
            kind: lm.kind,
            ...(lm.location ? { location: lm.location } : {}),
            agenda_source_id: sid,
            ...(watch.comment ? { comment: watch.comment } : {}),
            fetched: true,
            last_verified: today,
          };
          meetings.push(m);
          byDate.set(lm.date, m);
          store.touch(watch.region, "meetings.json");
          entry.lines.push(`New meeting: ${pretty(lm.date)}${lm.time ? `, ${lm.time}` : ""}. [Portal](${lm.agendaUrl})`);
        }
        // ---- Agenda posted: add the items the body will discuss (not the consent calendar).
        if (lm.agendaPosted && !itemsOf(m.id).length && lm.date <= addDays(today, 14)) {
          const found = (await adapter.agendaItems(watch, http, lm)).filter((it) => !isProcedural(it.title));
          st.agenda_done = true;
          for (const it of found) {
            const rec = {
              id: itemId(m.id, it.number, found.indexOf(it) + 1, it.detailUrl),
              meeting_id: m.id,
              ...(it.number ? { item_number: it.number } : {}),
              official_title: it.title,
              topics: guessTopics(it.title),
              ...(it.detailUrl ? { detail_url: it.detailUrl } : {}),
              result: "upcoming",
              source_ids: [m.agenda_source_id],
              fetched: true,
              last_verified: today,
            };
            items.push(rec);
            toDraft.push({ watch, adapter, region: watch.region, rec, body: body.name, date: lm.date, detailUrl: it.detailUrl });
          }
          if (found.length) {
            store.touch(watch.region, "agenda-items.json");
            entry.lines.push(`Agenda posted for ${pretty(lm.date)}: ${found.length} items (consent calendar left out). [Agenda](${lm.agendaUrl})`);
            entry.review.push(
              `Write a one-sentence summary for the ${pretty(lm.date)} items people should know about (they stay hidden until you do), and fix any wrong topic guesses. Search \`"meeting_id": "${m.id}"\` in \`data/${watch.region}/agenda-items.json\`.`,
            );
          }
        }
        continue;
      }

      // ---- Past meetings: link the minutes and record split votes.
      if (lm.minutesUrl && !(m && m.minutes_source_id) && !lm.cancelled && !st.minutes_done) {
        st.minutes_checked = today;
        // For a council we don't have every member of yet, votes can't be recorded, so only read the
        // minutes when we need results for agenda items we already list.
        const needResults = m && itemsOf(m.id).some((a) => a.result === "upcoming");
        const calls = body.partial && !needResults ? [] : await adapter.rollCalls(watch, http, lm);
        const splits = calls.filter((c) => (c.votes.yes?.length ?? 0) > 0 && (c.votes.no?.length ?? 0) > 0);
        // Only remember "nothing here" results. Anything recorded lives in the data itself, so if a
        // pull request is closed without merging, the next run finds and proposes it again.
        if (!m && (!splits.length || body.partial)) {
          // Nothing worth recording for a meeting we never listed.
          st.minutes_done = true;
          continue;
        }
        const sid = store.source(watch.region, {
          id: `src-minutes-${watch.id_prefix}-${lm.date}`,
          kind: "minutes",
          title: `${body.name} minutes, ${pretty(lm.date)}`,
          publisher,
          url: lm.minutesUrl,
        });
        if (!m) {
          m = {
            id: `${watch.id_prefix}-${lm.date}`,
            body_id: watch.body_id,
            date: lm.date,
            ...(lm.time && /^\d{1,2}:\d{2} (AM|PM)$/.test(lm.time) ? { time: lm.time } : {}),
            kind: lm.kind,
            ...(lm.location ? { location: lm.location } : {}),
            fetched: true,
            last_verified: today,
          };
          meetings.push(m);
        }
        m.minutes_source_id = sid;
        m.last_verified = today;
        store.touch(watch.region, "meetings.json");

        // Results for items we already have.
        let resolved = 0;
        for (const a of itemsOf(m.id).filter((a) => a.result === "upcoming")) {
          const c = calls.find((c) => c.number && c.number === a.item_number);
          if (c) {
            a.result = c.result;
            a.source_ids = [...new Set([...a.source_ids, sid])];
            resolved++;
          }
        }
        if (resolved) store.touch(watch.region, "agenda-items.json");
        const leftover = itemsOf(m.id).filter((a) => a.result === "upcoming").length;
        if (leftover) entry.review.push(`${leftover} item(s) from ${pretty(lm.date)} had no recorded result in the minutes. Set their result by hand.`);

        // Split votes: the item plus every seated member's vote. Skipped while we don't have the whole
        // council yet, since a vote with missing members would be misleading.
        if (body.partial && splits.length) {
          entry.lines.push(`Minutes linked for ${pretty(lm.date)}: ${splits.length} split vote(s) not recorded, because we don't have this council's full membership yet. [Minutes](${lm.minutesUrl})`);
          continue;
        }
        const seated = seatedOn(store, watch.body_id, lm.date);
        const votes = store.list(watch.region, "votes.json");
        for (const c of splits) {
          let a = itemsOf(m.id).find((x) => c.number && x.item_number === c.number);
          if (!a) {
            a = {
              id: itemId(m.id, c.number, calls.indexOf(c) + 1, c.detailUrl),
              meeting_id: m.id,
              ...(c.number ? { item_number: c.number } : {}),
              official_title: c.title || `Item ${c.number}`,
              topics: guessTopics(c.title),
              ...(c.detailUrl ? { detail_url: c.detailUrl } : {}),
              result: c.result,
              source_ids: [sid],
              fetched: true,
              last_verified: today,
            };
            items.push(a);
          }
          if (!a.summary && !a.draft_summary) toDraft.push({ watch, adapter, region: watch.region, rec: a, body: body.name, date: lm.date, detailUrl: c.detailUrl });
          a.result = c.result;
          store.touch(watch.region, "agenda-items.json");
          const counted = new Set();
          const unmatched = [];
          for (const [value, names] of Object.entries(c.votes)) {
            for (const name of names) {
              const p = matchPerson(name, seated);
              if (!p) {
                unmatched.push(name);
                continue;
              }
              counted.add(p.id);
              if (!votes.some((v) => v.agenda_item_id === a.id && v.person_id === p.id)) {
                votes.push({ id: `${a.id}-${p.id}`, agenda_item_id: a.id, person_id: p.id, value, source_ids: [sid] });
              }
            }
          }
          for (const p of seated.filter((p) => !counted.has(p.id))) {
            if (!votes.some((v) => v.agenda_item_id === a.id && v.person_id === p.id)) {
              votes.push({ id: `${a.id}-${p.id}`, agenda_item_id: a.id, person_id: p.id, value: "absent", source_ids: [sid] });
            }
          }
          store.touch(watch.region, "votes.json");
          const tally = `${c.votes.yes.length}–${c.votes.no.length}`;
          entry.lines.push(`Split vote ${tally} on ${pretty(lm.date)}, item ${c.number}: ${c.title.slice(0, 120)}${c.title.length > 120 ? "…" : ""}`);
          if (unmatched.length) entry.problems.push(`Couldn't match ${unmatched.join(", ")} to a seated member on ${pretty(lm.date)} (item ${c.number}). Check the roster.`);
        }
        entry.lines.push(`Minutes linked for ${pretty(lm.date)}: ${calls.length} recorded votes, ${splits.length} split. [Minutes](${lm.minutesUrl})`);
        if (splits.length) entry.review.push(`Write a one-sentence summary for each split vote from ${pretty(lm.date)} so it shows on members' pages.`);
      }
    }

    // ---- Roster check: report only. Changing who holds a seat always goes through a person.
    if (adapter.roster && (FORCE || rosterDue)) {
      const listedNames = await adapter.roster(watch, http, today);
      bs.roster = today;
      const seated = seatedOn(store, watch.body_id, today);
      // Some portals don't keep member lists at all; then there's simply nothing to compare.
      const missing = listedNames.filter((n) => !matchPerson(n, seated));
      const extra = seated.filter((p) => !listedNames.some((n) => matchPerson(n, [p])));
      if (!listedNames.length) {
        // nothing to compare
      } else if (missing.length && body.partial) entry.review.push(`Roster: the portal lists members we haven't added yet: ${missing.join(", ")}. Adding them completes this council.`);
      else if (missing.length) entry.review.push(`Roster: the portal lists **${missing.join(", ")}**, who isn't seated in our data.`);
      if (extra.length && listedNames.length && !body.partial) entry.review.push(`Roster: our data seats **${extra.map((p) => p.name).join(", ")}**, who the portal doesn't list.`);
    }
    bs.failures = 0;
    bs.blocked = false;
    delete bs.blocked_since;
  } catch (e) {
    // Legistar refusing us (HTTP 403) isn't a broken source: it needs a token or a change on their
    // side, so it's listed once under "Waiting for access" and doesn't fail the run.
    if (watch.platform === "legistar" && /HTTP 403/.test(e.message)) {
      bs.blocked = true;
      bs.blocked_since ??= today;
      bs.failures = 0;
      bs.last_error = e.message;
    } else {
      // One bad day (a site down, a busy server) isn't worth an alarm: it's retried tomorrow. Only a
      // body that keeps failing makes the run itself fail, which the admin page then shows.
      bs.failures = (bs.failures ?? 0) + 1;
      bs.last_error = e.message;
      entry.problems.push(`Check failed${bs.failures > 1 ? ` (${bs.failures} runs in a row)` : ""}: ${e.message}. It will be tried again next run.`);
    }
  }
  if (entry.lines.length || entry.review.length || entry.problems.length) report.push(entry);
}

// ---- Draft summaries for what's new, reading each item's staff report for context.
const MAX_DRAFTS = Number(process.env.MAX_DRAFTS ?? 150);
// Also draft anything fetched earlier that still has neither a summary nor a draft (for example
// items from before drafting was turned on), as long as its meeting is still timely.
if (draftsEnabled()) {
  const queued = new Set(toDraft.map((d) => d.rec.id));
  const meetingsById = new Map(store.all("meetings.json").map((m) => [m.id, m]));
  const bodyNames = new Map(store.all("bodies.json").map((b) => [b.id, b.name]));
  for (const w of watchlist) {
    for (const a of store.list(w.region, "agenda-items.json")) {
      const m = meetingsById.get(a.meeting_id);
      if (!a.fetched || a.summary || a.draft_summary || queued.has(a.id) || !m || m.body_id !== w.body_id) continue;
      if (m.date < addDays(today, -60) || m.date > addDays(today, 21)) continue;
      queued.add(a.id);
      toDraft.push({ watch: w, adapter: ADAPTERS[w.platform], region: w.region, rec: a, body: bodyNames.get(m.body_id) ?? m.body_id, date: m.date, detailUrl: a.detail_url });
    }
  }
}
let draftNote = draftsEnabled() ? "" : "Draft summaries are off (no ANTHROPIC_API_KEY secret).";
if (draftsEnabled() && toDraft.length) {
  const batch = toDraft.slice(0, MAX_DRAFTS);
  const byMeeting = new Map();
  for (const d of batch) {
    const key = d.rec.meeting_id;
    if (!byMeeting.has(key)) byMeeting.set(key, []);
    byMeeting.get(key).push(d);
  }
  for (const group of byMeeting.values()) {
    for (const d of group) {
      try {
        d.context = d.adapter.itemContext && d.detailUrl ? await d.adapter.itemContext(d.watch, http, { detailUrl: d.detailUrl }) : "";
      } catch {
        d.context = "";
      }
    }
    for (let i = 0; i < group.length; i += 10) {
      const chunk = group.slice(i, i + 10);
      const drafts = await draftSummaries(
        chunk.map((d) => ({ id: d.rec.id, body: d.body, date: d.date, number: d.rec.item_number, title: d.rec.official_title, result: d.rec.result, context: d.context })),
      );
      for (const d of chunk) {
        const draft = drafts.get(d.rec.id);
        if (!draft) continue;
        // Keep the data files' field order: the draft sits right after the official title.
        const next = {};
        for (const [k, v] of Object.entries(d.rec)) {
          next[k] = k === "topics" && draft.topics.length ? draft.topics : v;
          if (k === "official_title") next.draft_summary = draft.summary;
        }
        for (const k of Object.keys(d.rec)) delete d.rec[k];
        Object.assign(d.rec, next);
        store.touch(d.region, "agenda-items.json");
      }
    }
  }
  const missed = Math.min(toDraft.length, MAX_DRAFTS) - draftStats.drafted;
  draftNote = `Drafted ${draftStats.drafted} of ${toDraft.length} summaries for review${toDraft.length > MAX_DRAFTS ? ` (the first ${MAX_DRAFTS}; the rest get drafts on the next run)` : ""}${missed > 0 ? `; ${missed} couldn't be drafted and will be tried again next run` : ""}. Drafts never show on the site until you save them on the admin page.`;
}

// ---- Write files and the pull request description.
const written = DRY ? [] : store.save();
if (!DRY) writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");

const stuck = watchlist.filter((w) => !w.paused && (state.bodies[w.body_id]?.failures ?? 0) >= 3);
const blocked = watchlist.filter((w) => !w.paused && state.bodies[w.body_id]?.blocked);
const stuckLines = stuck.map((w) => `- \`${w.body_id}\`: ${state.bodies[w.body_id].last_error}`);
const md = [
  `## Data updates, ${pretty(today)}`,
  "",
  "Proposed by the daily fetcher. Check each change against its linked source before merging. Records marked `\"fetched\": true` came from a machine; agenda items stay off the site until they have a summary.",
  "",
];
for (const e of report) {
  md.push(`### ${e.name}`);
  if (e.lines.length) md.push("", ...e.lines.map((l) => `- ${l}`));
  if (e.review.length) md.push("", "**For the reviewer**", "", ...e.review.map((l) => `- [ ] ${l}`));
  if (e.problems.length) md.push("", "**Problems**", "", ...e.problems.map((l) => `- ⚠️ ${l}`));
  md.push("");
}
if (stuckLines.length) {
  md.push(
    "### ⚠️ Sources that keep failing",
    "",
    `These have failed 3 or more runs in a row. Everything else above was still checked. Fix the entry in \`fetch/watchlist.json\`, or add \`"paused": true\` to it.`,
    "",
    ...stuckLines,
    "",
  );
}
if (blocked.length) {
  const since = blocked.map((w) => state.bodies[w.body_id].blocked_since).sort()[0];
  md.push(
    "### Waiting for access to Legistar",
    "",
    `Legistar has refused automated requests for ${blocked.length} of our sources since ${pretty(since)} (HTTP 403). This isn't something to fix in \`watchlist.json\`, and it doesn't fail the run. They're tried again each day. A city's meetings come back once it issues a read-only Legistar Web API token, saved in the \`LEGISTAR_TOKENS\` secret.`,
    "",
    blocked.map((w) => `\`${w.client}\``).filter((v, i, a) => a.indexOf(v) === i).join(", "),
    "",
  );
}
if (!report.length) md.push("Nothing new today.", "");
if (draftNote) md.push(draftNote, "");
md.push(
  `<sub>${stats.requests} requests, ${stats.notModified} unchanged, ${(stats.bytes / 1024).toFixed(0)} KB downloaded, ${stats.errors} errors.${draftStats.requests ? ` Drafting: ${draftStats.requests} API calls, ${draftStats.inputTokens + draftStats.outputTokens} tokens.` : ""} Files: ${written.length ? written.join(", ") : "none"}.</sub>`,
);
writeFileSync(here("report.md"), md.join("\n") + "\n");
console.log(md.join("\n"));
// A source that keeps failing used to stop the whole run, so nothing reached the pull request
// until it was fixed. Now the run finishes, the pull request says which sources need a look, and
// the workflow's last step marks the run failed so the alert still arrives.
if (stuck.length) {
  console.error("\nThese have failed 3 or more runs in a row and need a look:\n" + stuckLines.join("\n"));
}
if (!DRY) writeFileSync(here("stuck.txt"), stuckLines.join("\n") + (stuckLines.length ? "\n" : ""));
