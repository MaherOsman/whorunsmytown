// Site-wide settings that are easy to change in one place.

/** Shows the "Preview" notice at the top of every page. Set to false at the official launch. */
export const PREVIEW = true;

/**
 * Where feedback links go: the site's own form, which the Worker (worker/index.js) emails to the inbox
 * set as FEEDBACK_TO in Cloudflare. Links add ?from=<page> so the message says which page it's about.
 */
export const FEEDBACK = "/feedback/";

/**
 * One wayfinding colour per county we cover, used for its tag, its page band and its map fill.
 * Muted on purpose and never pure red or blue, so no county reads as a party colour.
 * Each passes 4.5:1 contrast with white text.
 */
export const COUNTY_COLORS: Record<string, string> = {
  "06001": "#24705F", // Alameda
  "06013": "#8A5F14", // Contra Costa
  "06041": "#4E6B24", // Marin
  "06055": "#7B3B5E", // Napa
  "06075": "#A54A23", // San Francisco
  "06081": "#4D6073", // San Mateo
  "06085": "#8E3B3B", // Santa Clara: orchard red (Valley of Heart's Delight)
  "06095": "#6F6216", // Solano
  "06097": "#6E4B3A", // Sonoma
  "06087": "#2E6577", // Santa Cruz
  "06069": "#5C5470", // San Benito
  "06053": "#2F6B3A", // Monterey
  "06077": "#8C4A2F", // San Joaquin
  "06067": "#2F6656", // Sacramento: river green
  "06113": "#3B6E8F", // Yolo
  "06099": "#7A4A6E", // Stanislaus
  "06047": "#5F6B1E", // Merced
  "06061": "#7A5230", // Placer: foothill brown
  "06017": "#4C6A2E", // El Dorado: olive
  "06057": "#35607A", // Nevada: Sierra slate
  "06101": "#806218", // Sutter: Buttes gold
  "06115": "#7A3F4F", // Yuba: river wine
  "06007": "#5B6A2C", // Butte: orchard olive
  "06011": "#8A5536", // Colusa: valley clay
  "06021": "#3D6460", // Glenn: wetland teal
  "06103": "#7A5C3A", // Tehama: ranch brown
  "06089": "#4A5E6E", // Shasta: lake slate
  "06015": "#5A6B3C", // Del Norte: redwood moss
  "06023": "#7B4A3E", // Humboldt: barn brick
  "06045": "#8A6420", // Mendocino: coast ochre
  "06033": "#4E6B4A", // Lake: tule sage
  "06105": "#2F5E4E", // Trinity: deep pine
  "06093": "#8F5A2C", // Siskiyou: volcanic rust
  "06049": "#7C5A48", // Modoc: high-desert taupe
  "06035": "#6E6232", // Lassen: sagebrush khaki
  "06063": "#3D6152", // Plumas: feather river green
  "06091": "#5E5A4A", // Sierra: granite
};
export const NEUTRAL_COLOR = "#4A4F56";

/** Each county's elections office, where residents find their exact sample ballot. Keyed by county GEOID. */
export const REGISTRARS: Record<string, { name: string; url: string }> = {
  "06001": { name: "Alameda County Registrar of Voters", url: "https://acvote.alamedacountyca.gov/" },
  "06013": { name: "Contra Costa County Elections", url: "https://www.contracostavote.gov/" },
  "06041": { name: "Marin County Elections Department", url: "https://www.marincounty.gov/departments/elections" },
  "06055": { name: "Napa County Election Division", url: "https://www.napacounty.gov/396" },
  "06075": { name: "San Francisco Department of Elections", url: "https://www.sf.gov/departments--department-elections" },
  "06081": { name: "San Mateo County Elections", url: "https://smcacre.gov/elections" },
  "06085": { name: "Santa Clara County Registrar of Voters", url: "https://vote.santaclaracounty.gov/" },
  "06095": { name: "Solano County Registrar of Voters", url: "https://www.solanocounty.com/elections" },
  "06097": { name: "Sonoma County Registrar of Voters", url: "https://sonomacounty.gov/administrative-support-and-fiscal-services/registrar-of-voters" },
  "06087": { name: "Santa Cruz County Elections Department", url: "https://votescount.santacruzcountyca.gov/" },
  "06069": { name: "San Benito County Elections Office", url: "https://sbcvote.us/" },
  "06053": { name: "Monterey County Elections", url: "https://www.countyofmonterey.gov/government/departments-a-h/elections" },
  "06077": { name: "San Joaquin County Registrar of Voters", url: "https://www.sjgov.org/department/rov" },
  "06067": { name: "Sacramento County Voter Registration and Elections", url: "https://elections.saccounty.gov/" },
  "06113": { name: "Yolo County Elections Office", url: "https://www.yoloelections.org/" },
  "06099": { name: "Stanislaus County Elections", url: "https://www.stanvote.gov/" },
  "06047": { name: "Merced County Elections", url: "https://www.countyofmerced.com/elections" },
  "06061": { name: "Placer County Elections", url: "https://www.placercountyelections.gov/" },
  "06017": { name: "El Dorado County Elections", url: "https://www.eldoradocounty.ca.gov/County-Government/Elections" },
  "06057": { name: "Nevada County Elections Office", url: "https://www.nevadacountyca.gov/3490/Current-Elections" },
  "06101": { name: "Sutter County Elections", url: "https://www.sutter.gov/government/county-departments/clerk-recorder/elections" },
  "06115": { name: "Yuba County Elections", url: "https://www.yuba.gov/departments/elections/index.php" },
  "06007": { name: "Butte County Clerk-Recorder/Registrar of Voters", url: "https://clerk-recorder.buttecounty.net/elections/electhome.html" },
  "06011": { name: "Colusa County Elections", url: "https://www.countyofcolusaca.gov/197/Elections" },
  "06021": { name: "Glenn County Elections", url: "https://www.countyofglenn.net/government/departments/elections" },
  "06103": { name: "Tehama County Elections", url: "https://tehama.gov/elections" },
  "06089": { name: "Shasta County Elections", url: "https://elections.shastacounty.gov/" },
  "06015": { name: "Del Norte County Elections Office", url: "https://www.co.del-norte.ca.us/departments/elections" },
  "06023": { name: "Humboldt County Elections Office", url: "https://humboldtgov.org/890/Elections-Voter-Registration" },
  "06045": { name: "Mendocino County Elections", url: "https://www.mendocinocounty.gov/government/assessor-county-clerk-recorder-elections/elections" },
  "06033": { name: "Lake County Registrar of Voters", url: "https://www.lakecountyca.gov/818/Registrar-of-Voters" },
  "06105": { name: "Trinity County Elections", url: "https://www.trinitycounty.org/214/Elections" },
  "06093": { name: "Siskiyou County Elections", url: "https://www.siskiyoucounty.gov/elections" },
  "06049": { name: "Modoc County Elections", url: "https://www.countyofmodoc.gov/554/Elections" },
  "06035": { name: "Lassen County Elections", url: "https://www.lassencounty.gov/194/Elections" },
  "06063": { name: "Plumas County Elections", url: "https://www.plumascounty.us/142/Elections-Division-Home" },
  "06091": { name: "Sierra County Elections", url: "https://sierracounty.ca.gov/214/Elections" },
};
