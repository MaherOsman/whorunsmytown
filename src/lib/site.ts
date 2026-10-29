// Site-wide settings that are easy to change in one place.

/** Shows the "Preview" notice at the top of every page. Set to false at the official launch. */
export const PREVIEW = true;

/**
 * Where feedback goes. An email address on the site's own domain keeps a personal inbox private;
 * Cloudflare Email Routing (free) forwards it. A Google Form link works here too.
 */
export const FEEDBACK = "mailto:feedback@whorunsmytown.org";

/**
 * One wayfinding colour per Bay Area county, used for its tag, its page band and its map fill.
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
  "06085": "#4A4E9A", // Santa Clara
  "06095": "#6F6216", // Solano
  "06097": "#6E4B3A", // Sonoma
};
export const NEUTRAL_COLOR = "#4A4F56";
