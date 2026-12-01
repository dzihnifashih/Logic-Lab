import { describe, expect, it } from 'vitest';
import { intToBus, type Attrs, type Bus, type EvalContext } from '@logiclab/core';
import { ALL_PARTS, PART_REGISTRY, getPart, defaultAttrs } from './index';

function ctx(attrs: Attrs, state: Record<string, unknown> = {}): EvalContext {
  return { attrs, state };
}

describe('part registry', () => {
  it('registers every part once', () => {
    const kinds = ALL_PARTS.map((p) => p.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(PART_REGISTRY.size).toBe(ALL_PARTS.length);
    expect(kinds.length).toBeGreaterThan(20);
  });

  it('gives every part a drawable silhouette with default attributes', () => {
    for (const part of ALL_PARTS) {
      const shapes = part.shapes(part.defaults);
      expect(shapes.length, `${part.kind} should draw something`).toBeGreaterThan(0);
      for (const cmd of shapes) {
        expect(typeof cmd.d).toBe('string');
        expect(cmd.d.length).toBeGreaterThan(0);
        expect(cmd.d.startsWith('M')).toBe(true);
      }
      if (part.shapesIec) expect(part.shapesIec(part.defaults).length).toBeGreaterThan(0);
    }
  });

  it('lays out unique pins inside sane bounds for every part', () => {
    for (const part of ALL_PARTS) {
      const size = part.size(part.defaults);
      const pins = part.pins(part.defaults);
      expect(size.w).toBeGreaterThan(0);
      expect(size.h).toBeGreaterThan(0);
      const ids = pins.map((p) => p.id);
      expect(new Set(ids).size, `${part.kind} pin ids`).toBe(ids.length);
      expect(pins.length, `${part.kind} needs at least one pin`).toBeGreaterThan(0);
      for (const pin of pins) {
        expect(pin.width).toBeGreaterThan(0);
        expect(pin.lx).toBeGreaterThanOrEqual(-3);
        expect(pin.lx).toBeLessThanOrEqual(size.w + 3);
      }
    }
  });

  it('provides defaults for every attribute spec', () => {
    for (const part of ALL_PARTS) {
      for (const spec of part.attrSpecs ?? []) {
        expect(part.defaults[spec.key], `${part.kind}.${spec.key}`).toBeDefined();
      }
    }
  });

  it('returns fresh default attributes', () => {
    const a = defaultAttrs('and');
    a.inputs = 8;
    expect(defaultAttrs('and').inputs).toBe(2);
    expect(getPart('nope')).toBeUndefined();
  });
});

describe('gate evaluation', () => {
  it('ANDs inputs bitwise', () => {
    const and = getPart('and');
    if (!and) throw new Error('missing AND');
    const out = and.eval(
      { in0: intToBus(0b1100, 4), in1: intToBus(0b1010, 4) },
      ctx({ inputs: 2, width: 4 }),
    );
    expect(out.out).toEqual(intToBus(0b1000, 4));
  });

  it('inverts with NAND', () => {
    const nand = getPart('nand');
    if (!nand) throw new Error('missing NAND');
    const out = nand.eval({ in0: [1], in1: [1] }, ctx({ inputs: 2, width: 1 }));
    expect(out.out).toEqual([0]);
  });

  it('propagates unknown bits through four-state logic', () => {
    const and = getPart('and');
    if (!and) throw new Error('missing AND');
    const out = and.eval({ in0: ['X' as const], in1: [1] }, ctx({ inputs: 2, width: 1 }));
    expect(out.out).toEqual(['X']);
    const or = getPart('or');
    const orOut = or?.eval({ in0: ['X'], in1: [1] }, ctx({ inputs: 2, width: 1 }));
    expect(orOut?.out).toEqual([1]);
  });
});

describe('plexers', () => {
  it('selects the addressed multiplexer input', () => {
    const mux = getPart('mux');
    if (!mux) throw new Error('missing MUX');
    const out = mux.eval(
      { in0: [1], in1: [0], in2: [1], in3: [1], sel: intToBus(1, 2) },
      ctx({ selectBits: 2, width: 1 }),
    );
    expect(out.out).toEqual([0]);
  });

  it('splits a bus into bit groups', () => {
    const splitter = getPart('splitter');
    if (!splitter) throw new Error('missing splitter');
    const out = splitter.eval(
      { in0: intToBus(0b1011_0110, 8) },
      ctx({ inBits: 8, groups: '4,4' }),
    );
    expect(out.out0).toEqual(intToBus(0b0110, 4));
    expect(out.out1).toEqual(intToBus(0b1011, 4));
  });

  it('decodes a one-hot output when enabled', () => {
    const decoder = getPart('decoder');
    if (!decoder) throw new Error('missing decoder');
    const out = decoder.eval({ in0: intToBus(1, 2), en: [1] }, ctx({ selectBits: 2 }));
    expect(out.out0).toEqual([0]);
    expect(out.out1).toEqual([1]);
    expect(out.out2).toEqual([0]);
    expect(out.out3).toEqual([0]);
    const off = decoder.eval({ in0: intToBus(1, 2), en: [0] }, ctx({ selectBits: 2 }));
    expect(Object.values(off).every((bus: Bus) => bus[0] === 0)).toBe(true);
  });
});

describe('arithmetic', () => {
  it('adds with carry out', () => {
    const adder = getPart('adder');
    if (!adder) throw new Error('missing adder');
    const lo = adder.eval(
      { a: intToBus(7, 4), b: intToBus(1, 4), cin: [0] },
      ctx({ width: 4 }),
    );
    expect(lo.sum).toEqual(intToBus(8, 4));
    expect(lo.cout).toEqual([0]);

    const hi = adder.eval(
      { a: intToBus(15, 4), b: intToBus(1, 4), cin: [0] },
      ctx({ width: 4 }),
    );
    expect(hi.sum).toEqual(intToBus(0, 4));
    expect(hi.cout).toEqual([1]);
  });

  it('compares buses', () => {
    const cmp = getPart('comparator');
    if (!cmp) throw new Error('missing comparator');
    const out = cmp.eval(
      { a: intToBus(3, 4), b: intToBus(5, 4) },
      ctx({ width: 4, signed: false }),
    );
    expect(out.lt).toEqual([1]);
    expect(out.eq).toEqual([0]);
    expect(out.gt).toEqual([0]);
  });

  it('shifts right arithmetically', () => {
    const shifter = getPart('shifter');
    if (!shifter) throw new Error('missing shifter');
    const out = shifter.eval(
      { in0: intToBus(0b1000, 4), sh: intToBus(2, 5) },
      ctx({ width: 4, dir: 'right', arithmetic: true }),
    );
    expect(out.out).toEqual(intToBus(0b1110, 4));
  });
});

describe('sequential parts', () => {
  it('captures D on the rising clock edge', () => {
    const dff = getPart('dff');
    if (!dff) throw new Error('missing DFF');
    const state = dff.initState?.({ width: 1 }) ?? {};
    expect(state.q).toEqual([0]);

    let out = dff.eval({ d: [1], clk: [0] }, ctx({ width: 1 }, state));
    expect(out.q).toEqual([0]);

    out = dff.eval({ d: [1], clk: [1] }, ctx({ width: 1 }, state));
    expect(out.q).toEqual([1]);

    out = dff.eval({ d: [0], clk: [1] }, ctx({ width: 1 }, state));
    expect(out.q).toEqual([1]);

    dff.eval({ d: [0], clk: [0] }, ctx({ width: 1 }, state));
    out = dff.eval({ d: [0], clk: [1] }, ctx({ width: 1 }, state));
    expect(out.q).toEqual([0]);
  });

  it('counts on rising edges and resets', () => {
    const counter = getPart('counter');
    if (!counter) throw new Error('missing counter');
    const state = counter.initState?.({ width: 3 }) ?? {};
    const attrs = { width: 3 };
    let out = counter.eval({ en: [1], rst: [0], clk: [0] }, ctx(attrs, state));
    expect(out.q).toEqual(intToBus(0, 3));
    out = counter.eval({ en: [1], rst: [0], clk: [1] }, ctx(attrs, state));
    expect(out.q).toEqual(intToBus(1, 3));
    counter.eval({ en: [1], rst: [0], clk: [0] }, ctx(attrs, state));
    out = counter.eval({ en: [1], rst: [0], clk: [1] }, ctx(attrs, state));
    expect(out.q).toEqual(intToBus(2, 3));
    counter.eval({ en: [1], rst: [1], clk: [0] }, ctx(attrs, state));
    out = counter.eval({ en: [1], rst: [1], clk: [1] }, ctx(attrs, state));
    expect(out.q).toEqual(intToBus(0, 3));
  });
});

describe('memory', () => {
  it('writes and reads a RAM cell', () => {
    const ram = getPart('ram');
    if (!ram) throw new Error('missing RAM');
    const attrs = { addrBits: 2, dataBits: 4 };
    const state = ram.initState?.(attrs) ?? {};
    ram.eval(
      { addr: intToBus(2, 2), din: intToBus(9, 4), we: [1] },
      ctx(attrs, state),
    );
    const out = ram.eval(
      { addr: intToBus(2, 2), din: intToBus(0, 4), we: [0] },
      ctx(attrs, state),
    );
    expect(out.dout).toEqual(intToBus(9, 4));
  });
});
