# The data fetcher

Keeps meetings, agendas, minutes and split votes up to date without anyone retyping them, while
a person still approves everything before it reaches the site.

## How a day goes

1. At 5:23 AM Pacific, GitHub Actions runs `fetch/run.mjs` (`.github/workflows/fetch-data.yml`).
2. For each body in `watchlist.json` it works out what's **due**. If nothing is, that body costs
   no requests at all.

   | What | When |
   | --- | --- |
   | Meeting calendar | every 7 days (`calendar_every_days`) |
   | Agenda | daily from 5 days before a known meeting until its items are in |
   | Minutes and split votes | every 3 days, for 60 days after a meeting, until the minutes are in |
   | Roster | every 30 days, report only (Legistar) |

3. Anything new goes into the data files, marked `"fetched": true`, on the branch
   `auto/data-updates`, and the run opens (or comments on) the pull request
   **"Data updates (automatic)"** with a checklist for the reviewer.
4. You review the pull request, write the one-sentence summaries, fix topic guesses, and merge.
   Cloudflare publishes the site.

If you close a pull request without merging it, the next run starts fresh from `main`, so
rejected changes don't come back.

## Draft summaries

When the `ANTHROPIC_API_KEY` secret is set (GitHub > Settings > Secrets and variables > Actions),
each run reads the staff report behind every new agenda item and asks Claude for a one-sentence
draft (`fetch/lib/draft.mjs`). Drafts are saved as `draft_summary`, which the site never shows. The
admin page fills each box with its draft; saving turns it into the real `summary` and removes the
draft. At most 150 items are drafted per run (`MAX_DRAFTS`); the rest are drafted the next day.
Each pull request notes how many tokens drafting used.

## What it never does

- Edit people, bios, terms, roles, photos or anything a person wrote.
- Publish an agenda item or vote without a plain-language summary. The site hides items until
  `summary` is filled in.
- Change who holds a seat. Roster differences are only reported.

## Keeping costs down

- Asks servers whether a page changed since last time (ETag / Last-Modified) and skips it if not.
- Uses Legistar's JSON API instead of scraping pages where a body is on Legistar.
- Skips consent-calendar items (they pass together in one vote).
- Waits between requests to the same site and identifies itself as `WhoRunsMyTownBot`.
- Each pull request ends with a line of what the run cost: requests, unchanged pages, KB downloaded.

What it has already checked is kept in `fetch/state.json`, stored in the GitHub Actions cache,
not in the repository.

## When a site fails

A site that's down or busy for a day is retried the next run, and the run still finishes fine. A
body that fails 3 runs in a row makes the run fail, so the admin page's "Daily check" shows it,
with the error in the run's log. To stop checking a body, add `"paused": "why"` to its entry in
`watchlist.json` (Fremont is paused this way: its portal blocks requests from GitHub's servers).

## Adding a body

Add an entry to `watchlist.json`:

```jsonc
// IQM2 portals (https://<host>/Citizens/)
{
  "body_id": "ca-pacifica-city-council",   // must exist in data/<region>/bodies.json
  "region": "ca-san-mateo",                // the data folder
  "id_prefix": "ca-pacifica-council",      // meeting ids become <prefix>-<date>
  "platform": "iqm2",
  "host": "pacificacityca.iqm2.com",
  "board": "City Council",                 // exactly as the portal's calendar shows it
  "include_types": "^(Regular|Special) Meeting$",
  "publisher": "City of Pacifica",
  "comment": { "summary": "...", "url": "...", "source_ids": ["..."] } // optional: how to speak up
}

// Legistar (https://webapi.legistar.com/v1/<client>/bodies lists the board names)
{ "platform": "legistar", "client": "contra-costa", "board": "BOARD OF SUPERVISORS", ... }
```

Then run it once by hand: GitHub > Actions > Fetch meeting data > Run workflow, with
"Check every watched body now" ticked.

## Running it yourself

```sh
npm run fetch                 # whatever is due
npm run fetch -- --force      # everything, now
npm run fetch -- --only ca-pacifica-city-council --dry-run
npm run test:fetch            # parser tests on saved pages in fetch/test/fixtures
```

## What's watched (Nov 2026)

30 bodies: the boards of supervisors for Santa Clara, Contra Costa, Sonoma, San Mateo, Napa, Solano
and Monterey counties, and the city councils of San Jose, Oakland, Fremont, Sacramento, Stockton,
Santa Rosa, Hayward, Sunnyvale, Santa Clara, Salinas, Alameda, Napa, Merced, Mountain View,
Cupertino, Dublin, Lodi, Burlingame, San Pablo, Hercules, Orinda, Cotati and Pacifica.

For a council we don't have every member of yet (`"partial": true` in bodies.json), meetings and
agendas are added but split votes aren't recorded, and the roster check lists the members still
to add. Everything else in the Bay Area uses other meeting systems (Granicus, PrimeGov, CivicPlus
and plain city websites) that need their own adapter.

## Platforms

- `adapters/iqm2.mjs` — Granicus IQM2 meeting portals (Santa Clara County, Pacifica, …). Minutes
  are read from the PDF using IQM2's standard `RESULT / AYES / NAYS` layout.
- `adapters/legistar.mjs` — Granicus Legistar Web API (Contra Costa, Sonoma, Napa, Solano,
  Monterey, …). Votes come straight from the API.

A new platform is a new file in `adapters/` exporting `listMeetings`, `agendaItems` and
`rollCalls` (and optionally `roster`).

## Legistar access (since December 2026)

Legistar's Web API started refusing automated requests (HTTP 403) after Granicus's security incident in December 2026. The fetcher now sends the User-Agent Granicus asks for (`GovMeetingsLegistarAPI`). Cities that still refuse are listed under "Waiting for access to Legistar" in the pull request. That doesn't fail the run.

To bring a city back, ask its city clerk for a read-only Legistar Web API token. Then add or update the `LEGISTAR_TOKENS` secret (Settings > Secrets and variables > Actions) as JSON keyed by the Legistar client name shown in the pull request, for example `{"sanjose": "abc123", "santaclara": "def456"}`. Tokens are never printed in the pull request.
