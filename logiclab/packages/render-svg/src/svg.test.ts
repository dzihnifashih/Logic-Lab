import { describe, expect, it } from 'vitest';
import { buildNetlist, intToBus, type CircuitInstance } from '@logiclab/core';
import { PART_REGISTRY } from '@logiclab/parts';
import { buildScene, busState, busText, lightTheme, printTheme } from '@logiclab/scene';
import { sceneToSvg, svgDataUrl } from './index';

function demo(): CircuitInstance {
  return {
    id: 'c1',
    name: 'demo',
    components: [
      { id: 'a', kind: 'input', x: 2, y: 2, rot: 0, mirror: false, attrs: { width: 1, value: 1 } },
      { id: 'g', kind: 'not', x: 8, y: 2, rot: 0, mirror: false, attrs: { width: 1 } },
      {
        id: 'l',
        kind: 'led',
        x: 15,
        y: 2,
        rot: 0,
        mirror: false,
        attrs: { width: 1 },
        label: 'lamp <1>',
      },
    ],
    wires: [
      { id: 'w1', pts: [{ x: 5, y: 2.5 }, { x: 6, y: 2.5 }, { x: 6, y: 3 }, { x: 7, y: 3 }] },
      { id: 'w2', pts: [{ x: 12, y: 3 }, { x: 13, y: 3 }, { x: 13, y: 2.5 }, { x: 14, y: 2.5 }] },
    ],
  };
}

describe('buildScene', () => {
  it('describes components, wires and signal state', () => {
    const circuit = demo();
    const nl = buildNetlist(circuit, PART_REGISTRY);
    const scene = buildScene(circuit, nl, { theme: lightTheme, symbolSet: 'ansi' });
    expect(scene.components).toHaveLength(3);
    expect(scene.wires).toHaveLength(2);
    expect(scene.bounds.w).toBeGreaterThan(10);
    expect(scene.theme.name).toBe('Light');
    const led = scene.components.find((c) => c.id === 'l');
    expect(led?.lamp).toBeDefined();
    expect(led?.category).toBe('io');
    expect(scene.wires.every((w) => w.state === 'low')).toBe(true);
  });

  it('formats buses for readouts', () => {
    expect(busText([1])).toBe('1');
    expect(busText([0])).toBe('0');
    expect(busText(intToBus(200, 8))).toBe('200');
    expect(busText(intToBus(0xbeef, 16))).toBe('BEEF');
    expect(busState([1, 0])).toBe('high');
    expect(busState([0, 0])).toBe('low');
    expect(busState(['X', 0])).toBe('x');
    expect(busState(['Z', 0])).toBe('z');
  });
});

describe('sceneToSvg', () => {
  it('emits a standalone SVG with every part and wire', () => {
    const circuit = demo();
    const nl = buildNetlist(circuit, PART_REGISTRY);
    const scene = buildScene(circuit, nl, { theme: printTheme, symbolSet: 'ansi' });
    const svg = sceneToSvg(scene, {
      titleBlock: { title: 'Test <&>', author: 'Ada' },
      padding: 1,
      busLabels: true,
    });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain('<path');
    expect(svg).toContain('Test &lt;&amp;&gt;');
    expect(svg).toContain('lamp &lt;1&gt;');
    expect(svg).toContain('#111827');
    expect(svg).not.toContain('undefined');
    expect(svg).not.toContain('NaN');
  });

  it('encodes SVGs as data URLs', () => {
    const url = svgDataUrl('<svg></svg>');
    expect(url.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(url).not.toContain('<');
  });
});
