import {
  busToInt,
  intToBus,
  zeroBus,
  type Attrs,
  type Bus,
  type PinGeometry,
} from '@logiclab/core';
import { line, rect, trapIn, trapOut } from './drawing';
import { bool, clampInt, num, str, type DrawCmd, type PartDef } from './types';

const IN_X = -1;
const OUT_X = 4;
const BODY_W = 3;

function rowY(i: number): number {
  return i + 0.5;
}

/** Read a comma-separated bit-group list like "4,2,2". */
export function parseGroups(spec: string): number[] {
  const parts = spec
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  return parts.length > 0 ? parts.map((n) => Math.round(n)) : [1];
}

export const MUX: PartDef = {
  kind: 'mux',
  label: 'Multiplexer',
  category: 'plexers',
  description: 'Selects one of several inputs. Select is the low-left pin.',
  defaults: { selectBits: 1, width: 1 },
  attrSpecs: [
    { key: 'selectBits', label: 'Select bits', type: 'int', min: 1, max: 4 },
    { key: 'width', label: 'Data width', type: 'int', min: 1, max: 32 },
  ],
  glyph: '\u25B8',
  glyphIec: 'MUX',
  glyphSize: 0.75,
  size(attrs) {
    const sel = clampInt(num(attrs, 'selectBits', 1), 1, 4);
    return { w: BODY_W, h: Math.pow(2, sel) + 1 };
  },
  pins(attrs) {
    const sel = clampInt(num(attrs, 'selectBits', 1), 1, 4);
    const n = Math.pow(2, sel);
    const w = clampInt(num(attrs, 'width', 1), 1, 32);
    const h = n + 1;
    const pins: PinGeometry[] = [];
    for (let i = 0; i < n; i++) {
      pins.push({ id: `in${i}`, dir: 'in', lx: IN_X, ly: rowY(i), width: w });
    }
    pins.push({ id: 'sel', dir: 'in', lx: IN_X, ly: rowY(h - 1), width: sel });
    pins.push({ id: 'out', dir: 'out', lx: OUT_X, ly: h / 2, width: w });
    return pins;
  },
  eval(inputs, ctx) {
    const sel = clampInt(num(ctx.attrs, 'selectBits', 1), 1, 4);
    const w = clampInt(num(ctx.attrs, 'width', 1), 1, 32);
    const idx = busToInt(inputs.sel ?? zeroBus(sel));
    return { out: inputs[`in${idx}`] ?? zeroBus(w) };
  },
  shapes(attrs) {
    const sel = clampInt(num(attrs, 'selectBits', 1), 1, 4);
    const n = Math.pow(2, sel);
    const h = n + 1;
    const cmds: DrawCmd[] = [{ d: trapIn(h), fill: 'body' }];
    for (let i = 0; i < n; i++) cmds.push({ d: line(IN_X, rowY(i), 0, rowY(i)), fill: 'none' });
    cmds.push({ d: line(IN_X, rowY(h - 1), 0, rowY(h - 1)), fill: 'none' });
    cmds.push({ d: line(BODY_W, h / 2, OUT_X, h / 2), fill: 'none' });
    return cmds;
  },
  shapesIec(attrs) {
    const sel = clampInt(num(attrs, 'selectBits', 1), 1, 4);
    const n = Math.pow(2, sel);
    const h = n + 1;
    return [
      { d: rect(0, 0, BODY_W, h), fill: 'body' },
      ...this.shapes(attrs).filter((c) => c.fill === 'none'),
    ];
  },
};

export const DMUX: PartDef = {
  kind: 'dmux',
  label: 'Demultiplexer',
  category: 'plexers',
  description: 'Routes its input to one of several outputs.',
  defaults: { selectBits: 1, width: 1 },
  attrSpecs: [
    { key: 'selectBits', label: 'Select bits', type: 'int', min: 1, max: 4 },
    { key: 'width', label: 'Data width', type: 'int', min: 1, max: 32 },
  ],
  glyphIec: 'D-MUX',
  glyphSize: 0.6,
  size(attrs) {
    const sel = clampInt(num(attrs, 'selectBits', 1), 1, 4);
    return { w: BODY_W, h: Math.pow(2, sel) + 1 };
  },
  pins(attrs) {
    const sel = clampInt(num(attrs, 'selectBits', 1), 1, 4);
    const n = Math.pow(2, sel);
    const w = clampInt(num(attrs, 'width', 1), 1, 32);
    const h = n + 1;
    const pins: PinGeometry[] = [
      { id: 'in0', dir: 'in', lx: IN_X, ly: rowY(0), width: w },
      { id: 'sel', dir: 'in', lx: IN_X, ly: rowY(h - 1), width: sel },
    ];
    for (let i = 0; i < n; i++) {
      pins.push({ id: `out${i}`, dir: 'out', lx: OUT_X, ly: rowY(i), width: w });
    }
    return pins;
  },
  eval(inputs, ctx) {
    const sel = clampInt(num(ctx.attrs, 'selectBits', 1), 1, 4);
    const n = Math.pow(2, sel);
    const idx = busToInt(inputs.sel ?? zeroBus(sel));
    const outs: Record<string, Bus> = {};
    for (let i = 0; i < n; i++) {
      outs[`out${i}`] = i === idx ? (inputs.in0 ?? [0]) : new Array(inputs.in0?.length ?? 1).fill('Z');
    }
    return outs;
  },
  shapes(attrs) {
    const sel = clampInt(num(attrs, 'selectBits', 1), 1, 4);
    const n = Math.pow(2, sel);
    const h = n + 1;
    const cmds: DrawCmd[] = [{ d: trapOut(h), fill: 'body' }];
    cmds.push({ d: line(IN_X, rowY(0), 0, rowY(0)), fill: 'none' });
    cmds.push({ d: line(IN_X, rowY(h - 1), 0, rowY(h - 1)), fill: 'none' });
    for (let i = 0; i < n; i++) cmds.push({ d: line(BODY_W, rowY(i), OUT_X, rowY(i)), fill: 'none' });
    return cmds;
  },
};

export const DECODER: PartDef = {
  kind: 'decoder',
  label: 'Decoder',
  category: 'plexers',
  description: 'Turns a binary select into a one-hot output.',
  defaults: { selectBits: 2 },
  attrSpecs: [{ key: 'selectBits', label: 'Select bits', type: 'int', min: 1, max: 4 }],
  glyphIec: 'DEC',
  glyphSize: 0.6,
  size(attrs) {
    const sel = clampInt(num(attrs, 'selectBits', 2), 1, 4);
    return { w: BODY_W, h: Math.max(2, Math.pow(2, sel)) };
  },
  pins(attrs) {
    const sel = clampInt(num(attrs, 'selectBits', 2), 1, 4);
    const n = Math.pow(2, sel);
    const h = Math.max(2, n);
    const pins: PinGeometry[] = [
      { id: 'in0', dir: 'in', lx: IN_X, ly: rowY(0), width: sel },
      { id: 'en', dir: 'in', lx: IN_X, ly: rowY(1), width: 1 },
    ];
    for (let i = 0; i < n; i++) {
      pins.push({ id: `out${i}`, dir: 'out', lx: OUT_X, ly: rowY(i), width: 1 });
    }
    return pins;
  },
  eval(inputs, ctx) {
    const sel = clampInt(num(ctx.attrs, 'selectBits', 2), 1, 4);
    const n = Math.pow(2, sel);
    const enabled = inputs.en?.[0] !== 0;
    const idx = busToInt(inputs.in0 ?? zeroBus(sel));
    const outs: Record<string, Bus> = {};
    for (let i = 0; i < n; i++) {
      outs[`out${i}`] = [(enabled && i === idx ? 1 : 0) as 0 | 1];
    }
    return outs;
  },
  shapes(attrs) {
    const sel = clampInt(num(attrs, 'selectBits', 2), 1, 4);
    const n = Math.pow(2, sel);
    const h = Math.max(2, n);
    const cmds: DrawCmd[] = [{ d: trapOut(h), fill: 'body' }];
    cmds.push({ d: line(IN_X, rowY(0), 0, rowY(0)), fill: 'none' });
    cmds.push({ d: line(IN_X, rowY(1), 0, rowY(1)), fill: 'none' });
    for (let i = 0; i < n; i++) cmds.push({ d: line(BODY_W, rowY(i), OUT_X, rowY(i)), fill: 'none' });
    return cmds;
  },
};

export const SPLITTER: PartDef = {
  kind: 'splitter',
  label: 'Splitter',
  category: 'wiring',
  description: 'Breaks a bus into named bit groups, or joins groups into a bus.',
  defaults: { inBits: 8, groups: '4,4' },
  attrSpecs: [
    { key: 'inBits', label: 'Input bits', type: 'int', min: 1, max: 32 },
    { key: 'groups', label: 'Groups', type: 'text' },
  ],
  size(attrs) {
    const groups = parseGroups(str(attrs, 'groups', '4,4'));
    return { w: 1.4, h: Math.max(2, groups.length) };
  },
  pins(attrs) {
    const groups = parseGroups(str(attrs, 'groups', '4,4'));
    const inBits = clampInt(num(attrs, 'inBits', 8), 1, 32);
    const h = Math.max(2, groups.length);
    const pins: PinGeometry[] = [{ id: 'in0', dir: 'in', lx: IN_X, ly: h / 2, width: inBits }];
    groups.forEach((g, i) => {
      pins.push({ id: `out${i}`, dir: 'out', lx: 2.7, ly: rowY(i), width: g });
    });
    return pins;
  },
  eval(inputs, ctx) {
    const groups = parseGroups(str(ctx.attrs, 'groups', '4,4'));
    const src = inputs.in0 ?? [0];
    const outs: Record<string, Bus> = {};
    let bit = 0;
    groups.forEach((g, i) => {
      const bus: Bus = new Array(g);
      for (let b = 0; b < g; b++) bus[b] = src[bit + b] ?? 0;
      bit += g;
      outs[`out${i}`] = bus;
    });
    return outs;
  },
  shapes(attrs) {
    const groups = parseGroups(str(attrs, 'groups', '4,4'));
    const h = Math.max(2, groups.length);
    const cmds: DrawCmd[] = [{ d: 'M0,0 L1.4,0.3 L1.4,' + (h - 0.3) + ' L0,' + h + ' Z', fill: 'body' }];
    cmds.push({ d: line(IN_X, h / 2, 0, h / 2), fill: 'none' });
    groups.forEach((_g, i) => cmds.push({ d: line(1.4, rowY(i), 2.7, rowY(i)), fill: 'none' }));
    return cmds;
  },
};

export const BIT_EXTENDER: PartDef = {
  kind: 'bitExtender',
  label: 'Bit Extender',
  category: 'wiring',
  description: 'Zero- or sign-extends a bus to a wider width.',
  defaults: { inWidth: 4, outWidth: 8, sign: false },
  attrSpecs: [
    { key: 'inWidth', label: 'Input bits', type: 'int', min: 1, max: 32 },
    { key: 'outWidth', label: 'Output bits', type: 'int', min: 1, max: 32 },
    { key: 'sign', label: 'Sign extend', type: 'bool' },
  ],
  size: () => ({ w: BODY_W, h: 2 }),
  pins(attrs) {
    return [
      { id: 'in0', dir: 'in', lx: IN_X, ly: 0.5, width: clampInt(num(attrs, 'inWidth', 4), 1, 32) },
      { id: 'out', dir: 'out', lx: OUT_X, ly: 1.5, width: clampInt(num(attrs, 'outWidth', 8), 1, 32) },
    ];
  },
  eval(inputs, ctx) {
    const inW = clampInt(num(ctx.attrs, 'inWidth', 4), 1, 32);
    const outW = clampInt(num(ctx.attrs, 'outWidth', 8), 1, 32);
    const src = inputs.in0 ?? zeroBus(inW);
    const fill: 0 | 1 = bool(ctx.attrs, 'sign', false) && src[inW - 1] === 1 ? 1 : 0;
    const out: Bus = new Array(outW);
    for (let i = 0; i < outW; i++) out[i] = i < inW ? (src[i] ?? 0) : fill;
    return { out };
  },
  shapes() {
    return [
      { d: rect(0, 0, BODY_W, 2), fill: 'body' },
      { d: line(IN_X, 0.5, 0, 0.5), fill: 'none' },
      { d: line(BODY_W, 1.5, OUT_X, 1.5), fill: 'none' },
    ];
  },
  glyphIec: 'EXT',
  glyphSize: 0.6,
};

export const PLEXERS: PartDef[] = [MUX, DMUX, DECODER, SPLITTER, BIT_EXTENDER];

export { intToBus };
