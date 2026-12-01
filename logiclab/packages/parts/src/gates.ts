import {
  andBit,
  notBit,
  orBit,
  xorBit,
  zeroBus,
  type Attrs,
  type Bit,
  type Bus,
  type PinGeometry,
} from '@logiclab/core';
import { andBody, circle, line, orBody, rect, triBody, xorArc } from './drawing';
import { clampInt, num, type DrawCmd, type PartDef } from './types';

const BODY_W = 3;
const PIN_X = 4;
const IN_X = -1;

/** Vertical position of input i of n, for a body of height h. */
export function inputY(i: number, n: number, h: number): number {
  return h / 2 + (i - (n - 1) / 2);
}

function gateHeight(n: number): number {
  return Math.max(2, n);
}

function stubCmds(n: number, h: number, bubble: boolean): DrawCmd[] {
  const cmds: DrawCmd[] = [];
  for (let i = 0; i < n; i++) {
    const y = inputY(i, n, h);
    cmds.push({ d: line(IN_X, y, 0, y), fill: 'none' });
  }
  const cy = h / 2;
  if (bubble) {
    cmds.push({ d: circle(3.3, cy, 0.3), fill: 'solid' });
    cmds.push({ d: line(3.6, cy, PIN_X, cy), fill: 'none' });
  } else {
    cmds.push({ d: line(BODY_W, cy, PIN_X, cy), fill: 'none' });
  }
  return cmds;
}

/** Bitwise fold over n input buses. */
function foldBuses(
  inputs: Record<string, Bus>,
  n: number,
  width: number,
  seed: 0 | 1,
  op: (a: Bit, b: Bit) => Bit,
): Bus {
  let acc: Bus = new Array(width).fill(seed);
  for (let i = 0; i < n; i++) {
    const bus = inputs[`in${i}`] ?? new Array(width).fill('X');
    const next: Bus = new Array(width);
    for (let b = 0; b < width; b++) next[b] = op(acc[b], bus[b] ?? 'X');
    acc = next;
  }
  return acc;
}

interface GateSpec {
  kind: string;
  label: string;
  glyph: string;
  glyphIec: string;
  body: (h: number) => string;
  extra?: (h: number) => string;
  bubble?: boolean;
  invert?: boolean;
  seed: 0 | 1;
  op: (a: Bit, b: Bit) => Bit;
  description: string;
}

function makeGate(spec: GateSpec): PartDef {
  const width = (attrs: Attrs) =>
    clampInt(num(attrs, 'width', 1), 1, 32);

  return {
    kind: spec.kind,
    label: spec.label,
    category: 'gates',
    description: spec.description,
    defaults: { inputs: 2, width: 1 },
    attrSpecs: [
      { key: 'inputs', label: 'Inputs', type: 'int', min: 2, max: 8 },
      { key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 },
    ],
    glyph: spec.glyph,
    glyphIec: spec.glyphIec,
    glyphSize: 1,
    size(attrs) {
      const n = clampInt(num(attrs, 'inputs', 2), 2, 8);
      return { w: BODY_W, h: gateHeight(n) };
    },
    pins(attrs) {
      const n = clampInt(num(attrs, 'inputs', 2), 2, 8);
      const w = width(attrs);
      const h = gateHeight(n);
      const pins: PinGeometry[] = [];
      for (let i = 0; i < n; i++) {
        pins.push({ id: `in${i}`, dir: 'in', lx: IN_X, ly: inputY(i, n, h), width: w });
      }
      pins.push({ id: 'out', dir: 'out', lx: PIN_X, ly: h / 2, width: w });
      return pins;
    },
    eval(inputs, ctx) {
      const n = clampInt(num(ctx.attrs, 'inputs', 2), 2, 8);
      const w = width(ctx.attrs);
      const folded = foldBuses(inputs, n, w, spec.seed, spec.op);
      if (!spec.invert) return { out: folded };
      const out: Bus = new Array(w);
      for (let i = 0; i < w; i++) out[i] = notBit(folded[i]);
      return { out };
    },
    shapes(attrs) {
      const n = clampInt(num(attrs, 'inputs', 2), 2, 8);
      const h = gateHeight(n);
      const cmds: DrawCmd[] = [{ d: spec.body(h), fill: 'body' }];
      if (spec.extra) cmds.push({ d: spec.extra(h), fill: 'none' });
      cmds.push(...stubCmds(n, h, Boolean(spec.bubble)));
      return cmds;
    },
    shapesIec(attrs) {
      const n = clampInt(num(attrs, 'inputs', 2), 2, 8);
      const h = gateHeight(n);
      return [{ d: rect(0, 0, BODY_W, h), fill: 'body' }, ...stubCmds(n, h, Boolean(spec.bubble))];
    },
  };
}

export const AND: PartDef = makeGate({
  kind: 'and',
  label: 'AND',
  glyph: '',
  glyphIec: '&',
  body: andBody,
  seed: 1,
  op: andBit,
  description: 'Logical AND of all inputs, bitwise, with four-state propagation.',
});

export const OR: PartDef = makeGate({
  kind: 'or',
  label: 'OR',
  glyph: '',
  glyphIec: '\u22651',
  body: orBody,
  seed: 0,
  op: orBit,
  description: 'Logical OR of all inputs, bitwise.',
});

export const XOR: PartDef = makeGate({
  kind: 'xor',
  label: 'XOR',
  glyph: '',
  glyphIec: '=1',
  body: orBody,
  extra: xorArc,
  seed: 0,
  op: xorBit,
  description: 'Exclusive OR, bitwise. An odd number of high inputs gives high.',
});

export const NAND: PartDef = makeGate({
  kind: 'nand',
  label: 'NAND',
  glyph: '',
  glyphIec: '&',
  body: andBody,
  bubble: true,
  invert: true,
  seed: 1,
  op: andBit,
  description: 'Inverted AND.',
});

export const NOR: PartDef = makeGate({
  kind: 'nor',
  label: 'NOR',
  glyph: '',
  glyphIec: '\u22651',
  body: orBody,
  bubble: true,
  invert: true,
  seed: 0,
  op: orBit,
  description: 'Inverted OR.',
});

export const XNOR: PartDef = makeGate({
  kind: 'xnor',
  label: 'XNOR',
  glyph: '',
  glyphIec: '=1',
  body: orBody,
  extra: xorArc,
  bubble: true,
  invert: true,
  seed: 0,
  op: xorBit,
  description: 'Inverted exclusive OR. High when the inputs match.',
});

/** Unary gate: NOT or buffer. */
function makeUnary(kind: string, label: string, invert: boolean, description: string): PartDef {
  const width = (attrs: Attrs) =>
    clampInt(num(attrs, 'width', 1), 1, 32);
  return {
    kind,
    label,
    category: 'gates',
    description,
    defaults: { width: 1 },
    attrSpecs: [{ key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 }],
    glyph: '',
    glyphIec: '1',
    glyphSize: 1,
    size: () => ({ w: BODY_W, h: 2 }),
    pins(attrs) {
      const w = width(attrs);
      return [
        { id: 'in0', dir: 'in', lx: IN_X, ly: 1, width: w },
        { id: 'out', dir: 'out', lx: PIN_X, ly: 1, width: w },
      ];
    },
    eval(inputs, ctx) {
      const w = width(ctx.attrs);
      const bus = inputs.in0 ?? zeroBus(w);
      if (!invert) return { out: bus.slice() };
      const out: Bus = new Array(w);
      for (let i = 0; i < w; i++) out[i] = notBit(bus[i]);
      return { out };
    },
    shapes() {
      const cmds: DrawCmd[] = [{ d: triBody(2), fill: 'body' }];
      cmds.push({ d: line(IN_X, 1, 0, 1), fill: 'none' });
      if (invert) {
        cmds.push({ d: circle(3.3, 1, 0.3), fill: 'solid' });
        cmds.push({ d: line(3.6, 1, PIN_X, 1), fill: 'none' });
      } else {
        cmds.push({ d: line(BODY_W, 1, PIN_X, 1), fill: 'none' });
      }
      return cmds;
    },
    shapesIec() {
      const cmds: DrawCmd[] = [
        { d: rect(0, 0, BODY_W, 2), fill: 'body' },
        { d: line(IN_X, 1, 0, 1), fill: 'none' },
      ];
      if (invert) {
        cmds.push({ d: circle(3.3, 1, 0.3), fill: 'solid' });
        cmds.push({ d: line(3.6, 1, PIN_X, 1), fill: 'none' });
      } else {
        cmds.push({ d: line(BODY_W, 1, PIN_X, 1), fill: 'none' });
      }
      return cmds;
    },
  };
}

export const NOT: PartDef = makeUnary('not', 'NOT', true, 'Inverter.');
export const BUFFER: PartDef = makeUnary('buffer', 'Buffer', false, 'Buffer, useful for adding delay.');

export const TRISTATE: PartDef = {
  kind: 'tristate',
  label: 'Tristate',
  category: 'gates',
  description: 'Buffer that releases its output (high impedance) while disabled.',
  defaults: { width: 1 },
  attrSpecs: [{ key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 }],
  glyphIec: '1',
  glyphSize: 1,
  size: () => ({ w: BODY_W, h: 2 }),
  pins(attrs) {
    const w = clampInt(num(attrs, 'width', 1), 1, 32);
    return [
      { id: 'in0', dir: 'in', lx: IN_X, ly: 1, width: w },
      { id: 'en', dir: 'in', lx: 1.5, ly: 2.8, width: 1 },
      { id: 'out', dir: 'out', lx: PIN_X, ly: 1, width: w },
    ];
  },
  eval(inputs, ctx) {
    const w = clampInt(num(ctx.attrs, 'width', 1), 1, 32);
    if (inputs.en?.[0] !== 1) {
      const out: Bus = new Array(w).fill('Z');
      return { out };
    }
    return { out: inputs.in0 ?? zeroBus(w) };
  },
  shapes: () => [
    { d: triBody(2), fill: 'body' },
    { d: 'M1.25,1.05 L1.75,1.45 L0.75,1.45 Z', fill: 'solid' },
    { d: line(IN_X, 1, 0, 1), fill: 'none' },
    { d: line(1.5, 2.8, 1.5, 2), fill: 'none' },
    { d: line(BODY_W, 1, PIN_X, 1), fill: 'none' },
  ],
  shapesIec: () => [
    { d: rect(0, 0, BODY_W, 2), fill: 'body' },
    { d: line(IN_X, 1, 0, 1), fill: 'none' },
    { d: line(1.5, 2.8, 1.5, 2), fill: 'none' },
    { d: line(BODY_W, 1, PIN_X, 1), fill: 'none' },
  ],
};

export const GATES: PartDef[] = [AND, OR, XOR, NAND, NOR, XNOR, NOT, BUFFER, TRISTATE];
