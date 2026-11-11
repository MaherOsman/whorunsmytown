// The admin API behind whorunsmytown.org/admin. Everything here is reached only through Cloudflare
// Access (the email sign-in in front of /admin and /api/admin), and every request is checked again
// here, so the API is closed even if the Access setup is ever changed by mistake.
//
// It never stores anything itself. Reading and saving go through GitHub, so every change made here
// is an ordinary commit with a clear message and full history, exactly like a change pushed from
// GitHub Desktop.
//
// Setup (Worker > Settings > Variables and Secrets), all as secrets:
//   GITHUB_TOKEN  fine-grained token for MaherOsman/whorunsmytown only, with Contents, Pull requests
//                 and Actions set to "Read and write"
//   ACCESS_AUD    the "Application Audience (AUD) Tag" of the Access application for /admin
// Optional:
//   ADMIN_EMAILS  comma-separated emails allowed in (Access already limits this; this is a second lock)

const BRANCH = "auto/data-updates"; // the daily fetcher's pull request branch (fetch/README.md)
const WORKFLOW = "fetch-data.yml";
const TOPICS = [
  "budget", "economic-development", "environment", "governance", "housing", "infrastructure",
  "parks-and-recreation", "public-health", "public-safety", "schools", "transportation", "other",
];
const SUMMARY_MAX = 200;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const fail = (status, error) => json({ ok: false, error }, status);

export async function handleAdmin(request, env, url) {
  const missing = ["GITHUB_TOKEN", "ACCESS_AUD", "ACCESS_TEAM_DOMAIN", "GITHUB_REPO"].filter((k) => !env[k]);
  if (missing.length) return fail(503, `The admin isn't set up yet. Missing in Cloudflare: ${missing.join(", ")}.`);

  const user = await verifyAccess(request, env);
  if (!user) return fail(401, "Please sign in again: open whorunsmytown.org/admin in a new tab.");
  const allowed = (env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allowed.length && !allowed.includes(user.toLowerCase())) return fail(403, "This email isn't on the admin list.");

  const route = url.pathname.replace(/^\/api\/admin\/?/, "").replace(/\/$/, "");
  if (request.method === "GET" && route === "state") return json(await state(env, user));
  if (request.method === "GET" && route === "runs") return json({ ok: true, runs: await runs(github(env)) });

  if (request.method !== "POST") return fail(405, "Method not allowed");
  // Only accept requests made by the admin page itself.
  if (request.headers.get("origin") !== url.origin) return fail(403, "Requests must come from the admin page.");
  let body = {};
  try {
    body = await request.json();
  } catch {
    return fail(400, "Couldn't read that request.");
  }
  try {
    if (route === "save") return json(await save(env, user, body));
    if (route === "publish") return json(await publish(env, user, body));
    if (route === "discard") return json(await discard(env, body));
    if (route === "run") return json(await runFetch(env));
  } catch (e) {
    return fail(e.status ?? 500, e.message);
  }
  return fail(404, "Unknown admin action");
}

// ---------- Cloudflare Access sign-in check ----------

const b64urlBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const b64urlJson = (s) => JSON.parse(new TextDecoder().decode(b64urlBytes(s)));

async function verifyAccess(request, env) {
  const cookie = request.headers.get("cookie") ?? "";
  const token = request.headers.get("cf-access-jwt-assertion") ?? cookie.match(/(?:^|;\s*)CF_Authorization=([^;]+)/)?.[1];
  if (!token) return null;
  try {
    const [h, p, s] = token.split(".");
    const header = b64urlJson(h);
    const payload = b64urlJson(p);
    const team = env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, "").replace(/\/$/, "");
    const certs = await fetch(`https://${team}/cdn-cgi/access/certs`, { cf: { cacheTtl: 3600, cacheEverything: true } }).then((r) => r.json());
    const jwk = certs.keys?.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(s), new TextEncoder().encode(`${h}.${p}`));
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!valid || !aud.includes(env.ACCESS_AUD) || payload.exp * 1000 < Date.now() || payload.iss !== `https://${team}`) return null;
    return payload.email ?? null;
  } catch {
    return null;
  }
}

// ---------- GitHub ----------

function github(env) {
  const base = `https://api.github.com/repos/${env.GITHUB_REPO}`;
  const call = async (path, init = {}) => {
    const res = await fetch(path.startsWith("https:") ? path : base + path, {
      ...init,
      headers: {
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
        accept: "application/vnd.github+json",
        "user-agent": "whorunsmytown-admin",
        "x-github-api-version": "2022-11-28",
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
    });
    if (!res.ok && res.status !== 404) {
      const detail = await res.text();
      const err = new Error(`GitHub said ${res.status}: ${detail.slice(0, 200)}`);
      err.status = res.status === 401 || res.status === 403 ? 502 : res.status;
      throw err;
    }
    return res.status === 404 ? null : res.status === 204 ? {} : res.json();
  };
  const blobs = new Map();
  const blobJson = async (sha) => {
    if (!blobs.has(sha)) {
      const b = await call(`/git/blobs/${sha}`);
      blobs.set(sha, JSON.parse(new TextDecoder().decode(b64urlBytes(b.content.replace(/\n/g, "").replace(/\+/g, "-").replace(/\//g, "_")))));
    }
    return blobs.get(sha);
  };
  return { call, blobJson };
}

const encode = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

async function openPr(gh, env) {
  const owner = env.GITHUB_REPO.split("/")[0];
  const prs = await gh.call(`/pulls?state=open&head=${owner}:${encodeURIComponent(BRANCH)}`);
  return prs?.[0] ?? null;
}

// ---------- What the admin page shows ----------

/** The last few daily-check runs: cheap enough to ask for every few seconds while one is running. */
async function runs(gh) {
  const list = (await gh.call(`/actions/workflows/${WORKFLOW}/runs?per_page=3`))?.workflow_runs ?? [];
  return list.map((r) => ({ id: r.id, status: r.status, conclusion: r.conclusion, started: r.run_started_at ?? r.created_at, url: r.html_url, trigger: r.event }));
}

async function state(env, user) {
  const gh = github(env);
  const pr = await openPr(gh, env);
  const recent = await runs(gh);
  const refs = pr ? [{ ref: BRANCH, where: "pending" }, { ref: "main", where: "live" }] : [{ ref: "main", where: "live" }];

  const queue = [];
  const seen = new Set();
  for (const { ref, where } of refs) {
    const tree = await gh.call(`/git/trees/${encodeURIComponent(ref)}?recursive=1`);
    const files = new Map(tree.tree.filter((t) => /^data\/[^/]+\/[^/]+\.json$/.test(t.path)).map((t) => [t.path, t.sha]));
    const regions = [...new Set([...files.keys()].map((p) => p.split("/")[1]))].filter((r) => r !== "sample");
    for (const region of regions) {
      const itemsSha = files.get(`data/${region}/agenda-items.json`);
      if (!itemsSha) continue;
      let waiting = (await gh.blobJson(itemsSha)).filter((a) => !a.summary && !seen.has(a.id));
      if (!waiting.length) continue;
      const read = async (f) => (files.get(`data/${region}/${f}`) ? gh.blobJson(files.get(`data/${region}/${f}`)) : []);
      const [meetings, bodies, sources] = await Promise.all([read("meetings.json"), read("bodies.json"), read("sources.json")]);
      // Only what's still timely: meetings up to three weeks out, and votes from the last two months.
      // Older items without a summary simply stay hidden on the site.
      const dates = new Map(meetings.map((m) => [m.id, m.date]));
      waiting = waiting.filter((a) => {
        const d = dates.get(a.meeting_id);
        return d && d >= addDays(today(), -60) && d <= addDays(today(), 21);
      });
      if (!waiting.length) continue;
      const byMeeting = new Map();
      for (const a of waiting) {
        seen.add(a.id);
        if (!byMeeting.has(a.meeting_id)) byMeeting.set(a.meeting_id, []);
        byMeeting.get(a.meeting_id).push(a);
      }
      for (const [meetingId, items] of byMeeting) {
        const m = meetings.find((x) => x.id === meetingId) ?? { id: meetingId };
        const body = bodies.find((b) => b.id === m.body_id);
        const src = (id) => sources.find((s) => s.id === id)?.url;
        queue.push({
          ref,
          where,
          region,
          meeting: { id: m.id, date: m.date, time: m.time, body: body?.name ?? m.body_id },
          agendaUrl: src(m.agenda_source_id),
          minutesUrl: src(m.minutes_source_id),
          items: items.map((a) => ({
            id: a.id,
            number: a.item_number,
            title: a.official_title,
            topics: a.topics,
            draft: a.draft_summary ?? "",
            result: a.result,
            sourceUrl: a.detail_url ?? src(a.source_ids?.[0]),
          })),
        });
      }
    }
  }
  queue.sort((a, b) => (a.meeting.date ?? "").localeCompare(b.meeting.date ?? ""));

  return {
    ok: true,
    user,
    topics: TOPICS,
    summaryMax: SUMMARY_MAX,
    pr: pr && { number: pr.number, title: pr.title, url: pr.html_url, opened: pr.created_at, updated: pr.updated_at, body: pr.body },
    previewUrl: pr && env.ADMIN_PREVIEW_URL ? env.ADMIN_PREVIEW_URL : null,
    runs: recent,
    actionsUrl: `https://github.com/${env.GITHUB_REPO}/actions/workflows/${WORKFLOW}`,
    queue,
  };
}

// ---------- Actions ----------

async function save(env, user, { ref, region, updates }) {
  if (![BRANCH, "main"].includes(ref)) throw Object.assign(new Error("Unknown branch."), { status: 400 });
  if (!/^[a-z0-9-]+$/.test(region ?? "")) throw Object.assign(new Error("Unknown region."), { status: 400 });
  if (!Array.isArray(updates) || !updates.length) throw Object.assign(new Error("Nothing to save."), { status: 400 });

  const clean = updates.map((u) => {
    const summary = String(u.summary ?? "").replace(/\s+/g, " ").trim();
    const topics = [...new Set((u.topics ?? []).filter((t) => TOPICS.includes(t)))].slice(0, 3);
    if (summary.length < 10) throw Object.assign(new Error("Each summary needs at least a short sentence."), { status: 400 });
    if (summary.length > SUMMARY_MAX) throw Object.assign(new Error(`Summaries must be ${SUMMARY_MAX} characters or fewer.`), { status: 400 });
    if (!topics.length) throw Object.assign(new Error("Pick at least one topic for each item."), { status: 400 });
    return { id: String(u.id), summary, topics };
  });

  const gh = github(env);
  const path = `data/${region}/agenda-items.json`;
  const file = await gh.call(`/contents/${path}?ref=${encodeURIComponent(ref)}`);
  if (!file) throw Object.assign(new Error("That file isn't there anymore. Reload the page."), { status: 409 });
  const items = JSON.parse(new TextDecoder().decode(b64urlBytes(file.content.replace(/\n/g, "").replace(/\+/g, "-").replace(/\//g, "_"))));
  let changed = 0;
  for (const u of clean) {
    const a = items.find((x) => x.id === u.id);
    if (!a) continue;
    // Keep the field order the data files use: summary right after the official title.
    const next = {};
    for (const [k, v] of Object.entries(a)) {
      if (k === "summary" || k === "draft_summary") continue; // the saved summary replaces the draft
      next[k] = k === "topics" ? u.topics : v;
      if (k === "official_title") next.summary = u.summary;
    }
    for (const k of Object.keys(a)) delete a[k];
    Object.assign(a, next);
    changed++;
  }
  if (!changed) throw Object.assign(new Error("Those items weren't found. Reload the page."), { status: 409 });
  await gh.call(`/contents/${path}`, {
    method: "PUT",
    body: JSON.stringify({
      message: `Admin: ${changed} summar${changed === 1 ? "y" : "ies"} for ${region} (${user})`,
      content: encode(JSON.stringify(items, null, 2) + "\n"),
      sha: file.sha,
      branch: ref,
    }),
  });
  return { ok: true, saved: changed, live: ref === "main" };
}

async function publish(env, user, { number }) {
  const gh = github(env);
  const pr = await openPr(gh, env);
  if (!pr || pr.number !== number) throw Object.assign(new Error("That update was already published or closed. Reload the page."), { status: 409 });
  const res = await gh.call(`/pulls/${number}/merge`, {
    method: "PUT",
    body: JSON.stringify({ merge_method: "squash", commit_title: `Data updates, reviewed by ${user} (#${number})` }),
  });
  if (!res?.merged) throw Object.assign(new Error("GitHub couldn't merge it. Open the pull request on GitHub to see why."), { status: 409 });
  await gh.call(`/git/refs/heads/${encodeURIComponent(BRANCH)}`, { method: "DELETE" }).catch(() => {});
  return { ok: true };
}

async function discard(env, { number }) {
  const gh = github(env);
  const pr = await openPr(gh, env);
  if (!pr || pr.number !== number) throw Object.assign(new Error("That update was already published or closed. Reload the page."), { status: 409 });
  await gh.call(`/pulls/${number}`, { method: "PATCH", body: JSON.stringify({ state: "closed" }) });
  return { ok: true };
}

async function runFetch(env) {
  const gh = github(env);
  await gh.call(`/actions/workflows/${WORKFLOW}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main", inputs: { force: "true" } }) });
  return { ok: true };
}
