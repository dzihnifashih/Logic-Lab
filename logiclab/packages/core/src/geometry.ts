import type { ComponentInstance, PinGeometry, Point } from './types';

export interface Size {
  w: number;
  h: number;
}

/**
 * Transform a point from a part's local space into world space.
 *
 * Local space has the body spanning [0, w] x [0, h] in grid units. Mirroring is
 * applied first, then rotation, both about the body centre.
 */
export function localToWorld(comp: ComponentInstance, size: Size, lx: number, ly: number): Point {
  const cx = size.w / 2;
  const cy = size.h / 2;
  let dx = lx - cx;
  const dy = ly - cy;
  if (comp.mirror) dx = -dx;
  const rad = (comp.rot * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad) * 1e12) / 1e12;
  const sin = Math.round(Math.sin(rad) * 1e12) / 1e12;
  return {
    x: comp.x + cx + dx * cos - dy * sin,
    y: comp.y + cy + dx * sin + dy * cos,
  };
}

/** World-space axis-aligned bounds of a component body. */
export function componentBounds(
  comp: ComponentInstance,
  size: Size,
): { x: number; y: number; w: number; h: number } {
  const corners = [
    localToWorld(comp, size, 0, 0),
    localToWorld(comp, size, size.w, 0),
    localToWorld(comp, size, 0, size.h),
    localToWorld(comp, size, size.w, size.h),
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of corners) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x > maxX) maxX = c.x;
    if (c.y > maxY) maxY = c.y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function pointInRect(
  p: Point,
  r: { x: number; y: number; w: number; h: number },
  pad = 0,
): boolean {
  return p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
}

/** Quantised key for a world point, used for connectivity. */
export function pointKey(p: Point, precision = 1000): string {
  return `${Math.round(p.x * precision)},${Math.round(p.y * precision)}`;
}

/** True when p lies on the segment a-b, within a small tolerance. */
export function onSegment(p: Point, a: Point, b: Point, eps = 1e-6): boolean {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const cross = abx * (p.y - a.y) - aby * (p.x - a.x);
  const len = Math.hypot(abx, aby);
  if (len < eps) return Math.hypot(p.x - a.x, p.y - a.y) < eps;
  if (Math.abs(cross) / len > eps) return false;
  const dot = (p.x - a.x) * abx + (p.y - a.y) * aby;
  const len2 = abx * abx + aby * aby;
  return dot >= -eps && dot <= len2 + eps;
}

/** Distance from a point to a polyline, for hit testing. */
export function distanceToPolyline(p: Point, pts: Point[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const len2 = abx * abx + aby * aby;
    let t = len2 === 0 ? 0 : ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2;
    t = Math.max(0, Math.min(1, t));
    const dx = p.x - (a.x + abx * t);
    const dy = p.y - (a.y + aby * t);
    const d = Math.hypot(dx, dy);
    if (d < best) best = d;
  }
  return best;
}

/** Total arc length of a polyline. */
export function polylineLength(pts: Point[]): number {
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return total;
}

/** Point at a normalised position along a polyline. */
export function pointAtLength(pts: Point[], t: number): Point {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return { ...pts[0] };
  const total = polylineLength(pts);
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (target <= seg || i === pts.length - 2) {
      const k = seg === 0 ? 0 : target / seg;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
    target -= seg;
  }
  return { ...pts[pts.length - 1] };
}
