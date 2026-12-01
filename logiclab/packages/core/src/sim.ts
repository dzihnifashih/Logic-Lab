import { MinHeap } from './heap';
import type { Netlist } from './netlist';
import { busEquals, zeroBus, type Bus } from './types';

export interface TraceEntry {
  /** Simulation time the value appeared. */
  t: number;
  netId: number;
  value: Bus;
}

type SEvent =
  | { t: number; seq: number; kind: 'eval'; compId: string }
  | { t: number; seq: number; kind: 'set'; netId: number; value: Bus };

export interface SimOptions {
  /** Hard cap on events processed during one settle, guards against runaway loops. */
  maxEvents?: number;
  /** Keep this many trace entries (ring-trimmed). */
  maxTrace?: number;
  /** How many times a single net may change before it is flagged unstable. */
  unstableThreshold?: number;
}

/**
 * Event-driven digital simulator.
 *
 * Simulated time is independent of wall-clock time, which is what lets the
 * renderer interpolate. A gate's delay separates "input settled" from "output
 * appears", so signal propagation has a real duration to animate.
 */
export class Simulator {
  readonly netlist: Netlist;
  /** Current value of every net, indexed by net id. */
  values: Bus[];
  /** Nets that oscillated during the last settle. */
  readonly unstable = new Set<number>();
  trace: TraceEntry[] = [];
  now = 0;

  private queue = new MinHeap<SEvent>((a, b) => a.t - b.t || a.seq - b.seq);
  private seq = 0;
  private state = new Map<string, Record<string, unknown>>();
  private sources = new Map<string, Bus>();
  private changes = new Map<number, number>();
  private opts: Required<SimOptions>;
  /** Events processed during the most recent settle. */
  lastSettleEvents = 0;
  /** True when the last settle hit the event budget. */
  budgetExceeded = false;

  constructor(netlist: Netlist, opts: SimOptions = {}) {
    this.netlist = netlist;
    this.opts = {
      maxEvents: opts.maxEvents ?? 200_000,
      maxTrace: opts.maxTrace ?? 20_000,
      unstableThreshold: opts.unstableThreshold ?? 64,
    };
    this.values = netlist.nets.map((n) => zeroBus(n.width));
    this.reset();
  }

  /** Return to the initial state: all nets driven, all components evaluated. */
  reset(): void {
    this.queue.clear();
    this.seq = 0;
    this.now = 0;
    this.trace.length = 0;
    this.unstable.clear();
    this.changes.clear();
    this.budgetExceeded = false;
    this.state.clear();
    this.sources.clear();

    for (const cc of this.netlist.components) {
      this.state.set(cc.inst.id, cc.def.initState ? cc.def.initState(cc.inst.attrs) : {});
      if (cc.def.isSource) {
        const initial = cc.inst.attrs['value'];
        this.sources.set(cc.inst.id, this.sourceFromAttrs(initial, this.sourceWidth(cc.inst.id)));
      }
    }

    for (let i = 0; i < this.netlist.nets.length; i++) {
      this.values[i] = zeroBus(this.netlist.nets[i].width);
    }
    for (const cc of this.netlist.components) this.scheduleEval(cc.inst.id, 0);
  }

  private sourceWidth(compId: string): number {
    const cc = this.netlist.compById.get(compId);
    if (!cc) return 1;
    for (const pin of cc.pins) if (pin.dir === 'out') return pin.width;
    return 1;
  }

  private sourceFromAttrs(value: unknown, width: number): Bus {
    if (typeof value === 'number') {
      const b: Bus = new Array(width);
      for (let i = 0; i < width; i++) b[i] = ((value >>> i) & 1) as 0 | 1;
      return b;
    }
    if (value === 'X') return new Array(width).fill('X');
    return zeroBus(width);
  }

  /** Change the value a source component drives. */
  setSource(compId: string, value: Bus): void {
    const prev = this.sources.get(compId);
    if (prev && busEquals(prev, value)) return;
    this.sources.set(compId, value);
    this.scheduleEval(compId, this.now);
  }

  /** Read back the value a source currently drives. */
  getSource(compId: string): Bus | undefined {
    return this.sources.get(compId);
  }

  /**
   * Run until the circuit is quiescent.
   * Returns the number of events processed.
   */
  settle(): number {
    this.unstable.clear();
    this.changes.clear();
    let processed = 0;
    this.budgetExceeded = false;

    while (this.queue.size > 0) {
      if (processed >= this.opts.maxEvents) {
        this.budgetExceeded = true;
        this.queue.clear();
        break;
      }
      const ev = this.queue.pop() as SEvent;
      if (ev.t > this.now) this.now = ev.t;
      processed++;
      if (ev.kind === 'eval') this.doEval(ev.compId, ev.t);
      else this.doSet(ev.netId, ev.value, ev.t);
    }

    this.lastSettleEvents = processed;
    return processed;
  }

  /** Value of a net, defaulting to zero of the right width. */
  value(netId: number): Bus {
    return this.values[netId] ?? [0];
  }

  /** True when the net holds an unknown or high-impedance bit. */
  isUnstable(netId: number): boolean {
    return this.unstable.has(netId);
  }

  private scheduleEval(compId: string, t: number): void {
    this.queue.push({ t, seq: this.seq++, kind: 'eval', compId });
  }

  private doEval(compId: string, t: number): void {
    const cc = this.netlist.compById.get(compId);
    if (!cc) return;
    const pinNet = this.netlist.pinNet.get(compId);

    const inputs: Record<string, Bus> = {};
    for (const pin of cc.pins) {
      if (pin.dir !== 'in') continue;
      const netId = pinNet?.get(pin.id);
      inputs[pin.id] = netId === undefined ? zeroBus(pin.width) : this.values[netId];
    }

    const outs = cc.def.eval(inputs, {
      attrs: cc.inst.attrs,
      state: this.state.get(compId) as Record<string, unknown>,
      source: this.sources.get(compId),
    });

    const delay = cc.def.delay ? cc.def.delay(cc.inst.attrs) : 1;

    for (const pin of cc.pins) {
      if (pin.dir !== 'out') continue;
      const next = outs[pin.id];
      if (!next) continue;
      const netId = pinNet?.get(pin.id);
      if (netId === undefined) continue;
      if (busEquals(this.values[netId], next)) continue;
      if (delay <= 0) {
        // Modelling a genuinely zero-delay net is not meaningful here; use the
        // smallest representable step so animation still has a direction.
        this.queue.push({ t, seq: this.seq++, kind: 'set', netId, value: next });
      } else {
        this.queue.push({ t: t + delay, seq: this.seq++, kind: 'set', netId, value: next });
      }
    }
  }

  private doSet(netId: number, value: Bus, t: number): void {
    if (busEquals(this.values[netId], value)) return;
    const net = this.netlist.nets[netId];
    if (!net) return;

    this.values[netId] = value;
    this.trace.push({ t, netId, value });
    if (this.trace.length > this.opts.maxTrace) {
      this.trace.splice(0, this.opts.maxTrace >> 1);
    }

    const count = (this.changes.get(netId) ?? 0) + 1;
    this.changes.set(netId, count);
    if (count > this.opts.unstableThreshold) this.unstable.add(netId);

    for (const sink of net.sinks) {
      this.queue.push({ t, seq: this.seq++, kind: 'eval', compId: sink.compId });
    }
  }

  /** Internal state of a component, for readouts and debugging. */
  stateOf(compId: string): Record<string, unknown> {
    return this.state.get(compId) ?? {};
  }

  /** Trace entries newer than `t`, for the animation layer. */
  traceSince(t: number): TraceEntry[] {
    let lo = 0;
    let hi = this.trace.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.trace[mid].t < t) lo = mid + 1;
      else hi = mid;
    }
    return this.trace.slice(lo);
  }
}
