import {
  FORMAT_VERSION,
  defaultSettings,
  localToWorld,
  nextRef,
  uid,
  type CircuitInstance,
  type ComponentInstance,
  type Point,
  type Project,
  type WireInstance,
} from '@logiclab/core';
import { defaultAttrs, getPart } from '@logiclab/parts';
import { routeOrtho } from '@logiclab/scene';

interface Build {
  comps: ComponentInstance[];
  wires: WireInstance[];
}

function makeBuild(): Build {
  return { comps: [], wires: [] };
}

function place(
  build: Build,
  kind: string,
  x: number,
  y: number,
  label?: string,
  attrs: Record<string, number | string | boolean> = {},
): ComponentInstance {
  const inst: ComponentInstance = {
    id: uid(kind),
    kind,
    x,
    y,
    rot: 0,
    mirror: false,
    attrs: { ...defaultAttrs(kind), ...attrs },
    label,
    ref: nextRef(build.comps, kind),
  };
  build.comps.push(inst);
  return inst;
}

/** World position of one of a component's pins, resolved from its real geometry. */
function pin(inst: ComponentInstance, pinId: string): Point {
  const def = getPart(inst.kind);
  if (!def) throw new Error(`unknown part ${inst.kind}`);
  const size = def.size(inst.attrs);
  const geometry = def.pins(inst.attrs).find((p) => p.id === pinId);
  if (!geometry) throw new Error(`${inst.kind} has no pin ${pinId}`);
  return localToWorld(inst, size, geometry.lx, geometry.ly);
}

function connect(build: Build, ...pts: Point[]): void {
  const routed = pts.length === 2 ? routeOrtho(pts[0], pts[1]) : pts;
  build.wires.push({ id: uid('wire'), pts: routed, style: 'ortho' });
}

/** Branch off an existing point, keeping the two wires sharing a vertex. */
function branch(build: Build, from: Point, fork: Point, ...rest: Point[]): Point {
  connect(build, from, fork, ...rest);
  return fork;
}

function finish(name: string, build: Build): CircuitInstance {
  return { id: uid('circ'), name, components: build.comps, wires: build.wires };
}

/** A + B with sum and carry lamps, wired pin-to-pin so it always connects. */
function halfAdder(): CircuitInstance {
  const b = makeBuild();
  const a = place(b, 'input', 2, 4, 'A', { value: 1 });
  const bb = place(b, 'input', 2, 8, 'B', { value: 0 });
  const xor = place(b, 'xor', 10, 4, 'Sum');
  const and = place(b, 'and', 10, 9, 'Carry');
  const ledSum = place(b, 'led', 18, 4.5, 'Σ');
  const ledCarry = place(b, 'led', 18, 9.5, 'Cout');

  const aOut = pin(a, 'out');
  const bOut = pin(bb, 'out');

  // A fans out at (6, 4.5) to both gates.
  const aFork = branch(b, aOut, { x: 6, y: aOut.y }, { x: 6, y: pin(xor, 'in0').y }, pin(xor, 'in0'));
  connect(b, aFork, { x: 6, y: pin(and, 'in0').y }, pin(and, 'in0'));

  // B fans out at (7, 8.5) to both gates.
  const bFork = branch(b, bOut, { x: 7, y: bOut.y }, { x: 7, y: pin(xor, 'in1').y }, pin(xor, 'in1'));
  connect(b, bFork, { x: 7, y: pin(and, 'in1').y }, pin(and, 'in1'));

  connect(b, pin(xor, 'out'), pin(ledSum, 'in0'));
  connect(b, pin(and, 'out'), pin(ledCarry, 'in0'));

  return finish('half-adder', b);
}

/** Clock driving a D flip-flop wired to toggle itself, with an output lamp. */
function blinker(): CircuitInstance {
  const b = makeBuild();
  const clk = place(b, 'clock', 3, 6, '1 Hz', { period: 2 });
  const dff = place(b, 'dff', 13, 6, 'Toggle');
  const led = place(b, 'led', 22, 6, 'Blink');

  const clkOut = pin(clk, 'out');
  const d = pin(dff, 'd');
  const q = pin(dff, 'q');
  const qn = pin(dff, 'qn');
  const ck = pin(dff, 'clk');

  connect(b, clkOut, { x: 9, y: clkOut.y }, { x: 9, y: ck.y }, ck);
  // Feed the inverted output back into D: this makes it toggle every clock edge.
  connect(b, qn, { x: 15, y: qn.y }, { x: 15, y: d.y }, d);
  connect(b, q, pin(led, 'in0'));

  return finish('blinker', b);
}

/** Gate playground: two inputs driving an AND and an OR lamp side by side. */
function gates(): CircuitInstance {
  const b = makeBuild();
  const a = place(b, 'input', 2, 3, 'A', { value: 1 });
  const bb = place(b, 'input', 2, 9, 'B', { value: 1 });
  const and = place(b, 'and', 10, 2, 'AND');
  const or = place(b, 'or', 10, 8, 'OR');
  const ledAnd = place(b, 'led', 18, 2.5, 'A·B');
  const ledOr = place(b, 'led', 18, 8.5, 'A+B');

  const aOut = pin(a, 'out');
  const bOut = pin(bb, 'out');

  const aFork = branch(b, aOut, { x: 6, y: aOut.y }, { x: 6, y: pin(and, 'in0').y }, pin(and, 'in0'));
  connect(b, aFork, { x: 6, y: pin(or, 'in0').y }, pin(or, 'in0'));

  const bFork = branch(b, bOut, { x: 7, y: bOut.y }, { x: 7, y: pin(or, 'in1').y }, pin(or, 'in1'));
  connect(b, bFork, { x: 7, y: pin(and, 'in1').y }, pin(and, 'in1'));

  connect(b, pin(and, 'out'), pin(ledAnd, 'in0'));
  connect(b, pin(or, 'out'), pin(ledOr, 'in0'));

  return finish('gates', b);
}

/** A four-bit counter driving a 4-bit probe, for bus-width demonstration. */
function counterDemo(): CircuitInstance {
  const b = makeBuild();
  const clk = place(b, 'clock', 2, 5, 'Clock', { period: 2 });
  const ctr = place(b, 'counter', 10, 4, 'Counter', { width: 4 });
  const probe = place(b, 'probe', 18, 4.5, 'Count', { width: 4 });

  const clkOut = pin(clk, 'out');
  const ck = pin(ctr, 'clk');
  connect(b, clkOut, { x: 8, y: clkOut.y }, { x: 8, y: ck.y }, ck);
  connect(b, pin(ctr, 'q'), pin(probe, 'in0'));

  return finish('counter', b);
}

export function createSampleProject(): Project {
  const circuits = [halfAdder(), blinker(), gates(), counterDemo()];
  return {
    version: FORMAT_VERSION,
    name: 'LogicLab demo',
    circuits,
    activeCircuitId: circuits[0].id,
    settings: { ...defaultSettings },
  };
}
