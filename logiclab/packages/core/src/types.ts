/**
 * Core value types for the digital logic simulator.
 *
 * A signal is a bus: an array of bits, index 0 is the least significant bit.
 * A bit is 0, 1, or one of the four-state unknowns 'X' (unknown/conflict) and
 * 'Z' (high impedance / undriven).
 */

export type Bit = 0 | 1 | 'X' | 'Z';

/** A bus of `width` bits. Index 0 is the LSB. */
export type Bus = Bit[];

export type Attrs = Record<string, number | string | boolean>;

export type PinDir = 'in' | 'out';

/** Pin geometry in the part's own coordinate space, in grid units. */
export interface PinGeometry {
  id: string;
  dir: PinDir;
  /** X position of the connection point, grid units. */
  lx: number;
  /** Y position of the connection point, grid units. */
  ly: number;
  /** Bus width carried by this pin. */
  width: number;
}

/** Runtime behaviour of a component kind. */
export interface PartRuntime {
  /** Pin layout, may depend on attributes (e.g. bit width, input count). */
  pins(attrs: Attrs): PinGeometry[];
  /** Body size in grid units, may depend on attributes. */
  size(attrs: Attrs): { w: number; h: number };
  /**
   * Pure function from input bus values to output bus values.
   * Called only when an input actually changed, or on reset.
   */
  eval(inputs: Record<string, Bus>, ctx: EvalContext): Record<string, Bus>;
  /** Propagation delay in sim time units. Defaults to 1. */
  delay?(attrs: Attrs): number;
  /** True for generators (constant, pin, button, clock): they have no inputs. */
  isSource?: boolean;
  /** True for state-holding parts: state is reset between runs. */
  isSequential?: boolean;
  /** Initial internal state, keyed by state variable name. */
  initState?(attrs: Attrs): Record<string, unknown>;
}

export interface EvalContext {
  attrs: Attrs;
  /** Mutable per-component state for sequential parts. */
  state: Record<string, unknown>;
  /** Current driven value for source parts. */
  source?: Bus;
}

/** A placed component instance in a circuit. */
export interface ComponentInstance {
  id: string;
  kind: string;
  /** World position of the body's top-left corner, in grid units. */
  x: number;
  y: number;
  /** Rotation in degrees, clockwise. */
  rot: 0 | 90 | 180 | 270;
  /** Mirror across the vertical axis, applied before rotation. */
  mirror: boolean;
  attrs: Attrs;
  /** Free-text name the user gave the part. */
  label?: string;
  /**
   * Reference designator such as "U3" or "SW1". Assigned once when the part is
   * created and never recomputed, so deleting a part never renumbers its peers.
   */
  ref?: string;
}

/** A wire: a single conductor described by an ordered polyline. */
export interface WireInstance {
  id: string;
  pts: Point[];
  /** 'ortho' draws the polyline, 'bezier' smooths it. */
  style?: 'ortho' | 'bezier';
}

export interface Point {
  x: number;
  y: number;
}

export interface CircuitInstance {
  id: string;
  name: string;
  components: ComponentInstance[];
  wires: WireInstance[];
}

// ---------------------------------------------------------------------------
// Bus helpers
// ---------------------------------------------------------------------------

export const bit = (v: 0 | 1): Bit => v;

/** All-zero bus of the given width. */
export function zeroBus(width: number): Bus {
  const b: Bus = new Array(width);
  for (let i = 0; i < width; i++) b[i] = 0;
  return b;
}

/** Bus of a single unknown value repeated `width` times. */
export function unknownBus(width: number): Bus {
  const b: Bus = new Array(width);
  for (let i = 0; i < width; i++) b[i] = 'X';
  return b;
}

/** Convert an integer to a fixed-width bus (two's complement wrapped). */
export function intToBus(value: number, width: number): Bus {
  const b: Bus = new Array(width);
  for (let i = 0; i < width; i++) {
    b[i] = ((value >>> i) & 1) as Bit;
  }
  return b;
}

/** Convert a bus to an unsigned integer. Unknown bits read as 0. */
export function busToInt(bus: Bus): number {
  let v = 0;
  for (let i = 0; i < bus.length; i++) {
    if (bus[i] === 1) v += 2 ** i;
  }
  return v;
}

/** Convert a bus to a signed integer using two's complement. */
export function busToSigned(bus: Bus): number {
  const v = busToInt(bus);
  const width = bus.length;
  if (width > 0 && bus[width - 1] === 1) return v - 2 ** width;
  return v;
}

/** True when every bit is a known 0 or 1. */
export function isKnown(bus: Bus): boolean {
  for (let i = 0; i < bus.length; i++) {
    if (bus[i] === 'X' || bus[i] === 'Z') return false;
  }
  return true;
}

/** True when the bus contains any 'Z'. */
export function hasHighZ(bus: Bus): boolean {
  for (let i = 0; i < bus.length; i++) if (bus[i] === 'Z') return true;
  return false;
}

/** Structural equality of two buses. */
export function busEquals(a: Bus, b: Bus): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Resize a bus: truncate or zero-extend. */
export function resizeBus(bus: Bus, width: number): Bus {
  if (bus.length === width) return bus.slice();
  const out: Bus = new Array(width);
  for (let i = 0; i < width; i++) out[i] = i < bus.length ? bus[i] : 0;
  return out;
}

/**
 * Resolve a net driven by zero or more buses.
 * Conflicting drivers produce 'X' on the disagreeing bits.
 */
export function resolveDrivers(drivers: Bus[], width: number): Bus {
  if (drivers.length === 0) return zeroBus(width);
  const out: Bus = drivers[0].slice();
  for (let d = 1; d < drivers.length; d++) {
    const other = drivers[d];
    for (let i = 0; i < width; i++) {
      const a = out[i];
      const b = other[i] ?? 0;
      if (a !== b) out[i] = 'X';
    }
  }
  return out;
}

/** Single-bit logical operations with four-state propagation. */
export function andBit(a: Bit, b: Bit): Bit {
  if (a === 0 || b === 0) return 0;
  if (a === 1 && b === 1) return 1;
  return 'X';
}

export function orBit(a: Bit, b: Bit): Bit {
  if (a === 1 || b === 1) return 1;
  if (a === 0 && b === 0) return 0;
  return 'X';
}

export function notBit(a: Bit): Bit {
  if (a === 0) return 1;
  if (a === 1) return 0;
  return 'X';
}

export function xorBit(a: Bit, b: Bit): Bit {
  if (a === 'X' || b === 'X' || a === 'Z' || b === 'Z') return 'X';
  return (a === b ? 0 : 1) as Bit;
}

/** Render a bus as text using the given radix. */
export function formatBus(bus: Bus, radix: 'bin' | 'dec' | 'hex' | 'signed' = 'dec'): string {
  if (!isKnown(bus)) {
    let s = '';
    for (let i = bus.length - 1; i >= 0; i--) s += bus[i] === 1 ? '1' : bus[i] === 0 ? '0' : String(bus[i]);
    return s;
  }
  const width = bus.length;
  if (radix === 'bin') {
    let s = '';
    for (let i = width - 1; i >= 0; i--) s += bus[i] === 1 ? '1' : '0';
    return s;
  }
  if (radix === 'hex') {
    const hex = Math.ceil(width / 4);
    return busToInt(bus).toString(16).toUpperCase().padStart(hex, '0').slice(-hex);
  }
  if (radix === 'signed') return String(busToSigned(bus));
  return String(busToInt(bus));
}
