import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Netlist } from '@logiclab/core';
import type { Scene, SignalState } from '@logiclab/scene';
import type { Snapshot } from '../useSimulation';

interface Props {
  snapshots: Snapshot[];
  netlist: Netlist;
  scene: Scene;
  /** Net ids currently traced, chosen by the user. */
  tracked: number[];
  onToggleTrack: (netId: number) => void;
  onClear: () => void;
}

const ROW_H = 26;
const LABEL_W = 148;
const MIN_COL_W = 4;
const TOP = 26;
const RIGHT_PAD = 40;
/** Height of the panel header, so the panel can size itself to the plot. */
const HEAD_H = 42;
/** The panel's top border, which sits inside its box-sizing height. */
const PANEL_BORDER = 1;

/** Vertical extent the traces need for a given number of rows. */
function plotHeight(rows: number): number {
  return TOP + Math.max(1, rows) * ROW_H + 12;
}

/**
 * Hue identifies the signal; stroke weight still encodes the level. That keeps
 * the chronogram readable in colour while preserving the canvas rule that weight
 * is the primary cue.
 */
const ROW_HUES = ['#2563eb', '#dc2626', '#0f172a', '#7c3aed', '#059669', '#b45309', '#0369a1', '#be123c'];

function labelFor(netId: number, scene: Scene, netlist: Netlist): string {
  const drivers = netlist.nets[netId]?.drivers ?? [];
  if (drivers.length > 0) {
    const d = drivers[0];
    const comp = scene.components.find((c) => c.id === d.compId);
    // Prefer the user's own name, then the designator, then the bare kind. The
    // designator matters here: two gates of the same kind must not both read
    // "Counter" in the row labels.
    const base = comp?.label ?? comp?.designator ?? comp?.kind ?? d.compId.split('_')[0];
    // A source's only output is just "out"; "A.out" reads worse than "A".
    return d.pinId === 'out' ? base : `${base}.${d.pinId}`;
  }
  // No driver: an undriven input or a floating net. Name it after the pin it
  // reaches, so two inputs of the same part do not both read "Counter".
  for (const comp of scene.components) {
    const pin = comp.pins.find((p) => p.netId === netId);
    if (!pin) continue;
    const base = comp.label ?? comp.designator ?? comp.kind;
    return `${base}.${pin.id}`;
  }
  return `net ${netId}`;
}

const STATE_LABEL: Record<SignalState, string> = {
  high: '1',
  low: '0',
  x: 'X',
  z: 'Z',
};

/** Track the rendered width of the panel so the traces fill it. */
function useElementWidth(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

export function Waveform({ snapshots, netlist, scene, tracked }: Props) {
  const [containerRef, containerWidth] = useElementWidth();

  const rows = useMemo(
    () =>
      tracked
        .filter((id) => id < netlist.nets.length)
        .map((id) => ({
          id,
          label: labelFor(id, scene, netlist),
          busWidth: netlist.nets[id]?.width ?? 1,
        })),
    [tracked, netlist, scene],
  );

  const plotW = Math.max(120, containerWidth - LABEL_W - RIGHT_PAD);
  const samples = snapshots.length;
  // Show the most recent samples that fit. Keeping a fixed pixels-per-sample
  // would leave the right of the panel empty after a short run.
  const visible = samples > 0 ? Math.min(samples, Math.max(2, Math.floor(plotW / MIN_COL_W))) : 0;
  const colW = visible > 0 ? plotW / visible : MIN_COL_W;
  const view = visible > 0 ? snapshots.slice(samples - visible) : [];
  const width = LABEL_W + plotW + RIGHT_PAD;
  const height = plotHeight(rows.length);
  const startTime = view[0]?.tick ?? 0;
  const endTime = view[view.length - 1]?.tick ?? 0;

  const empty = samples === 0 || rows.length === 0;

  return (
    <div ref={containerRef} style={{ minHeight: 0 }}>
      {samples === 0 ? (
        <div className="wave-empty">
          No samples yet. Press <strong>Run</strong> or <strong>Step</strong> to record the nets you
          are tracing.
        </div>
      ) : rows.length === 0 ? (
        <div className="wave-empty">
          Nothing traced. Select a part or wire, then press <kbd>T</kbd> to add its nets.
        </div>
      ) : null}

      {!empty && (
        <svg className="wave-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Signal chronogram">
          {/* Time ruler across the top of the plot. */}
          {(endTime > startTime ? [0, 0.25, 0.5, 0.75, 1] : [0]).map((f) => {
            const x = LABEL_W + f * plotW;
            const t = startTime + (endTime - startTime) * f;
            return (
              <g key={`t${f}`}>
                <line
                  x1={x}
                  x2={x}
                  y1={TOP - 4}
                  y2={height - 4}
                  stroke={scene.theme.grid}
                  strokeWidth={1}
                />
                <text
                  x={f === 1 ? x - 3 : x + 3}
                  y={TOP - 8}
                  fontSize={9}
                  textAnchor={f === 1 ? 'end' : 'start'}
                  fill={scene.theme.text.muted}
                  fontFamily="var(--font-mono)"
                >
                  {Math.round(t)}
                </text>
              </g>
            );
          })}

          {rows.map((row, r) => {
            const y = TOP + r * ROW_H;
            const high = y + 7;
            const low = y + ROW_H - 8;
            const mid = (high + low) / 2;
            const segments: string[] = [];
            let prev: SignalState | null = null;
            let startX = LABEL_W;
            const hue = ROW_HUES[r % ROW_HUES.length];

            const levelOf = (s: SignalState) => (s === 'high' ? high : s === 'low' ? low : mid);

            view.forEach((snap, i) => {
              const state = snap.states[row.id] ?? 'low';
              const x = LABEL_W + i * colW;
              if (prev === null) {
                startX = x;
              } else if (state !== prev) {
                segments.push(`M${startX},${levelOf(prev)} L${x},${levelOf(prev)}`);
                segments.push(`M${x},${levelOf(prev)} L${x},${levelOf(state)}`);
                startX = x;
              }
              prev = state;
            });
            const endX = LABEL_W + plotW;
            const last = (view[view.length - 1]?.states[row.id] ?? 'low') as SignalState;
            segments.push(`M${startX},${levelOf(last)} L${endX},${levelOf(last)}`);

            const dashed = last === 'x' || last === 'z';
            const shortLabel = row.label.length > 18 ? `${row.label.slice(0, 17)}…` : row.label;
            const value = STATE_LABEL[last];

            return (
              <g key={row.id}>
                <title>{`${row.label}${row.busWidth > 1 ? ` (${row.busWidth} bits)` : ''}`}</title>
                <rect
                  x={0}
                  y={y + 1}
                  width={width}
                  height={ROW_H - 2}
                  fill={r % 2 === 0 ? scene.theme.grid : 'transparent'}
                  opacity={0.22}
                />

                {/* Signal identity: a hue bar plus its name, never a colour-only cue. */}
                <rect x={4} y={mid - 7} width={3} height={14} rx={1.5} fill={hue} />
                <text x={13} y={mid + 3.5} className="wave-row-label">
                  {shortLabel}
                </text>
                <text
                  x={LABEL_W - 10}
                  y={mid + 3.5}
                  fontSize={9}
                  textAnchor="end"
                  fill={scene.theme.text.muted}
                >
                  {row.busWidth}b
                </text>

                <path
                  d={segments.join(' ')}
                  fill="none"
                  stroke={hue}
                  strokeWidth={last === 'high' ? 2.1 : 1.3}
                  strokeDasharray={dashed ? '3 2' : undefined}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />

                {/* Current value badge, mirroring the inspector readout. */}
                <rect
                  x={endX + 8}
                  y={mid - 8}
                  width={24}
                  height={16}
                  rx={3}
                  fill={hue}
                  fillOpacity={last === 'high' ? 0.14 : 0.07}
                  stroke={hue}
                  strokeOpacity={last === 'high' ? 0.45 : 0.22}
                />
                <text
                  x={endX + 20}
                  y={mid + 3.5}
                  fontSize={10}
                  fontWeight={600}
                  textAnchor="middle"
                  fill={last === 'high' ? hue : scene.theme.text.secondary}
                >
                  {value}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

export function WaveformPanel(props: Props & { onClose: () => void }) {
  const last = props.snapshots[props.snapshots.length - 1];
  // Size to the content: a two-signal chronogram should not leave a third of
  // the panel empty, but eight signals should not shrink the canvas either.
  // The header plus the plot must both fit, or the last trace gets clipped.
  const rows = Math.max(1, props.tracked.length);
  const height = Math.min(360, PANEL_BORDER + HEAD_H + plotHeight(rows));
  return (
    <section className="wave-panel" style={{ height }}>
      <div className="wave-head">
        <span className="panel-title">Chronogram</span>
        <span className="chip">{props.tracked.length} net{props.tracked.length === 1 ? '' : 's'}</span>
        <span className="chip">{props.snapshots.length} sample{props.snapshots.length === 1 ? '' : 's'}</span>
        {last && (
          <span className="wave-meta">
            t = {last.tick} ticks · {props.snapshots.length} of 512 retained
          </span>
        )}
        <span style={{ flex: 1 }} />
        <span className="hint" style={{ margin: 0, fontSize: 11 }}>
          Select a wire or pin, then <kbd>T</kbd> to add it
        </span>
        <button className="ghost" onClick={props.onClear} disabled={props.snapshots.length === 0}>
          Clear
        </button>
        <button className="icon" onClick={props.onClose} title="Hide chronogram">
          ✕
        </button>
      </div>
      <div className="wave-body">
        <Waveform {...props} />
      </div>
    </section>
  );
}
