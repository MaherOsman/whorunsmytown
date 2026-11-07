// Answers "where am I?" for the home page lookup: which city (or unincorporated area), which county
// and which supervisor district a point falls in. Everything is worked out at build time from the
// Census and county boundary files already in data/, so the browser never sends anyone's location
// anywhere. A ZIP code is placed at its center point, which is close but not exact near borders.
import zipcodes from "zipcodes";
import {
  places, districts, getBody, coveredCounties, rings, type Place, type Id,
} from "./data";
import { simplify, type Pt } from "./geo";
import crosswalk from "./ca-zip-counties.json";

/** Even-odd test across every ring, so holes and islands both work. */
export function inside(lon: number, lat: number, rs: number[][][]): boolean {
  let hit = false;
  for (const r of rs) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}
const boxOf = (rs: number[][][]) => {
  const pts = rs.flat();
  return {
    minX: Math.min(...pts.map((p) => p[0])), maxX: Math.max(...pts.map((p) => p[0])),
    minY: Math.min(...pts.map((p) => p[1])), maxY: Math.max(...pts.map((p) => p[1])),
  };
};

interface Area { id: Id; rings: number[][][]; box: ReturnType<typeof boxOf> }
const area = (id: Id, file?: string): Area | undefined => {
  const rs = rings(file);
  return rs.length ? { id, rings: rs, box: boxOf(rs) } : undefined;
};
const counties = coveredCounties();
const countyAreas = counties.map((c) => area(c.id, c.boundary_file)).filter((a): a is Area => !!a);
const cityAreas = places
  .filter((p) => p.type === "city" || p.type === "town")
  .map((p) => area(p.id, p.boundary_file))
  .filter((a): a is Area => !!a);
const districtAreas = districts.map((d) => area(d.id, d.boundary_file)).filter((a): a is Area => !!a);
const districtCounty = new Map(districts.map((d) => [d.id, getBody(d.body_id)?.place_id]));

const find = (list: Area[], lon: number, lat: number) =>
  list.find((a) => lon >= a.box.minX && lon <= a.box.maxX && lat >= a.box.minY && lat <= a.box.maxY && inside(lon, lat, a.rings));

export interface Located { county: Id; place: Id; district: Id | null }
/** The county, city (or the county itself for unincorporated land) and supervisor district at a point. */
export function locate(lon: number, lat: number): Located | undefined {
  const county = find(countyAreas, lon, lat);
  if (!county) return undefined;
  const city = find(cityAreas, lon, lat);
  const district = find(districtAreas.filter((d) => districtCounty.get(d.id) === county.id), lon, lat);
  return { county: county.id, place: city?.id ?? county.id, district: district?.id ?? null };
}

/** Every Bay Area ZIP code we can place, keyed by ZIP. The post office's town name comes along so the
 *  page can say "ZIP 95030 (Los Gatos)" even when the center point is in unincorporated county land.
 *  `o` lists the areas a ZIP may cover (the center point's area first), found by testing points in
 *  rings up to about 3 km out plus the post office's own town, so the page can offer a clear choice. */
export interface ZipHit { p: Id; d: Id | null; n: string; o?: Id[]; x?: string[] }
export function zipTable(): Record<string, ZipHit> {
  const out: Record<string, ZipHit> = {};
  const codes = (zipcodes as unknown as { codes: Record<string, { zip: string; latitude: number; longitude: number; city: string; state: string }> }).codes;
  const byName = new Map(places.filter((p) => p.type === "city" || p.type === "town").map((p) => [p.name.toLowerCase().replace(/^saint /, "st. "), p]));
  const fipsOf = (countyId: Id) => places.find((p) => p.id === countyId)?.geoid?.slice(2);
  const countyByFips = new Map(counties.map((c) => [c.geoid?.slice(2), c]));
  for (const z of Object.values(codes)) {
    if (z.state !== "CA" || !/^9[3-6]\d{3}$/.test(z.zip)) continue;
    const reach = crosswalk.zips[z.zip] ?? [];
    // The ZIP database still names Tracy as the post office for 95391, which is Mountain House (a city since 2024).
    const po = z.zip === "95391" ? places.find((p) => p.id === "ca-mountain-house") : byName.get(z.city.toLowerCase().replace(/^saint /, "st. "));
    let at = locate(z.longitude, z.latitude);
    // The crosswalk says which counties a ZIP really reaches. When the center point lands in a
    // county the ZIP does not reach (94589 Vallejo's center sits just over the Napa line), or
    // outside every county we cover while part of the ZIP is inside one (95377 Tracy reaches
    // Alameda County), start from the post office's town or the covered county instead.
    if (reach.length && (!at || !reach.includes(fipsOf(at.county) ?? ""))) {
      const poCounty = po ? fipsOf(po.parent_id ?? "") : undefined;
      const county = po && poCounty && reach.includes(poCounty) ? countyByFips.get(poCounty) : reach.map((f) => countyByFips.get(f)).find(Boolean);
      if (county) {
        const place = po && po.parent_id === county.id ? po.id : county.id;
        const elsewhere = reach.filter((f) => !countyByFips.has(f)).map((f) => crosswalk.counties[f] + " County");
        const others = reach.map((f) => countyByFips.get(f)).filter((c): c is Place => !!c && c.id !== county.id).map((c) => c.id);
        const o = [...new Set([place, county.id, ...others])];
        out[z.zip] = { p: place, d: null, n: z.city, ...(o.length > 1 ? { o } : {}), ...(elsewhere.length ? { x: elsewhere } : {}) };
        continue;
      }
    }
    if (!at) continue;
    // A city we list without a boundary file (Greenfield, and Mountain House, which incorporated in 2024)
    // would otherwise read as unincorporated county land, so trust the post office's town there.
    if (po && !po.boundary_file && po.parent_id === at.county && at.place === at.county) at = { ...at, place: po.id };
    const hits = new Map<Id, number>([[at.place, 1000]]);
    const kmLat = 1 / 111, kmLon = 1 / (111 * Math.cos((z.latitude * Math.PI) / 180));
    for (const r of [0.8, 1.6, 2.6]) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * 2 * Math.PI;
        const here = locate(z.longitude + Math.cos(a) * r * kmLon, z.latitude + Math.sin(a) * r * kmLat);
        if (here && here.county === at.county) hits.set(here.place, (hits.get(here.place) ?? 0) + 1);
      }
    }
    if (po && po.parent_id === at.county && !hits.has(po.id)) hits.set(po.id, 1);
    // Drop areas touched by only one or two far points unless they are the post office's town.
    const o = [...hits].filter(([id, n]) => n >= 3 || id === po?.id).sort((a, b) => b[1] - a[1]).map(([id]) => id);
    out[z.zip] = { p: at.place, d: at.district, n: z.zip === "95391" ? "Mountain House" : z.city, ...(o.length > 1 ? { o } : {}) };
  }
  return out;
}

/** Supervisor districts that cover some part of a city, found by testing a grid of points inside it.
 *  Most cities sit in one district; big ones like San José or Oakland span several. */
export function districtsInCity(city: Place): Id[] {
  const a = cityAreas.find((x) => x.id === city.id);
  const county = places.find((p) => p.id === city.parent_id);
  if (!a || !county) return [];
  const mine = districtAreas.filter((d) => districtCounty.get(d.id) === county.id);
  const found = new Map<Id, number>();
  const N = 40;
  let total = 0;
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= N; j++) {
      const lon = a.box.minX + ((a.box.maxX - a.box.minX) * i) / N;
      const lat = a.box.minY + ((a.box.maxY - a.box.minY) * j) / N;
      if (!inside(lon, lat, a.rings)) continue;
      total++;
      const d = find(mine, lon, lat);
      if (d) found.set(d.id, (found.get(d.id) ?? 0) + 1);
    }
  }
  // Ignore slivers under 2% of the city, which come from boundary lines drawn at different detail.
  return [...found].filter(([, n]) => n / Math.max(total, 1) >= 0.02).sort((x, y) => y[1] - x[1]).map(([id]) => id);
}

/** Simplified outlines for the "use my location" button, so the browser can do the same lookup
 *  locally without sending the location anywhere. Coordinates are rounded to about 10 meters. */
export function lookupShapes() {
  const pack = (rs: number[][][]) =>
    rs
      .map((r) => simplify(r as Pt[], 0.00025).map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]))
      .filter((r) => r.length > 3);
  return {
    counties: countyAreas.map((a) => ({ id: a.id, r: pack(a.rings) })),
    cities: cityAreas.map((a) => ({ id: a.id, r: pack(a.rings) })),
    districts: districtAreas.map((a) => ({ id: a.id, c: districtCounty.get(a.id), r: pack(a.rings) })),
  };
}
