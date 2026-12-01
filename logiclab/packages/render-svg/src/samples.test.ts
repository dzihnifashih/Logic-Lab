import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { Simulator, buildNetlist } from '@logiclab/core';
import { PART_REGISTRY } from '@logiclab/parts';
import { buildScene, printTheme } from '@logiclab/scene';
import { sceneToSvg } from './index';
import { createSampleProject } from '../../../apps/web/src/sample';

/**
 * Renders every demo circuit through the print pipeline.
 *
 * The SVGs are written to the OS temp folder so they can be opened in a browser
 * for a visual check; the assertions guard the properties that matter for print.
 */
describe('demo circuits', () => {
  it('renders every sample circuit as clean vector output', () => {
    const outDir = join(tmpdir(), 'logiclab-samples');
    mkdirSync(outDir, { recursive: true });
    const project = createSampleProject();

    expect(project.circuits.length).toBeGreaterThanOrEqual(4);

    for (const circuit of project.circuits) {
      const netlist = buildNetlist(circuit, PART_REGISTRY);
      const sim = new Simulator(netlist);
      sim.settle();

      // Every pin that was wired up must land on a net.
      for (const comp of circuit.components) {
        const pins = netlist.compById.get(comp.id)?.pins ?? [];
        for (const pin of pins) {
          expect(
            netlist.pinNet.get(comp.id)?.get(pin.id),
            `${circuit.name}: ${comp.kind}.${pin.id} is unwired`,
          ).toBeDefined();
        }
      }

      const scene = buildScene(circuit, netlist, {
        theme: printTheme,
        symbolSet: 'ansi',
        sim,
        showBusLabels: true,
      });
      const svg = sceneToSvg(scene, {
        padding: 2.5,
        grid: false,
        smoothWires: false,
        busLabels: true,
        paper: 'a4',
        orientation: 'landscape',
        titleBlock: { title: circuit.name, author: 'LogicLab' },
      });

      expect(svg).not.toContain('NaN');
      expect(svg).not.toContain('undefined');
      expect(svg.match(/<path /g)?.length ?? 0).toBeGreaterThan(circuit.components.length);
      writeFileSync(join(outDir, `${circuit.name}.svg`), svg, 'utf8');
    }
  });

  it('simulates the half adder truth table', () => {
    const project = createSampleProject();
    const circuit = project.circuits.find((c) => c.name === 'half-adder');
    if (!circuit) throw new Error('missing half-adder sample');
    const netlist = buildNetlist(circuit, PART_REGISTRY);
    const sim = new Simulator(netlist);
    sim.settle();

    const a = circuit.components.find((c) => c.kind === 'input' && c.label === 'A');
    const b = circuit.components.find((c) => c.kind === 'input' && c.label === 'B');
    const xor = circuit.components.find((c) => c.kind === 'xor');
    const and = circuit.components.find((c) => c.kind === 'and');
    if (!a || !b || !xor || !and) throw new Error('missing parts');

    const sumNet = netlist.pinNet.get(xor.id)?.get('out') as number;
    const carryNet = netlist.pinNet.get(and.id)?.get('out') as number;

    const cases: [0 | 1, 0 | 1, 0 | 1, 0 | 1][] = [
      [0, 0, 0, 0],
      [1, 0, 1, 0],
      [0, 1, 1, 0],
      [1, 1, 0, 1],
    ];

    for (const [av, bv, sum, carry] of cases) {
      sim.setSource(a.id, [av]);
      sim.setSource(b.id, [bv]);
      sim.settle();
      expect(sim.value(sumNet), `sum for ${av}+${bv}`).toEqual([sum]);
      expect(sim.value(carryNet), `carry for ${av}+${bv}`).toEqual([carry]);
    }
  });

  it('toggles the blinker flip-flop on every clock edge', () => {
    const project = createSampleProject();
    const circuit = project.circuits.find((c) => c.name === 'blinker');
    if (!circuit) throw new Error('missing blinker sample');
    const netlist = buildNetlist(circuit, PART_REGISTRY);
    const sim = new Simulator(netlist);
    const clk = circuit.components.find((c) => c.kind === 'clock');
    const dff = circuit.components.find((c) => c.kind === 'dff');
    if (!clk || !dff) throw new Error('missing parts');
    const qNet = netlist.pinNet.get(dff.id)?.get('q') as number;

    sim.setSource(clk.id, [0]);
    sim.settle();
    const first = sim.value(qNet)[0];

    sim.setSource(clk.id, [1]);
    sim.settle();
    const second = sim.value(qNet)[0];
    expect(second).not.toBe(first);

    sim.setSource(clk.id, [0]);
    sim.settle();
    sim.setSource(clk.id, [1]);
    sim.settle();
    expect(sim.value(qNet)[0]).toBe(first);
  });
});
