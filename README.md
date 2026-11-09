# Who Runs My Town

Get to know the people who run your town.

[whorunsmytown.org](https://whorunsmytown.org) is a free, minimal site where anyone in the U.S. can pick their state, county and city and see every official who governs it: who each one is, where they come from, how they came to run, and what they support. No address, account or personal information required.

> **Status:** Phase 5. The site covers the nine Bay Area counties plus Santa Cruz, San Benito, Monterey, Sacramento, Yolo, San Joaquin, Stanislaus and Merced: every Board of Supervisors and county executive, and the mayor of every city and town in the original eleven counties, all sourced. The six counties added in November 2026 have every supervisor and most mayors; cities whose councils rotate the mayor's job, and the November 2026 mayor races there, are still being filled in. Santa Clara County also has San Jose's full council and district maps; Oakland and Fremont have their full councils. The November 3, 2026 results are recorded (unofficial until certified), along with the measures and the seats that change hands in December and January.

## Principles

1. **No personal information.** Visitors never give an address, email or account.
2. **No inference.** We never score or rate officials, or guess at their views. Everything about what someone supports comes from their own campaign materials, public statements or official record, with a link to it.
3. **No source, no record.** Every term, vote and statement links to a public, official source.
4. **Neutral wording.** Summaries are factual and match the official agenda title.

## How the data fits together

| Record | What it is |
| --- | --- |
| Place | A state, county, city, town or unincorporated area, with its map outline, a short description, population and form of government |
| Body | A governing body, such as a city council or school board |
| District | One district of a body, with its map boundary |
| Seat | One office tied to a body: a voting member seat (Mayor, District 3) or an executive who runs day-to-day operations (City Manager, County Executive) |
| Person | An official or candidate: official contact links and a sourced bio (hometown, background, how they came to run, what they support) |
| Term | One person holding one seat for a span of dates |
| Role | A leadership role within a body for a span of dates, such as a board chair or a council-selected mayor |
| Meeting | One meeting of a body, linked to its minutes |
| Agenda item | One item a body acted on, with its official title and result |
| Vote | How one person voted on one agenda item |
| Statement | A word-for-word quote of what a person said they stand for |
| Election | One election date, such as a statewide primary |
| Candidacy | One person on the ballot for one seat in one election, and the result |
| Measure | One ballot proposition in one election: official title, a plain summary, what a yes and a no vote mean, and the official cost estimate |
| Assignment | A committee or outside board an official serves on, with their role (Chair, Vice Chair, Delegate), as their government lists it for a year |
| Source | The public document behind a record |

Seats and people are kept separate and linked by Terms. When an election changes who holds a seat, a new Term is added and nothing is overwritten, so every past vote stays attached to the right person.

### Who sits "overhead"

Each place names its governing body. The site shows that body **as a group**, with its presiding member highlighted, and any executive beneath them. Elected members are peers who answer to voters, not to each other, so the site never draws them as an org chart.

- A **directly elected mayor** presides automatically: their seat is marked `presides`.
- A **board chair or council-selected mayor** usually rotates each year: each turn is its own Role with dates.
- A **city manager or county executive** is an `executive` seat. They lead operations but do not vote.

### The standard for every county and city

Santa Clara County sets the pattern the rest of the site follows. To add a county or city, gather:

1. **Outlines.** The place outline from U.S. Census TIGERweb (`boundaries/<place>.geojson`, with its `geoid` on the Place), every city inside it (`boundaries/cities/`), and, for bodies elected by district, the official district map from the government's own GIS (e.g. `boundaries/supervisorial-districts/`, credited as a `dataset` Source).
2. **Neighbors.** A map context file of surrounding counties and a few label points, so the place sits in real geography.
3. **People.** Every current Term with sources, any Role (chair, vice mayor), and photos only under free licenses.
4. **Elections.** Candidacies for the current cycle, so seat status (on the ballot, re-elected, successor elected) is computed.
5. **Assignments.** Each member's committee chair and vice chair roles for the year, from their official page.

The landing map, the hover highlights for each district, the place page profiles (term end, next ballot year, committees) and the district map all appear automatically once those records exist.

### After an election: recording results

Each election has a permanent page at `/elections/<election id>/`. It previews the ballot beforehand and becomes the archive once results are in. Nothing is typed into the page; it reads the records:

1. **Candidates.** In `candidacies.json`, change each `result` from `pending` to `won`, `lost` or `advanced` (moves on to a runoff), and add `votes` and `vote_percent`. Add the results page as a Source and list it in `source_ids`.
2. **Winners' terms.** Add a new Term for each winner starting on swearing-in day. Set `end_date` on the term of anyone leaving.
3. **Measures.** In `measures.json`, set `result` to `passed` or `failed`, add `yes_percent`, `result_source_id` (a Source for the official results page) and `result_final: true` once certified.
4. **The election.** In `elections.json`, add `results_url`, `turnout_percent` if published, and `certified_date` when the county certifies. Until then the page says results are not final.

The validator flags any election that has passed with results still marked `pending`.

While votes are still being counted, a race or measure can stay `pending` with its latest `votes`/`vote_percent` (or `yes_percent`) filled in: the election page then shows "Ahead so far" or "Still counting: X% yes so far" instead of a result. Move it to `won`/`lost` or `passed`/`failed` once a news organization calls it or the count is certified. For the November 2026 election, races were recorded as decided when a lead was at least 7 points or the race was called, and measures when the yes share was at least 3.5 points past the threshold; everything closer is still `pending`. New city terms whose swearing-in date wasn't published use an estimated date (`start_date_estimated: true`); confirm them when the councils meet in December.

### ZIP codes and phone area codes

The home page places a ZIP code at its center point (from the `zipcodes` package) and then checks it against `src/lib/ca-zip-counties.json`, a list of every California ZIP code and the counties it reaches (HUD-USPS ZIP crosswalk, GeoNames for P.O. box ZIPs, Census 2010 ZCTA slivers). That catches ZIPs whose center falls in the wrong county (94589 Vallejo sits just over the Napa line) and ZIPs mostly outside our counties that still reach into one (95377 Tracy, 95616 Davis); the page explains which county most of the ZIP is in. Typing a ZIP+4 works, and typing a phone area code (408, 650, 415, 510, 925, 707, 831 and their overlays) lists the cities that area code serves instead of saying "not found". When a new county is added, its ZIP codes appear automatically.

## Folder layout

```
schema/          One JSON Schema per record type, plus shared definitions
data/<region>/   One JSON file per record type, each holding a list of records
data/ca-<county>/  Real data, one folder per county (ca-alameda, ca-san-francisco, ...)
data/ca-statewide/  Sources shared by every county, such as the Secretary of State's California Roster
data/sample/     Example County and Sampleton, fictional places used to test the model (never published)
scripts/         Tools, starting with the validator
src/pages/       One file per kind of page; Astro turns each into HTML
                 (index: landing map; [...place]: state, county and city pages;
                 people/[id]: one official; propositions: statewide and local
                 measures; elections: the archive of past and upcoming elections)
src/lib/data.ts  Loads the data and works out who sits on each body today
src/components/  Reusable pieces such as a member card and the place outline
src/layouts/     The frame around every page
src/styles/      Shared styles (placeholder look until the brand is designed)
```

## Rules the data follows

- **IDs** are lowercase words joined by hyphens, like `zz-sampleton-council-seat-d3`, and never change once published.
- **Dates** are written as `YYYY-MM-DD`.
- **Every election win or appointment is its own Term**, including re-elections. When a term ends, set its `end_date`; never delete it.
- **Leadership roles work the same way:** each year's chair or vice mayor is a new Role.
- **Quotes are exact.** Use `[...]` only to mark an omission.
- **Split votes are computed** from Vote records, never typed in.
- **Topics come from one fixed list** in `schema/common.schema.json`. Add a topic there before using it.
- **Election method can be `not-recorded`** for a council where only the mayor is in the data so far. Pages then say "Elected to the ... council" rather than guessing at-large or by district.
- **Mayors chosen by the council** are stored as a council seat plus a "Mayor" Role. Use this shape whenever you are unsure whether a mayor is directly elected: it stays true either way.
- **Party is left null** for nonpartisan offices, which includes California city, county and school offices.
- **Ballot measures never carry a recommendation.** Titles are the official ballot titles; the yes/no lines follow the Official Voter Information Guide.
- **Term end dates** come from `end_date` when known; otherwise the page counts the seat's `term_years` from the start and says so.
- **Every record has a `last_verified` date** so stale data is easy to find.
- **Unconfirmed start dates are flagged.** When a source shows someone in a role but not when they started, `start_date` is the source's date and `start_date_estimated` is true.

## Checking the data

Requires [Node.js](https://nodejs.org) 20 or newer.

```
npm install
npm run validate
```

The validator checks every record against its schema and against the rules above. Examples: every reference points to a real record, no two people hold the same seat at once, and every voter actually held a seat on that body on the meeting date. It also checks that only voting members cast votes, that a chair actually sat on the board, and that every map outline file exists. It prints errors, which must be fixed, and warnings, which are worth a look.

- `npm run votes` also prints each agenda item's computed tally and marks split votes.
- `npm run leaders` prints what the map shows overhead for each place today. Add `-- --as-of=2025-06-01` to see any past date.

## Running the website

The site is built with [Astro](https://astro.build) and needs Node.js 22.12 or newer.

```
npm install
npm run dev
```

Then open http://localhost:4321. Pages refresh as you edit files.

- `npm run build` checks the data first, then writes the finished site to `dist/`. If the validator finds an error, the build stops, so bad data can never be published.
- `npm run preview` serves the built site from `dist/` to check it before publishing.
- `npm run photos` downloads any missing official photos into `public/photos/`.
- `npm run find-photos` searches Wikidata, Commons and Openverse for photos of everyone still showing initials, and writes a page to review them.
- `npm run photo-outreach` lists every official still without a photo, with a ready-to-send email asking their office for one.

## Photos

Only photos we may reuse are shown: public domain, Creative Commons, or used with the written permission of the person or their office, recorded in the data with credit, license and where they came from. The site prints that credit beside the photo. Until a photo file is added to `public/photos/`, the person's initials show instead, and the validator lists which files are missing.

To add photos, run `npm run find-photos` and pick from the review page, or ask offices with `npm run photo-outreach`. [docs/photo-outreach.md](docs/photo-outreach.md) walks through both, and how to record a photo an office sends you.

Who holds each seat and role is worked out on the day the site is built, so the site should be rebuilt whenever data changes and at least once a day.

Pages:

| URL | Shows |
| --- | --- |
| `/` | Desktop: Santa Clara County as a tilted map with the board above it and a side panel. Phones: search and a short list. |
| `/ca/santa-clara-county/` | A place: outline, who governs it, places inside |
| `/people/otto-lee/` | A person: bio (where they're from, background, how they came to run), what they support, elections, their own words, voting record |

## License

Copyright (c) 2026 Maher Osman. All rights reserved. See [LICENSE](LICENSE). Photos keep their own licenses, credited on the site.
