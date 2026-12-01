import type { Category } from '@logiclab/parts';

export interface CategoryColors {
  stroke: string;
  fill: string;
}

/**
 * Category hues from the design system. These are deliberately kept *out* of the
 * canvas (which is ink-on-white) and used only where colour is a navigation aid:
 * the palette's left accent bar, chips, and the inspector.
 */
export const CATEGORY_ACCENT: Record<Category, string> = {
  io: '#10b981',
  gates: '#8b5cf6',
  plexers: '#0ea5e9',
  arithmetic: '#f59e0b',
  seq: '#6366f1',
  memory: '#f43f5e',
  wiring: '#64748b',
};

export interface Theme {
  name: string;
  canvas: string;
  grid: string;
  gridMajor: string;
  wire: string;
  wireSelected: string;
  category: Record<Category, CategoryColors>;
  signal: {
    high: string;
    low: string;
    x: string;
    z: string;
    unstable: string;
    pulse: string;
  };
  text: {
    primary: string;
    secondary: string;
    muted: string;
    onFill: string;
  };
  selection: string;
  accent: string;
  pin: string;
  /** Fill of an indicator lamp that is lit. */
  lampOn: string;
  /** Stroke widths in grid units. */
  stroke: {
    body: number;
    wire: number;
    wireHigh: number;
    wireBus: number;
  };
  /** True when the background is dark, so renderers can pick blend modes. */
  dark: boolean;
}

/**
 * The light canvas is deliberately ink-on-white: every part is drawn in the same
 * dark slate, so the drawing reads like a drafting sheet. Category hue is a
 * navigation aid for the palette and inspector only (see CATEGORY_ACCENT).
 */
const LIGHT_CATEGORY: Record<Category, CategoryColors> = {
  io: { stroke: '#1e293b', fill: '#ffffff' },
  gates: { stroke: '#1e293b', fill: '#ffffff' },
  plexers: { stroke: '#1e293b', fill: '#ffffff' },
  arithmetic: { stroke: '#1e293b', fill: '#ffffff' },
  seq: { stroke: '#1e293b', fill: '#ffffff' },
  memory: { stroke: '#1e293b', fill: '#ffffff' },
  wiring: { stroke: '#1e293b', fill: '#ffffff' },
};

export const lightTheme: Theme = {
  name: 'Light',
  canvas: '#f8fafc',
  grid: '#dbe3ed',
  gridMajor: '#c7d2e0',
  wire: '#94a3b8',
  wireSelected: '#2563eb',
  category: LIGHT_CATEGORY,
  signal: {
    high: '#0f172a',
    low: '#94a3b8',
    x: '#be123c',
    z: '#94a3b8',
    unstable: '#dc2626',
    pulse: '#2563eb',
  },
  text: {
    primary: '#0f172a',
    secondary: '#475569',
    muted: '#94a3b8',
    onFill: '#1e293b',
  },
  selection: '#2563eb',
  accent: '#2563eb',
  pin: '#94a3b8',
  lampOn: '#2563eb',
  stroke: {
    body: 0.075,
    wire: 0.075,
    wireHigh: 0.125,
    wireBus: 0.17,
  },
  dark: false,
};

const DARK_CATEGORY: Record<Category, CategoryColors> = {
  io: { stroke: '#34d399', fill: '#052e2b' },
  gates: { stroke: '#a78bfa', fill: '#1e1b4b' },
  plexers: { stroke: '#38bdf8', fill: '#082f49' },
  arithmetic: { stroke: '#fbbf24', fill: '#3b2708' },
  seq: { stroke: '#818cf8', fill: '#1e1b4b' },
  memory: { stroke: '#fb7185', fill: '#3f0713' },
  wiring: { stroke: '#94a3b8', fill: '#0f172a' },
};

export const darkTheme: Theme = {
  name: 'Dark',
  canvas: '#0b1120',
  grid: '#16203a',
  gridMajor: '#1d2a45',
  wire: '#475569',
  wireSelected: '#60a5fa',
  category: DARK_CATEGORY,
  signal: {
    high: '#22d3ee',
    low: '#475569',
    x: '#fb7185',
    z: '#64748b',
    unstable: '#ef4444',
    pulse: '#22d3ee',
  },
  text: {
    primary: '#e2e8f0',
    secondary: '#94a3b8',
    muted: '#64748b',
    onFill: '#e2e8f0',
  },
  selection: '#60a5fa',
  accent: '#60a5fa',
  pin: '#64748b',
  lampOn: '#22d3ee',
  stroke: {
    body: 0.075,
    wire: 0.075,
    wireHigh: 0.115,
    wireBus: 0.17,
  },
  dark: true,
};

/** Print theme: pure monochrome, heavy strokes, no colour dependence. */
export const printTheme: Theme = {
  name: 'Print',
  canvas: '#ffffff',
  grid: '#ffffff',
  gridMajor: '#ffffff',
  wire: '#111827',
  wireSelected: '#111827',
  category: Object.fromEntries(
    (Object.keys(LIGHT_CATEGORY) as Category[]).map((k) => [k, { stroke: '#111827', fill: '#ffffff' }]),
  ) as Record<Category, CategoryColors>,
  signal: {
    high: '#111827',
    low: '#9ca3af',
    x: '#111827',
    z: '#9ca3af',
    unstable: '#111827',
    pulse: '#111827',
  },
  text: {
    primary: '#111827',
    secondary: '#374151',
    muted: '#6b7280',
    onFill: '#111827',
  },
  selection: '#111827',
  accent: '#111827',
  pin: '#374151',
  lampOn: '#111827',
  stroke: {
    body: 0.09,
    wire: 0.09,
    wireHigh: 0.13,
    wireBus: 0.19,
  },
  dark: false,
};

export const THEMES = {
  light: lightTheme,
  dark: darkTheme,
  print: printTheme,
} as const;

export type ThemeName = keyof typeof THEMES;

export type SymbolSet = 'ansi' | 'iec';
