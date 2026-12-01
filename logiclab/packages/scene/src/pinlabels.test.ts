import { describe, it, expect } from 'vitest';
import { buildNetlist } from '@logiclab/core';
import { buildScene, lightTheme } from './index';
import { PART_REGISTRY, defaultAttrs } from '@logiclab/parts';

function sceneFor(rot: 0 | 90 | 180 | 270, mirror = false) {
  const circuit = {
    id: 'c',
    name: 'c',
    components: [
      {
        id: 'a',
        kind: 'counter',
        x: 4,
        y: 4,
        rot,
        mirror,
        attrs: defaultAttrs('counter'),
      },
    ],
    wires: [],
  };
  const netlist = buildNetlist(circuit as never, PART_REGISTRY);
  return buildScene(circuit as never, netlist, { theme: lightTheme, symbolSet: 'ansi' }).components[0];
}

describe('pin label placement', () => {
  it('runs the label into the body from a vertical edge', () => {
    const c = sceneFor(0);
    const en = c.pinLabels.find((p) => p.text === 'EN')!;
    const q = c.pinLabels.find((p) => p.text === 'Q')!;
    expect(en.align).toBe('start');
    expect(q.align).toBe('end');
    // Left labels start just inside the left edge; right labels end just inside
    // the right edge.
    expect(en.x).toBeCloseTo(c.bounds.x + 0.34, 5);
    expect(q.x).toBeCloseTo(c.bounds.x + c.bounds.w - 0.34, 5);
  });

  it('flips alignment when the part is rotated 180 degrees', () => {
    const upright = sceneFor(0);
    const flipped = sceneFor(180);
    expect(flipped.pinLabels.find((p) => p.text === 'EN')!.align).toBe('end');
    expect(flipped.pinLabels.find((p) => p.text === 'Q')!.align).toBe('start');
    // Both stay inside the body.
    for (const p of flipped.pinLabels) {
      expect(p.x).toBeGreaterThan(flipped.bounds.x);
      expect(p.x).toBeLessThan(flipped.bounds.x + flipped.bounds.w);
    }
    expect(upright.bounds.w).toBe(flipped.bounds.w);
  });

  it('keeps every label inside the body at every rotation and mirror', () => {
    for (const rot of [0, 90, 180, 270] as const) {
      for (const mirror of [false, true]) {
        const c = sceneFor(rot, mirror);
        for (const p of c.pinLabels) {
          expect(p.x).toBeGreaterThanOrEqual(c.bounds.x - 0.001);
          expect(p.x).toBeLessThanOrEqual(c.bounds.x + c.bounds.w + 0.001);
          expect(p.y).toBeGreaterThanOrEqual(c.bounds.y - 0.001);
          expect(p.y).toBeLessThanOrEqual(c.bounds.y + c.bounds.h + 0.001);
        }
      }
    }
  });

  it('never stacks two labels on the same spot', () => {
    // Rotating a part moves its pins to a different edge; the labels must move
    // with them rather than all collapsing onto one clamped corner.
    for (const rot of [0, 90, 180, 270] as const) {
      for (const mirror of [false, true]) {
        const c = sceneFor(rot, mirror);
        for (let i = 0; i < c.pinLabels.length; i++) {
          for (let j = i + 1; j < c.pinLabels.length; j++) {
            const a = c.pinLabels[i];
            const b = c.pinLabels[j];
            const apart = Math.hypot(a.x - b.x, a.y - b.y);
            expect(apart, `${a.text}/${b.text} at ${rot}deg mirror=${mirror}`).toBeGreaterThan(0.2);
          }
        }
      }
    }
  });
});
