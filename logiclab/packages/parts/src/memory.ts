import { busToInt, zeroBus, type Bus, type PinGeometry } from '@logiclab/core';
import { line, rect } from './drawing';
import { clampInt, num, str, type DrawCmd, type PartDef } from './types';

const IN_X = -1;
const OUT_X = 4;
const BODY_W = 3;

function addrBits(attrs: Record<string, number | string | boolean>): number {
  return clampInt(num(attrs, 'addrBits', 4), 1, 16);
}

function dataBits(attrs: Record<string, number | string | boolean>): number {
  return clampInt(num(attrs, 'dataBits', 8), 1, 32);
}

function makeMemoryState(addr: number, data: number): Record<string, unknown> {
  const cells: Bus[] = new Array(2 ** addr);
  for (let i = 0; i < cells.length; i++) cells[i] = zeroBus(data);
  return { mem: cells };
}

/** Parse a ROM image: comma or whitespace separated hex words. */
export function parseRomImage(text: string, depth: number, width: number): Bus[] {
  const cells: Bus[] = [];
  const tokens = text.split(/[\s,]+/).filter(Boolean);
  for (let i = 0; i < depth; i++) {
    const tok = tokens[i];
    const v = tok ? parseInt(tok, 16) : 0;
    const safe = Number.isFinite(v) ? v >>> 0 : 0;
    const bus: Bus = new Array(width);
    for (let b = 0; b < width; b++) bus[b] = ((safe >>> b) & 1) as 0 | 1;
    cells.push(bus);
  }
  return cells;
}

export const RAM: PartDef = {
  kind: 'ram',
  label: 'RAM',
  category: 'memory',
  description: 'Read-write memory. Write enable is active high.',
  defaults: { addrBits: 4, dataBits: 8 },
  attrSpecs: [
    { key: 'addrBits', label: 'Address bits', type: 'int', min: 1, max: 16 },
    { key: 'dataBits', label: 'Data bits', type: 'int', min: 1, max: 32 },
  ],
  isSequential: true,
  initState: (attrs) => makeMemoryState(addrBits(attrs), dataBits(attrs)),
  size: () => ({ w: BODY_W, h: 3 }),
  pins(attrs) {
    const ab = addrBits(attrs);
    const db = dataBits(attrs);
    return [
      { id: 'addr', dir: 'in', lx: IN_X, ly: 0.5, width: ab },
      { id: 'din', dir: 'in', lx: IN_X, ly: 1.5, width: db },
      { id: 'we', dir: 'in', lx: IN_X, ly: 2.5, width: 1 },
      { id: 'dout', dir: 'out', lx: OUT_X, ly: 1.5, width: db },
    ];
  },
  eval(inputs, ctx) {
    const ab = addrBits(ctx.attrs);
    const db = dataBits(ctx.attrs);
    const st = ctx.state as { mem: Bus[] };
    if (!st.mem) st.mem = makeMemoryState(ab, db).mem as Bus[];
    const addr = Math.min(busToInt(inputs.addr ?? zeroBus(ab)), st.mem.length - 1);
    if (inputs.we?.[0] === 1) {
      st.mem[addr] = (inputs.din ?? zeroBus(db)).slice();
    }
    return { dout: st.mem[addr] ?? zeroBus(db) };
  },
  shapes() {
    const cmds: DrawCmd[] = [{ d: rect(0, 0, BODY_W, 3), fill: 'body' }];
    for (const y of [0.5, 1.5, 2.5]) cmds.push({ d: line(IN_X, y, 0, y), fill: 'none' });
    cmds.push({ d: line(BODY_W, 1.5, OUT_X, 1.5), fill: 'none' });
    return cmds;
  },
  glyphIec: 'RAM',
  glyphSize: 0.65,
};

export const ROM: PartDef = {
  kind: 'rom',
  label: 'ROM',
  category: 'memory',
  description: 'Read-only memory loaded from a hex image.',
  defaults: { addrBits: 4, dataBits: 8, image: '' },
  attrSpecs: [
    { key: 'addrBits', label: 'Address bits', type: 'int', min: 1, max: 16 },
    { key: 'dataBits', label: 'Data bits', type: 'int', min: 1, max: 32 },
    { key: 'image', label: 'Hex image', type: 'text' },
  ],
  isSequential: true,
  initState: (attrs) =>
    makeMemoryState(addrBits(attrs), dataBits(attrs)),
  size: () => ({ w: BODY_W, h: 2 }),
  pins(attrs) {
    const ab = addrBits(attrs);
    const db = dataBits(attrs);
    return [
      { id: 'addr', dir: 'in', lx: IN_X, ly: 0.5, width: ab },
      { id: 'dout', dir: 'out', lx: OUT_X, ly: 1, width: db },
    ];
  },
  eval(inputs, ctx) {
    const ab = addrBits(ctx.attrs);
    const db = dataBits(ctx.attrs);
    const st = ctx.state as { mem: Bus[]; imageKey?: string };
    const key = `${ab}:${db}:${str(ctx.attrs, 'image', '')}`;
    if (!st.mem || st.imageKey !== key) {
      st.mem = parseRomImage(str(ctx.attrs, 'image', ''), 2 ** ab, db);
      st.imageKey = key;
    }
    const addr = Math.min(busToInt(inputs.addr ?? zeroBus(ab)), st.mem.length - 1);
    return { dout: st.mem[addr] ?? zeroBus(db) };
  },
  shapes() {
    return [
      { d: rect(0, 0, BODY_W, 2), fill: 'body' },
      { d: line(IN_X, 0.5, 0, 0.5), fill: 'none' },
      { d: line(BODY_W, 1, OUT_X, 1), fill: 'none' },
    ];
  },
  glyphIec: 'ROM',
  glyphSize: 0.65,
};

export const MEMORY: PartDef[] = [RAM, ROM];
