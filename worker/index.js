// The site's Cloudflare Worker. Every page is a static file in dist/, served straight from Cloudflare.
// This code does two things: it takes messages from the feedback form (/feedback/) and emails them
// to the site's inbox through Cloudflare Email Routing (nothing is stored, and the sender's IP
// address is not included in the email), and it runs the admin API behind /admin (see admin.js).
//
// Setup (once, in the Cloudflare dashboard):
//   1. Email Routing on whorunsmytown.org must be on, and the inbox that should receive feedback must be
//      a verified destination address.
//   2. Add a secret (Worker > Settings > Variables and Secrets) named FEEDBACK_TO set to that inbox.
//   FEEDBACK_FROM (below in wrangler.jsonc) is the sender shown on the email. It must be an address on
//   whorunsmytown.org, but it doesn't need its own mailbox.
import { EmailMessage } from "cloudflare:email";
import { handleAdmin } from "./admin.js";

const TOPICS = {
  mistake: "Report a mistake",
  missing: "Something is missing",
  idea: "Idea or suggestion",
  other: "Something else",
};
const LIMITS = { message: 5000, name: 100, email: 200, page: 300 };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/feedback" || url.pathname === "/api/feedback/") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
      return handleFeedback(request, env);
    }
    if (url.pathname.startsWith("/api/admin")) return handleAdmin(request, env, url);
    return env.ASSETS.fetch(request);
  },
};

async function handleFeedback(request, env) {
  const wantsJson = (request.headers.get("accept") || "").includes("application/json");
  const reply = (ok, error) =>
    wantsJson
      ? Response.json(ok ? { ok: true } : { ok: false, error }, { status: ok ? 200 : 400 })
      : Response.redirect(new URL(ok ? "/feedback/?sent=1" : "/feedback/?error=1", request.url).toString(), 303);

  let form;
  try {
    form = await request.formData();
  } catch {
    return reply(false, "We couldn't read that message. Please try again.");
  }
  const field = (name, max) => String(form.get(name) ?? "").trim().slice(0, max);

  // Simple spam checks: a hidden field people never see, and a form sent faster than a person could type.
  if (field("website", 200)) return reply(true);
  const started = Number(form.get("t"));
  if (started && Date.now() - started < 3000) return reply(true);

  const message = field("message", LIMITS.message);
  if (message.length < 5) return reply(false, "Please write a short message before sending.");
  const name = field("name", LIMITS.name);
  const email = field("email", LIMITS.email);
  const validEmail = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) ? email : "";
  const topic = TOPICS[field("topic", 20)] || TOPICS.other;
  const page = field("page", LIMITS.page);
  const pageUrl = page.startsWith("/") ? new URL(page, "https://whorunsmytown.org").toString() : "";

  if (!env.MAILER || !env.FEEDBACK_TO || !env.FEEDBACK_FROM) {
    return reply(false, "The feedback form isn't set up yet. Please email feedback@whorunsmytown.org instead.");
  }

  const body = [
    `Topic: ${topic}`,
    `Page: ${pageUrl || "(not given)"}`,
    `From: ${name || "Anonymous"}`,
    `Reply to: ${validEmail || (email ? `${email} (doesn't look like a valid address)` : "No email given")}`,
    "",
    message,
    "",
    "-- ",
    "Sent from the feedback form on whorunsmytown.org.",
  ].join("\n");

  const subject = `[Who Runs My Town] ${topic}${pageUrl ? `: ${new URL(pageUrl).pathname}` : ""}`;
  const headers = [
    `From: "Who Runs My Town feedback" <${env.FEEDBACK_FROM}>`,
    `To: <${env.FEEDBACK_TO}>`,
    validEmail ? `Reply-To: ${encodeWord(name || validEmail)} <${validEmail}>` : null,
    `Subject: ${encodeText(subject)}`,
    `Message-ID: <${crypto.randomUUID()}@whorunsmytown.org>`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
  ].filter(Boolean);
  const raw = `${headers.join("\r\n")}\r\n\r\n${wrap(base64(body))}\r\n`;

  try {
    await env.MAILER.send(new EmailMessage(env.FEEDBACK_FROM, env.FEEDBACK_TO, raw));
  } catch {
    return reply(false, "Your message didn't go through. Please try again in a minute.");
  }
  return reply(true);
}

function base64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const wrap = (b64) => b64.replace(/.{1,76}/g, "$&\r\n").trimEnd();
// Header text that may contain non-English characters, encoded so every mail program reads it.
const encodeText = (text) => (/^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${base64(text)}?=`);
// The same for a display name, which also needs quotes when it's plain text.
const encodeWord = (text) => (/^[\x20-\x7e]*$/.test(text) ? `"${text.replace(/["\\]/g, "")}"` : `=?UTF-8?B?${base64(text)}?=`);
