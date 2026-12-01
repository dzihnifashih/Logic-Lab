import { busToInt, busToSigned, intToBus, zeroBus, type Bus, type PinGeometry } from '@logiclab/core';
import { line, rect } from './drawing';
import { bool, clampInt, num, str, type DrawCmd, type PartDef } from './types';

const IN_X = -1;
const OUT_X = 4;
const BODY_W = 3;

function wOf(attrs: Record<string, number | string | boolean>): number {
  return clampInt(num(attrs, 'width', 4), 1, 32);
}

function bits(value: number, width: number): Bus {
  return intToBus(((value % 2 ** width) + 2 ** width) % 2 ** width, width);
}

export const ADDER: PartDef = {
  kind: 'adder',
  label: 'Adder',
  category: 'arithmetic',
  description: 'Ripple adder with carry in and carry out.',
  defaults: { width: 4 },
  attrSpecs: [{ key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 }],
  glyph: '+',
  glyphIec: '+',
  glyphSize: 1.2,
  glyphAt: { x: 1.5, y: 1.5 },
  size: () => ({ w: BODY_W, h: 3 }),
  pins(attrs) {
    const w = wOf(attrs);
    const pins: PinGeometry[] = [
      { id: 'a', dir: 'in', lx: IN_X, ly: 0.5, width: w },
      { id: 'b', dir: 'in', lx: IN_X, ly: 1.5, width: w },
      { id: 'cin', dir: 'in', lx: IN_X, ly: 2.5, width: 1 },
      { id: 'sum', dir: 'out', lx: OUT_X, ly: 1, width: w },
      { id: 'cout', dir: 'out', lx: OUT_X, ly: 2, width: 1 },
    ];
    return pins;
  },
  eval(inputs, ctx) {
    const w = wOf(ctx.attrs);
    const a = busToInt(inputs.a ?? zeroBus(w));
    const b = busToInt(inputs.b ?? zeroBus(w));
    const cin = busToInt(inputs.cin ?? [0]);
    const total = a + b + cin;
    return { sum: bits(total, w), cout: [total >= 2 ** w ? 1 : 0] as Bus };
  },
  shapes() {
    const cmds: DrawCmd[] = [{ d: rect(0, 0, BODY_W, 3), fill: 'body' }];
    for (const y of [0.5, 1.5, 2.5]) cmds.push({ d: line(IN_X, y, 0, y), fill: 'none' });
    for (const y of [1, 2]) cmds.push({ d: line(BODY_W, y, OUT_X, y), fill: 'none' });
    return cmds;
  },
};

export const SUBTRACTOR: PartDef = {
  kind: 'subtractor',
  label: 'Subtractor',
  category: 'arithmetic',
  description: 'Computes a minus b, with borrow in and out.',
  defaults: { width: 4 },
  attrSpecs: [{ key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 }],
  glyph: '\u2212',
  glyphIec: '-',
  glyphSize: 1.2,
  glyphAt: { x: 1.5, y: 1.5 },
  size: () => ({ w: BODY_W, h: 3 }),
  pins(attrs) {
    const w = wOf(attrs);
    return [
      { id: 'a', dir: 'in', lx: IN_X, ly: 0.5, width: w },
      { id: 'b', dir: 'in', lx: IN_X, ly: 1.5, width: w },
      { id: 'bin', dir: 'in', lx: IN_X, ly: 2.5, width: 1 },
      { id: 'diff', dir: 'out', lx: OUT_X, ly: 1, width: w },
      { id: 'borrow', dir: 'out', lx: OUT_X, ly: 2, width: 1 },
    ];
  },
  eval(inputs, ctx) {
    const w = wOf(ctx.attrs);
    const a = busToInt(inputs.a ?? zeroBus(w));
    const b = busToInt(inputs.b ?? zeroBus(w));
    const bin = busToInt(inputs.bin ?? [0]);
    const diff = a - b - bin;
    return {
      diff: bits(diff, w),
      borrow: [diff < 0 ? 1 : 0] as Bus,
    };
  },
  shapes() {
    const cmds: DrawCmd[] = [{ d: rect(0, 0, BODY_W, 3), fill: 'body' }];
    for (const y of [0.5, 1.5, 2.5]) cmds.push({ d: line(IN_X, y, 0, y), fill: 'none' });
    for (const y of [1, 2]) cmds.push({ d: line(BODY_W, y, OUT_X, y), fill: 'none' });
    return cmds;
  },
};

export const COMPARATOR: PartDef = {
  kind: 'comparator',
  label: 'Comparator',
  category: 'arithmetic',
  description: 'Compares two signed or unsigned buses.',
  defaults: { width: 4, signed: false },
  attrSpecs: [
    { key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 },
    { key: 'signed', label: 'Signed compare', type: 'bool' },
  ],
  glyph: '\u2265',
  glyphIec: 'CMP',
  glyphSize: 1.1,
  glyphAt: { x: 1.5, y: 1.5 },
  size: () => ({ w: BODY_W, h: 3 }),
  pins(attrs) {
    const w = wOf(attrs);
    return [
      { id: 'a', dir: 'in', lx: IN_X, ly: 0.5, width: w },
      { id: 'b', dir: 'in', lx: IN_X, ly: 1.5, width: w },
      { id: 'gt', dir: 'out', lx: OUT_X, ly: 0.5, width: 1 },
      { id: 'eq', dir: 'out', lx: OUT_X, ly: 1.5, width: 1 },
      { id: 'lt', dir: 'out', lx: OUT_X, ly: 2.5, width: 1 },
    ];
  },
  eval(inputs, ctx) {
    const w = wOf(ctx.attrs);
    const signed = bool(ctx.attrs, 'signed', false);
    const a = signed ? busToSigned(inputs.a ?? zeroBus(w)) : busToInt(inputs.a ?? zeroBus(w));
    const b = signed ? busToSigned(inputs.b ?? zeroBus(w)) : busToInt(inputs.b ?? zeroBus(w));
    return {
      gt: [(a > b ? 1 : 0) as 0 | 1],
      eq: [(a === b ? 1 : 0) as 0 | 1],
      lt: [(a < b ? 1 : 0) as 0 | 1],
    };
  },
  shapes() {
    const cmds: DrawCmd[] = [{ d: rect(0, 0, BODY_W, 3), fill: 'body' }];
    for (const y of [0.5, 1.5]) cmds.push({ d: line(IN_X, y, 0, y), fill: 'none' });
    for (const y of [0.5, 1.5, 2.5]) cmds.push({ d: line(BODY_W, y, OUT_X, y), fill: 'none' });
    return cmds;
  },
};

export const SHIFTER: PartDef = {
  kind: 'shifter',
  label: 'Shifter',
  category: 'arithmetic',
  description: 'Shifts its input left or right by a variable amount.',
  defaults: { width: 8, dir: 'left', arithmetic: false },
  attrSpecs: [
    { key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 },
    {
      key: 'dir',
      label: 'Direction',
      type: 'choice',
      options: [
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' },
      ],
    },
    { key: 'arithmetic', label: 'Arithmetic shift', type: 'bool' },
  ],
  glyph: '\u226A',
  glyphIec: 'SH',
  glyphSize: 1.1,
  size: () => ({ w: BODY_W, h: 2 }),
  pins(attrs) {
    const w = wOf(attrs);
    return [
      { id: 'in0', dir: 'in', lx: IN_X, ly: 0.5, width: w },
      { id: 'sh', dir: 'in', lx: IN_X, ly: 1.5, width: 5 },
      { id: 'out', dir: 'out', lx: OUT_X, ly: 0.5, width: w },
    ];
  },
  eval(inputs, ctx) {
    const w = wOf(ctx.attrs);
    const src = inputs.in0 ?? zeroBus(w);
    const amount = Math.min(busToInt(inputs.sh ?? [0]), w);
    const left = str(ctx.attrs, 'dir', 'left') === 'left';
    const arithmetic = bool(ctx.attrs, 'arithmetic', false);
    const out: Bus = new Array(w);
    for (let i = 0; i < w; i++) {
      if (left) {
        out[i] = i - amount >= 0 ? (src[i - amount] ?? 0) : 0;
      } else {
        const from = i + amount;
        if (from < w) out[i] = src[from] ?? 0;
        else out[i] = arithmetic && src[w - 1] === 1 ? 1 : 0;
      }
    }
    return { out };
  },
  shapes() {
    return [
      { d: rect(0, 0, BODY_W, 2), fill: 'body' },
      { d: line(IN_X, 0.5, 0, 0.5), fill: 'none' },
      { d: line(IN_X, 1.5, 0, 1.5), fill: 'none' },
      { d: line(BODY_W, 0.5, OUT_X, 0.5), fill: 'none' },
    ];
  },
};

export const MULTIPLIER: PartDef = {
  kind: 'multiplier',
  label: 'Multiplier',
  category: 'arithmetic',
  description: 'Multiplies two buses. Low half on top, high half below.',
  defaults: { width: 4 },
  attrSpecs: [{ key: 'width', label: 'Bit width', type: 'int', min: 1, max: 16 }],
  glyph: '\u00D7',
  glyphIec: 'x',
  glyphSize: 1.2,
  size: () => ({ w: BODY_W, h: 2 }),
  pins(attrs) {
    const w = clampInt(num(attrs, 'width', 4), 1, 16);
    return [
      { id: 'a', dir: 'in', lx: IN_X, ly: 0.5, width: w },
      { id: 'b', dir: 'in', lx: IN_X, ly: 1.5, width: w },
      { id: 'lo', dir: 'out', lx: OUT_X, ly: 0.5, width: w },
      { id: 'hi', dir: 'out', lx: OUT_X, ly: 1.5, width: w },
    ];
  },
  eval(inputs, ctx) {
    const w = clampInt(num(ctx.attrs, 'width', 4), 1, 16);
    const a = busToInt(inputs.a ?? zeroBus(w));
    const b = busToInt(inputs.b ?? zeroBus(w));
    const p = a * b;
    return { lo: bits(p, w), hi: bits(Math.floor(p / 2 ** w), w) };
  },
  shapes() {
    return [
      { d: rect(0, 0, BODY_W, 2), fill: 'body' },
      { d: line(IN_X, 0.5, 0, 0.5), fill: 'none' },
      { d: line(IN_X, 1.5, 0, 1.5), fill: 'none' },
      { d: line(BODY_W, 0.5, OUT_X, 0.5), fill: 'none' },
      { d: line(BODY_W, 1.5, OUT_X, 1.5), fill: 'none' },
    ];
  },
};

export const ARITHMETIC: PartDef[] = [ADDER, SUBTRACTOR, COMPARATOR, SHIFTER, MULTIPLIER];
