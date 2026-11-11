// Pure parsers for IQM2 (Granicus "Meeting Portal") pages. No network here, so they can be tested
// on saved pages. Used by Santa Clara County, Pacifica and many other California agencies.

import { sectionFilter } from "../lib/sections.mjs";

const decode = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");

const strip = (s) => decode(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

const MONTHS = { JANUARY: 1, FEBRUARY: 2, MARCH: 3, APRIL: 4, MAY: 5, JUNE: 6, JULY: 7, AUGUST: 8, SEPTEMBER: 9, OCTOBER: 10, NOVEMBER: 11, DECEMBER: 12 };

/**
 * Calendar.aspx -> meetings. Each row's tooltip carries the date, time, board, type and location:
 * "TUESDAY, OCTOBER 20, 2026  9:30 AM\r\rBoard:\tBoard of Supervisors\rType:\tRegular Meeting\r..."
 */
export function parseCalendar(html) {
  const out = [];
  const rowRe = /<div class="Row MeetingRow[^"]*"[\s\S]*?<div class="RowBottom">[\s\S]*?<\/div>\s*<\/div>/g;
  for (const row of html.match(rowRe) ?? []) {
    const link = row.match(/<div class="RowLink"><a href="[^"]*Detail_Meeting\.aspx\?ID=(\d+)"\s+title="([^"]*)"/);
    if (!link) continue;
    const tip = decode(link[2]).replace(/\r\n?/g, "\n");
    const head = tip.match(/^[A-Z]+,\s+([A-Z]+)\s+(\d{1,2}),\s+(\d{4})\s+(\d{1,2}:\d{2}\s*[AP]M)?/);
    if (!head) continue;
    const date = `${head[3]}-${String(MONTHS[head[1]]).padStart(2, "0")}-${head[2].padStart(2, "0")}`;
    const field = (name) => tip.match(new RegExp(`${name}:\\t([^\\n]*)`))?.[1]?.trim();
    // The location is the indented lines after the blank line that ends the Status block.
    const location = tip
      .split("\n")
      .filter((l) => l.startsWith("\t"))
      .map((l) => l.trim().replace(/\s{2,}/g, " "))
      .filter(Boolean)
      .join(", ");
    const file = (type) => row.match(new RegExp(`FileOpen\\.aspx\\?Type=${type}&(?:amp;)?ID=(\\d+)`))?.[1];
    out.push({
      portalId: link[1],
      date,
      time: head[4]?.replace(/\s+/, " ").toUpperCase(),
      board: field("Board"),
      type: field("Type"),
      status: field("Status"),
      location: location || undefined,
      agendaFileId: file(14),
      minutesFileId: file(12),
    });
  }
  return out;
}

/**
 * Detail_Meeting.aspx outline -> agenda items. Rows nest by leading empty cells; section headings
 * span the whole table. Only real items (linked to a legislative file) count, and sections like
 * the consent calendar are skipped (see lib/sections.mjs).
 */
export function parseOutline(html, filterOptions) {
  const table = html.match(/<table id='MeetingDetail'[\s\S]*?<\/table>/)?.[0];
  if (!table) return [];
  const items = [];
  const filter = sectionFilter(filterOptions);
  let section = "", parent = null;
  for (const tr of table.match(/<tr>[\s\S]*?<\/tr>/g) ?? []) {
    const cells = tr.match(/<td[^>]*>[\s\S]*?<\/td>/g) ?? [];
    const numIdx = cells.findIndex((c) => /class='Num'/.test(c));
    if (numIdx < 0) continue;
    const num = strip(cells[numIdx]).replace(/\.$/, "");
    const titleCell = cells[numIdx + 1] ?? "";
    const title = strip(titleCell);
    if (numIdx === 0 && !num) {
      section = title; // a heading row
      parent = null;
      filter.heading(title);
      continue;
    }
    if (/DocumentIcon/.test(cells[numIdx])) continue; // attachment row
    if (numIdx === 1) parent = num;
    const isItem = /Detail_LegiFile\.aspx/.test(titleCell);
    if (!isItem || filter.skipping) continue;
    const number = numIdx === 1 ? num : `${parent}.${num}`;
    const fileId = titleCell.match(/Detail_LegiFile\.aspx\?[^'"]*?[?&]ID=(\d+)/)?.[1];
    items.push({ number, title: title.replace(/\s*\(ID#.*$/, ""), section, fileId });
  }
  return items;
}

const VOTE_LINE = /^(AYES|NAYS|ABSTAIN|ABSTAINED|ABSENT|AWAY|RECUSED|EXCUSED):\s*(.*)$/;
const VALUE = { AYES: "yes", NAYS: "no", ABSTAIN: "abstain", ABSTAINED: "abstain", ABSENT: "absent", AWAY: "absent", EXCUSED: "absent", RECUSED: "recused" };

export function resultOf(text) {
  if (/FAIL|DENIED(?! APPEAL)/.test(text) && !/INTENT TO DENY/.test(text)) return "failed";
  if (/CONTINUED|HELD|DEFERRED|TABLED/.test(text)) return "continued";
  if (/RECEIVED|ACCEPTED REPORT/.test(text)) return "received";
  if (/WITHDRAWN/.test(text)) return "withdrawn";
  return "passed";
}

/**
 * Minutes text (IQM2's standard minutes template) -> recorded roll calls:
 *   17 RESULT: RECEIVED [3 TO 1]
 *   MOVER: ... SECONDER: ...
 *   AYES: Arenas, Duong, Lee
 *   NAYS: Ellenberg
 *   ABSENT: Abe-Koga
 * Returns every roll call with its item number, title, result and names by vote.
 */
export function parseMinutes(text) {
  const L = text.split("\n").map((l) => l.trim());
  const out = [];
  L.forEach((line, i) => {
    const m = line.match(/^([\d]+(?:\.[a-z])?)\s+RESULT:\s*(.*?)\s*(?:\[([^\]]*)\])?(?:\s+Next:.*)?$/);
    if (!m) return;
    const votes = {};
    for (let k = i + 1; k < Math.min(L.length, i + 10); k++) {
      if (/RESULT:/.test(L[k])) break;
      const v = L[k].match(VOTE_LINE);
      if (v) {
        const names = v[2].split(/,\s*/).map((s) => s.trim()).filter(Boolean);
        votes[VALUE[v[1]]] = [...(votes[VALUE[v[1]]] ?? []), ...names];
      }
    }
    // Find the item heading above: "17. Receive report ..." (and "b. ..." for sub-items).
    const [top, sub] = m[1].split(".");
    let j = i;
    while (j > 0 && !new RegExp(`^${top}\\.\\s`).test(L[j])) j--;
    let start = j;
    if (sub) {
      let s = j;
      while (s < i && !new RegExp(`^${sub}\\.\\s`).test(L[s])) s++;
      if (s < i) start = s;
    }
    const titleLines = [];
    for (let k = start; k < i && titleLines.join(" ").length < 600; k++) {
      if (/^Minutes .*Board|^Page \d+ of \d+|^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(L[k])) continue;
      titleLines.push(L[k]);
      if (/\(ID#|\)\s*$|\.\s*$/.test(L[k]) && k > start) break;
    }
    const title = titleLines
      .join(" ")
      .replace(/^[\da-z]+\.\s+/, "")
      .replace(/\s*\(ID#.*$/, "")
      .replace(/\s+/g, " ")
      .trim();
    out.push({ number: m[1], resultText: m[2], tally: m[3], result: resultOf(m[2]), title, votes });
  });
  return out;
}

/** A legislative file page (Detail_LegiFile.aspx) -> the staff report text, for drafting summaries. */
export function legiFileText(html, max = 2500) {
  const body = html.match(/<body[\s\S]*<\/body>/i)?.[0] ?? html;
  const text = strip(body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " "));
  const start = text.search(/Possible action|Recommended action|RECOMMENDED ACTION|FISCAL IMPLICATIONS|Category:/i);
  return text.slice(Math.max(0, start), Math.max(0, start) + max);
}
