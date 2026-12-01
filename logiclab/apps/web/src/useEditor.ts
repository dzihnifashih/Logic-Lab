import { useCallback, useMemo, useRef, useState } from 'react';
import {
  activeCircuit,
  createCircuit,
  createProject,
  defaultSettings,
  isProject,
  migrateProject,
  nextRef,
  uid,
  type Attrs,
  type CircuitInstance,
  type ComponentInstance,
  type Point,
  type Project,
  type ProjectSettings,
} from '@logiclab/core';
import { defaultAttrs, getPart } from '@logiclab/parts';
import { createSampleProject } from './sample';

export type Tool = 'select' | 'wire' | `place:${string}`;

export interface Selection {
  comps: string[];
  wires: string[];
}

export const EMPTY_SELECTION: Selection = { comps: [], wires: [] };

const STORAGE_KEY = 'logiclab.project.v1';

function loadStored(): Project | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isProject(parsed)) return null;
    return migrateProject(parsed);
  } catch {
    return null;
  }
}

export function starterProject(): Project {
  const stored = loadStored();
  if (stored) return stored;
  return createSampleProject();
}

export function saveStored(project: Project): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    /* storage full or disabled: autosave is best effort */
  }
}

function updateCircuitIn(project: Project, fn: (c: CircuitInstance) => CircuitInstance): Project {
  const active = activeCircuit(project);
  return {
    ...project,
    circuits: project.circuits.map((c) => (c.id === active.id ? fn(c) : c)),
  };
}

export function useEditor() {
  const [project, setProject] = useState<Project>(starterProject);
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);
  const [tool, setTool] = useState<Tool>('select');
  const [dirty, setDirty] = useState(0);
  const [historyTick, setHistoryTick] = useState(0);

  const projectRef = useRef(project);
  projectRef.current = project;

  const undoStack = useRef<string[]>([]);
  const redoStack = useRef<string[]>([]);

  const commit = useCallback((next: Project, record = true) => {
    if (record) {
      undoStack.current.push(JSON.stringify(projectRef.current));
      if (undoStack.current.length > 120) undoStack.current.shift();
      redoStack.current.length = 0;
    }
    projectRef.current = next;
    setProject(next);
    setDirty((d) => d + 1);
    setHistoryTick((t) => t + 1);
  }, []);

  /** Snapshot the current project before an interaction that will edit it live. */
  const beginHistory = useCallback(() => {
    undoStack.current.push(JSON.stringify(projectRef.current));
    if (undoStack.current.length > 120) undoStack.current.shift();
    redoStack.current.length = 0;
    setHistoryTick((t) => t + 1);
  }, []);

  const editCircuit = useCallback(
    (fn: (c: CircuitInstance) => CircuitInstance, record = true) => {
      commit(updateCircuitIn(projectRef.current, fn), record);
    },
    [commit],
  );

  const replaceProject = useCallback(
    (next: Project, record = true) => {
      commit(next, record);
      setSelection(EMPTY_SELECTION);
    },
    [commit],
  );

  // ------------------------------------------------------------------ parts

  const addComponent = useCallback(
    (kind: string, cx: number, cy: number, label?: string): ComponentInstance | null => {
      const def = getPart(kind);
      if (!def) return null;
      const attrs: Attrs = { ...defaultAttrs(kind) };
      const size = def.size(attrs);
      // Read the current circuit outside the updater so the designator is
      // computed exactly once, even under StrictMode double rendering.
      const current = activeCircuit(projectRef.current);
      const inst: ComponentInstance = {
        id: uid(kind),
        kind,
        x: Math.round((cx - size.w / 2) * 2) / 2,
        y: Math.round((cy - size.h / 2) * 2) / 2,
        rot: 0,
        mirror: false,
        attrs,
        label,
        ref: nextRef(current.components, kind),
      };
      editCircuit((c) => ({ ...c, components: [...c.components, inst] }));
      setSelection({ comps: [inst.id], wires: [] });
      return inst;
    },
    [editCircuit],
  );

  const moveBy = useCallback(
    (ids: string[], dx: number, dy: number, record = false) => {
      if (ids.length === 0 || (dx === 0 && dy === 0)) return;
      const set = new Set(ids);
      editCircuit(
        (c) => ({
          ...c,
          components: c.components.map((comp) =>
            set.has(comp.id)
              ? { ...comp, x: Math.round((comp.x + dx) * 2) / 2, y: Math.round((comp.y + dy) * 2) / 2 }
              : comp,
          ),
        }),
        record,
      );
    },
    [editCircuit],
  );

  const rotateSelection = useCallback(
    (delta: 90 | -90 | 180) => {
      const set = new Set(selection.comps);
      if (set.size === 0) return;
      editCircuit((c) => ({
        ...c,
        components: c.components.map((comp) =>
          set.has(comp.id)
            ? { ...comp, rot: (((comp.rot + delta + 360) % 360) as ComponentInstance['rot']) }
            : comp,
        ),
      }));
    },
    [editCircuit, selection.comps],
  );

  const mirrorSelection = useCallback(() => {
    const set = new Set(selection.comps);
    if (set.size === 0) return;
    editCircuit((c) => ({
      ...c,
      components: c.components.map((comp) => (set.has(comp.id) ? { ...comp, mirror: !comp.mirror } : comp)),
    }));
  }, [editCircuit, selection.comps]);

  const setAttr = useCallback(
    (compId: string, key: string, value: string | number | boolean) => {
      editCircuit((c) => ({
        ...c,
        components: c.components.map((comp) =>
          comp.id === compId ? { ...comp, attrs: { ...comp.attrs, [key]: value } } : comp,
        ),
      }));
    },
    [editCircuit],
  );

  const setLabel = useCallback(
    (compId: string, label: string) => {
      editCircuit((c) => ({
        ...c,
        components: c.components.map((comp) =>
          comp.id === compId ? { ...comp, label: label.trim() || undefined } : comp,
        ),
      }));
    },
    [editCircuit],
  );

  const addWire = useCallback(
    (pts: Point[]): string | null => {
      if (pts.length < 2) return null;
      const id = uid('wire');
      editCircuit((c) => ({ ...c, wires: [...c.wires, { id, pts, style: 'ortho' }] }));
      return id;
    },
    [editCircuit],
  );

  const removeSelection = useCallback(() => {
    const compIds = new Set(selection.comps);
    const wireIds = new Set(selection.wires);
    if (compIds.size === 0 && wireIds.size === 0) return;
    editCircuit((c) => ({
      ...c,
      components: c.components.filter((x) => !compIds.has(x.id)),
      wires: c.wires.filter((x) => !wireIds.has(x.id)),
    }));
    setSelection(EMPTY_SELECTION);
  }, [editCircuit, selection]);

  const duplicateSelection = useCallback(() => {
    if (selection.comps.length === 0) return;
    const source = activeCircuit(projectRef.current);
    const picked = source.components.filter((c) => selection.comps.includes(c.id));
    // Copies get their own designators, allocated in order.
    const taken = [...source.components];
    const copies = picked.map((c) => {
      const copy = {
        ...c,
        id: uid(c.kind),
        x: c.x + 1,
        y: c.y + 1,
        label: c.label ? `${c.label} copy` : undefined,
        attrs: { ...c.attrs },
        ref: nextRef(taken, c.kind),
      };
      taken.push(copy);
      return copy;
    });
    editCircuit((c) => ({ ...c, components: [...c.components, ...copies] }));
    setSelection({ comps: copies.map((c) => c.id), wires: [] });
  }, [editCircuit, selection.comps]);

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(JSON.stringify(projectRef.current));
    const next = JSON.parse(prev) as Project;
    projectRef.current = next;
    setProject(next);
    setSelection(EMPTY_SELECTION);
    setDirty((d) => d + 1);
    setHistoryTick((t) => t + 1);
  }, []);

  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(JSON.stringify(projectRef.current));
    const restored = JSON.parse(next) as Project;
    projectRef.current = restored;
    setProject(restored);
    setSelection(EMPTY_SELECTION);
    setDirty((d) => d + 1);
    setHistoryTick((t) => t + 1);
  }, []);

  // ------------------------------------------------------------------ project

  const setSettings = useCallback(
    (patch: Partial<ProjectSettings>) => {
      commit(
        { ...projectRef.current, settings: { ...projectRef.current.settings, ...patch } },
        false,
      );
    },
    [commit],
  );

  const renameProject = useCallback(
    (name: string) => {
      commit({ ...projectRef.current, name: name.trim() || 'Untitled' }, true);
    },
    [commit],
  );

  const renameCircuit = useCallback(
    (name: string) => {
      editCircuit((c) => ({ ...c, name: name.trim() || c.name }));
    },
    [editCircuit],
  );

  const switchCircuit = useCallback(
    (id: string) => {
      commit({ ...projectRef.current, activeCircuitId: id }, false);
      setSelection(EMPTY_SELECTION);
    },
    [commit],
  );

  const addCircuit = useCallback(() => {
    const base = activeCircuit(projectRef.current);
    const existing = new Set(projectRef.current.circuits.map((c) => c.name));
    let n = 2;
    while (existing.has(`circuit ${n}`)) n += 1;
    const next = createCircuit(`circuit ${n}`);
    commit(
      {
        ...projectRef.current,
        circuits: [...projectRef.current.circuits, next],
        activeCircuitId: next.id,
      },
      true,
    );
    setSelection(EMPTY_SELECTION);
    void base;
  }, [commit]);

  const deleteCircuit = useCallback(
    (id: string) => {
      const p = projectRef.current;
      if (p.circuits.length <= 1) return;
      const remaining = p.circuits.filter((c) => c.id !== id);
      commit(
        {
          ...p,
          circuits: remaining,
          activeCircuitId: p.activeCircuitId === id ? remaining[0].id : p.activeCircuitId,
        },
        true,
      );
      setSelection(EMPTY_SELECTION);
    },
    [commit],
  );

  const newProject = useCallback(() => {
    const blank = createProject('Untitled');
    blank.settings = { ...defaultSettings };
    replaceProject(blank);
  }, [replaceProject]);

  const loadProject = useCallback(
    (value: unknown): boolean => {
      if (!isProject(value)) return false;
      replaceProject(migrateProject(value));
      return true;
    },
    [replaceProject],
  );

  const circuit = useMemo(() => activeCircuit(project), [project]);

  return {
    project,
    circuit,
    selection,
    tool,
    dirty,
    canUndo: undoStack.current.length > 0,
    canRedo: redoStack.current.length > 0,
    historyTick,
    setSelection,
    setTool,
    beginHistory,
    addComponent,
    moveBy,
    rotateSelection,
    mirrorSelection,
    setAttr,
    setLabel,
    addWire,
    removeSelection,
    duplicateSelection,
    undo,
    redo,
    setSettings,
    renameProject,
    renameCircuit,
    switchCircuit,
    addCircuit,
    deleteCircuit,
    newProject,
    loadProject,
  };
}

export type Editor = ReturnType<typeof useEditor>;
