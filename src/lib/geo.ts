// Turns longitude/latitude outlines into SVG path strings for a given frame width.
// Longitude is shrunk by cos(latitude) so shapes keep their real proportions.

export interface Projected {
  width: number;
  height: number;
  /** One SVG path per input shape, in the same order. */
  paths: string[];
  /** Map a [lon, lat] point into the same frame. */
  point: (lon: number, lat: number) => [number, number];
}

export function project(shapes: number[][][][], width: number, pad = 0): Projected {
  const all = shapes.flat(2);
  const lons = all.map((c) => c[0]);
  const lats = all.map((c) => c[1]);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const scale = (width - 2 * pad) / Math.max((maxLon - minLon) * k, 1e-9);
  const height = Math.round((maxLat - minLat) * scale + 2 * pad);
  const point = (lon: number, lat: number): [number, number] => [pad + (lon - minLon) * k * scale, pad + (maxLat - lat) * scale];
  const paths = shapes.map((rings) =>
    rings
      .map((r) => "M" + r.map(([lon, lat]) => point(lon, lat).map((v) => v.toFixed(1)).join(" ")).join("L") + "Z")
      .join(""),
  );
  return { width, height, paths, point };
}
