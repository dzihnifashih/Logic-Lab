import { useRef } from 'react';
import type { Editor } from '../useEditor';
import type { Simulation } from '../useSimulation';

interface Props {
  editor: Editor;
  sim: Simulation;
  uiTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  onToggleSymbols: () => void;
  onPrint: () => void;
  onOpen: (file: File) => void;
  onSave: () => void;
  onNew: () => void;
}

function Icon({ d, size = 15 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

const ICONS = {
  play: 'M8 5.5v13l11-6.5z',
  pause: 'M9 5v14M15 5v14',
  step: 'M5 5.5v13l9-6.5zM18 5v14',
  reset: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
  new: 'M12 5v14M5 12h14',
  open: 'M3 7h6l2 2h10v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  save: 'M5 3h11l3 3v15H5zM8 3v6h7V3M8 14h8v7H8z',
  print: 'M7 8V3h10v5M7 17H5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-2M7 13h10v8H7z',
  undo: 'M9 7H4v-5M4 7a8 8 0 1 1 1.5 9.5',
  redo: 'M15 7h5v-5M20 7a8 8 0 1 0-1.5 9.5',
  sun: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
};

export function Toolbar({
  editor,
  sim,
  uiTheme,
  onToggleTheme,
  onToggleSymbols,
  onPrint,
  onOpen,
  onSave,
  onNew,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const circuit = editor.circuit;

  return (
    <header className="toolbar">
      <div className="brand">
        <div className="brand-mark">LL</div>
        <div>
          <div className="brand-name">
            Logic<span>Lab</span>
          </div>
          <div className="brand-sub">digital logic studio</div>
        </div>
      </div>

      <div className="toolbar-group">
        <button className="icon" title="New project" onClick={onNew}>
          <Icon d={ICONS.new} />
        </button>
        <button className="icon" title="Open project (.json)" onClick={() => fileRef.current?.click()}>
          <Icon d={ICONS.open} />
        </button>
        <button className="icon" title="Save project (.json)" onClick={onSave}>
          <Icon d={ICONS.save} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json,.logiclab"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onOpen(file);
            e.target.value = '';
          }}
        />
      </div>

      <div className="toolbar-sep" />

      <div className="toolbar-group">
        <button
          className="icon"
          title="Undo (Ctrl+Z)"
          disabled={!editor.canUndo}
          onClick={() => editor.undo()}
        >
          <Icon d={ICONS.undo} />
        </button>
        <button
          className="icon"
          title="Redo (Ctrl+Y)"
          disabled={!editor.canRedo}
          onClick={() => editor.redo()}
        >
          <Icon d={ICONS.redo} />
        </button>
      </div>

      <div className="toolbar-sep" />

      <div className="sim-cluster">
        <button
          className={`run-btn ${sim.running ? 'stop' : ''}`}
          title={sim.running ? 'Pause simulation' : 'Run simulation'}
          onClick={() => sim.setRunning(!sim.running)}
        >
          <Icon d={sim.running ? ICONS.pause : ICONS.play} size={13} />
          {sim.running ? 'Pause' : 'Run'}
        </button>
        <button className="icon" title="Advance one clock half-cycle" onClick={() => sim.step()}>
          <Icon d={ICONS.step} />
        </button>
        <button className="icon" title="Reset all state" onClick={() => sim.reset()}>
          <Icon d={ICONS.reset} />
        </button>
        <div className="speed">
          <input
            type="range"
            min={0.25}
            max={8}
            step={0.25}
            value={sim.speed}
            aria-label="Simulation speed"
            onChange={(e) => sim.setSpeed(Number(e.target.value))}
            title={`Speed ×${sim.speed}`}
          />
          <span className="speed-value">×{sim.speed}</span>
        </div>
      </div>

      <div className="toolbar-spacer" />

      <div className="toolbar-group">
        <select
          value={circuit.id}
          aria-label="Active circuit"
          style={{ width: 160 }}
          onChange={(e) => editor.switchCircuit(e.target.value)}
        >
          {editor.project.circuits.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button className="icon" title="Add circuit" onClick={() => editor.addCircuit()}>
          <Icon d={ICONS.plus} size={14} />
        </button>
        <button
          className="icon"
          title="Delete this circuit"
          disabled={editor.project.circuits.length <= 1}
          onClick={() => editor.deleteCircuit(circuit.id)}
        >
          <Icon d={ICONS.trash} size={14} />
        </button>
      </div>

      <div className="toolbar-sep" />

      <button className="ghost" onClick={onToggleSymbols} title="Cycle between ANSI and IEC symbols">
        {editor.project.settings.symbolSet.toUpperCase()}
      </button>
      <button className="icon" onClick={onToggleTheme} title="Toggle light/dark canvas">
        <Icon d={uiTheme === 'light' ? ICONS.moon : ICONS.sun} />
      </button>
      <button className="primary" onClick={onPrint} title="Print or export as vector SVG">
        <Icon d={ICONS.print} size={14} />
        Print
      </button>
    </header>
  );
}
