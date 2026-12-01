import type { Attrs, Bus, PartRuntime } from '@logiclab/core';

export type Category = 'wiring' | 'gates' | 'plexers' | 'arithmetic' | 'seq' | 'memory' | 'io';

export const CATEGORY_LABELS: Record<Category, string> = {
  wiring: 'Wiring',
  gates: 'Gates',
  plexers: 'Plexers',
  arithmetic: 'Arithmetic',
  seq: 'Memory & State',
  memory: 'RAM / ROM',
  io: 'Input / Output',
};

export interface DrawCmd {
  /** SVG path data in local grid units. */
  d: string;
  /** 'body' fills with the category tint, 'none' leaves it hollow. */
  fill?: 'body' | 'none' | 'solid';
  /** Stroke the path with the category colour. Default true. */
  stroke?: boolean;
  width?: number;
}

export interface AttrSpec {
  key: string;
  label: string;
  type: 'int' | 'bool' | 'choice' | 'text';
  min?: number;
  max?: number;
  options?: { value: string; label: string }[];
}

/** A part definition: behaviour from core plus everything the editor needs. */
export interface PartDef extends PartRuntime {
  kind: string;
  label: string;
  category: Category;
  /** Silhouette in ANSI / distinctive-shape style. */
  shapes(attrs: Attrs): DrawCmd[];
  /** Silhouette in IEC rectangular style. Defaults to a plain box. */
  shapesIec?(attrs: Attrs): DrawCmd[];
  /** Glyph drawn inside the body for the ANSI symbol. */
  glyph?: string;
  /** Glyph drawn inside the body for the IEC symbol. */
  glyphIec?: string;
  /** Where the glyph sits, local units. Defaults to the body centre. */
  glyphAt?: { x: number; y: number };
  glyphSize?: number;
  defaults: Attrs;
  attrSpecs?: AttrSpec[];
  /** Short text shown inside the part for the current output value. */
  readout?(attrs: Attrs, out: Bus | undefined, state: Record<string, unknown>): string;
  /** Render a lamp circle that lights up with the input value. */
  lamp?: { x: number; y: number; r: number };
  /** Extra hit-test halo in grid units. */
  halo?: number;
  description?: string;
}

// ---------------------------------------------------------------------------
// Attribute helpers
// ---------------------------------------------------------------------------

export function num(attrs: Attrs, key: string, fallback: number): number {
  const v = attrs[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function bool(attrs: Attrs, key: string, fallback: boolean): boolean {
  const v = attrs[key];
  return typeof v === 'boolean' ? v : fallback;
}

export function str(attrs: Attrs, key: string, fallback: string): string {
  const v = attrs[key];
  return typeof v === 'string' ? v : fallback;
}

export function clampInt(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}
