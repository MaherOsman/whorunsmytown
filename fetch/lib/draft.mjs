// Draft summaries for new agenda items, so the reviewer reads and approves instead of writing
// from scratch. Drafts are stored as "draft_summary" and never shown on the site: an item only
// appears once a person saves a real "summary" on the admin page.
//
// Uses Claude through the Anthropic API when ANTHROPIC_API_KEY is set (a GitHub Actions secret).
// Without it, nothing is drafted and everything else works the same.

const API = "https://api.anthropic.com/v1/messages";
const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-haiku-5-5";
export const TOPICS = [
  "budget", "economic-development", "environment", "governance", "housing", "infrastructure",
  "parks-and-recreation", "public-health", "public-safety", "schools", "transportation", "other",
];

export const draftsEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);
export const draftStats = { requests: 0, drafted: 0, inputTokens: 0, outputTokens: 0, failed: 0 };

const RULES = `You write one-sentence summaries of local government agenda items for "Who Runs My Town", a nonpartisan site that helps residents understand what their city council or county board is doing.

Rules for every summary:
- One plain sentence, 160 characters or fewer, never more than 200.
- Say what the body will do or did, in everyday words a high school student understands. Start with the action, for example "Vote on...", "Public hearing on...", "Report on...", "Update on...". For an item that already happened, use past tense, for example "Approved...".
- Use only facts in the text you are given. If the text doesn't say something, leave it out. Never guess amounts, places, names or outcomes.
- Neutral: no opinions, no words like "important", "controversial", "much-needed" or "costly".
- No em dashes. No jargon such as "CEQA", "APN" or "RFP" unless you explain it in plain words. Spell out abbreviations or drop them.
- Keep dollar amounts and place names when the text gives them, since people care about those.

Also choose one or two topics from this list: ${TOPICS.join(", ")}.

Reply with one line per item and nothing else. Each line is a JSON object in this shape:
{"id": "...", "summary": "...", "topics": ["..."]}`;

function clean(summary) {
  return String(summary ?? "")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * items: [{ id, body, date, number, title, result, context }] for one meeting.
 * Returns Map(id -> { summary, topics }) for drafts that pass the checks. A batch that fails is
 * retried one item at a time, so one odd reply never costs the whole meeting its drafts.
 */
export async function draftSummaries(items) {
  const out = new Map();
  if (!draftsEnabled() || !items.length) return out;
  const ok = await ask(items, out);
  if (!ok && items.length > 1) for (const it of items) if (!out.has(it.id)) await ask([it], out);
  return out;
}

async function ask(items, out) {
  const prompt = items
    .map((it) =>
      [
        `id: ${it.id}`,
        `body: ${it.body}`,
        `meeting date: ${it.date}${it.result && it.result !== "upcoming" ? ` (already happened; result: ${it.result})` : " (upcoming)"}`,
        it.number ? `item number: ${it.number}` : "",
        `official title: ${it.title}`,
        it.context ? `staff report excerpt: ${it.context}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n---\n\n");

  try {
    draftStats.requests++;
    const res = await fetch(API, {
      method: "POST",
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1000 + items.length * 250,
        system: RULES,
        messages: [{ role: "user", content: `Write summaries for these ${items.length} agenda items.\n\n${prompt}` }],
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    draftStats.inputTokens += data.usage?.input_tokens ?? 0;
    draftStats.outputTokens += data.usage?.output_tokens ?? 0;
    const text = data.content?.map((c) => c.text ?? "").join("") ?? "";
    // Read each line on its own, so one broken line doesn't spoil the rest.
    let got = 0;
    for (const line of text.split("\n")) {
      const start = line.indexOf("{"), end = line.lastIndexOf("}");
      if (start < 0 || end <= start) continue;
      let d;
      try {
        d = JSON.parse(line.slice(start, end + 1));
      } catch {
        continue;
      }
      const summary = clean(d.summary);
      const topics = [...new Set((d.topics ?? []).filter((t) => TOPICS.includes(t)))].slice(0, 2);
      if (!items.some((it) => it.id === d.id) || out.has(d.id) || summary.length < 10 || summary.length > 200) continue;
      out.set(d.id, { summary, topics });
      draftStats.drafted++;
      got++;
    }
    if (got < items.length) {
      draftStats.failed++;
      console.error(`Drafting: got ${got} of ${items.length} drafts (stop reason: ${data.stop_reason}).`);
    }
    return got === items.length;
  } catch (e) {
    draftStats.failed++;
    console.error(`Drafting failed: ${e.message}`);
    return false;
  }
}
