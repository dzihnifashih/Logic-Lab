import { componentBounds, localToWorld, onSegment, pointKey, type Size } from './geometry';
import type {
  Bus,
  CircuitInstance,
  ComponentInstance,
  PartRuntime,
  PinGeometry,
  Point,
  WireInstance,
} from './types';

export type PartRegistry = ReadonlyMap<string, PartRuntime>;

export interface CompiledComponent {
  inst: ComponentInstance;
  def: PartRuntime;
  size: Size;
  /** Pin geometry in local space. */
  pins: PinGeometry[];
  /** Pin id to world-space connection point. */
  world: Map<string, Point>;
  /** Cached world bounds of the body. */
  bounds: { x: number; y: number; w: number; h: number };
}

export interface NetTerminal {
  compId: string;
  pinId: string;
  width: number;
}

export interface Net {
  id: number;
  width: number;
  drivers: NetTerminal[];
  sinks: NetTerminal[];
  /** Distinct world points on this net, for rendering and selection. */
  points: Point[];
  /** Wires contributing to this net. */
  wireIds: string[];
}

export interface Netlist {
  components: CompiledComponent[];
  compById: Map<string, CompiledComponent>;
  nets: Net[];
  /** compId -> pinId -> netId */
  pinNet: Map<string, Map<string, number>>;
  /** Which net a wire belongs to. */
  wireNet: Map<string, number>;
  /** Every wire's compiled polyline, ready for rendering. */
  wires: CompiledWire[];
}

export interface CompiledWire {
  inst: WireInstance;
  pts: Point[];
  netId: number;
}

// ---------------------------------------------------------------------------
// Union-find over quantised points
// ---------------------------------------------------------------------------

class DSU {
  private parent = new Map<string, string>();

  add(k: string): void {
    if (!this.parent.has(k)) this.parent.set(k, k);
  }

  find(k: string): string {
    let root = k;
    while (this.parent.get(root) !== root) root = this.parent.get(root) as string;
    let cur = k;
    while (cur !== root) {
      const next = this.parent.get(cur) as string;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    this.add(a);
    this.add(b);
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }

  keys(): Iterable<string> {
    return this.parent.keys();
  }
}

// ---------------------------------------------------------------------------
// Spatial index for wire segments
// ---------------------------------------------------------------------------

interface Seg {
  a: Point;
  b: Point;
  wireId: string;
  key: string;
}

class SegIndex {
  private cell: number;
  private buckets = new Map<string, Seg[]>();
  private big: Seg[] = [];

  constructor(cell = 8) {
    this.cell = cell;
  }

  add(seg: Seg): void {
    const minX = Math.floor(Math.min(seg.a.x, seg.b.x) / this.cell);
    const maxX = Math.floor(Math.max(seg.a.x, seg.b.x) / this.cell);
    const minY = Math.floor(Math.min(seg.a.y, seg.b.y) / this.cell);
    const maxY = Math.floor(Math.max(seg.a.y, seg.b.y) / this.cell);
    const cells = (maxX - minX + 1) * (maxY - minY + 1);
    if (cells > 4096) {
      this.big.push(seg);
      return;
    }
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        const k = `${cx},${cy}`;
        let list = this.buckets.get(k);
        if (!list) {
          list = [];
          this.buckets.set(k, list);
        }
        list.push(seg);
      }
    }
  }

  query(p: Point): Seg[] {
    const k = `${Math.floor(p.x / this.cell)},${Math.floor(p.y / this.cell)}`;
    const local = this.buckets.get(k);
    if (!local && this.big.length === 0) return [];
    if (!local) return this.big;
    if (this.big.length === 0) return local;
    return local.concat(this.big);
  }
}

// ---------------------------------------------------------------------------
// Netlist construction
// ---------------------------------------------------------------------------

export function compileComponent(inst: ComponentInstance, def: PartRuntime): CompiledComponent {
  const size = def.size(inst.attrs);
  const pins = def.pins(inst.attrs);
  const world = new Map<string, Point>();
  for (const pin of pins) {
    world.set(pin.id, localToWorld(inst, size, pin.lx, pin.ly));
  }
  return { inst, def, size, pins, world, bounds: componentBounds(inst, size) };
}

/**
 * Flatten a circuit into nets.
 *
 * Connectivity rules, matching how the editor draws wires:
 *  - all vertices of one wire belong to the same net;
 *  - a pin connects to any wire that passes through its connection point;
 *  - a wire vertex connects to any other wire passing through it;
 *  - wires that merely cross do not connect.
 */
export function buildNetlist(circuit: CircuitInstance, registry: PartRegistry): Netlist {
  const dsu = new DSU();
  const components: CompiledComponent[] = [];
  const compById = new Map<string, CompiledComponent>();

  for (const inst of circuit.components) {
    const def = registry.get(inst.kind);
    if (!def) continue;
    const cc = compileComponent(inst, def);
    components.push(cc);
    compById.set(inst.id, cc);
    for (const pt of cc.world.values()) dsu.add(pointKey(pt));
  }

  const segIndex = new SegIndex(8);
  const wireVertKeys: { inst: WireInstance; keys: string[] }[] = [];

  for (const w of circuit.wires) {
    if (w.pts.length === 0) continue;
    const keys: string[] = [];
    for (const p of w.pts) {
      const k = pointKey(p);
      dsu.add(k);
      keys.push(k);
    }
    for (let i = 1; i < keys.length; i++) dsu.union(keys[0], keys[i]);
    for (let i = 0; i + 1 < w.pts.length; i++) {
      segIndex.add({ a: w.pts[i], b: w.pts[i + 1], wireId: w.id, key: keys[i] });
    }
    wireVertKeys.push({ inst: w, keys });
  }

  // Pins landing on a wire.
  for (const cc of components) {
    for (const pt of cc.world.values()) {
      const k = pointKey(pt);
      for (const seg of segIndex.query(pt)) {
        if (seg.wireId && onSegment(pt, seg.a, seg.b)) dsu.union(k, seg.key);
      }
    }
  }

  // Wire vertices landing on another wire's segment.
  for (const { inst, keys } of wireVertKeys) {
    for (let i = 0; i < inst.pts.length; i++) {
      const pt = inst.pts[i];
      for (const seg of segIndex.query(pt)) {
        if (seg.wireId === inst.id) continue;
        if (onSegment(pt, seg.a, seg.b)) dsu.union(keys[i], seg.key);
      }
    }
  }

  // Group into nets.
  const netOfRoot = new Map<string, number>();
  const keyNet = new Map<string, number>();
  const nets: Net[] = [];

  for (const k of dsu.keys()) {
    const root = dsu.find(k);
    let id = netOfRoot.get(root);
    if (id === undefined) {
      id = nets.length;
      netOfRoot.set(root, id);
      nets.push({ id, width: 1, drivers: [], sinks: [], points: [], wireIds: [] });
    }
    keyNet.set(k, id);
  }

  // Wire geometry per net.
  const wires: CompiledWire[] = [];
  const seenWire = new Set<string>();
  for (const { inst } of wireVertKeys) {
    const netId = keyNet.get(pointKey(inst.pts[0]));
    if (netId === undefined) continue;
    const net = nets[netId];
    wires.push({ inst, pts: inst.pts, netId });
    if (!seenWire.has(inst.id)) {
      seenWire.add(inst.id);
      net.wireIds.push(inst.id);
    }
    for (const p of inst.pts) {
      if (!net.points.some((q) => q.x === p.x && q.y === p.y)) net.points.push({ ...p });
    }
  }

  // Pins per net.
  const pinNet = new Map<string, Map<string, number>>();
  for (const cc of components) {
    const m = new Map<string, number>();
    pinNet.set(cc.inst.id, m);
    for (const pin of cc.pins) {
      const pt = cc.world.get(pin.id);
      if (!pt) continue;
      const netId = keyNet.get(pointKey(pt));
      if (netId === undefined) continue;
      m.set(pin.id, netId);
      const net = nets[netId];
      const term: NetTerminal = { compId: cc.inst.id, pinId: pin.id, width: pin.width };
      if (pin.dir === 'out') net.drivers.push(term);
      else net.sinks.push(term);
      if (!net.points.some((q) => q.x === pt.x && q.y === pt.y)) net.points.push({ ...pt });
    }
  }

  // Net widths come from the widest connected pin.
  for (const net of nets) {
    let w = 0;
    for (const d of net.drivers) w = Math.max(w, d.width);
    if (w === 0) for (const s of net.sinks) w = Math.max(w, s.width);
    net.width = Math.max(1, w);
  }

  const wireNet = new Map<string, number>();
  for (const w of wires) wireNet.set(w.inst.id, w.netId);

  return { components, compById, nets, pinNet, wireNet, wires };
}

export function emptyNetlist(): Netlist {
  return {
    components: [],
    compById: new Map(),
    nets: [],
    pinNet: new Map(),
    wireNet: new Map(),
    wires: [],
  };
}

/** Convenience: the net a given pin sits on, if any. */
export function netOfPin(nl: Netlist, compId: string, pinId: string): number | undefined {
  return nl.pinNet.get(compId)?.get(pinId);
}

/** Bus value currently on a net (undefined for missing nets). */
export function netWidth(nl: Netlist, netId: number): number {
  return nl.nets[netId]?.width ?? 1;
}

export type { Bus, Point };
