import {
  componentBounds,
  localToWorld,
  refPrefix,
  type Bus,
  type CircuitInstance,
  type ComponentInstance,
  type Netlist,
  type Point,
  type Simulator,
} from '@logiclab/core';
import { PART_REGISTRY, type Category, type DrawCmd, type PartDef } from '@logiclab/parts';
import type { SymbolSet, Theme } from './theme';

/** Screen pixels per grid unit at zoom 1. */
export const UNIT = 24;

export type SignalState = 'high' | 'low' | 'x' | 'z';

export interface ScenePin {
  id: string;
  dir: 'in' | 'out';
  /** World-space connection point. */
  x: number;
  y: number;
  /** Body-local connection point, before rotation and mirroring. */
  lx: number;
  ly: number;
  width: number;
  netId?: number;
  state: SignalState;
}

export interface SceneComponent {
  id: string;
  kind: string;
  category: Category;
  label?: string;
  /** Short reference shown on the canvas, e.g. "U3" or "SW1". */
  designator: string;
  /** Compact part name drawn beside the designator, e.g. "XOR". */
  shortName: string;
  /** Text drawn above the body: the user's label, else "U3 · XOR". */
  caption: string;
  /**
   * Where the caption goes. Parts whose pins leave through the top edge get
   * their designator above the pin stubs, or below the body when that is free.
   */
  captionAt: { x: number; y: number; anchor: 'above' | 'below' };
  /** Mnemonic pin names, positioned inside the body in world space. */
  pinLabels: { text: string; x: number; y: number; align: 'start' | 'end' | 'middle' }[];
  inst: ComponentInstance;
  def: PartDef;
  size: { w: number; h: number };
  shapes: DrawCmd[];
  glyph?: string;
  glyphAt: { x: number; y: number };
  glyphSize: number;
  pins: ScenePin[];
  bounds: { x: number; y: number; w: number; h: number };
  readout?: string;
  readoutState: SignalState;
  lamp?: { x: number; y: number; r: number; on: boolean };
  /** Values of all output pins, for bus-width aware rendering. */
  busWidth: number;
}

export interface SceneWire {
  id: string;
  pts: Point[];
  netId: number;
  state: SignalState;
  width: number;
  unstable: boolean;
  text: string;
}

export interface Scene {
  components: SceneComponent[];
  wires: SceneWire[];
  /** Wire paths grouped by net, for pulse animation. */
  pathsByNet: Map<number, Point[][]>;
  symbolSet: SymbolSet;
  theme: Theme;
  bounds: { x: number; y: number; w: number; h: number };
}

export interface SceneOptions {
  symbolSet: SymbolSet;
  theme: Theme;
  sim?: Simulator;
  /** Show bus width labels on wires. */
  showBusLabels?: boolean;
}

export function busState(bus: Bus): SignalState {
  let hasX = false;
  let hasZ = false;
  let hasHigh = false;
  for (let i = 0; i < bus.length; i++) {
    const b = bus[i];
    if (b === 'X') hasX = true;
    else if (b === 'Z') hasZ = true;
    else if (b === 1) hasHigh = true;
  }
  if (hasZ) return 'z';
  if (hasX) return 'x';
  return hasHigh ? 'high' : 'low';
}

/** Short display text for a bus. */
export function busText(bus: Bus): string {
  const width = bus.length;
  if (width === 1) {
    const b = bus[0];
    return b === 1 ? '1' : b === 0 ? '0' : String(b);
  }
  let unknown = false;
  let value = 0;
  for (let i = 0; i < width; i++) {
    const b = bus[i];
    if (b === 1) value += 2 ** i;
    else if (b !== 0) unknown = true;
  }
  if (unknown) return 'X';
  return width <= 8 ? String(value) : value.toString(16).toUpperCase();
}

/** Compact part name shown next to the designator, e.g. "U3 · XOR". */
const SHORT_KIND: Record<string, string> = {
  input: 'IN',
  button: 'BTN',
  clock: 'CLK',
  constant: 'CONST',
  switch: 'SW',
  led: 'LED',
  probe: 'OUT',
  tunnel: 'LBL',
  and: 'AND',
  or: 'OR',
  not: 'NOT',
  buffer: 'BUF',
  xor: 'XOR',
  xnor: 'XNOR',
  nand: 'NAND',
  nor: 'NOR',
  mux: 'MUX',
  dmux: 'DMUX',
  decoder: 'DEC',
  splitter: 'SPLIT',
  bitExtender: 'EXT',
  adder: 'ADD',
  subtractor: 'SUB',
  multiplier: 'MUL',
  comparator: 'CMP',
  shifter: 'SH',
  dff: 'DFF',
  register: 'REG',
  counter: 'CNT',
  ram: 'RAM',
  rom: 'ROM',
  tristate: 'TRI',
};

export function shortKind(kind: string, fallback = ''): string {
  return SHORT_KIND[kind] ?? (fallback || kind).toUpperCase();
}

/** Readable name for a pin, used for the labels drawn inside a body. */
export function pinLabel(id: string): string {
  const input = /^in(\d+)$/.exec(id);
  if (input) {
    const index = Number(input[1]);
    return index < 4 ? ['A', 'B', 'C', 'D'][index] : `I${index}`;
  }
  switch (id) {
    case 'out':
      return 'Y';
    case 'qn':
      return 'Q̄';
    case 'clk':
      return 'CLK';
    default:
      return id.toUpperCase();
  }
}

export function buildScene(
  circuit: CircuitInstance,
  netlist: Netlist,
  opts: SceneOptions,
): Scene {
  const { theme, symbolSet, sim } = opts;

  const netState = (netId: number | undefined): SignalState => {
    if (netId === undefined || !sim) return 'low';
    const v = sim.value(netId);
    return busState(v);
  };
  const netText = (netId: number | undefined): string => {
    if (netId === undefined || !sim) return '';
    return busText(sim.value(netId));
  };

  const components: SceneComponent[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const inst of circuit.components) {
    const def = PART_REGISTRY.get(inst.kind);
    if (!def) continue;
    const size = def.size(inst.attrs);
    const shapes =
      symbolSet === 'iec' && def.shapesIec ? def.shapesIec(inst.attrs) : def.shapes(inst.attrs);
    const glyphRaw = symbolSet === 'iec' ? (def.glyphIec ?? def.glyph) : def.glyph;

    const compile = netlist.compById.get(inst.id);
    const pins: ScenePin[] = [];
    if (compile) {
      for (const pin of compile.pins) {
        const world = compile.world.get(pin.id);
        if (!world) continue;
        const netId = netlist.pinNet.get(inst.id)?.get(pin.id);
        pins.push({
          id: pin.id,
          dir: pin.dir,
          x: world.x,
          y: world.y,
          lx: pin.lx,
          ly: pin.ly,
          width: pin.width,
          netId,
          state: netState(netId),
        });
      }
    }

    // Readout value: prefer the first output pin, else the first input pin.
    let readoutBus: Bus | undefined;
    if (sim) {
      const outPin = pins.find((p) => p.dir === 'out' && p.netId !== undefined);
      const inPin = pins.find((p) => p.dir === 'in' && p.netId !== undefined);
      const chosen = outPin ?? inPin;
      if (chosen && chosen.netId !== undefined) readoutBus = sim.value(chosen.netId);
    }

    const state = sim ? sim.stateOf(inst.id) : {};
    const readout = def.readout?.(inst.attrs, readoutBus, state);
    const readoutState = readoutBus ? busState(readoutBus) : 'low';

    const bounds = componentBounds(inst, size);
    minX = Math.min(minX, bounds.x);
    minY = Math.min(minY, bounds.y);
    maxX = Math.max(maxX, bounds.x + bounds.w);
    maxY = Math.max(maxY, bounds.y + bounds.h);

    const lampLocal = def.lamp;
    let lamp: SceneComponent['lamp'];
    if (lampLocal) {
      const p = localToWorld(inst, size, lampLocal.x, lampLocal.y);
      lamp = { x: p.x, y: p.y, r: lampLocal.r, on: readoutState === 'high' };
    }

    let busWidth = 1;
    for (const p of pins) if (p.dir === 'out') busWidth = Math.max(busWidth, p.width);

    const shortName = shortKind(inst.kind, def.label);
    const designator = inst.ref ?? `${refPrefix(inst.kind)}?`;
    // "LED1" is enough for a part whose name is its own prefix; a gate needs
    // "U3 · XOR" so the schematic stays readable without a legend.
    const designatorPrefix = designator.replace(/\d+$/, '');
    const caption = inst.label ?? (shortName === designatorPrefix ? designator : `${designator} · ${shortName}`);

    // Pin names are positioned here rather than in each renderer, so the canvas
    // and the print output always agree on where a label belongs.
    //
    // Everything is computed in world space: the label is the pin's world point
    // nudged toward the body centre. That way a rotated or mirrored part keeps
    // its labels just inside the edge the pin actually ends up on, and labels on
    // the same edge stay spread out instead of collapsing onto each other.
    const pinLabels: SceneComponent['pinLabels'] = [];
    if (size.w >= 1.4 && size.h >= 1) {
      const pad = 0.34;
      // Clock pins sit behind a notch glyph, so their name needs more clearance.
      const padIn = 0.62;
      const padY = 0.4;
      const centre = localToWorld(inst, size, size.w / 2, size.h / 2);
      for (const p of pins) {
        if (/^in\d+$/.test(p.id) || p.id === 'out') continue;
        const text = pinLabel(p.id);
        if (!text) continue;

        // The point where the pin stub meets the body, in world space.
        let ex = p.lx;
        let ey = p.ly;
        if (p.lx < 0) ex = 0;
        else if (p.lx > size.w) ex = size.w;
        else if (p.ly < 0) ey = 0;
        else if (p.ly > size.h) ey = size.h;
        const edge = localToWorld(inst, size, ex, ey);

        // Which world edge did that land on? The body is always axis-aligned
        // after a 0/90/180/270 rotation, so a small epsilon decides it.
        const eps = 1e-6;
        const onLeft = Math.abs(edge.x - bounds.x) < eps;
        const onRight = Math.abs(edge.x - (bounds.x + bounds.w)) < eps;
        const onTop = Math.abs(edge.y - bounds.y) < eps;
        const onBottom = Math.abs(edge.y - (bounds.y + bounds.h)) < eps;

        if (onLeft || onRight) {
          const inward = onLeft;
          pinLabels.push({
            text,
            x: inward ? bounds.x + (p.id === 'clk' ? padIn : pad) : bounds.x + bounds.w - pad,
            y: Math.min(Math.max(edge.y, bounds.y + padY), bounds.y + bounds.h - padY),
            align: inward ? 'start' : 'end',
          });
        } else if (onTop || onBottom) {
          // The clock notch reaches 0.3 into the body, so its name needs more room.
          const inset = p.id === 'clk' ? padIn : padY;
          pinLabels.push({
            text,
            x: Math.min(Math.max(edge.x, bounds.x + pad), bounds.x + bounds.w - pad),
            y: onTop ? bounds.y + inset : bounds.y + bounds.h - inset,
            align: 'middle',
          });
        } else {
          // A pin on the body itself: sit it on the centre.
          pinLabels.push({ text, x: centre.x, y: centre.y, align: 'middle' });
        }
      }
    }

    // Where the designator goes. Above the body by default; if the pins leave
    // through the top edge (a rotated part), lift it clear of the stubs, or move
    // it below the body when that edge is free.
    const topPins = pins.some((p) => {
      const w = localToWorld(inst, size, p.lx, p.ly);
      return w.y <= bounds.y + 1e-6;
    });
    const bottomPins = pins.some((p) => {
      const w = localToWorld(inst, size, p.lx, p.ly);
      return w.y >= bounds.y + bounds.h - 1e-6;
    });
    const captionAt: SceneComponent['captionAt'] = topPins && !bottomPins
      ? { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h + 0.3, anchor: 'below' }
      : { x: bounds.x + bounds.w / 2, y: bounds.y - (topPins ? 1.3 : 0.28), anchor: 'above' };

    // Keep the caption inside the fitted view: a label below the body, or a long
    // one, must not fall off the edge of the canvas.
    const captionW = caption.length * 0.21;
    minX = Math.min(minX, captionAt.x - captionW / 2);
    maxX = Math.max(maxX, captionAt.x + captionW / 2);
    if (captionAt.anchor === 'below') maxY = Math.max(maxY, captionAt.y + 0.45);
    else minY = Math.min(minY, captionAt.y - 0.45);

    components.push({
      id: inst.id,
      kind: inst.kind,
      category: def.category,
      label: inst.label,
      designator,
      shortName,
      caption,
      captionAt,
      pinLabels,
      inst,
      def,
      size,
      shapes,
      glyph: glyphRaw,
      glyphAt: def.glyphAt ?? { x: size.w / 2, y: size.h / 2 },
      glyphSize: def.glyphSize ?? 1,
      pins,
      bounds,
      readout,
      readoutState,
      lamp,
      busWidth,
    });
  }

  const wires: SceneWire[] = [];
  const pathsByNet = new Map<number, Point[][]>();

  for (const w of netlist.wires) {
    const net = netlist.nets[w.netId];
    const state = net ? netState(w.netId) : 'low';
    const text = netText(w.netId);
    wires.push({
      id: w.inst.id,
      pts: w.pts,
      netId: w.netId,
      state,
      width: net?.width ?? 1,
      unstable: sim ? sim.isUnstable(w.netId) : false,
      text,
    });
    let list = pathsByNet.get(w.netId);
    if (!list) {
      list = [];
      pathsByNet.set(w.netId, list);
    }
    list.push(w.pts);
    for (const p of w.pts) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 20;
    maxY = 12;
  }

  return {
    components,
    wires,
    pathsByNet,
    symbolSet,
    theme,
    bounds: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
  };
}

// ---------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------

export interface Camera {
  /** World point shown at the centre of the viewport. */
  x: number;
  y: number;
  zoom: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export function worldToScreen(cam: Camera, p: Point, vp: Viewport): Point {
  return {
    x: (p.x - cam.x) * UNIT * cam.zoom + vp.width / 2,
    y: (p.y - cam.y) * UNIT * cam.zoom + vp.height / 2,
  };
}

export function screenToWorld(cam: Camera, p: Point, vp: Viewport): Point {
  return {
    x: (p.x - vp.width / 2) / (UNIT * cam.zoom) + cam.x,
    y: (p.y - vp.height / 2) / (UNIT * cam.zoom) + cam.y,
  };
}

/** Centre the camera on a scene, choosing a zoom that fits with margin. */
export function fitCamera(sceneBounds: Scene['bounds'], vp: Viewport, margin = 0.12): Camera {
  const pad = 1 - margin * 2;
  const zx = (vp.width * pad) / Math.max(1, sceneBounds.w * UNIT);
  const zy = (vp.height * pad) / Math.max(1, sceneBounds.h * UNIT);
  const zoom = Math.max(0.15, Math.min(2.5, Math.min(zx, zy)));
  return {
    x: sceneBounds.x + sceneBounds.w / 2,
    y: sceneBounds.y + sceneBounds.h / 2,
    zoom,
  };
}

export function defaultCamera(): Camera {
  return { x: 10, y: 7.5, zoom: 1 };
}
