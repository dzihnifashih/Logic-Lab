import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from 'react';
import { pointInRect, type Point } from '@logiclab/core';
import { CanvasRenderer, type HitResult } from '@logiclab/render-pixi';
import { routeOrtho, type Scene } from '@logiclab/scene';
import type { Editor, Selection, Tool } from '../useEditor';
import type { Simulation } from '../useSimulation';

export interface CameraApi {
  fit: () => void;
  zoom: (factor: number) => void;
}

interface Props {
  scene: Scene;
  renderVersion: number;
  circuitId: string;
  showGrid: boolean;
  animate: boolean;
  selection: Selection;
  tool: Tool;
  editor: Editor;
  sim: Simulation;
  cameraApi: RefObject<CameraApi | null>;
  onStatus: (message: string) => void;
}

type Drag =
  | { kind: 'none' }
  | { kind: 'pan'; client: Point; cam: Point & { zoom: number } }
  | {
      kind: 'move';
      ids: string[];
      last: Point;
      start: Point;
      moved: boolean;
      hit: HitResult;
    }
  | { kind: 'marquee'; start: Point; base: Selection }
  | { kind: 'wire'; from: Point; fromPin?: string };

const SNAP = 0.5;

function snapPoint(p: Point, step = SNAP): Point {
  return { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step };
}

function samePoint(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function CanvasView(props: Props) {
  const {
    scene,
    renderVersion,
    circuitId,
    showGrid,
    animate,
    selection,
    tool,
    editor,
    sim,
    cameraApi,
    onStatus,
  } = props;

  const hostRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const [ready, setReady] = useState(false);
  const [fps, setFps] = useState(0);
  const [zoomPct, setZoomPct] = useState(100);
  const drag = useRef<Drag>({ kind: 'none' });
  const spaceDown = useRef(false);
  const fitted = useRef(false);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const propsRef = useRef(props);
  propsRef.current = props;

  /** Mirror the renderer's camera zoom into React state for the zoom pill. */
  function syncZoom(): void {
    const r = rendererRef.current;
    if (r) setZoomPct(Math.round(r.getCamera().zoom * 100));
  }

  // ------------------------------------------------------------ renderer life

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let renderer: CanvasRenderer | null = null;

    CanvasRenderer.create(host, {
      theme: sceneRef.current.theme,
      symbolSet: sceneRef.current.symbolSet,
      onFrame: setFps,
    })
      .then((r) => {
        if (disposed) {
          r.destroy();
          return;
        }
        renderer = r;
        rendererRef.current = r;
        r.setScene(sceneRef.current);
        r.setGridVisible(showGrid);
        r.fit();
        fitted.current = true;
        syncZoom();
        cameraApi.current = {
          fit: () => {
            rendererRef.current?.fit();
            syncZoom();
          },
          zoom: (factor) => {
            rendererRef.current?.zoomBy(factor);
            syncZoom();
          },
        };

        // Canvas text is rasterised once into a texture. Rebuild the scene when
        // the web fonts finish loading, otherwise the first paint sticks with
        // the fallback face for the rest of the session.
        document.fonts?.ready.then(() => {
          if (!disposed) rendererRef.current?.setScene(sceneRef.current);
        });
        if (new URLSearchParams(location.search).has('debug')) {
          const stage = r.app.stage;
          const dbg = {
            viewport: r.getViewport(),
            camera: r.getCamera(),
            bounds: sceneRef.current.bounds,
            stageChildren: stage.children.length,
            canvas: { w: r.canvas.width, h: r.canvas.height, cw: r.canvas.clientWidth, ch: r.canvas.clientHeight },
            rendererType: r.app.renderer.type,
          };
          const el = document.createElement('pre');
          el.id = 'debug-info';
          el.textContent = JSON.stringify(dbg);
          document.body.appendChild(el);

          // Test hook: lets the smoke test address pins in screen space.
          (window as unknown as Record<string, unknown>).__logiclab = {
            renderer: r,
            pins: () =>
              sceneRef.current.components.flatMap((c) =>
                c.pins.map((p) => {
                  const screen = r.screenFromWorld({ x: p.x, y: p.y });
                  const rect = r.canvas.getBoundingClientRect();
                  return {
                    compId: c.id,
                    kind: c.kind,
                    id: p.id,
                    dir: p.dir,
                    clientX: rect.left + screen.x,
                    clientY: rect.top + screen.y,
                  };
                }),
              ),
            netCount: () => sceneRef.current.wires.length,
            componentCount: () => sceneRef.current.components.length,
            components: () => {
              const rect = r.canvas.getBoundingClientRect();
              return sceneRef.current.components.map((c) => {
                const screen = r.screenFromWorld({
                  x: c.bounds.x + c.bounds.w / 2,
                  y: c.bounds.y + c.bounds.h / 2,
                });
                return {
                  id: c.id,
                  kind: c.kind,
                  clientX: rect.left + screen.x,
                  clientY: rect.top + screen.y,
                  bounds: c.bounds,
                };
              });
            },
          };
        }
        setReady(true);
      })
      .catch((err: unknown) => {
        console.error('WebGL renderer failed to start', err);
        onStatus('WebGL could not start — check that hardware acceleration is enabled.');
      });

    const observer = new ResizeObserver(() => rendererRef.current?.resize());
    observer.observe(host);

    return () => {
      disposed = true;
      observer.disconnect();
      cameraApi.current = null;
      rendererRef.current = null;
      renderer?.destroy();
    };
    // The renderer is created once; later props are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --------------------------------------------------------------- scene sync

  useEffect(() => {
    const r = rendererRef.current;
    if (!r) return;
    r.setTheme(sceneRef.current.theme, sceneRef.current.symbolSet);
    r.setScene(sceneRef.current);
    r.setGridVisible(showGrid);
    if (!fitted.current) {
      r.fit();
      fitted.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderVersion, ready]);

  useEffect(() => {
    rendererRef.current?.updateValues(scene);
  }, [scene, ready]);

  useEffect(() => {
    rendererRef.current?.setSelection(selection.comps, selection.wires);
  }, [selection, ready]);

  useEffect(() => {
    rendererRef.current?.setGridVisible(showGrid);
  }, [showGrid, ready]);

  // Refit when switching circuits.
  useEffect(() => {
    fitted.current = false;
    const r = rendererRef.current;
    if (r && ready) {
      r.setScene(sceneRef.current);
      r.fit();
      fitted.current = true;
      syncZoom();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [circuitId]);

  // Signal-flow pulses.
  useEffect(() => {
    if (!animate) return;
    const r = rendererRef.current;
    if (!r || sim.changedNets.length === 0) return;
    for (const netId of sim.changedNets.slice(0, 40)) r.pulseNet(netId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim.epoch, animate, ready]);

  // ------------------------------------------------------------------- wheel

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const onWheel = (event: WheelEvent) => {
      const r = rendererRef.current;
      if (!r) return;
      event.preventDefault();
      const before = r.worldFromClient(event.clientX, event.clientY);
      const cam = r.getCamera();
      const zoom = clamp(cam.zoom * Math.exp(-event.deltaY * 0.0015), 0.2, 4);
      r.setCamera({ ...cam, zoom });
      const after = r.worldFromClient(event.clientX, event.clientY);
      r.setCamera({ x: cam.x + (before.x - after.x), y: cam.y + (before.y - after.y), zoom });
      syncZoom();
    };
    host.addEventListener('wheel', onWheel, { passive: false });
    return () => host.removeEventListener('wheel', onWheel);
  }, []);

  // Space to pan, like a drawing tool.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
        spaceDown.current = true;
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDown.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // ---------------------------------------------------------------- pointers

  function pinPoint(id: string): Point | null {
    const [compId, pinId] = id.split(':');
    const comp = sceneRef.current.components.find((c) => c.id === compId);
    const pin = comp?.pins.find((p) => p.id === pinId);
    return pin ? { x: pin.x, y: pin.y } : null;
  }

  function onPointerDown(event: RPointerEvent<HTMLDivElement>) {
    const r = rendererRef.current;
    if (!r) return;
    if (event.button === 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);

    const world = r.worldFromClient(event.clientX, event.clientY);

    if (event.button === 1 || spaceDown.current) {
      event.preventDefault();
      const cam = r.getCamera();
      drag.current = { kind: 'pan', client: { x: event.clientX, y: event.clientY }, cam: { ...cam } };
      return;
    }

    const hit = r.hitTest(world, 0.45);
    const activeTool = propsRef.current.tool;

    if (activeTool.startsWith('place:')) {
      if (hit) {
        selectHit(hit, event.shiftKey);
        return;
      }
      const kind = activeTool.slice('place:'.length);
      const inst = editor.addComponent(kind, snapPoint(world).x, snapPoint(world).y);
      if (inst) onStatus(`Placed ${kind}. Shift-click or keep placing; press Esc to select.`);
      return;
    }

    if (hit?.kind === 'pin') {
      const from = pinPoint(hit.id) ?? world;
      drag.current = { kind: 'wire', from, fromPin: hit.id };
      r.setPreview([from, snapPoint(world)]);
      onStatus('Drag to another pin or wire to connect.');
      return;
    }

    if (activeTool === 'wire' && !hit) {
      const from = snapPoint(world);
      drag.current = { kind: 'wire', from };
      r.setPreview([from, from]);
      return;
    }

    if (hit?.kind === 'component') {
      const comp = sceneRef.current.components.find((c) => c.id === hit.compId);
      if (!comp) return;
      const isInput = comp.kind === 'input' || comp.kind === 'button';
      const already = propsRef.current.selection.comps.includes(comp.id);
      let nextIds: string[];

      if (event.shiftKey) {
        nextIds = already
          ? propsRef.current.selection.comps.filter((id) => id !== comp.id)
          : [...propsRef.current.selection.comps, comp.id];
        editor.setSelection({ comps: nextIds, wires: [] });
      } else if (already) {
        nextIds = propsRef.current.selection.comps;
      } else {
        nextIds = [comp.id];
        editor.setSelection({ comps: nextIds, wires: [] });
      }

      if (isInput) {
        // A plain click on an input toggles it; dragging still moves the part.
      }

      drag.current = {
        kind: 'move',
        ids: nextIds,
        last: snapPoint(world),
        start: snapPoint(world),
        moved: false,
        hit,
      };
      return;
    }

    if (hit?.kind === 'wire') {
      const already = propsRef.current.selection.wires.includes(hit.id);
      const wires = event.shiftKey
        ? already
          ? propsRef.current.selection.wires.filter((id) => id !== hit.id)
          : [...propsRef.current.selection.wires, hit.id]
        : [hit.id];
      editor.setSelection({ comps: event.shiftKey ? propsRef.current.selection.comps : [], wires });
      drag.current = { kind: 'none' };
      return;
    }

    const base: Selection = event.shiftKey ? propsRef.current.selection : { comps: [], wires: [] };
    if (!event.shiftKey) editor.setSelection({ comps: [], wires: [] });
    drag.current = { kind: 'marquee', start: world, base };
  }

  function selectHit(hit: HitResult, additive: boolean) {
    if (hit.kind === 'component') {
      const current = propsRef.current.selection;
      const comps = additive ? [...new Set([...current.comps, hit.compId as string])] : [hit.compId as string];
      editor.setSelection({ comps, wires: [] });
    } else if (hit.kind === 'wire') {
      const current = propsRef.current.selection;
      const wires = additive ? [...new Set([...current.wires, hit.id])] : [hit.id];
      editor.setSelection({ comps: [], wires });
    }
  }

  function onPointerMove(event: RPointerEvent<HTMLDivElement>) {
    const r = rendererRef.current;
    if (!r) return;
    const d = drag.current;
    const world = r.worldFromClient(event.clientX, event.clientY);

    if (d.kind === 'pan') {
      const zoom = d.cam.zoom;
      const dx = (event.clientX - d.client.x) / (24 * zoom);
      const dy = (event.clientY - d.client.y) / (24 * zoom);
      r.setCamera({ x: d.cam.x - dx, y: d.cam.y - dy, zoom });
      return;
    }

    if (d.kind === 'move') {
      const target = snapPoint(world);
      if (samePoint(target, d.last)) return;
      if (!d.moved) {
        d.moved = true;
        editor.beginHistory();
      }
      editor.moveBy(d.ids, target.x - d.last.x, target.y - d.last.y, false);
      d.last = target;
      return;
    }

    if (d.kind === 'marquee') {
      const rect = {
        x: Math.min(d.start.x, world.x),
        y: Math.min(d.start.y, world.y),
        w: Math.abs(world.x - d.start.x),
        h: Math.abs(world.y - d.start.y),
      };
      r.setMarquee(rect);
      const comps = new Set(d.base.comps);
      const wires = new Set(d.base.wires);
      for (const c of sceneRef.current.components) {
        if (pointInRect({ x: c.bounds.x, y: c.bounds.y }, rect) || pointInRect({ x: c.bounds.x + c.bounds.w, y: c.bounds.y + c.bounds.h }, rect) ||
            (c.bounds.x < rect.x + rect.w && c.bounds.x + c.bounds.w > rect.x && c.bounds.y < rect.y + rect.h && c.bounds.y + c.bounds.h > rect.y)) {
          comps.add(c.id);
        }
      }
      for (const w of sceneRef.current.wires) {
        for (const p of w.pts) {
          if (pointInRect(p, rect)) {
            wires.add(w.id);
            break;
          }
        }
      }
      editor.setSelection({ comps: [...comps], wires: [...wires] });
      return;
    }

    if (d.kind === 'wire') {
      const hover = r.hitTest(world, 0.45);
      let end = snapPoint(world);
      if (hover?.kind === 'pin') end = pinPoint(hover.id) ?? end;
      const pts = routeOrtho(d.from, end);
      r.setPreview(pts);
    }
  }

  function onPointerUp(event: RPointerEvent<HTMLDivElement>) {
    const r = rendererRef.current;
    if (!r) return;
    const d = drag.current;
    drag.current = { kind: 'none' };

    if (d.kind === 'pan') return;

    if (d.kind === 'wire') {
      r.setPreview(null);
      const world = r.worldFromClient(event.clientX, event.clientY);
      const hover = r.hitTest(world, 0.45);
      let end = snapPoint(world);
      if (hover?.kind === 'pin') end = pinPoint(hover.id) ?? end;
      if (Math.hypot(end.x - d.from.x, end.y - d.from.y) < 0.4) {
        onStatus('Wire cancelled — drag from a pin to another pin or wire.');
        return;
      }
      const pts = routeOrtho(d.from, end);
      editor.addWire(pts);
      if (hover?.kind === 'pin') onStatus('Wire connected.');
      else if (hover?.kind === 'wire') onStatus('Wire joined to the net under the cursor.');
      else onStatus('Wire left open-ended — drag from its end later to extend it.');
      return;
    }

    if (d.kind === 'move') {
      if (!d.moved) {
        const comp = sceneRef.current.components.find((c) => c.id === d.hit.compId);
        if (comp && (comp.kind === 'input' || comp.kind === 'button')) {
          sim.toggleInput(comp.id);
          onStatus(comp.kind === 'button' ? 'Button pressed.' : 'Input toggled.');
        }
      }
      return;
    }

    if (d.kind === 'marquee') {
      r.setMarquee(null);
      return;
    }
  }

  // ------------------------------------------------------------------ render

  const mode = tool.startsWith('place:') ? 'place' : tool;

  return (
    <div className="canvas-wrap">
      <div
        ref={hostRef}
        className="canvas-host"
        data-tool={mode}
        data-panning={false}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
      />
      <div className="hud">
        <div className="hud-hint">
          {hintFor(tool, fps)}
        </div>
        <div className="hud-card">
          <button className="icon" title="Zoom out" onClick={() => cameraApi.current?.zoom(1 / 1.2)}>
            −
          </button>
          <span className="zoom-label" aria-label="Zoom level">
            {zoomPct}%
          </span>
          <button className="icon" title="Zoom in" onClick={() => cameraApi.current?.zoom(1.2)}>
            +
          </button>
          <span style={{ width: 1, height: 18, background: 'var(--border)', margin: '0 2px' }} />
          <button className="icon" title="Fit circuit (F)" onClick={() => cameraApi.current?.fit()}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

function hintFor(tool: Tool, fps: number): ReactNode {
  if (tool.startsWith('place:')) {
    return (
      <>
        Click to place · <kbd>Esc</kbd> to stop · <kbd>R</kbd> rotates
      </>
    );
  }
  if (tool === 'wire') {
    return (
      <>
        Drag pin → pin to connect · <kbd>Esc</kbd> to select
      </>
    );
  }
  return (
    <>
      Drag a pin to wire · click an input to poke · <kbd>Space</kbd> + drag to pan ·{' '}
      <span style={{ opacity: 0.75 }}>{fps} fps</span>
    </>
  );
}
