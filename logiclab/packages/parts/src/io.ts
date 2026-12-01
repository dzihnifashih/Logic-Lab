import {
  busEquals,
  intToBus,
  isKnown,
  zeroBus,
  type Attrs,
  type Bus,
  type PinGeometry,
} from '@logiclab/core';
import { circle, line, rect, squareWave } from './drawing';
import { clampInt, num, str, type DrawCmd, type PartDef } from './types';

const ROW_H = 1;
const ROW_W = 2;
const OUT_X = 3;
const IN_X = -1;

function pinOut(width: number): PinGeometry {
  return { id: 'out', dir: 'out', lx: OUT_X, ly: ROW_H / 2, width };
}

function pinIn(width: number): PinGeometry {
  return { id: 'in0', dir: 'in', lx: IN_X, ly: ROW_H / 2, width };
}

function widthOf(attrs: Attrs): number {
  return clampInt(num(attrs, 'width', 1), 1, 32);
}

/** Source part: drives whatever value the simulator holds for it. */
function makeSource(
  kind: string,
  label: string,
  extras: Partial<PartDef> & { shapes: (a: Attrs) => DrawCmd[] },
): PartDef {
  return {
    kind,
    label,
    category: 'io',
    defaults: { width: 1, value: 0 },
    attrSpecs: [],
    isSource: true,
    delay: () => 0,
    size: () => ({ w: ROW_W, h: ROW_H }),
    pins: (attrs) => [pinOut(widthOf(attrs))],
    eval(_inputs, ctx) {
      const w = widthOf(ctx.attrs);
      const src = ctx.source;
      if (!src) return { out: zeroBus(w) };
      return { out: src.length === w ? src : zeroBus(w) };
    },
    ...extras,
  };
}

export const INPUT_PIN: PartDef = makeSource('input', 'Input pin', {
  description: 'User-controlled input. Click it while simulating to toggle.',
  readout(_attrs, _out, _state) {
    return '';
  },
  shapes() {
    return [
      { d: 'M0,0 L1.55,0 Q2,0 2,0.5 Q2,1 1.55,1 L0,1 Z', fill: 'body' },
      { d: line(2, 0.5, OUT_X, 0.5), fill: 'none' },
    ];
  },
  shapesIec() {
    return [
      { d: rect(0, 0, ROW_W, ROW_H), fill: 'body' },
      { d: line(ROW_W, 0.5, OUT_X, 0.5), fill: 'none' },
    ];
  },
});

// The input pin shows the value it currently drives, which the simulator owns.
INPUT_PIN.readout = (attrs, out) => {
  if (!out) return num(attrs, 'value', 0) === 1 ? '1' : '0';
  if (out.length === 1) return out[0] === 1 ? '1' : out[0] === 0 ? '0' : String(out[0]);
  return isKnown(out) ? String(out.reduce((acc: number, b, i) => acc + (b === 1 ? 2 ** i : 0), 0)) : 'X';
};
INPUT_PIN.attrSpecs = [{ key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 }];

export const BUTTON: PartDef = makeSource('button', 'Button', {
  description: 'Momentary button: pressed drives high.',
  shapes() {
    return [
      { d: 'M0,0.1 Q0,0 0.1,0 L1.9,0 Q2,0 2,0.1 L2,0.9 Q2,1 1.9,1 L0.1,1 Q0,1 0,0.9 Z', fill: 'body' },
      { d: 'M0.55,0.3 L1.45,0.3 L1.45,0.7 L0.55,0.7 Z', fill: 'none' },
      { d: line(2, 0.5, OUT_X, 0.5), fill: 'none' },
    ];
  },
});

export const CLOCK: PartDef = makeSource('clock', 'Clock', {
  description: 'Square-wave clock. Ticked by the simulator controls.',
  defaults: { width: 1, value: 0, period: 2 },
  attrSpecs: [{ key: 'period', label: 'Period (cycles)', type: 'int', min: 1, max: 64 }],
  shapes() {
    return [
      { d: rect(0, 0, ROW_W, ROW_H), fill: 'body' },
      { d: squareWave(0.25, 0.28, 1.5, 0.44), fill: 'none', width: 0.09 },
      { d: line(ROW_W, 0.5, OUT_X, 0.5), fill: 'none' },
    ];
  },
});

export const CONSTANT: PartDef = makeSource('constant', 'Constant', {
  description: 'Fixed value source. Edit the value in the inspector.',
  defaults: { width: 1, value: 0 },
  attrSpecs: [
    { key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 },
    { key: 'value', label: 'Value', type: 'int', min: 0, max: 4294967295 },
  ],
  shapes() {
    return [
      { d: rect(0, 0, ROW_W, ROW_H), fill: 'body' },
      { d: line(ROW_W, 0.5, OUT_X, 0.5), fill: 'none' },
    ];
  },
  readout(attrs) {
    return String(num(attrs, 'value', 0));
  },
});

export const LED: PartDef = {
  kind: 'led',
  label: 'LED',
  category: 'io',
  description: 'Lamp that lights when its input is high.',
  defaults: { width: 1 },
  attrSpecs: [],
  size: () => ({ w: ROW_W, h: ROW_H }),
  pins: () => [pinIn(1)],
  eval: () => ({}),
  lamp: { x: 1, y: 0.5, r: 0.34 },
  shapes() {
    return [
      { d: line(IN_X, 0.5, 0.62, 0.5), fill: 'none' },
      { d: circle(1, 0.5, 0.34), fill: 'none' },
      { d: line(1.34, 0.5, ROW_W, 0.5), fill: 'none' },
    ];
  },
  shapesIec() {
    return [{ d: circle(1, 0.5, 0.34), fill: 'none' }, { d: line(IN_X, 0.5, 0.62, 0.5), fill: 'none' }];
  },
};

export const PROBE: PartDef = {
  kind: 'probe',
  label: 'Probe',
  category: 'io',
  description: 'Shows the value on the connected net. Read-only.',
  defaults: { width: 1 },
  attrSpecs: [],
  size: () => ({ w: ROW_W, h: ROW_H }),
  pins: (attrs) => [pinIn(widthOf(attrs))],
  eval: () => ({}),
  readout(attrs, out) {
    if (!out) return '';
    const w = widthOf(attrs);
    if (w === 1) return out[0] === 1 ? '1' : out[0] === 0 ? '0' : String(out[0]);
    return isKnown(out) ? String(out.reduce((acc: number, b, i) => acc + (b === 1 ? 2 ** i : 0), 0)) : 'X';
  },
  shapes() {
    return [
      { d: rect(0, 0, ROW_W, ROW_H), fill: 'body' },
      { d: line(IN_X, 0.5, 0, 0.5), fill: 'none' },
    ];
  },
  shapesIec() {
    return [
      { d: rect(0, 0, ROW_W, ROW_H), fill: 'body' },
      { d: line(IN_X, 0.5, 0, 0.5), fill: 'none' },
    ];
  },
};

/** A labelled tunnel: same-named tunnels are implicitly wired together. */
export const TUNNEL: PartDef = {
  kind: 'tunnel',
  label: 'Label',
  category: 'io',
  description: 'Named net label. Tunnels sharing a label are the same net.',
  defaults: { width: 1, label: 'net' },
  attrSpecs: [
    { key: 'label', label: 'Label', type: 'text' },
    { key: 'width', label: 'Bit width', type: 'int', min: 1, max: 32 },
  ],
  size: () => ({ w: ROW_W, h: ROW_H }),
  pins: (attrs) => [
    { id: 'in0', dir: 'in', lx: IN_X, ly: 0.5, width: widthOf(attrs) },
    { id: 'out', dir: 'out', lx: OUT_X, ly: 0.5, width: widthOf(attrs) },
  ],
  eval: (inputs) => ({ out: inputs.in0 ?? [0] }),
  readout(attrs) {
    return str(attrs, 'label', 'net');
  },
  shapes() {
    return [
      { d: 'M0,0 L1.4,0 L2,0.5 L1.4,1 L0,1 Z', fill: 'body' },
      { d: line(IN_X, 0.5, 0, 0.5), fill: 'none' },
      { d: line(2, 0.5, OUT_X, 0.5), fill: 'none' },
    ];
  },
};

export const IO_PARTS: PartDef[] = [INPUT_PIN, BUTTON, CLOCK, CONSTANT, LED, PROBE, TUNNEL];

export { busEquals, intToBus };
