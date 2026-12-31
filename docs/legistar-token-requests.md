# Legistar API token requests

Since December 2026, Legistar's Web API has refused automated requests from GitHub Actions (HTTP 403), even though the same pages load in a browser. Some cities now issue read-only Web API tokens. Each token you get brings that city's meetings back into the daily fetch.

## How to use a token

1. Add it to the `LEGISTAR_TOKENS` secret: GitHub repo → Settings → Secrets and variables → Actions → New repository secret (or update the existing one).
2. The value is JSON keyed by the Legistar client name in the table below, for example `{"sanjose": "abc123", "sunnyvaleca": "def456"}`. Keep every token in the one secret.
3. Run the workflow by hand (Actions → Fetch meeting data → Run workflow). The city drops off the "Waiting for access to Legistar" list in the pull request.

Tokens never appear in the pull request or the logs.

## Email to send

Send one email per city or county. Fill in the bracketed parts.

> **Subject:** Request for a read-only Legistar Web API token
>
> Hello [name, or "City Clerk's Office"],
>
> I run Who Runs My Town (whorunsmytown.org), a free, nonpartisan site that helps residents learn who represents them in [city or county] and what's on upcoming agendas. Each meeting entry links back to your official agenda and minutes.
>
> The site reads public meeting listings from your Legistar Web API (client name: `[client]`) once a day. Since early December, the API has refused automated requests without a token. Could your office issue a read-only Web API token for this use?
>
> The site makes a small number of requests per day, about one per meeting body plus one per new agenda. It only reads public meeting, agenda item, and vote data.
>
> Thank you,
> Maher
> Who Runs My Town, whorunsmytown.org

## Who to contact

Listed contacts come from each body's Legistar record (read December 31, 2026) and may be out of date. Where none is listed, use the clerk's general email from the city or county website.

| Client name | Government | Body | Contact listed in Legistar |
|---|---|---|---|
| `sanjose` | City of San José | City Council | Toni Taber, toni.taber@sanjoseca.gov |
| `santaclara` | City of Santa Clara | City Council | none listed: City Clerk's Office |
| `sunnyvaleca` | City of Sunnyvale | City Council | David Carnahan, DCarnahan@sunnyvale.ca.gov |
| `sacramento` | City of Sacramento | City Council | none listed: City Clerk's Office |
| `mountainview` | City of Mountain View | City Council | none listed: City Clerk's Office |
| `cupertino` | City of Cupertino | City Council | none listed: City Clerk's Office |
| `oakland` | City of Oakland | City Council | none listed: City Clerk's Office |
| `alameda` | City of Alameda | City Council | Lara Weisiger, lweisiger@alamedaca.gov |
| `hayward` | City of Hayward | City Council | none listed: City Clerk's Office |
| `dublin` | City of Dublin | City Council | none listed: City Clerk's Office |
| `stockton` | City of Stockton | City Council | Katherine Roland, katherine.roland@stocktonca.gov |
| `lodica` | City of Lodi | City Council | Anissa Hollingshead, anissa.hollingshead@lodi.gov |
| `cityofmerced` | City of Merced | City Council | Jennifer Parsley, parsleyj@cityofmerced.gov |
| `salinas` | City of Salinas | City Council | none listed: City Clerk's Office |
| `napacity` | City of Napa | City Council | none listed: City Clerk's Office |
| `santa-rosa` | City of Santa Rosa | City Council | Dina Manis, dmanis@srcity.org |
| `burlingameca` | City of Burlingame | City Council | none listed: City Clerk's Office |
| `hercules` | City of Hercules | City Council | Eibleis Melendez, emelendez@herculesca.gov |
| `sanpablo` | City of San Pablo | City Council | none listed: City Clerk's Office |
| `contra-costa` | Contra Costa County | Board of Supervisors | none listed: Clerk of the Board |
| `sonoma-county` | County of Sonoma | Board of Supervisors | none listed: Clerk of the Board |
| `monterey` | County of Monterey | Board of Supervisors | Valerie Ralph, ralphv@countyofmonterey.gov |
| `napa` | County of Napa | Board of Supervisors | none listed: Clerk of the Board |
| `solano` | County of Solano | Board of Supervisors | none listed: Clerk of the Board |
| `sanmateocounty` | County of San Mateo | Board of Supervisors | none listed: Clerk of the Board |

Start with the cities that have the most residents or the most activity on the site: San José, Sacramento, Oakland, Santa Clara and Sunnyvale.
