import { describe, expect, it } from 'vitest';
import { migrateProject, nextRef, refPrefix, type Project } from './project';
import type { ComponentInstance } from './types';

function comp(kind: string, ref?: string): ComponentInstance {
  return {
    id: `${kind}_${ref ?? 'x'}`,
    kind,
    x: 0,
    y: 0,
    rot: 0,
    mirror: false,
    attrs: {},
    ref,
  };
}

describe('reference designators', () => {
  it('uses a mnemonic prefix for sources and indicators, U for everything else', () => {
    expect(refPrefix('led')).toBe('LED');
    expect(refPrefix('clock')).toBe('CLK');
    expect(refPrefix('and')).toBe('U');
    expect(refPrefix('dff')).toBe('U');
  });

  it('allocates the next free number for the part kind', () => {
    const comps = [comp('and', 'U1'), comp('or', 'U2'), comp('and', 'U7'), comp('led', 'LED1')];
    expect(nextRef(comps, 'and')).toBe('U8');
    expect(nextRef(comps, 'not')).toBe('U8');
    expect(nextRef(comps, 'led')).toBe('LED2');
  });

  it('starts at one for an empty circuit', () => {
    expect(nextRef([], 'and')).toBe('U1');
  });

  it('does not renumber when an earlier part is deleted', () => {
    // U2 and U3 survive the deletion of U1; the next gate must not reuse U1.
    const remaining = [comp('and', 'U2'), comp('and', 'U3')];
    expect(nextRef(remaining, 'and')).toBe('U4');
  });
});

describe('migrateProject', () => {
  it('backfills designators for components saved before they existed', () => {
    const project = {
      version: 1,
      name: 'legacy',
      activeCircuitId: 'c1',
      settings: {},
      circuits: [
        {
          id: 'c1',
          name: 'main',
          components: [
            { id: 'a', kind: 'and', x: 0, y: 0, rot: 0, mirror: false, attrs: {} },
            { id: 'b', kind: 'and', x: 4, y: 0, rot: 0, mirror: false, attrs: {} },
            { id: 'c', kind: 'led', x: 8, y: 0, rot: 0, mirror: false, attrs: {} },
          ],
          wires: [],
        },
      ],
    } as unknown as Project;

    const migrated = migrateProject(project);
    const refs = migrated.circuits[0].components.map((c) => c.ref);
    expect(refs).toEqual(['U1', 'U2', 'LED1']);
  });

  it('keeps designators that are already stored', () => {
    const project = {
      version: 1,
      name: 'p',
      activeCircuitId: 'c1',
      settings: {},
      circuits: [
        {
          id: 'c1',
          name: 'main',
          components: [{ id: 'a', kind: 'and', x: 0, y: 0, rot: 0, mirror: false, attrs: {}, ref: 'U9' }],
          wires: [],
        },
      ],
    } as unknown as Project;

    expect(migrateProject(project).circuits[0].components[0].ref).toBe('U9');
  });
});
