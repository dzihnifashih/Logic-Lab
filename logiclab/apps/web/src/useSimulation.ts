import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CircuitInstance, Netlist } from '@logiclab/core';
import { Simulator } from '@logiclab/core';
import { busState, type SignalState } from '@logiclab/scene';

export interface SimStats {
  events: number;
  time: number;
  tick: number;
  unstable: number;
  components: number;
  nets: number;
}

/** One sampled moment of the simulation, for the chronogram. */
export interface Snapshot {
  tick: number;
  time: number;
  states: SignalState[];
}

const MAX_SNAPSHOTS = 512;

/** Clock level for a given half-cycle count. */
function clockLevel(tick: number, period: number): 0 | 1 {
  const half = Math.max(1, Math.round(period / 2));
  return Math.floor(tick / half) % 2 === 0 ? 0 : 1;
}

function applyClocks(sim: Simulator, circuit: CircuitInstance, tick: number): void {
  for (const inst of circuit.components) {
    if (inst.kind !== 'clock') continue;
    if (!sim.netlist.compById.has(inst.id)) continue;
    const period = typeof inst.attrs.period === 'number' ? inst.attrs.period : 2;
    sim.setSource(inst.id, [clockLevel(tick, period)]);
  }
}

/**
 * Owns the simulator instance and the virtual clock.
 *
 * The simulator is rebuilt whenever the netlist changes shape; the clock phase
 * and user-toggled inputs are re-applied on top of the fresh instance so the
 * circuit keeps running while it is edited.
 */
export function useSimulation(circuit: CircuitInstance, netlist: Netlist, clockMs: number) {
  const simRef = useRef<Simulator | null>(null);
  const inputRef = useRef<Map<string, 0 | 1>>(new Map());
  const tickRef = useRef(0);
  const circuitRef = useRef(circuit);
  circuitRef.current = circuit;
  const snapshotsRef = useRef<Snapshot[]>([]);

  const [epoch, setEpoch] = useState(0);
  const [changedNets, setChangedNets] = useState<number[]>([]);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [stats, setStats] = useState<SimStats>({
    events: 0,
    time: 0,
    tick: 0,
    unstable: 0,
    components: 0,
    nets: 0,
  });

  const publish = useCallback((sim: Simulator, changed: number[]) => {
    setChangedNets(changed);

    const states: SignalState[] = new Array(sim.netlist.nets.length);
    for (let i = 0; i < sim.netlist.nets.length; i++) {
      states[i] = sim.isUnstable(i) ? 'x' : busState(sim.value(i));
    }
    const history = snapshotsRef.current;
    history.push({ tick: tickRef.current, time: sim.now, states });
    if (history.length > MAX_SNAPSHOTS) history.splice(0, history.length - MAX_SNAPSHOTS);
    setSnapshots(history.slice());

    setStats({
      events: sim.lastSettleEvents,
      time: sim.now,
      tick: tickRef.current,
      unstable: sim.unstable.size,
      components: sim.netlist.components.length,
      nets: sim.netlist.nets.length,
    });
    setEpoch((e) => e + 1);
  }, []);

  /** Take the nets that changed during the last settle, for pulse animation. */
  const collectChanged = useCallback((sim: Simulator, fromIndex: number): number[] => {
    const start = sim.trace.length < fromIndex ? 0 : fromIndex;
    const seen = new Set<number>();
    for (let i = start; i < sim.trace.length; i++) seen.add(sim.trace[i].netId);
    return [...seen];
  }, []);

  const rebuild = useCallback(() => {
    const sim = new Simulator(netlist);
    sim.settle();
    for (const [id, value] of inputRef.current) {
      if (sim.netlist.compById.has(id)) sim.setSource(id, [value]);
    }
    snapshotsRef.current = [];
    applyClocks(sim, circuitRef.current, tickRef.current);
    const before = sim.trace.length;
    sim.settle();
    simRef.current = sim;
    publish(sim, collectChanged(sim, before));
  }, [netlist, publish, collectChanged]);

  useEffect(() => {
    rebuild();
  }, [rebuild]);

  const step = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    tickRef.current += 1;
    applyClocks(sim, circuitRef.current, tickRef.current);
    const before = sim.trace.length;
    sim.settle();
    publish(sim, collectChanged(sim, before));
  }, [publish, collectChanged]);

  const reset = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    inputRef.current.clear();
    tickRef.current = 0;
    snapshotsRef.current = [];
    sim.reset();
    const before = sim.trace.length;
    applyClocks(sim, circuitRef.current, tickRef.current);
    sim.settle();
    publish(sim, collectChanged(sim, before));
  }, [publish, collectChanged]);

  const setInput = useCallback(
    (compId: string, value: 0 | 1) => {
      const sim = simRef.current;
      if (!sim) return;
      inputRef.current.set(compId, value);
      sim.setSource(compId, [value]);
      const before = sim.trace.length;
      sim.settle();
      publish(sim, collectChanged(sim, before));
    },
    [publish, collectChanged],
  );

  const toggleInput = useCallback(
    (compId: string) => {
      const sim = simRef.current;
      if (!sim) return;
      const known = inputRef.current.get(compId);
      const current = known ?? (sim.getSource(compId)?.[0] === 1 ? 1 : 0);
      setInput(compId, current === 1 ? 0 : 1);
    },
    [setInput],
  );

  const pressButton = useCallback(
    (compId: string, pressed: boolean) => {
      setInput(compId, pressed ? 1 : 0);
    },
    [setInput],
  );

  const clearHistory = useCallback(() => {
    snapshotsRef.current = [];
    setSnapshots([]);
  }, []);

  const pulseInterval = useMemo(() => Math.max(16, clockMs / 2 / speed), [clockMs, speed]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(step, pulseInterval);
    return () => window.clearInterval(id);
  }, [running, pulseInterval, step]);

  return {
    sim: simRef,
    epoch,
    changedNets,
    running,
    setRunning,
    speed,
    setSpeed,
    stats,
    snapshots,
    step,
    reset,
    setInput,
    toggleInput,
    pressButton,
    clearHistory,
    pulseInterval,
  };
}

export type Simulation = ReturnType<typeof useSimulation>;
