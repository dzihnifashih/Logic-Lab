import { describe, expect, it } from 'vitest';
import type { Graphics } from 'pixi.js';
import { buildPath } from './path';

/** Records the drawing calls so the parser can be tested without WebGL. */
function recorder() {
  const ops: { op: string; args: number[] }[] = [];
  const target = {
    moveTo: (...args: number[]) => (ops.push({ op: 'M', args }), target),
    lineTo: (...args: number[]) => (ops.push({ op: 'L', args }), target),
    bezierCurveTo: (...args: number[]) => (ops.push({ op: 'C', args }), target),
    quadraticCurveTo: (...args: number[]) => (ops.push({ op: 'Q', args }), target),
    closePath: () => (ops.push({ op: 'Z', args: [] }), target),
  };
  return { ops, g: target as unknown as Graphics };
}

describe('buildPath', () => {
  it('reads an absolute polyline', () => {
    const { ops, g } = recorder();
    buildPath(g, 'M0,0 L2,0 L2,1 Z');
    expect(ops).toEqual([
      { op: 'M', args: [0, 0] },
      { op: 'L', args: [2, 0] },
      { op: 'L', args: [2, 1] },
      { op: 'Z', args: [] },
    ]);
  });

  it('handles relative commands and implicit repetition', () => {
    const { ops, g } = recorder();
    buildPath(g, 'm1,1 l2,0 0,2');
    expect(ops[0]).toEqual({ op: 'M', args: [1, 1] });
    expect(ops[1]).toEqual({ op: 'L', args: [3, 1] });
    expect(ops[2]).toEqual({ op: 'L', args: [3, 3] });
  });

  it('converts quadratic curves', () => {
    const { ops, g } = recorder();
    buildPath(g, 'M0,0 Q1.5,0 3,1.5');
    expect(ops[1]).toEqual({ op: 'Q', args: [1.5, 0, 3, 1.5] });
  });

  it('converts arcs into cubic segments', () => {
    const { ops, g } = recorder();
    buildPath(g, 'M0,0 A1,1 0 0 1 2,0');
    const curves = ops.filter((o) => o.op === 'C');
    expect(curves.length).toBeGreaterThan(0);
    const last = curves[curves.length - 1];
    expect(last.args[4]).toBeCloseTo(2, 6);
    expect(last.args[5]).toBeCloseTo(0, 6);
  });

  it('reads the circle shorthand used by the drawing helpers', () => {
    const { ops, g } = recorder();
    buildPath(g, 'M0.5,0.5 a0.5,0.5 0 1,0 1,0 a0.5,0.5 0 1,0 -1,0 Z');
    expect(ops.filter((o) => o.op === 'C').length).toBeGreaterThanOrEqual(4);
    expect(ops[ops.length - 1].op).toBe('Z');
  });

  it('skips whitespace-heavy path data without losing commands', () => {
    const { ops, g } = recorder();
    buildPath(g, '\n  M 1 , 2\n  L 3 , 4\n');
    expect(ops).toEqual([
      { op: 'M', args: [1, 2] },
      { op: 'L', args: [3, 4] },
    ]);
  });
});
