// Builds a to-do list for asking officials' offices for a headshot.
// Run with: npm run photo-outreach
//
// Writes two files to outreach/ (not committed):
//   photo-requests.csv   one row per official still showing initials, with contact details
//   photo-requests.html  the same list with a ready-to-send email button for each person
//
// Most offices already have an official portrait and are glad to share it. The email asks
// them to either release it under CC BY 4.0 or give written permission to use it on this
// site. See docs/photo-outreach.md for what to do with the reply.

import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "data");
const outDir = join(root, "outreach");
const today = new Date().toISOString().slice(0, 10);
const SITE = "https://whorunsmytown.org";
const SENDER = process.env.OUTREACH_NAME || "[Your name]";

const read = (region, file) => {
  const p = join(dataDir, region, file);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : [];
};
const regions = readdirSync(dataDir).filter((d) => d !== "sample" && statSync(join(dataDir, d)).isDirectory());

const rows = [];
for (const region of regions) {
  const people = new Map(read(region, "people.json").map((p) => [p.id, p]));
  const seats = new Map(read(region, "seats.json").map((s) => [s.id, s]));
  const bodies = new Map(read(region, "bodies.json").map((b) => [b.id, b]));
  const places = new Map(read(region, "places.json").map((p) => [p.id, p]));
  const seen = new Set();
  for (const t of read(region, "terms.json")) {
    if (t.end_date && t.end_date < today) continue;
    const person = people.get(t.person_id);
    if (!person || person.photo || seen.has(person.id)) continue;
    seen.add(person.id);
    const seat = seats.get(t.seat_id);
    const body = seat && bodies.get(seat.body_id);
    const place = body && places.get(body.place_id);
    const c = person.official_contact ?? {};
    rows.push({
      person_id: person.id,
      name: person.name,
      office: seat?.title ?? "",
      body: body?.name ?? "",
      place: place?.name ?? "",
      level: body?.level ?? "",
      starts: t.start_date > today ? t.start_date : "",
      email: c.email ?? "",
      phone: c.phone ?? "",
      contact_page: c.page ?? body?.website ?? "",
      profile: `${SITE}/people/${person.id}/`,
    });
  }
}
// Counties first (fewer, bigger offices that usually have a press contact), then cities.
rows.sort((a, b) => (a.level === "county" ? 0 : 1) - (b.level === "county" ? 0 : 1) || a.place.localeCompare(b.place) || a.name.localeCompare(b.name));

const subject = (r) => `Photo for ${r.name}'s page on Who Runs My Town`;
const body = (r) =>
  `Hello,

I run Who Runs My Town (${SITE}), a free, nonpartisan site that helps residents learn who represents them locally, what each official does, and where to find more information. ${r.name}'s page is here:
${r.profile}

Right now the page shows initials instead of a photo. Would your office be willing to share ${r.name}'s official portrait? Either of these works:

1. Reply with the photo and a line saying it may be used under the Creative Commons Attribution license (CC BY 4.0), with credit to your office. This lets other civic sites and Wikipedia use it too.
2. Or reply with the photo and a line giving Who Runs My Town permission to use it on ${r.name}'s page, with the credit you'd like shown.

We show the credit next to the photo and link to your office's website. We do not edit or alter photos beyond resizing.

Thank you,
${SENDER}
Who Runs My Town`;

const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const cols = ["person_id", "name", "office", "body", "place", "starts", "email", "phone", "contact_page", "profile", "status", "notes"];
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "photo-requests.csv"), [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n") + "\n");

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const mailto = (r) => `mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent(subject(r))}&body=${encodeURIComponent(body(r))}`;
const html = `<!doctype html><meta charset="utf-8"><title>Photo requests</title>
<style>
body{font:15px/1.45 system-ui,sans-serif;margin:24px;max-width:1000px;color:#222}
table{border-collapse:collapse;width:100%} td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}
a.btn{display:inline-block;background:#1a5fb4;color:#fff;padding:3px 8px;border-radius:4px;text-decoration:none;white-space:nowrap}
details pre{white-space:pre-wrap;background:#f6f6f6;padding:8px;font-size:13px}
</style>
<h1>Photo requests (${rows.length} officials)</h1>
<p>Click <b>Email</b> to open a filled-in message. Where there is no email on file, use the contact page or phone and paste the message text. Track replies in photo-requests.csv.
Set your name first: <code>OUTREACH_NAME="Your Name" npm run photo-outreach</code>.</p>
<table><tr><th>Official</th><th>Office</th><th>Contact</th><th></th></tr>
${rows
  .map(
    (r) => `<tr><td><a href="${esc(r.profile)}">${esc(r.name)}</a>${r.starts ? `<br><small>takes office ${esc(r.starts)}</small>` : ""}</td>
<td>${esc(r.office)}<br><small>${esc(r.body)}</small></td>
<td>${r.email ? esc(r.email) + "<br>" : ""}${r.phone ? esc(r.phone) + "<br>" : ""}${r.contact_page ? `<a href="${esc(r.contact_page)}">contact page</a>` : ""}</td>
<td>${r.email ? `<a class="btn" href="${esc(mailto(r))}">Email</a>` : ""}<details><summary>message</summary><pre>Subject: ${esc(subject(r))}\n\n${esc(body(r))}</pre></details></td></tr>`,
  )
  .join("\n")}
</table>`;
writeFileSync(join(outDir, "photo-requests.html"), html);
console.log(`${rows.length} officials still need a photo. Open outreach/photo-requests.html to send requests.`);
