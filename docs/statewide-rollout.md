# Statewide rollout

Goal: every California county on the site, with its board of supervisors (district maps included) and each city's mayor, each person with a sourced bio. Full city councils come later.

## Done

- Bay Area, Central Coast, Sacramento and northern San Joaquin valleys (17 counties, before December 2026)
- **Batch 1, North State and Sierra (Dec 31, 2026):** Placer, El Dorado, Nevada, Sutter, Yuba. 25 supervisors, 15 mayors, plus the 2026 supervisor races.

## Next

| Batch | Region | Counties |
| --- | --- | --- |
| 2 | Upper Sacramento Valley | Butte, Colusa, Glenn, Tehama, Shasta |
| 3 | North Coast and far north | Del Norte, Humboldt, Mendocino, Lake, Trinity, Siskiyou, Modoc, Lassen, Plumas, Sierra |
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
