import type { Point } from '@logiclab/core';

const EPS = 1e-6;

function eq(a: number, b: number): boolean {
  return Math.abs(a - b) < EPS;
}

/** Remove duplicate and fully collinear intermediate points. */
export function simplify(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && eq(last.x, p.x) && eq(last.y, p.y)) continue;
    out.push(p);
    if (out.length >= 3) {
      const a = out[out.length - 3];
      const b = out[out.length - 2];
      const c = out[out.length - 1];
      const collinear =
        (eq(a.x, b.x) && eq(b.x, c.x)) || (eq(a.y, b.y) && eq(b.y, c.y));
      if (collinear) out.splice(out.length - 2, 1);
    }
  }
  return out;
}

/**
 * Orthogonal route between two points.
 *
 * Uses a straight run when the points already line up, otherwise a Z-shaped
 * three-segment path. The mid-line is snapped to a whole grid unit so wires
 * from adjacent pins line up with each other.
 */
export function routeOrtho(a: Point, b: Point): Point[] {
  if (eq(a.x, b.x) || eq(a.y, b.y)) return [{ ...a }, { ...b }];

  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);

  if (dx >= dy) {
    const mx = Math.round((a.x + b.x) / 2);
    return simplify([
      { ...a },
      { x: mx, y: a.y },
      { x: mx, y: b.y },
      { ...b },
    ]);
  }
  const my = Math.round((a.y + b.y) / 2);
  return simplify([
    { ...a },
    { x: a.x, y: my },
    { x: b.x, y: my },
    { ...b },
  ]);
}

/** A single 90-degree elbow, used when dragging a wire by hand. */
export function routeL(a: Point, b: Point, horizontalFirst = true): Point[] {
  if (horizontalFirst) return simplify([{ ...a }, { x: b.x, y: a.y }, { ...b }]);
  return simplify([{ ...a }, { x: a.x, y: b.y }, { ...b }]);
}

/** SVG path for a polyline. */
export function polylinePath(pts: Point[], unit = 1): string {
  if (pts.length === 0) return '';
  const p = pts.map((q) => `${round(q.x * unit)},${round(q.y * unit)}`);
  return `M${p.join(' L')}`;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * SVG path with rounded corners. Used for the "smooth" wire style: same
 * topology as an orthogonal route, but every corner is a quadratic curve.
 */
export function roundedPath(pts: Point[], unit = 1, radius = 0.55): string {
  const p = simplify(pts);
  if (p.length === 0) return '';
  if (p.length === 1) return `M${round(p[0].x * unit)},${round(p[0].y * unit)}`;
  if (p.length === 2) return polylinePath(p, unit);

  const parts: string[] = [`M${round(p[0].x * unit)},${round(p[0].y * unit)}`];
  for (let i = 1; i < p.length - 1; i++) {
    const prev = p[i - 1];
    const cur = p[i];
    const next = p[i + 1];
    const d1 = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const d2 = Math.hypot(next.x - cur.x, next.y - cur.y);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    if (r < 0.02) {
      parts.push(`L${round(cur.x * unit)},${round(cur.y * unit)}`);
      continue;
    }
    const a = {
      x: cur.x - ((cur.x - prev.x) / d1) * r,
      y: cur.y - ((cur.y - prev.y) / d1) * r,
    };
    const b = {
      x: cur.x + ((next.x - cur.x) / d2) * r,
      y: cur.y + ((next.y - cur.y) / d2) * r,
    };
    parts.push(`L${round(a.x * unit)},${round(a.y * unit)}`);
    parts.push(
      `Q${round(cur.x * unit)},${round(cur.y * unit)} ${round(b.x * unit)},${round(b.y * unit)}`,
    );
  }
  const last = p[p.length - 1];
  parts.push(`L${round(last.x * unit)},${round(last.y * unit)}`);
  return parts.join(' ');
}

/** Insert a vertex at the midpoint of the longest segment, for wire dragging. */
export function insertMidpoint(pts: Point[], at: Point): Point[] {
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const len2 = abx * abx + aby * aby;
    const t = len2 === 0 ? 0 : ((at.x - a.x) * abx + (at.y - a.y) * aby) / len2;
    const clamped = Math.max(0, Math.min(1, t));
    const d = Math.hypot(at.x - (a.x + abx * clamped), at.y - (a.y + aby * clamped));
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return pts.slice();
  const a = pts[bestIdx];
  const b = pts[bestIdx + 1];
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const out = pts.slice();
  out.splice(bestIdx + 1, 0, mid);
  return out;
}
