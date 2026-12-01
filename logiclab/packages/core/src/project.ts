import type { CircuitInstance, ComponentInstance } from './types';

export const FORMAT_VERSION = 1;

export interface ProjectSettings {
  symbolSet: 'ansi' | 'iec';
  theme: 'light' | 'dark' | 'print';
  paper: 'a4' | 'a3' | 'letter';
  orientation: 'portrait' | 'landscape';
  showGrid: boolean;
  showBusLabels: boolean;
  /** Simulation: clock period in real milliseconds at 1x speed. */
  clockMs: number;
  animate: boolean;
}

export interface Project {
  version: number;
  name: string;
  circuits: CircuitInstance[];
  activeCircuitId: string;
  settings: ProjectSettings;
}

export const defaultSettings: ProjectSettings = {
  symbolSet: 'ansi',
  theme: 'light',
  paper: 'a4',
  orientation: 'landscape',
  showGrid: true,
  showBusLabels: true,
  clockMs: 500,
  animate: true,
};

let counter = 0;
export function uid(prefix = 'id'): string {
  counter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${counter.toString(36)}${rand}`;
}

export function createCircuit(name: string, id?: string): CircuitInstance {
  return {
    id: id ?? uid('circ'),
    name,
    components: [],
    wires: [],
  };
}

/**
 * Reference prefix for a part's designator. Physical parts are "U"; sources and
 * indicators get a mnemonic so a schematic reads without needing a legend.
 */
export function refPrefix(kind: string): string {
  switch (kind) {
    case 'clock':
      return 'CLK';
    case 'switch':
      return 'SW';
    case 'button':
      return 'BTN';
    case 'input':
      return 'IN';
    case 'probe':
      return 'OUT';
    case 'led':
      return 'LED';
    case 'tunnel':
      return 'LBL';
    default:
      return 'U';
  }
}

/** Next free designator of the same prefix, e.g. "U4" in a circuit holding U1..U3. */
export function nextRef(components: readonly ComponentInstance[], kind: string): string {
  const prefix = refPrefix(kind);
  let max = 0;
  for (const c of components) {
    if (!c.ref || !c.ref.startsWith(prefix)) continue;
    const n = Number(c.ref.slice(prefix.length));
    if (Number.isFinite(n)) max = Math.max(max, n);
  }
  return `${prefix}${max + 1}`;
}

export function createProject(name = 'Untitled'): Project {
  const main = createCircuit('main');
  return {
    version: FORMAT_VERSION,
    name,
    circuits: [main],
    activeCircuitId: main.id,
    settings: { ...defaultSettings },
  };
}

/** Shallow validation of an imported project document. */
export function isProject(value: unknown): value is Project {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<Project>;
  return (
    typeof v.version === 'number' &&
    typeof v.name === 'string' &&
    Array.isArray(v.circuits) &&
    typeof v.activeCircuitId === 'string'
  );
}

/** Fill in any settings missing from an older saved document. */
export function migrateProject(project: Project): Project {
  return {
    ...project,
    settings: { ...defaultSettings, ...(project.settings ?? {}) },
    circuits: project.circuits.map((c) => {
      const components = (c.components ?? []).map((comp) => ({
        ...comp,
        attrs: comp.attrs ?? {},
        rot: comp.rot ?? 0,
        mirror: comp.mirror ?? false,
      }));
      // Older files, and parts placed before designators existed, get one now.
      // Assigning on load keeps the numbers stable from then on.
      for (const comp of components) {
        if (!comp.ref) comp.ref = nextRef(components, comp.kind);
      }
      return { ...c, components, wires: c.wires ?? [] };
    }),
  };
}

export function activeCircuit(project: Project): CircuitInstance {
  return project.circuits.find((c) => c.id === project.activeCircuitId) ?? project.circuits[0];
}
