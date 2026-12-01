import { ARITHMETIC } from './arithmetic';
import { GATES } from './gates';
import { IO_PARTS } from './io';
import { MEMORY } from './memory';
import { PLEXERS } from './plexers';
import { SEQUENTIAL } from './seq';
import type { Category, PartDef } from './types';

export * from './types';
export * from './gates';
export * from './plexers';
export * from './arithmetic';
export * from './seq';
export * from './memory';
export * from './io';

/** Every part the editor can place, in palette order. */
export const ALL_PARTS: PartDef[] = [
  ...GATES,
  ...PLEXERS,
  ...ARITHMETIC,
  ...SEQUENTIAL,
  ...MEMORY,
  ...IO_PARTS,
];

export const PART_REGISTRY: Map<string, PartDef> = new Map(ALL_PARTS.map((p) => [p.kind, p]));

export const CATEGORY_ORDER: Category[] = [
  'io',
  'gates',
  'plexers',
  'arithmetic',
  'seq',
  'memory',
  'wiring',
];

export const PARTS_BY_CATEGORY: Record<Category, PartDef[]> = {
  io: [],
  gates: [],
  plexers: [],
  arithmetic: [],
  seq: [],
  memory: [],
  wiring: [],
};

for (const part of ALL_PARTS) {
  PARTS_BY_CATEGORY[part.category].push(part);
}

export function getPart(kind: string): PartDef | undefined {
  return PART_REGISTRY.get(kind);
}

/** Build fresh default attributes for a part kind. */
export function defaultAttrs(kind: string): Record<string, number | string | boolean> {
  const def = PART_REGISTRY.get(kind);
  return def ? { ...def.defaults } : {};
}
