// Polite HTTP for the fetcher.
//
// Keeps costs and load low as the site grows:
// - Conditional requests: remembers each page's ETag / Last-Modified and asks the server
//   "has this changed?" first. An unchanged page costs a few hundred bytes, not the whole page.
// - One request at a time per host, with a pause between them, so no city site gets hammered.
// - A clear User-Agent so site owners can see who is asking and how to reach us.
// - Counts requests and bytes so every run reports what it cost.

const UA = "WhoRunsMyTownBot/1.0 (+https://whorunsmytown.org; public meeting data)";
// Since Dec. 2026 Legistar's Web API turns away clients that don't send this User-Agent.
const UA_BY_HOST = { "webapi.legistar.com": "GovMeetingsLegistarAPI" };
// Error messages end up in the public pull request, so access tokens never appear in them.
const shown = (url) => url.replace(/([?&]token=)[^&]+/gi, "$1(hidden)");
const PAUSE_MS = Number(process.env.FETCH_PAUSE_MS ?? 1200);
const lastHit = new Map();

export const stats = { requests: 0, notModified: 0, bytes: 0, errors: 0 };

/** state.http is a { url: { etag, lastModified } } map saved between runs. */
export function makeHttp(state) {
  state.http ??= {};

  async function politeWait(url) {
    const host = new URL(url).host;
    const wait = (lastHit.get(host) ?? 0) + PAUSE_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastHit.set(host, Date.now());
  }

  /**
   * GET a URL. With { conditional: true } returns { changed: false } when the server says the
   * page hasn't changed since the last run. Returns { changed, text | buffer | json }.
   */
  async function get(url, { as = "text", conditional = false, headers = {} } = {}) {
    await politeWait(url);
    const memo = state.http[url];
    const h = { "User-Agent": UA_BY_HOST[new URL(url).host] ?? UA, ...headers };
    if (conditional && memo?.etag) h["If-None-Match"] = memo.etag;
    if (conditional && memo?.lastModified) h["If-Modified-Since"] = memo.lastModified;
    if (as === "json") h.Accept = "application/json";

    let res;
    for (let attempt = 1; ; attempt++) {
      try {
        stats.requests++;
        res = await fetch(url, { headers: h, redirect: "follow", signal: AbortSignal.timeout(60_000) });
        if (res.status >= 500 && attempt < 3) throw new Error(`HTTP ${res.status}`);
        // "Too many requests": wait as long as the site asks (up to 30 seconds) and try once more.
        if (res.status === 429 && attempt < 2) {
          const wait = Math.min(Number(res.headers.get("retry-after")) || 10, 30);
          await new Promise((r) => setTimeout(r, wait * 1000));
          continue;
        }
        break;
      } catch (e) {
        if (attempt >= 3) {
          stats.errors++;
          throw new Error(`${shown(url)}: ${e.message}`);
        }
        await new Promise((r) => setTimeout(r, 2000 * attempt));
      }
    }
    if (res.status === 304) {
      stats.notModified++;
      return { changed: false };
    }
    if (!res.ok) {
      stats.errors++;
      throw new Error(`${shown(url)}: HTTP ${res.status}`);
    }
    const etag = res.headers.get("etag");
    const lastModified = res.headers.get("last-modified");
    if (etag || lastModified) state.http[url] = { etag: etag ?? undefined, lastModified: lastModified ?? undefined };

    if (as === "buffer") {
      const buffer = new Uint8Array(await res.arrayBuffer());
      stats.bytes += buffer.byteLength;
      return { changed: true, buffer };
    }
    const text = await res.text();
    stats.bytes += Buffer.byteLength(text);
    return { changed: true, text, json: as === "json" ? JSON.parse(text) : undefined };
  }

  return { get };
}
