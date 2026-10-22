# Who Runs My Town

Who runs your town, what they ran on, and how they voted.

[whorunsmytown.org](https://whorunsmytown.org) is a free, minimal site where anyone in the U.S. can pick their state, county and city and see every official who governs it: what each one said they stood for, and how they actually voted. No address, account or personal information required.

> **Status:** Phase 1, data model. The website itself comes later; this repository currently holds the data schema, a fictional sample town and a validator.

## Principles

1. **No personal information.** Visitors never give an address, email or account.
2. **No inference.** We never score, rate or summarize an official's stance. We show what they said and how they voted.
3. **No source, no record.** Every term, vote and statement links to a public, official source.
4. **Neutral wording.** Summaries are factual and match the official agenda title.

## How the data fits together

| Record | What it is |
| --- | --- |
| Place | A state, county, city, town or unincorporated area |
| Body | A governing body, such as a city council or school board |
| District | One district of a body, with its map boundary |
| Seat | One office on a body, such as Mayor or District 3 |
| Person | An official or candidate, with official contact links only |
| Term | One person holding one seat for a span of dates |
| Meeting | One meeting of a body, linked to its minutes |
| Agenda item | One item a body acted on, with its official title and result |
| Vote | How one person voted on one agenda item |
| Statement | A word-for-word quote of what a person said they stand for |
| Source | The public document behind a record |

Seats and people are kept separate and linked by Terms. When an election changes who holds a seat, a new Term is added and nothing is overwritten, so every past vote stays attached to the right person.

## Folder layout

```
schema/          One JSON Schema per record type, plus shared definitions
data/<region>/   One JSON file per record type, each holding a list of records
data/sample/     Sampleton, a fictional town used to test the model
scripts/         Tools, starting with the validator
```

## Rules the data follows

- **IDs** are lowercase words joined by hyphens, like `zz-sampleton-council-seat-d3`, and never change once published.
- **Dates** are written as `YYYY-MM-DD`.
- **Every election win or appointment is its own Term**, including re-elections. When a term ends, set its `end_date`; never delete it.
- **Quotes are exact.** Use `[...]` only to mark an omission.
- **Split votes are computed** from Vote records, never typed in.
- **Topics come from one fixed list** in `schema/common.schema.json`. Add a topic there before using it.
- **Party is left null** for nonpartisan offices, which includes California city, county and school offices.
- **Every record has a `last_verified` date** so stale data is easy to find.

## Checking the data

Requires [Node.js](https://nodejs.org) 20 or newer.

```
npm install
npm run validate
```

The validator checks every record against its schema and against the rules above. Examples: every reference points to a real record, no two people hold the same seat at once, and every voter actually held a seat on that body on the meeting date. It prints errors, which must be fixed, and warnings, which are worth a look.

`npm run votes` also prints each agenda item's computed tally and marks split votes.

## License

Code is released under the [MIT License](LICENSE). A license for the data will be chosen before real data is published.
