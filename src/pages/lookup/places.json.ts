// Every city and county the lookup can show, for matching typed names to results.
import { places, countyOf, colorOf, placeTypeLabel } from "../../lib/data";

export function GET() {
  const list = places
    .filter((p) => p.type !== "state" && p.governing_body_id)
    .map((p) => {
      const county = countyOf(p);
      return {
        id: p.id,
        n: p.name,
        c: colorOf(p),
        d: p.type === "county" ? (p.name === "San Francisco" ? "City and county" : "County") : `${placeTypeLabel[p.type]} in ${county?.name ?? ""}`,
        k: county?.id ?? p.id,
      };
    });
  return new Response(JSON.stringify(list), { headers: { "content-type": "application/json" } });
}
