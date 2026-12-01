import { useEffect, useMemo, useRef, useState } from 'react';
import { buildNetlist } from '@logiclab/core';
import { PART_REGISTRY } from '@logiclab/parts';
import { buildScene, darkTheme, lightTheme, printTheme } from '@logiclab/scene';
import { sceneToSvg } from '@logiclab/render-svg';
import { CanvasView, type CameraApi } from './components/CanvasView';
import { Inspector } from './components/Inspector';
import { Palette } from './components/Palette';
import { Toolbar } from './components/Toolbar';
import { WaveformPanel } from './components/Waveform';
import { EMPTY_SELECTION, saveStored, useEditor } from './useEditor';
import { useSimulation } from './useSimulation';

export default function App() {
  const editor = useEditor();
  const { project, circuit, selection } = editor;

  const netlist = useMemo(() => buildNetlist(circuit, PART_REGISTRY), [circuit]);
  const sim = useSimulation(circuit, netlist, project.settings.clockMs);

  const theme =
    project.settings.theme === 'dark'
      ? darkTheme
      : project.settings.theme === 'print'
        ? printTheme
        : lightTheme;

  const scene = useMemo(
    () =>
      buildScene(circuit, netlist, {
        theme,
        symbolSet: project.settings.symbolSet,
        sim: sim.sim.current ?? undefined,
        showBusLabels: project.settings.showBusLabels,
      }),
    // sim.epoch is the value clock: values change with every simulation step.
    [circuit, netlist, theme, project.settings.symbolSet, project.settings.showBusLabels, sim.epoch],
  );

  const [status, setStatus] = useState('Ready. Drag a pin to another pin to wire things up.');
  const [printOpen, setPrintOpen] = useState(false);
  const [waveOpen, setWaveOpen] = useState(true);
  const [tracked, setTracked] = useState<number[]>([]);
  const cameraApi = useRef<CameraApi | null>(null);
  const uiTheme = project.settings.theme === 'dark' ? 'dark' : 'light';

  useEffect(() => {
    document.documentElement.dataset.uiTheme = uiTheme;
  }, [uiTheme]);

  useEffect(() => {
    if (!new URLSearchParams(location.search).has('debug')) return;
    let el = document.getElementById('app-debug');
    if (!el) {
      el = document.createElement('pre');
      el.id = 'app-debug';
      document.body.appendChild(el);
    }
    el.textContent = JSON.stringify({
      epoch: sim.epoch,
      stats: sim.stats,
      snapshots: sim.snapshots.length,
      nets: netlist.nets.length,
      hasSim: Boolean(sim.sim.current),
    });
  });

  // --------------------------------------------------------- chronogram nets

  /** Every net touched by the current selection, so "trace selection" is one key. */
  const selectionNets = useMemo(() => {
    const nets = new Set<number>();
    for (const id of selection.comps) {
      const comp = scene.components.find((c) => c.id === id);
      for (const p of comp?.pins ?? []) if (p.netId !== undefined) nets.add(p.netId);
    }
    for (const id of selection.wires) {
      const wire = scene.wires.find((w) => w.id === id);
      if (wire) nets.add(wire.netId);
    }
    return [...nets];
  }, [selection, scene]);

  const toggleTrack = (netId: number) => {
    setTracked((prev) => (prev.includes(netId) ? prev.filter((n) => n !== netId) : [...prev, netId]));
  };

  // Drop tracked nets that no longer exist after an edit.
  useEffect(() => {
    setTracked((prev) => prev.filter((id) => id < netlist.nets.length));
  }, [netlist]);

  useEffect(() => {
    if (!waveOpen) return;
    if (tracked.length > 0) return;
    // Seed the panel with the first few interesting nets so it is never empty.
    const seed = new Set<number>();
    for (const comp of scene.components) {
      if (comp.kind !== 'clock' && comp.kind !== 'input' && comp.kind !== 'button') continue;
      const out = comp.pins.find((p) => p.dir === 'out' && p.netId !== undefined);
      if (out?.netId !== undefined) seed.add(out.netId);
    }
    if (seed.size === 0) {
      for (const net of netlist.nets.slice(0, 3)) seed.add(net.id);
    }
    if (seed.size > 0) setTracked([...seed].slice(0, 6));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waveOpen, scene, netlist]);

  // ------------------------------------------------------------- autosave

  useEffect(() => {
    const id = window.setTimeout(() => saveStored(project), 350);
    return () => window.clearTimeout(id);
  }, [project]);

  // ------------------------------------------------------------- shortcuts

  const selectAll = () => {
    editor.setSelection({
      comps: circuit.components.map((c) => c.id),
      wires: circuit.wires.map((w) => w.id),
    });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod) {
        if (key === 'z') {
          event.preventDefault();
          if (event.shiftKey) editor.redo();
          else editor.undo();
        } else if (key === 'y') {
          event.preventDefault();
          editor.redo();
        } else if (key === 'd') {
          event.preventDefault();
          editor.duplicateSelection();
        } else if (key === 'a') {
          event.preventDefault();
          selectAll();
        } else if (key === 's') {
          event.preventDefault();
          downloadProject();
        }
        return;
      }

      switch (event.key) {
        case 'Delete':
        case 'Backspace':
          event.preventDefault();
          editor.removeSelection();
          break;
        case 'Escape':
          editor.setTool('select');
          break;
        case 'r':
          editor.rotateSelection(90);
          break;
        case 'R':
          editor.rotateSelection(-90);
          break;
        case 'm':
          editor.mirrorSelection();
          break;
        case 'w':
          editor.setTool('wire');
          break;
        case 'v':
          editor.setTool('select');
          break;
        case 'p':
          sim.setRunning(!sim.running);
          break;
        case 'f':
          cameraApi.current?.fit();
          break;
        case 't':
          if (selectionNets.length > 0) {
            setTracked((prev) => [...new Set([...prev, ...selectionNets])].slice(0, 12));
            setWaveOpen(true);
            setStatus(`Tracing ${selectionNets.length} net(s) in the chronogram.`);
          } else {
            setWaveOpen((v) => !v);
            setStatus('Chronogram toggled. Select a wire or pin and press T to trace it.');
          }
          break;
        case '?':
          setStatus(
            'Shortcuts: V select · W wire · R rotate · M mirror · P run/pause · F fit · Del delete · Ctrl+Z undo · Ctrl+S save',
          );
          break;
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown': {
          event.preventDefault();
          const step = event.shiftKey ? 2 : 0.5;
          const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
          const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
          editor.moveBy(selection.comps, dx, dy);
          break;
        }
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, sim, selection, circuit]);

  // ---------------------------------------------------------------- actions

  function downloadProject() {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/\s+/g, '-').toLowerCase()}.logiclab.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus('Project saved to your downloads folder.');
  }

  async function openFile(file: File) {
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (editor.loadProject(parsed)) setStatus(`Opened ${file.name}.`);
      else setStatus('That file is not a LogicLab project.');
    } catch {
      setStatus('Could not read that file.');
    }
  }

  function newProject() {
    if (!window.confirm('Start a new project? Unsaved changes to this one will be lost.')) return;
    editor.newProject();
    setStatus('New project.');
  }

  const symbolSet = project.settings.symbolSet;
  const activeKind = editor.tool.startsWith('place:') ? editor.tool.slice('place:'.length) : null;

  // ------------------------------------------------------------------ print

  const printScene = useMemo(
    () =>
      printOpen
        ? buildScene(circuit, netlist, {
            theme: printTheme,
            symbolSet,
            sim: sim.sim.current ?? undefined,
            showBusLabels: true,
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [printOpen, circuit, netlist, symbolSet, sim.epoch],
  );

  const printSvg = useMemo(() => {
    if (!printScene) return '';
    return sceneToSvg(printScene, {
      padding: 2.5,
      background: true,
      grid: false,
      smoothWires: false,
      busLabels: true,
      paper: project.settings.paper,
      orientation: project.settings.orientation,
      titleBlock: {
        title: `${project.name} — ${circuit.name}`,
        course: 'Digital Logic',
        author: 'LogicLab',
      },
    });
  }, [printScene, project.name, circuit.name, project.settings.paper, project.settings.orientation]);

  function printNow() {
    const win = window.open('', '_blank', 'width=1000,height=1200');
    if (!win) {
      setStatus('Allow pop-ups to open the print view.');
      return;
    }
    const page = `${project.settings.paper.toUpperCase()} ${project.settings.orientation}`;
    win.document.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>${project.name}</title>` +
        `<style>@page{size:${page};margin:0}html,body{margin:0;height:100%}` +
        `body{display:grid;place-items:center;background:#fff}` +
        `svg{width:100%;height:100%;max-width:100%;max-height:100%}</style>` +
        `</head><body>${printSvg}<script>window.onload=function(){setTimeout(function(){window.print()},120)}</script></body></html>`,
    );
    win.document.close();
    setStatus('Print view opened.');
  }

  function downloadSvg() {
    const blob = new Blob([printSvg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${circuit.name}-schematic.svg`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus('Vector SVG exported — it stays sharp at any print size.');
  }

  return (
    <div className="app">
      <Toolbar
        editor={editor}
        sim={sim}
        uiTheme={uiTheme}
        onToggleTheme={() =>
          editor.setSettings({ theme: project.settings.theme === 'dark' ? 'light' : 'dark' })
        }
        onToggleSymbols={() =>
          editor.setSettings({ symbolSet: symbolSet === 'ansi' ? 'iec' : 'ansi' })
        }
        onPrint={() => {
          setPrintOpen(true);
          setStatus('Print preview uses the monochrome print theme.');
        }}
        onOpen={openFile}
        onSave={downloadProject}
        onNew={newProject}
      />

      <div className="workspace">
        <aside className="palette">
          <Palette
            theme={theme}
            symbolSet={symbolSet}
            activeKind={activeKind}
            onPick={(kind) => {
              editor.setTool(`place:${kind}`);
              setStatus(`Click the canvas to place a ${kind}. Press Esc when done.`);
            }}
          />
        </aside>

        <CanvasView
          scene={scene}
          renderVersion={editor.dirty}
          circuitId={circuit.id}
          showGrid={project.settings.showGrid}
          animate={project.settings.animate}
          selection={selection}
          tool={editor.tool}
          editor={editor}
          sim={sim}
          cameraApi={cameraApi}
          onStatus={setStatus}
        />

        <aside className="inspector">
          <Inspector editor={editor} scene={scene} netCount={netlist.nets.length} />
        </aside>
      </div>

      {waveOpen && (
        <WaveformPanel
          snapshots={sim.snapshots}
          netlist={netlist}
          scene={scene}
          tracked={tracked}
          onToggleTrack={toggleTrack}
          onClear={() => {
            sim.clearHistory();
            setStatus('Chronogram cleared.');
          }}
          onClose={() => setWaveOpen(false)}
        />
      )}

      <footer className="statusbar">
        <span className={`status-led ${sim.running ? 'run' : ''}`} aria-hidden />
        <span className="status-msg">{status}</span>
        <span className="spacer" />
        <button
          className={`pill ${waveOpen ? 'run' : ''}`}
          style={{ border: '1px solid var(--border)' }}
          onClick={() => setWaveOpen((v) => !v)}
          title="Toggle chronogram (T)"
        >
          chronogram
        </button>
        <span className="stat">
          <span className={`pill ${sim.running ? 'run' : ''}`}>{sim.running ? 'running' : 'paused'}</span>
        </span>
        {sim.stats.unstable > 0 && (
          <span className="stat">
            <span className="pill warn">{sim.stats.unstable} oscillating</span>
          </span>
        )}
        <span className="stat">{sim.stats.components} parts</span>
        <span className="stat">{sim.stats.nets} nets</span>
        <span className="stat">{sim.stats.tick} ticks</span>
        <span className="stat">{sim.stats.events} events</span>
      </footer>

      {printOpen && (
        <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && setPrintOpen(false)}>
          <div className="modal" role="dialog" aria-label="Print preview">
            <div className="modal-head">
              <h2>Print preview</h2>
              <span className="chip">A4 · {project.settings.orientation}</span>
              <span className="chip">vector</span>
              <span className="spacer" />
              <button className="icon" onClick={() => setPrintOpen(false)} title="Close">
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="print-preview" dangerouslySetInnerHTML={{ __html: printSvg }} />
            </div>
            <div className="modal-foot">
              <button
                className="ghost"
                onClick={() =>
                  editor.setSettings({
                    orientation: project.settings.orientation === 'portrait' ? 'landscape' : 'portrait',
                  })
                }
              >
                {project.settings.orientation === 'portrait' ? 'Landscape' : 'Portrait'}
              </button>
              <span className="hint" style={{ margin: 0 }}>
                True SVG output — labels, strokes and the title block print perfectly.
              </span>
              <span className="spacer" />
              <button className="ghost" onClick={downloadSvg}>
                Download SVG
              </button>
              <button className="primary" onClick={printNow}>
                Print…
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
