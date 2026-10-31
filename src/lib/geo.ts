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

// ---------- Helpers for the interactive map ----------

export type Pt = [number, number];
export interface Box { x: number; y: number; w: number; h: number }

/** Ramer–Douglas–Peucker: drop points closer than `tol` to the line between neighbors. */
export function simplify(points: Pt[], tol: number): Pt[] {
  if (points.length < 4 || tol <= 0) return points;
  // A closed ring starts and ends on the same point, which gives the line test nothing to measure against.
  // Split it at the point farthest from the start and simplify each half.
  const [fx, fy] = points[0], [lx, ly] = points[points.length - 1];
  if (fx === lx && fy === ly) {
    let m = 1, best = -1;
    for (let i = 1; i < points.length - 1; i++) {
      const d = Math.hypot(points[i][0] - fx, points[i][1] - fy);
      if (d > best) { best = d; m = i; }
    }
    const a = simplifyOpen(points.slice(0, m + 1), tol);
    const b = simplifyOpen(points.slice(m), tol);
    return [...a, ...b.slice(1)];
  }
  return simplifyOpen(points, tol);
}

function simplifyOpen(points: Pt[], tol: number): Pt[] {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = points[a], [bx, by] = points[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-9;
    let far = -1, best = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * points[i][0] - dx * points[i][1] + bx * ay - by * ax) / len;
      if (d > best) { best = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

export function boxOf(points: Pt[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Grow a box by a margin, then widen or heighten it to a fixed aspect ratio (width / height). */
export function frame(b: Box, aspect: number, margin = 0.08): Box {
  let w = b.w * (1 + 2 * margin), h = b.h * (1 + 2 * margin);
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h };
}

/** A point that is inside a ring and as far from its edges as a quick search can find; good for labels. */
export function labelPoint(ring: Pt[]): Pt {
  const b = boxOf(ring);
  const inside = (x: number, y: number) => {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const edgeDist = (x: number, y: number) => {
    let m = Infinity;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j], [bx, by] = ring[i];
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      m = Math.min(m, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return m;
  };
  let best: Pt = [b.x + b.w / 2, b.y + b.h / 2], score = -1;
  const N = 24;
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
    const x = b.x + (b.w * i) / N, y = b.y + (b.h * j) / N;
    if (!inside(x, y)) continue;
    const d = edgeDist(x, y);
    if (d > score) { score = d; best = [x, y]; }
  }
  return best;
}

export const toPath = (rings: Pt[][]) =>
  rings.map((r) => "M" + r.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L") + "Z").join("");

/** Drops small islands far from the main shape, like the Farallon Islands off San Francisco, so small
 *  locator maps are drawn at a useful size. The main shape is the most detailed ring, or `ref` when
 *  given; rings near it stay. */
export interface Box { x0: number; x1: number; y0: number; y1: number }
export const ringsBox = (rs: number[][][]): Box => {
  const pts = rs.flat();
  return {
    x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])),
    y0: Math.min(...pts.map((p) => p[1])), y1: Math.max(...pts.map((p) => p[1])),
  };
};
export function mainland(rs: number[][][], ref?: Box): number[][][] {
  if (rs.length < 2 && !ref) return rs;
  const main = ref ?? ringsBox([rs.reduce((a, b) => (b.length > a.length ? b : a))]);
  const padX = (main.x1 - main.x0) * 0.25, padY = (main.y1 - main.y0) * 0.25;
  return rs.filter((r) => {
    const b = ringsBox([r]);
    return b.x1 >= main.x0 - padX && b.x0 <= main.x1 + padX && b.y1 >= main.y0 - padY && b.y0 <= main.y1 + padY;
  });
}
