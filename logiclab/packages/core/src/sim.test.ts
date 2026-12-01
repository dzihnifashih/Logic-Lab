import { describe, expect, it } from 'vitest';
import { PART_REGISTRY } from '@logiclab/parts';
import { buildNetlist } from './netlist';
import { Simulator } from './sim';
import type { CircuitInstance, ComponentInstance, WireInstance } from './types';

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

function wire(...pts: { x: number; y: number }[]): WireInstance {
  counter += 1;
  return { id: `w_${counter}`, pts };
}

function circuit(components: ComponentInstance[], wires: WireInstance[]): CircuitInstance {
  return { id: 'c', name: 'test', components, wires };
}

/** Input pin at (2,2) drives a wire towards (7,2.5), feeding an AND at (8,2). */
function andCircuit(attrsA = 1, attrsB = 1) {
  const a = comp('input', 2, 2, { value: attrsA });
  const b = comp('input', 2, 4, { value: attrsB });
  const gate = comp('and', 8, 2);
  const wa = wire({ x: 5, y: 2.5 }, { x: 7, y: 2.5 });
  const wb = wire({ x: 5, y: 4.5 }, { x: 6, y: 4.5 }, { x: 6, y: 3.5 }, { x: 7, y: 3.5 });
  const nl = buildNetlist(circuit([a, b, gate], [wa, wb]), PART_REGISTRY);
  const sim = new Simulator(nl);
  sim.settle();
  const outNet = nl.pinNet.get(gate.id)?.get('out') as number;
  return { sim, nl, a, b, gate, outNet };
}

describe('Simulator', () => {
  it('evaluates an AND gate from its inputs', () => {
    const { sim, outNet } = andCircuit(1, 1);
    expect(sim.value(outNet)).toEqual([1]);
  });

  it('propagates input changes through the netlist', () => {
    const { sim, a, outNet } = andCircuit(1, 1);
    sim.setSource(a.id, [0]);
    sim.settle();
    expect(sim.value(outNet)).toEqual([0]);
  });

  it('keeps a D flip-flop value between clock edges', () => {
    const d = comp('input', 2, 2, { value: 1 });
    const clk = comp('input', 2, 4, { value: 0 });
    const dff = comp('dff', 8, 2);
    const wd = wire({ x: 5, y: 2.5 }, { x: 7, y: 2.5 });
    const wc = wire({ x: 5, y: 4.5 }, { x: 6, y: 4.5 }, { x: 6, y: 3.5 }, { x: 7, y: 3.5 });
    const nl = buildNetlist(circuit([d, clk, dff], [wd, wc]), PART_REGISTRY);
    const sim = new Simulator(nl);
    sim.settle();
    const qNet = nl.pinNet.get(dff.id)?.get('q') as number;

    expect(sim.value(qNet)).toEqual([0]);

    sim.setSource(clk.id, [1]);
    sim.settle();
    expect(sim.value(qNet)).toEqual([1]);

    sim.setSource(clk.id, [0]);
    sim.settle();
    expect(sim.value(qNet)).toEqual([1]);

    sim.setSource(d.id, [0]);
    sim.settle();
    expect(sim.value(qNet)).toEqual([1]);

    sim.setSource(clk.id, [1]);
    sim.settle();
    expect(sim.value(qNet)).toEqual([0]);
  });

  it('flags a combinational loop as unstable', () => {
    const not = comp('not', 4, 4);
    // Output at (8,5) wrapped back to the input at (3,5).
    const feedback = wire({ x: 8, y: 5 }, { x: 3, y: 5 });
    const nl = buildNetlist(circuit([not], [feedback]), PART_REGISTRY);
    const sim = new Simulator(nl, { maxEvents: 4000, unstableThreshold: 8 });
    sim.settle();
    expect(sim.budgetExceeded).toBe(true);
    expect(sim.unstable.size).toBeGreaterThan(0);
  });

  it('records a trace for changed nets', () => {
    const { sim, a } = andCircuit(1, 1);
    const before = sim.trace.length;
    sim.setSource(a.id, [0]);
    sim.settle();
    const tail = sim.traceSince(sim.now);
    expect(tail.length).toBeGreaterThan(0);
    expect(sim.trace.length).toBeGreaterThan(before);
  });
});
