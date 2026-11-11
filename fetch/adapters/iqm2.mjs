// IQM2 (Granicus Meeting Portal), e.g. https://sccgov.iqm2.com/Citizens/
//
// One calendar page lists every meeting in a date range with links to its agenda and minutes,
// so a whole check usually costs one request. Detail pages and minutes PDFs are only fetched for
// meetings that need them.

import { parseCalendar, parseOutline, parseMinutes } from "./iqm2-parse.mjs";
import { pdfToText } from "../lib/pdf.mjs";

const usDate = (iso) => {
  const [y, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}/${y}`;
};

export async function listMeetings(watch, http, { from, to }) {
  const base = `https://${watch.host}/Citizens`;
  const { text } = await http.get(`${base}/Calendar.aspx?From=${usDate(from)}&To=${usDate(to)}`);
  const include = new RegExp(watch.include_types ?? "^(Regular|Special) Meeting$", "i");
  return parseCalendar(text)
    .filter((m) => m.board === watch.board && include.test(m.type ?? ""))
    .map((m) => ({
      ref: m.portalId,
      date: m.date,
      time: m.time,
      kind: /special/i.test(m.type) ? "special" : "regular",
      location: m.location,
      cancelled: /cancel/i.test(m.status ?? ""),
      agendaUrl: `${base}/Detail_Meeting.aspx?ID=${m.portalId}`,
      agendaPosted: Boolean(m.agendaFileId),
      minutesUrl: m.minutesFileId ? `${base}/FileOpen.aspx?Type=12&ID=${m.minutesFileId}&Inline=True` : undefined,
    }));
}

export async function agendaItems(watch, http, meeting) {
  const { text } = await http.get(meeting.agendaUrl);
  const skip = watch.skip_sections ? new RegExp(watch.skip_sections, "i") : undefined;
  return parseOutline(text, skip ? { skipSections: skip } : undefined);
}

export async function rollCalls(watch, http, meeting) {
  const { buffer } = await http.get(meeting.minutesUrl, { as: "buffer" });
  return parseMinutes(await pdfToText(buffer));
}

// IQM2 has no structured roster, so membership changes are caught by the roster report for
// platforms that have one, and by the monthly human check described in fetch/README.md.
export const roster = undefined;
