# Statewide rollout

Goal: every California county on the site, with its board of supervisors (district maps included) and each city's mayor, each person with a sourced bio. Full city councils come later.

## Done

- Bay Area, Central Coast, Sacramento and northern San Joaquin valleys (17 counties, before December 2026)
- **Batch 1, North State and Sierra (Dec 31, 2026):** Placer, El Dorado, Nevada, Sutter, Yuba. 25 supervisors, 15 mayors, plus the 2026 supervisor races.
- **Batch 2, Upper Sacramento Valley (Dec 31, 2026):** Butte, Colusa, Glenn, Tehama, Shasta. 25 supervisors (plus three who take office in January 2027), 15 mayors, the 2026 supervisor races, and the Oroville and Corning mayor races.
- **Batch 3, North Coast and far north (Dec 31, 2026):** Del Norte, Humboldt, Mendocino, Lake, Trinity, Siskiyou, Modoc, Lassen, Plumas, Sierra. 50 supervisors (plus 10 who take office in January 2027), 21 of 27 mayors, the 2026 supervisor races, and the Eureka and Ferndale mayor races.

## Next

| Batch | Region | Counties |
| --- | --- | --- |
| 4 | Gold Country and Eastern Sierra | Amador, Calaveras, Tuolumne, Alpine, Mariposa, Mono, Inyo |
| 5 | Southern Central Valley | Fresno, Madera, Kings, Tulare, Kern |
| 6 | South Central Coast | San Luis Obispo, Santa Barbara, Ventura |
| 7 | Southern California | Los Angeles, Orange, San Diego, Riverside, San Bernardino, Imperial |

## How a county is added

- `data/ca-<county>/`: places, bodies, seats, districts, terms, roles, people, sources, candidacies, and `boundaries/` (county, cities, supervisorial districts).
- County and city outlines come from the Census Bureau's TIGERweb service. Supervisorial districts come from each county's own GIS layer, named in that district's source.
- Each new county also needs a color and an elections office in `src/lib/site.ts`, and its outline added to `data/ca-santa-clara/boundaries/context-bay-area.geojson`, which the map uses for every county.
- The home page's coverage messages build their county list from the data, so they don't need editing.

## Things to know about batch 1

- Start dates marked `start_date_estimated` are best guesses (usually the first Monday in January for supervisors and the December reorganization for mayors). Confirm them from minutes as they're posted.
- Thin bios: Renick House (Yuba D2), Lisa McIntosh (Wheatland), Daniela Fernández (Nevada City) and Chris Branscum (Marysville) have little public biographical material. Their records say only what the sources support.
- Placerville's mayor (Jackie Neau) comes from a meeting summary that gives only her first name; confirm against the city's December 8, 2026 minutes.
- Marysville's 2024 mayoral term is recorded from the city's current roster. Confirm the 2024 result against the Yuba County statement of vote.
- Sutter's district map comes from the Sutter County Superintendent of Schools, the only public layer found. Swap in a county layer if one appears.
- Nevada County 2026 vote counts are left off (both races were unopposed, and only unofficial counts were found).

## Things to know about batch 2

- Glenn and Tehama boards: their 2026 chairs could not be confirmed, so no chair is recorded. Glenn's site calls Grant Carmon chairman without a date.
- Mayors not yet confirmed from December 2026 records: Biggs (Bo Sheppard, chosen December 2024), Tehama (Robert Mitchell, from the city's roster page) and Anderson (Dan Gallier, from the state's 2026 roster). Check each city's December minutes.
- Thin bios: the Glenn supervisors, Tehama Districts 1, 2 and 4, Colusa's Daurice Kalfsbeek Smith and Janice Bell, incoming Colusa supervisor Tony Lytal, and several mayors. Their records say only what the sources support.
- Some vote counts come from The Ballot Book or Presidio's results page, which copy county reports, rather than from the county directly: Butte, Glenn and Shasta 2026 supervisor races and the Oroville mayor race. Colusa and Tehama counts come from the counties' official reports.
- Colusa's district map is from the county Public Works layer, whose adoption year isn't stated. Tehama's layer is named for 2016 but is the one the county updated in October 2025 with current supervisors.
- Incoming supervisors Erin Resner and Mike Gallagher (Shasta) and Tony Lytal (Colusa) start January 4, 2027 (estimated); confirm from the swearing-in.

## Things to know about batch 3

- District maps are drawn for Del Norte, Mendocino, Lake, Trinity and Siskiyou. Humboldt's county GIS service lists its districts but won't return their shapes, and Modoc, Lassen, Plumas and Sierra have no public district layer (Plumas uses a Mango map, Sierra sells shapefiles). Those five counties show their supervisors without a map.
- Cities with no mayor recorded yet, because the December 2026 choice couldn't be confirmed: Fortuna, Point Arena, Dorris, Montague (the council deadlocked on December 5), Tulelake and Weed. Their pages say the mayor hasn't been added yet.
- Mayors taken from a single AI-written meeting summary (Citizen Portal) rather than the city or a newspaper: Arcata (Stacy Atkins-Salazar), Blue Lake (Elise Scafani) and Trinidad (Bryce Kenny), plus Alturas (Jennifer Engel, July 2026). Confirm against minutes.
- Mayors confirmed only from the city roster page, not a December 2026 record: Crescent City, Rio Dell, Etna, Fort Jones, Yreka, Portola and Loyalton.
- Thin bios: Humboldt's Rex Bohn, Michelle Bushnell and Mike Wilson; all five Lassen supervisors; Plumas's Ceresola, Goss, Hall and McGowan; Trinity's Leutwyler, Cox, Gogan and Brownfield; Modoc's Rhoads and Cockrell; Sierra's Heuer, Roen and LeBlanc. County sites for these boards have little or no biography.
- Vote counts come from The Ballot Book (which copies county reports) for most primaries. Trinity, Modoc, Sierra and Lassen also link the county's own report. Mendocino's November count is from the Ukiah Daily Journal's story on the certified results; Humboldt's November counts are from the North Coast Journal's story on the final report.
- Humboldt's 5th District page already lists Mary Burke. The data still shows Steve Madrone until January 4, 2027; if she was seated early, move her start date.
