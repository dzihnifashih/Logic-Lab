import { busToInt, intToBus, zeroBus, type Bus, type PinGeometry } from '@logiclab/core';
import { clockNotch, line, rect } from './drawing';
import { bool, clampInt, num, type PartDef } from './types';

const IN_X = -1;
const OUT_X = 4;
const BODY_W = 3;

function wOf(attrs: Record<string, number | string | boolean>): number {
  return clampInt(num(attrs, 'width', 1), 1, 32);
}

function risingEdge(prevStored: unknown, clk: unknown): boolean {
  const prev = prevStored === 1;
  const now = clk === 1;
  return !prev && now;
}

export const DFF: PartDef = {
  kind: 'dff',
  label: 'D Flip-Flop',
  category: 'seq',
  description: 'Captures D on the rising edge of the clock.',
  defaults: { width: 1 },
  attrSpecs: [{ key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 }],
  isSequential: true,
  initState: (attrs) => ({ q: zeroBus(wOf(attrs)), prevClk: 0 }),
  size: () => ({ w: BODY_W, h: 2 }),
  pins(attrs) {
    const w = wOf(attrs);
    return [
      { id: 'd', dir: 'in', lx: IN_X, ly: 0.5, width: w },
      { id: 'clk', dir: 'in', lx: IN_X, ly: 1.5, width: 1 },
      { id: 'q', dir: 'out', lx: OUT_X, ly: 0.5, width: w },
      { id: 'qn', dir: 'out', lx: OUT_X, ly: 1.5, width: w },
    ];
  },
  eval(inputs, ctx) {
    const w = wOf(ctx.attrs);
    const clk = inputs.clk?.[0];
    const st = ctx.state as { q: Bus; prevClk: number };
    if (risingEdge(st.prevClk, clk)) {
      st.q = (inputs.d ?? zeroBus(w)).slice();
    }
    if (clk === 0 || clk === 1) st.prevClk = clk as 0 | 1;
    const q = st.q ?? zeroBus(w);
    const qn: Bus = new Array(w);
    for (let i = 0; i < w; i++) qn[i] = q[i] === 1 ? 0 : q[i] === 0 ? 1 : 'X';
    return { q, qn };
  },
  shapes() {
    return [
      { d: rect(0, 0, BODY_W, 2), fill: 'body' },
      { d: line(IN_X, 0.5, 0, 0.5), fill: 'none' },
      { d: line(IN_X, 1.5, 0, 1.5), fill: 'none' },
      { d: clockNotch(0, 1.5, 0.28), fill: 'solid' },
      { d: line(BODY_W, 0.5, OUT_X, 0.5), fill: 'none' },
      { d: line(BODY_W, 1.5, OUT_X, 1.5), fill: 'none' },
    ];
  },
  glyphIec: 'D',
  glyphSize: 0.9,
};

export const REGISTER: PartDef = {
  kind: 'register',
  label: 'Register',
  category: 'seq',
  description: 'Parallel register with enable. Captures on the rising clock edge.',
  defaults: { width: 8 },
  attrSpecs: [{ key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 }],
  isSequential: true,
  initState: (attrs) => ({ q: zeroBus(wOf(attrs)), prevClk: 0 }),
  size: () => ({ w: BODY_W, h: 3 }),
  pins(attrs) {
    const w = wOf(attrs);
    return [
      { id: 'd', dir: 'in', lx: IN_X, ly: 0.5, width: w },
      { id: 'en', dir: 'in', lx: IN_X, ly: 1.5, width: 1 },
      { id: 'clk', dir: 'in', lx: IN_X, ly: 2.5, width: 1 },
      { id: 'q', dir: 'out', lx: OUT_X, ly: 1, width: w },
    ];
  },
  eval(inputs, ctx) {
    const w = wOf(ctx.attrs);
    const clk = inputs.clk?.[0];
    const st = ctx.state as { q: Bus; prevClk: number };
    if (risingEdge(st.prevClk, clk) && inputs.en?.[0] === 1) {
      st.q = (inputs.d ?? zeroBus(w)).slice();
    }
    if (clk === 0 || clk === 1) st.prevClk = clk as 0 | 1;
    return { q: st.q ?? zeroBus(w) };
  },
  shapes() {
    return [
      { d: rect(0, 0, BODY_W, 3), fill: 'body' },
      { d: line(IN_X, 0.5, 0, 0.5), fill: 'none' },
      { d: line(IN_X, 1.5, 0, 1.5), fill: 'none' },
      { d: line(IN_X, 2.5, 0, 2.5), fill: 'none' },
      { d: clockNotch(0, 2.5, 0.28), fill: 'solid' },
      { d: line(BODY_W, 1, OUT_X, 1), fill: 'none' },
    ];
  },
  glyphIec: 'REG',
  glyphSize: 0.65,
};

export const COUNTER: PartDef = {
  kind: 'counter',
  label: 'Counter',
  category: 'seq',
  description: 'Counts up on each rising clock edge. Reset drives it to zero.',
  defaults: { width: 4 },
  attrSpecs: [{ key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 }],
  isSequential: true,
  initState: (attrs) => ({ q: zeroBus(wOf(attrs)), prevClk: 0 }),
  size: () => ({ w: BODY_W, h: 3 }),
  pins(attrs) {
    const w = wOf(attrs);
    return [
      { id: 'en', dir: 'in', lx: IN_X, ly: 0.5, width: 1 },
      { id: 'rst', dir: 'in', lx: IN_X, ly: 1.5, width: 1 },
      { id: 'clk', dir: 'in', lx: IN_X, ly: 2.5, width: 1 },
      { id: 'q', dir: 'out', lx: OUT_X, ly: 1, width: w },
      { id: 'carry', dir: 'out', lx: OUT_X, ly: 2, width: 1 },
    ];
  },
  eval(inputs, ctx) {
    const w = wOf(ctx.attrs);
    const clk = inputs.clk?.[0];
    const st = ctx.state as { q: Bus; prevClk: number };
    let q = st.q ?? zeroBus(w);
    if (inputs.rst?.[0] === 1) {
      q = zeroBus(w);
    } else if (risingEdge(st.prevClk, clk) && inputs.en?.[0] !== 0) {
      q = intToBus((busToInt(q) + 1) % 2 ** w, w);
    }
    st.q = q;
    if (clk === 0 || clk === 1) st.prevClk = clk as 0 | 1;
    return { q, carry: [(busToInt(q) === 2 ** w - 1 ? 1 : 0) as 0 | 1] };
  },
  shapes() {
    return [
      { d: rect(0, 0, BODY_W, 3), fill: 'body' },
      { d: line(IN_X, 0.5, 0, 0.5), fill: 'none' },
      { d: line(IN_X, 1.5, 0, 1.5), fill: 'none' },
      { d: line(IN_X, 2.5, 0, 2.5), fill: 'none' },
      { d: clockNotch(0, 2.5, 0.28), fill: 'solid' },
      { d: line(BODY_W, 1, OUT_X, 1), fill: 'none' },
      { d: line(BODY_W, 2, OUT_X, 2), fill: 'none' },
    ];
  },
  glyphIec: 'CTR',
  glyphSize: 0.65,
};

export const SEQUENTIAL: PartDef[] = [DFF, REGISTER, COUNTER];

export { bool };
