import {
  Application,
  Container,
  Graphics,
  Text,
  TextStyle,
  type ColorSource,
} from 'pixi.js';
import { distanceToPolyline, pointInRect, type Point } from '@logiclab/core';
import {
  UNIT,
  fitCamera,
  worldToScreen,
  type Camera,
  type Scene,
  type SceneComponent,
  type SceneWire,
  type SignalState,
  type SymbolSet,
  type Theme,
} from '@logiclab/scene';
import { buildPath } from './path';

export * from './path';

export interface RendererOptions {
  theme: Theme;
  symbolSet: SymbolSet;
  onFrame?: (fps: number) => void;
}

export interface HitResult {
  kind: 'component' | 'wire' | 'pin';
  id: string;
  compId?: string;
  pinId?: string;
}

interface WireView {
  g: Graphics;
  state: SignalState;
  width: number;
  unstable: boolean;
  selected: boolean;
  text?: Text;
  textValue: string;
}

interface CompView {
  root: Container;
  inner: Container;
  readout?: Text;
  readoutValue: string;
  lamp?: Graphics;
  lampOn: boolean;
  /** On-canvas designator, tinted when the part is selected. */
  label?: Text;
  selected: boolean;
  bounds: { x: number; y: number; w: number; h: number };
  pins: { id: string; x: number; y: number }[];
}

interface Pulse {
  pts: Point[];
  t0: number;
  duration: number;
  color: number;
}

const COLOR_CACHE = new Map<string, number>();

function toColor(css: string): number {
  const hit = COLOR_CACHE.get(css);
  if (hit !== undefined) return hit;
  const hex = css.replace('#', '');
  const value = parseInt(hex, 16);
  COLOR_CACHE.set(css, value);
  return value;
}

/** Draw a polyline, optionally rounding every corner. */
export function strokePolyline(
  g: Graphics,
  pts: Point[],
  smooth: boolean,
  radius = 0.55,
): void {
  if (pts.length < 2) return;
  g.moveTo(pts[0].x, pts[0].y);
  if (!smooth || pts.length === 2) {
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const next = pts[i + 1];
    const d1 = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const d2 = Math.hypot(next.x - cur.x, next.y - cur.y);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    if (r < 0.02) {
      g.lineTo(cur.x, cur.y);
      continue;
    }
    const a = { x: cur.x - ((cur.x - prev.x) / d1) * r, y: cur.y - ((cur.y - prev.y) / d1) * r };
    const b = { x: cur.x + ((next.x - cur.x) / d2) * r, y: cur.y + ((next.y - cur.y) / d2) * r };
    g.lineTo(a.x, a.y);
    g.quadraticCurveTo(cur.x, cur.y, b.x, b.y);
  }
  const last = pts[pts.length - 1];
  g.lineTo(last.x, last.y);
}

/** Draw a dashed polyline by walking the path in dash-length steps. */
/** Closed rounded-rectangle outline as a point list, for dashed stroking. */
function roundRectPoints(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  perCorner = 4,
): Point[] {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  const pts: Point[] = [];
  const corners: [number, number, number][] = [
    [x + w - rr, y + rr, -Math.PI / 2],
    [x + w - rr, y + h - rr, 0],
    [x + rr, y + h - rr, Math.PI / 2],
    [x + rr, y + rr, Math.PI],
  ];
  for (const [ccx, ccy, start] of corners) {
    for (let i = 0; i <= perCorner; i++) {
      const a = start + (i / perCorner) * (Math.PI / 2);
      pts.push({ x: ccx + Math.cos(a) * rr, y: ccy + Math.sin(a) * rr });
    }
  }
  pts.push(pts[0]);
  return pts;
}

export function strokeDashed(g: Graphics, pts: Point[], dash = 0.28, gap = 0.2): void {
  let drawing = true;
  let remaining = dash;
  let started = false;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    let pos = 0;
    let point = a;
    while (pos < len) {
      const step = Math.min(remaining, len - pos);
      const nextPos = pos + step;
      const target = { x: a.x + ux * nextPos, y: a.y + uy * nextPos };
      if (drawing) {
        if (!started) {
          g.moveTo(point.x, point.y);
          started = true;
        }
        g.lineTo(target.x, target.y);
      } else {
        g.moveTo(target.x, target.y);
        if (!started) started = true;
      }
      pos = nextPos;
      point = target;
      remaining -= step;
      if (remaining <= 1e-9) {
        drawing = !drawing;
        remaining = drawing ? dash : gap;
      }
    }
  }
}

function stateColor(s: SignalState, theme: Theme): ColorSource {
  switch (s) {
    case 'high':
      return toColor(theme.signal.high);
    case 'x':
      return toColor(theme.signal.x);
    case 'z':
      return toColor(theme.signal.z);
    default:
      return toColor(theme.signal.low);
  }
}

function makeText(
  text: string,
  sizeInUnits: number,
  color: string,
  weight: string,
  family: 'sans' | 'mono' = 'sans',
): Text {
  const style = new TextStyle({
    fontFamily:
      family === 'mono'
        ? "'JetBrains Mono', ui-monospace, monospace"
        : "'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
    fontSize: 32,
    fontWeight: weight as 'normal' | 'bold',
    fill: color,
    align: 'center',
  });
  const t = new Text({ text, style });
  t.anchor.set(0.5);
  t.scale.set(sizeInUnits / 32);
  t.resolution = 3;
  return t;
}

export class CanvasRenderer {
  readonly app: Application;
  private theme: Theme;
  private symbolSet: SymbolSet;
  private world = new Container();
  private gridLayer = new Graphics();
  private wireLayer = new Container();
  private compLayer = new Container();
  private overlay = new Graphics();
  private pulseLayer = new Graphics();

  private wireViews = new Map<string, WireView>();
  private compViews = new Map<string, CompView>();
  private scene: Scene | null = null;
  private camera: Camera = { x: 10, y: 7.5, zoom: 1 };
  private viewport = { width: 800, height: 600 };
  private selection = new Set<string>();
  private selectedWires = new Set<string>();
  private pulses: Pulse[] = [];
  private previewPts: Point[] | null = null;
  private marquee: { x: number; y: number; w: number; h: number } | null = null;
  private gridVisible = true;
  private frameHandler?: (fps: number) => void;
  private lastFrameTime = 0;
  private frameCount = 0;
  private fpsAccum = 0;
  private destroyed = false;

  private constructor(app: Application, opts: RendererOptions) {
    this.app = app;
    this.theme = opts.theme;
    this.symbolSet = opts.symbolSet;
    this.frameHandler = opts.onFrame;

    this.world.addChild(this.gridLayer, this.wireLayer, this.compLayer, this.overlay, this.pulseLayer);
    this.app.stage.addChild(this.world);
    this.app.stage.eventMode = 'static';

    this.app.ticker.add(() => this.onTick());
  }

  static async create(container: HTMLElement, opts: RendererOptions): Promise<CanvasRenderer> {
    const app = new Application();
    await app.init({
      background: opts.theme.canvas,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      width: container.clientWidth || 800,
      height: container.clientHeight || 600,
      preference: 'webgl',
    });
    container.appendChild(app.canvas);
    app.canvas.style.display = 'block';
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';

    const r = new CanvasRenderer(app, opts);
    r.viewport = { width: app.canvas.width, height: app.canvas.height };
    r.resize();
    return r;
  }

  get canvas(): HTMLCanvasElement {
    return this.app.canvas;
  }

  setTheme(theme: Theme, symbolSet: SymbolSet): void {
    const themeChanged = theme !== this.theme;
    this.theme = theme;
    this.symbolSet = symbolSet;
    if (themeChanged) {
      this.app.renderer.background.color = toColor(theme.canvas);
    }
    if (this.scene) this.setScene(this.scene);
    this.drawGrid();
  }

  resize(): void {
    const parent = this.app.canvas.parentElement;
    if (!parent) return;
    const w = Math.max(1, parent.clientWidth);
    const h = Math.max(1, parent.clientHeight);
    this.app.renderer.resize(w, h);
    this.viewport = { width: w, height: h };
    this.applyCamera();
    this.drawGrid();
  }

  setCamera(cam: Camera): void {
    this.camera = cam;
    this.applyCamera();
    this.drawGrid();
  }

  getCamera(): Camera {
    return this.camera;
  }

  getViewport(): { width: number; height: number } {
    return this.viewport;
  }

  private applyCamera(): void {
    const s = UNIT * this.camera.zoom;
    this.world.scale.set(s);
    this.world.position.set(
      this.viewport.width / 2 - this.camera.x * s,
      this.viewport.height / 2 - this.camera.y * s,
    );
    this.overlay.scale.set(1);
  }

  // -------------------------------------------------------------------------
  // Grid
  // -------------------------------------------------------------------------

  drawGrid(): void {
    const g = this.gridLayer;
    g.clear();
    if (!this.scene || !this.gridVisible) return;

    const vp = this.viewport;
    const zoom = this.camera.zoom;
    // Dots need more breathing room than lines before they turn into mush.
    let step = 1;
    while (step * UNIT * zoom < 8) step *= 2;

    const halfW = vp.width / 2 / (UNIT * zoom);
    const halfH = vp.height / 2 / (UNIT * zoom);
    const x0 = Math.floor((this.camera.x - halfW) / step) * step;
    const x1 = this.camera.x + halfW;
    const y0 = Math.floor((this.camera.y - halfH) / step) * step;
    const y1 = this.camera.y + halfH;

    const minor = toColor(this.theme.grid);
    const major = toColor(this.theme.gridMajor);

    // A dot grid instead of ruling lines: it gives spatial reference without
    // competing with the wires. The radius is in world units, so dots keep the
    // same apparent size on screen at every zoom level.
    const dot = 1.15 / (UNIT * zoom);

    const drawDots = (stepSize: number, color: number, radius: number) => {
      const startX = Math.floor(x0 / stepSize) * stepSize;
      const startY = Math.floor(y0 / stepSize) * stepSize;
      for (let x = startX; x <= x1; x += stepSize) {
        for (let y = startY; y <= y1; y += stepSize) {
          g.circle(x, y, radius);
        }
      }
      g.fill({ color });
    };

    // Minor dots at every grid unit, then stronger dots every fifth unit. The
    // minor layer is dropped when zoomed out, both for legibility and so the
    // dot count stays bounded while panning.
    if (step === 1 && zoom >= 0.8) drawDots(1, minor, dot);
    drawDots(step * 5, major, dot * 1.35);
  }

  // -------------------------------------------------------------------------
  // Scene
  // -------------------------------------------------------------------------

  setScene(scene: Scene): void {
    this.scene = scene;
    this.theme = scene.theme;
    this.symbolSet = scene.symbolSet;
    this.app.renderer.background.color = toColor(scene.theme.canvas);

    this.wireLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.compLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.wireViews.clear();
    this.compViews.clear();

    for (const w of scene.wires) this.addWireView(w);
    for (const c of scene.components) this.addCompView(c);

    this.applyCamera();
    this.drawGrid();
    this.drawOverlay();
  }

  private addWireView(w: SceneWire): void {
    const g = new Graphics();
    this.wireLayer.addChild(g);
    const view: WireView = {
      g,
      state: w.state,
      width: w.width,
      unstable: w.unstable,
      selected: false,
      textValue: '',
    };
    this.wireViews.set(w.id, view);
    this.redrawWire(w, view);
  }

  private redrawWire(w: SceneWire, view: WireView): void {
    const g = view.g;
    g.clear();
    const theme = this.theme;
    const color = w.unstable ? toColor(theme.signal.unstable) : stateColor(w.state, theme);
    const sw = strokeWidthFor(w, theme, view.selected);
    if (w.unstable || (w.state !== 'x' && w.state !== 'z')) {
      strokePolyline(g, w.pts, true);
    } else {
      strokeDashed(g, w.pts);
    }
    g.stroke({ width: sw, color, cap: 'round', join: 'round' });
  }

  private addCompView(c: SceneComponent): void {
    const root = new Container();
    const inner = new Container();
    const { inst, size } = c;
    const cx = size.w / 2;
    const cy = size.h / 2;

    root.position.set(inst.x + cx, inst.y + cy);
    root.rotation = (inst.rot * Math.PI) / 180;
    root.scale.set(inst.mirror ? -1 : 1, 1);
    inner.position.set(-cx, -cy);
    root.addChild(inner);

    const cat = this.theme.category[c.category];
    for (const cmd of c.shapes) {
      const g = new Graphics();
      buildPath(g, cmd.d);
      if (cmd.fill === 'body') {
        g.fill({ color: toColor(cat.fill) });
      } else if (cmd.fill === 'solid') {
        g.fill({ color: toColor(cat.stroke) });
      }
      if (cmd.stroke !== false) {
        g.stroke({ width: cmd.width ?? this.theme.stroke.body, color: toColor(cat.stroke), join: 'round' });
      }
      inner.addChild(g);
    }

    let lamp: Graphics | undefined;
    if (c.lamp) {
      lamp = new Graphics();
      lamp.position.set(c.lamp.x - inst.x, c.lamp.y - inst.y);
      inner.addChild(lamp);
    }

    let readout: Text | undefined;
    if (c.readout) {
      readout = makeText(c.readout, 0.46, this.theme.text.secondary, 'bold', 'mono');
      readout.position.set(c.glyphAt.x, c.glyphAt.y);
      inner.addChild(readout);
    } else if (c.glyph) {
      const glyph = makeText(c.glyph, c.glyphSize * 0.5, this.theme.text.onFill, 'bold');
      glyph.position.set(c.glyphAt.x, c.glyphAt.y);
      inner.addChild(glyph);
    }

    // Order matters: the body must be added first so the labels sit on top of it.
    this.compLayer.addChild(root);
    this.addPinNames(c);

    // Designator: "U3 · XOR" above the body, or the user's own label. Drawn in
    // world space so it stays horizontal however the part is rotated.
    const label = makeText(c.caption, 0.34, this.theme.text.muted, 'normal', 'mono');
    label.anchor.set(0.5, c.captionAt.anchor === 'below' ? 0 : 1);
    label.position.set(c.captionAt.x, c.captionAt.y);
    this.compLayer.addChild(label);

    const view: CompView = {
      root,
      inner,
      readout,
      readoutValue: c.readout ?? '',
      lamp,
      lampOn: c.lamp?.on ?? false,
      label,
      selected: false,
      bounds: c.bounds,
      pins: c.pins.map((p) => ({ id: p.id, x: p.x, y: p.y })),
    };

    if (lamp && c.lamp) {
      this.renderLamp(view, c.lamp.r, c.lamp.on);
      view.lampOn = c.lamp.on;
    }

    this.compViews.set(c.id, view);
  }

  /**
   * Pin names come pre-positioned on the scene, so the canvas and the print
   * output agree. Drawn in world space so the text stays upright on rotated
   * and mirrored parts.
   */
  private addPinNames(c: SceneComponent): void {
    for (const p of c.pinLabels) {
      const t = makeText(p.text, 0.26, this.theme.text.secondary, 'normal', 'mono');
      t.anchor.set(p.align === 'start' ? 0 : p.align === 'end' ? 1 : 0.5, 0.5);
      t.position.set(p.x, p.y);
      this.compLayer.addChild(t);
    }
  }

  private renderLamp(view: CompView, r: number, on: boolean): void {
    const g = view.lamp;
    if (!g) return;
    g.clear();
    g.circle(0, 0, r);
    g.fill({ color: on ? toColor(this.theme.lampOn) : toColor(this.theme.category.io.fill) });
    g.stroke({ width: this.theme.stroke.body, color: toColor(this.theme.category.io.stroke) });
  }

  /** Cheap refresh: only touches wires, lamps and readouts that actually changed. */
  updateValues(scene: Scene): void {
    this.scene = scene;
    for (const w of scene.wires) {
      const view = this.wireViews.get(w.id);
      if (!view) continue;
      if (view.state === w.state && view.width === w.width && view.unstable === w.unstable) continue;
      view.state = w.state;
      view.width = w.width;
      view.unstable = w.unstable;
      this.redrawWire(w, view);
    }
    for (const c of scene.components) {
      const view = this.compViews.get(c.id);
      if (!view) continue;
      const value = c.readout ?? '';
      if (view.readout && view.readoutValue !== value) {
        view.readoutValue = value;
        view.readout.text = value;
        view.readout.style.fill = c.readoutState === 'high' ? this.theme.signal.high : this.theme.text.secondary;
      }
      if (view.lamp && c.lamp && view.lampOn !== c.lamp.on) {
        view.lampOn = c.lamp.on;
        this.renderLamp(view, c.lamp.r, c.lamp.on);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Selection
  // -------------------------------------------------------------------------

  setSelection(ids: string[], wireIds: string[] = []): void {
    this.selection = new Set(ids);
    this.selectedWires = new Set(wireIds);
    for (const [id, view] of this.compViews) {
      view.selected = this.selection.has(id);
      if (view.label) {
        view.label.style.fill = view.selected ? this.theme.selection : this.theme.text.muted;
      }
    }
    for (const [id, view] of this.wireViews) {
      const was = view.selected;
      view.selected = this.selectedWires.has(id);
      if (was !== view.selected && this.scene) {
        const w = this.scene.wires.find((x) => x.id === id);
        if (w) this.redrawWire(w, view);
      }
    }
    this.drawOverlay();
  }

  private drawOverlay(): void {
    const g = this.overlay;
    g.clear();
    if (!this.scene) return;
    const sel = toColor(this.theme.selection);
    const sw = 1.6 / (UNIT * this.camera.zoom);

    for (const w of this.scene.wires) {
      if (!this.selectedWires.has(w.id)) continue;
      strokePolyline(g, w.pts, true);
      g.stroke({ width: sw * 2, color: sel, alpha: 0.35, cap: 'round', join: 'round' });
    }

    for (const c of this.scene.components) {
      if (!this.selection.has(c.id)) continue;
      // Offset dashed outline: the part itself is never recoloured, so the
      // drawing keeps reading the same whether or not it is selected.
      const pad = 0.2;
      const b = c.bounds;
      const r = Math.min(0.22, b.w / 2, b.h / 2);
      const pts = roundRectPoints(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2, r);
      strokeDashed(g, pts, 0.26, 0.16);
      g.stroke({ width: sw, color: sel, alpha: 0.95, cap: 'round' });
    }

    if (this.previewPts && this.previewPts.length > 1) {
      const accent = toColor(this.theme.accent);
      strokeDashed(g, this.previewPts, 0.3, 0.18);
      g.stroke({ width: 0.07, color: accent, alpha: 0.9, cap: 'round' });
      for (const p of this.previewPts) {
        g.circle(p.x, p.y, 0.06);
        g.fill({ color: accent, alpha: 0.55 });
      }
    }

    if (this.marquee) {
      const accent = toColor(this.theme.accent);
      const m = this.marquee;
      g.rect(m.x, m.y, m.w, m.h);
      g.fill({ color: accent, alpha: 0.08 });
      g.stroke({ width: sw * 0.8, color: accent, alpha: 0.7 });
    }
  }

  /** Dashed preview of the wire currently being dragged. */
  setPreview(pts: Point[] | null): void {
    this.previewPts = pts;
    this.drawOverlay();
  }

  /** Rubber-band selection rectangle. */
  setMarquee(rect: { x: number; y: number; w: number; h: number } | null): void {
    this.marquee = rect;
    this.drawOverlay();
  }

  /** Frame the whole circuit (or the given bounds) in the viewport. */
  fit(bounds?: Scene['bounds']): void {
    if (!bounds && !this.scene) return;
    this.camera = fitCamera(bounds ?? (this.scene as Scene).bounds, this.viewport);
    this.applyCamera();
    this.drawGrid();
    this.drawOverlay();
  }

  zoomBy(factor: number): void {
    const zoom = Math.max(0.15, Math.min(4, this.camera.zoom * factor));
    this.camera = { ...this.camera, zoom };
    this.applyCamera();
    this.drawGrid();
    this.drawOverlay();
  }

  setGridVisible(visible: boolean): void {
    this.gridVisible = visible;
    this.drawGrid();
  }

  // -------------------------------------------------------------------------
  // Pulses
  // -------------------------------------------------------------------------

  /** Spawn a travelling pulse along every wire belonging to a net. */
  pulseNet(netId: number, durationMs = 320): void {
    if (!this.scene) return;
    const paths = this.scene.pathsByNet.get(netId);
    if (!paths || paths.length === 0) return;
    if (this.pulses.length > 240) return;
    const state = this.scene.wires.find((w) => w.netId === netId)?.state ?? 'high';
    const color = toColor(state === 'high' ? this.theme.signal.pulse : this.theme.signal.low);
    const now = performance.now();
    for (const pts of paths) {
      const len = polylineLen(pts);
      const duration = durationMs + Math.min(600, len * 26);
      this.pulses.push({ pts, t0: now, duration, color });
    }
  }

  clearPulses(): void {
    this.pulses.length = 0;
    this.pulseLayer.clear();
  }

  private onTick(): void {
    if (this.destroyed) return;
    const now = performance.now();

    if (this.frameHandler) {
      if (this.lastFrameTime) {
        const dt = now - this.lastFrameTime;
        this.fpsAccum += dt;
        this.frameCount++;
        if (this.fpsAccum >= 500) {
          this.frameHandler(Math.round((this.frameCount * 1000) / this.fpsAccum));
          this.fpsAccum = 0;
          this.frameCount = 0;
        }
      }
      this.lastFrameTime = now;
    }

    if (this.pulses.length === 0) return;
    const g = this.pulseLayer;
    g.clear();
    const keep: Pulse[] = [];
    for (const p of this.pulses) {
      const t = (now - p.t0) / p.duration;
      if (t >= 1) continue;
      keep.push(p);
      const head = pointAt(p.pts, Math.min(1, t));
      const tailT = Math.max(0, t - 0.22);
      const tail = pointAt(p.pts, tailT);
      const segments = 5;
      for (let i = 0; i < segments; i++) {
        const a = tailT + ((t - tailT) * i) / segments;
        const b = tailT + ((t - tailT) * (i + 1)) / segments;
        const pa = pointAt(p.pts, a);
        const pb = pointAt(p.pts, b);
        g.moveTo(pa.x, pa.y);
        g.lineTo(pb.x, pb.y);
        g.stroke({
          width: 0.16 * (0.4 + (i / segments) * 0.9),
          color: p.color,
          alpha: 0.12 + (i / segments) * 0.55,
          cap: 'round',
        });
      }
      g.moveTo(tail.x, tail.y);
      g.lineTo(head.x, head.y);
      g.stroke({ width: 0.05, color: p.color, alpha: 0.25, cap: 'round' });
      g.circle(head.x, head.y, 0.085);
      g.fill({ color: p.color, alpha: 0.95 });
    }
    this.pulses = keep;
  }

  // -------------------------------------------------------------------------
  // Hit testing
  // -------------------------------------------------------------------------

  hitTest(world: Point, tolerance = 0.4): HitResult | null {
    if (!this.scene) return null;

    for (let i = this.scene.components.length - 1; i >= 0; i--) {
      const c = this.scene.components[i];
      for (const p of c.pins) {
        if (Math.hypot(p.x - world.x, p.y - world.y) < tolerance) {
          return { kind: 'pin', id: `${c.id}:${p.id}`, compId: c.id, pinId: p.id };
        }
      }
      if (pointInRect(world, c.bounds, 0.06)) {
        return { kind: 'component', id: c.id, compId: c.id };
      }
    }

    for (let i = this.scene.wires.length - 1; i >= 0; i--) {
      const w = this.scene.wires[i];
      if (distanceToPolyline(world, w.pts) < tolerance * 0.6) {
        return { kind: 'wire', id: w.id };
      }
    }
    return null;
  }

  /** All components intersecting a marquee rectangle. */
  componentsIn(rect: { x: number; y: number; w: number; h: number }): string[] {
    if (!this.scene) return [];
    const out: string[] = [];
    for (const c of this.scene.components) {
      const b = c.bounds;
      const overlaps =
        b.x < rect.x + rect.w && b.x + b.w > rect.x && b.y < rect.y + rect.h && b.y + b.h > rect.y;
      if (overlaps) out.push(c.id);
    }
    return out;
  }

  worldFromClient(clientX: number, clientY: number): Point {
    const rect = this.app.canvas.getBoundingClientRect();
    const local = { x: clientX - rect.left, y: clientY - rect.top };
    return {
      x: (local.x - this.viewport.width / 2) / (UNIT * this.camera.zoom) + this.camera.x,
      y: (local.y - this.viewport.height / 2) / (UNIT * this.camera.zoom) + this.camera.y,
    };
  }

  screenFromWorld(p: Point): Point {
    return worldToScreen(this.camera, p, this.viewport);
  }

  destroy(): void {
    this.destroyed = true;
    this.app.destroy(true, { children: true });
  }
}

function strokeWidthFor(w: SceneWire, theme: Theme, selected: boolean): number {
  const base = w.unstable
    ? theme.stroke.wireHigh
    : w.width > 1
      ? theme.stroke.wireBus
      : w.state === 'high'
        ? theme.stroke.wireHigh
        : theme.stroke.wire;
  return selected ? base * 1.25 : base;
}

function polylineLen(pts: Point[]): number {
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return total;
}

function pointAt(pts: Point[], t: number): Point {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return { ...pts[0] };
  const total = polylineLen(pts);
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (target <= seg || i === pts.length - 2) {
      const k = seg === 0 ? 0 : target / seg;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
    target -= seg;
  }
  return { ...pts[pts.length - 1] };
}
