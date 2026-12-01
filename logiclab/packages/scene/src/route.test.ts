import { describe, expect, it } from 'vitest';
import { insertMidpoint, polylinePath, roundedPath, routeOrtho, simplify } from './route';

describe('route', () => {
  it('drops duplicate and collinear points', () => {
    expect(
      simplify([
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
        { x: 2, y: 1 },
      ]),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
    ]);
  });

  it('routes orthogonal segments between diagonal points', () => {
    const pts = routeOrtho({ x: 0, y: 0 }, { x: 6, y: 2 });
    expect(pts.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      expect(a.x === b.x || a.y === b.y).toBe(true);
    }
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[pts.length - 1]).toEqual({ x: 6, y: 2 });
  });

  it('uses a straight run when points are aligned', () => {
    expect(routeOrtho({ x: 0, y: 2 }, { x: 5, y: 2 })).toEqual([
      { x: 0, y: 2 },
      { x: 5, y: 2 },
    ]);
  });

  it('builds an SVG polyline path', () => {
    expect(polylinePath([{ x: 0, y: 0 }, { x: 1.5, y: 2 }])).toBe('M0,0 L1.5,2');
  });

  it('builds a rounded path with quadratic corners', () => {
    const d = roundedPath([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
    ]);
    expect(d).toContain('Q');
    expect(d.startsWith('M0,0')).toBe(true);
  });

  it('inserts a vertex at the midpoint of the nearest segment', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
    ];
    expect(insertMidpoint(pts, { x: 2, y: 0.2 })).toEqual([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 4, y: 0 },
    ]);
  });
});
