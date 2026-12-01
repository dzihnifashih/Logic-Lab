import { describe, expect, it } from 'vitest';
import { PART_REGISTRY } from '@logiclab/parts';
import { buildNetlist } from './netlist';
import type { CircuitInstance, ComponentInstance, Point, WireInstance } from './types';

let counter = 0;

function comp(
  kind: string,
  x: number,
  y: number,
  attrs: Record<string, number | string | boolean> = {},
): ComponentInstance {
  counter += 1;
  return { id: `${kind}_${counter}`, kind, x, y, rot: 0, mirror: false, attrs };
}

function wire(...pts: Point[]): WireInstance {
  counter += 1;
  return { id: `w_${counter}`, pts };
}

function circuit(components: ComponentInstance[], wires: WireInstance[]): CircuitInstance {
  return { id: 'c', name: 'test', components, wires };
}

describe('buildNetlist', () => {
  it('connects two wires that share an endpoint', () => {
    const a = wire({ x: 0, y: 0 }, { x: 2, y: 0 });
    const b = wire({ x: 2, y: 0 }, { x: 4, y: 0 });
    const nl = buildNetlist(circuit([], [a, b]), PART_REGISTRY);
    expect(nl.wireNet.get(a.id)).toBe(nl.wireNet.get(b.id));
    expect(nl.nets.length).toBe(1);
  });

  it('does not connect wires that merely cross', () => {
    const horizontal = wire({ x: 0, y: 0 }, { x: 4, y: 0 });
    const vertical = wire({ x: 2, y: -2 }, { x: 2, y: 2 });
    const nl = buildNetlist(circuit([], [horizontal, vertical]), PART_REGISTRY);
    expect(nl.wireNet.get(horizontal.id)).not.toBe(nl.wireNet.get(vertical.id));
    expect(nl.nets.length).toBe(2);
  });

  it('connects a wire endpoint that lands on another wire', () => {
    const horizontal = wire({ x: 0, y: 0 }, { x: 4, y: 0 });
    const branch = wire({ x: 2, y: 0 }, { x: 2, y: 3 });
    const nl = buildNetlist(circuit([], [horizontal, branch]), PART_REGISTRY);
    expect(nl.wireNet.get(horizontal.id)).toBe(nl.wireNet.get(branch.id));
  });

  it('connects a pin that sits in the middle of a wire', () => {
    const input = comp('input', 2, 2);
    // The output pin of an input at (2,2) is at (5,2.5).
    const w = wire({ x: 3, y: 2.5 }, { x: 9, y: 2.5 });
    const nl = buildNetlist(circuit([input], [w]), PART_REGISTRY);
    const pinNet = nl.pinNet.get(input.id)?.get('out');
    expect(pinNet).toBeDefined();
    expect(pinNet).toBe(nl.wireNet.get(w.id));
  });

  it('does not connect a pin that misses the wire', () => {
    const input = comp('input', 2, 2);
    const w = wire({ x: 6, y: 2.5 }, { x: 9, y: 2.5 });
    const nl = buildNetlist(circuit([input], [w]), PART_REGISTRY);
    const pinNet = nl.pinNet.get(input.id)?.get('out');
    expect(pinNet).not.toBe(nl.wireNet.get(w.id));
  });

  it('joins a gate pin to a wire and reports net width from the drivers', () => {
    const input = comp('input', 2, 2, { width: 4 });
    const gate = comp('not', 8, 2, { width: 4 });
    const w = wire({ x: 5, y: 2.5 }, { x: 6, y: 2.5 }, { x: 6, y: 3 }, { x: 7, y: 3 });
    const nl = buildNetlist(circuit([input, gate], [w]), PART_REGISTRY);
    const net = nl.pinNet.get(input.id)?.get('out');
    expect(net).toBeDefined();
    expect(nl.nets[net as number].width).toBe(4);
    expect(nl.pinNet.get(gate.id)?.get('in0')).toBe(net);
  });
});
