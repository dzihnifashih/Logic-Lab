import type { Point } from '@logiclab/core';
import { polylinePath, roundedPath, type Scene, type SceneComponent, type SceneWire, UNIT } from '@logiclab/scene';

export interface TitleBlock {
  title?: string;
  course?: string;
  author?: string;
  date?: string;
  revision?: string;
}

export interface SvgOptions {
  /** Padding around the content, in grid units. */
  padding?: number;
  /** Background rectangle. Defaults to true. */
  background?: boolean;
  /** Draw the grid. */
  grid?: boolean;
  /** Grid step in grid units. */
  gridStep?: number;
  /** Title block drawn under the circuit. */
  titleBlock?: TitleBlock | null;
  /** Smooth (rounded) wire style. */
  smoothWires?: boolean;
  /** Show bus width labels. */
  busLabels?: boolean;
  /** Extra CSS class prefix. */
  idPrefix?: string;
  /** Snap the viewBox to a paper aspect ratio. */
  paper?: PaperName;
  orientation?: 'portrait' | 'landscape';
}

export type PaperName = 'none' | 'a4' | 'a3' | 'letter';

const PAPER_ASPECTS: Record<PaperName, number> = {
  none: 0,
  // width / height of the sheet in landscape orientation
  a4: 297 / 210,
  a3: 420 / 297,
  letter: 11 / 8.5,
};

/** Monospace stack for technical annotation, shared with the web UI. */
const MONO = "'JetBrains Mono', ui-monospace, 'Cascadia Code', Menlo, monospace";
const SANS = "'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function n(v: number): string {
  return String(Math.round(v * 1000) / 1000);
}

/** Transform that places a component's local geometry into world space. */
export function componentTransform(c: SceneComponent): string {
  const { inst, size } = c;
  const cx = size.w / 2;
  const cy = size.h / 2;
  const sx = inst.mirror ? -1 : 1;
  const parts = [
    `translate(${n(inst.x + cx)},${n(inst.y + cy)})`,
    `rotate(${inst.rot})`,
    `scale(${sx},1)`,
    `translate(${n(-cx)},${n(-cy)})`,
  ];
  return parts.join(' ');
}

function midpoint(pts: Point[]): { p: Point; angle: number } | null {
  if (pts.length < 2) return null;
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  let target = total / 2;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (target <= len || i === pts.length - 2) {
      const t = len === 0 ? 0 : target / len;
      return {
        p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      };
    }
    target -= len;
  }
  return null;
}

function wirePath(w: SceneWire, smooth: boolean): string {
  return smooth ? roundedPath(w.pts, 1) : polylinePath(w.pts, 1);
}

function wireColor(w: SceneWire, scene: Scene): string {
  if (w.unstable) return scene.theme.signal.unstable;
  switch (w.state) {
    case 'high':
      return scene.theme.signal.high;
    case 'x':
      return scene.theme.signal.x;
    case 'z':
      return scene.theme.signal.z;
    default:
      return scene.theme.signal.low;
  }
}

function wireStroke(w: SceneWire, scene: Scene): number {
  const s = scene.theme.stroke;
  if (w.unstable) return s.wireHigh;
  if (w.width > 1) return s.wireBus;
  return w.state === 'high' ? s.wireHigh : s.wire;
}

function dashFor(w: SceneWire): string {
  if (w.unstable) return ` stroke-dasharray="0.18,0.12"`;
  if (w.state === 'x' || w.state === 'z') return ` stroke-dasharray="0.22,0.16"`;
  return '';
}

/** Render a scene to a standalone SVG document. */
export function sceneToSvg(scene: Scene, options: SvgOptions = {}): string {
  const padding = options.padding ?? 1.5;
  const showBackground = options.background ?? true;
  const showGrid = options.grid ?? false;
  const gridStep = options.gridStep ?? 1;
  const smooth = options.smoothWires ?? false;
  const busLabels = options.busLabels ?? true;
  const theme = scene.theme;

  const b = scene.bounds;
  const titleW = options.titleBlock ? Math.min(16, Math.max(9, b.w * 0.42)) : 0;
  const titleH = options.titleBlock ? 3.2 : 0;
  const titleGap = options.titleBlock ? 0.9 : 0;

  // The title block sits below the drawing, never on top of it.
  const contentW = Math.max(b.w, titleW);
  const contentH = b.h + (options.titleBlock ? titleGap + titleH : 0);

  let vbX = b.x - padding + (contentW - b.w) / 2;
  let vbY = b.y - padding;
  let vbW = Math.max(1, contentW + padding * 2);
  let vbH = Math.max(1, contentH + padding * 2);

  // Optionally snap the drawing to a real paper aspect ratio so it prints
  // exactly as previewed.
  const paperAspect = PAPER_ASPECTS[options.paper ?? 'none'];
  if (paperAspect) {
    const target = options.orientation === 'portrait' ? 1 / paperAspect : paperAspect;
    if (vbW / vbH < target) {
      const nextW = vbH * target;
      vbX -= (nextW - vbW) / 2;
      vbW = nextW;
    } else {
      const nextH = vbW / target;
      vbY -= (nextH - vbH) / 2;
      vbH = nextH;
    }
  }

  const pxW = Math.round(vbW * UNIT);
  const pxH = Math.round(vbH * UNIT);

  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(vbX)} ${n(vbY)} ${n(vbW)} ${n(vbH)}" ` +
      `width="${pxW}" height="${pxH}" font-family="${SANS}">`,
  );

  if (showBackground) {
    out.push(
      `<rect x="${n(vbX)}" y="${n(vbY)}" width="${n(vbW)}" height="${n(vbH)}" fill="${theme.canvas}"/>`,
    );
  }

  if (showGrid) {
    out.push(`<g stroke="${theme.grid}" stroke-width="0.02">`);
    const x0 = Math.floor(vbX / gridStep) * gridStep;
    const y0 = Math.floor(vbY / gridStep) * gridStep;
    for (let x = x0; x <= vbX + vbW; x += gridStep) {
      out.push(`<line x1="${n(x)}" y1="${n(vbY)}" x2="${n(x)}" y2="${n(vbY + vbH)}"/>`);
    }
    for (let y = y0; y <= vbY + vbH; y += gridStep) {
      out.push(`<line x1="${n(vbX)}" y1="${n(y)}" x2="${n(vbX + vbW)}" y2="${n(y)}"/>`);
    }
    out.push('</g>');
  }

  // Wires first so components sit on top.
  out.push('<g fill="none" stroke-linecap="round" stroke-linejoin="round">');
  for (const w of scene.wires) {
    const color = wireColor(w, scene);
    const stroke = wireStroke(w, scene);
    out.push(
      `<path d="${wirePath(w, smooth)}" stroke="${color}" stroke-width="${n(stroke)}"${dashFor(w)}/>`,
    );
  }
  out.push('</g>');

  if (busLabels) {
    for (const w of scene.wires) {
      if (w.width <= 1) continue;
      const m = midpoint(w.pts);
      if (!m) continue;
      const perp = m.angle + Math.PI / 2;
      const r = 0.28;
      const ax = m.p.x + Math.cos(perp) * r;
      const ay = m.p.y + Math.sin(perp) * r;
      const bx = m.p.x - Math.cos(perp) * r;
      const by = m.p.y - Math.sin(perp) * r;
      out.push(
        `<line x1="${n(ax)}" y1="${n(ay)}" x2="${n(bx)}" y2="${n(by)}" stroke="${theme.text.muted}" stroke-width="0.06"/>`,
      );
      const lx = m.p.x + Math.cos(m.angle) * 0.18;
      const ly = m.p.y + Math.sin(m.angle) * 0.18 - 0.28;
      out.push(
        `<text x="${n(lx)}" y="${n(ly)}" font-size="0.36" fill="${theme.text.secondary}" text-anchor="middle">${w.width}</text>`,
      );
    }
  }

  // Components.
  for (const c of scene.components) {
    const cat = theme.category[c.category];
    out.push(`<g transform="${componentTransform(c)}">`);
    for (const cmd of c.shapes) {
      const fill =
        cmd.fill === 'body'
          ? cat.fill
          : cmd.fill === 'solid'
            ? cat.stroke
            : 'none';
      const stroke = cmd.stroke === false ? 'none' : cat.stroke;
      const sw = cmd.width ?? theme.stroke.body;
      out.push(
        `<path d="${cmd.d}" fill="${fill}" stroke="${stroke}" stroke-width="${n(sw)}" stroke-linejoin="round"/>`,
      );
    }

    if (c.lamp) {
      const lampColor = c.lamp.on ? theme.lampOn : 'none';
      out.push(
        `<circle cx="${n(c.lamp.x - c.inst.x)}" cy="${n(c.lamp.y - c.inst.y)}" r="${n(c.lamp.r)}" ` +
          `fill="${lampColor}" stroke="${cat.stroke}" stroke-width="${n(theme.stroke.body)}"/>`,
      );
    }

    if (c.glyph) {
      out.push(
        `<text x="${n(c.glyphAt.x)}" y="${n(c.glyphAt.y)}" font-size="${n(c.glyphSize * 0.5)}" ` +
          `fill="${theme.text.onFill}" text-anchor="middle" dominant-baseline="central" ` +
          `font-weight="600">${esc(c.glyph)}</text>`,
      );
    }

    if (c.readout) {
      const color = c.readoutState === 'high' ? theme.signal.high : theme.text.secondary;
      out.push(
        `<text x="${n(c.glyphAt.x)}" y="${n(c.glyphAt.y)}" font-size="0.46" fill="${color}" ` +
          `text-anchor="middle" dominant-baseline="central" font-weight="600">${esc(c.readout)}</text>`,
      );
    }

    out.push('</g>');

    // Caption and pin names live outside the component transform so the text
    // stays horizontal on rotated and mirrored parts.
    out.push(
      `<text x="${n(c.captionAt.x)}" y="${n(c.captionAt.y)}" font-size="0.34" ` +
        `fill="${theme.text.muted}" text-anchor="middle" ` +
        `dominant-baseline="${c.captionAt.anchor === 'below' ? 'hanging' : 'auto'}" ` +
        `font-family="${MONO}">${esc(c.caption)}</text>`,
    );
    for (const p of c.pinLabels) {
      out.push(
        `<text x="${n(p.x)}" y="${n(p.y)}" font-size="0.26" fill="${theme.text.secondary}" ` +
          `text-anchor="${p.align === 'start' ? 'start' : p.align === 'end' ? 'end' : 'middle'}" ` +
          `dominant-baseline="central" font-family="${MONO}">${esc(p.text)}</text>`,
      );
    }
  }

  if (options.titleBlock) {
    out.push(
      renderTitleBlock(options.titleBlock, scene, {
        x: vbX + vbW - titleW - padding,
        y: vbY + vbH - titleH - padding * 0.6,
        w: titleW,
        h: titleH,
      }),
    );
  }

  out.push('</svg>');
  return out.join('\n');
}

function renderTitleBlock(
  tb: TitleBlock,
  scene: Scene,
  box: { x: number; y: number; w: number; h: number },
): string {
  const { x, y, w, h } = box;
  const ink = scene.theme.text.primary;
  const lines: string[] = [];
  lines.push(`<g>`);
  lines.push(
    `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="#ffffff" stroke="${ink}" stroke-width="0.07"/>`,
  );

  const titleH = h * 0.38;
  lines.push(
    `<line x1="${n(x)}" y1="${n(y + titleH)}" x2="${n(x + w)}" y2="${n(y + titleH)}" stroke="${ink}" stroke-width="0.045"/>`,
  );
  // Shrink the title so a long circuit name cannot overrun the sheet.
  const title = tb.title ?? 'Circuit';
  const titleSize = Math.min(titleH * 0.55, ((w - 0.55) / Math.max(1, title.length)) * 1.6);
  lines.push(
    `<text x="${n(x + 0.28)}" y="${n(y + titleH * 0.7)}" font-size="${n(titleSize)}" fill="${ink}" font-weight="700">${esc(
      title,
    )}</text>`,
  );

  const rowH = (h - titleH) / 2;
  const colW = w / 2;
  const cols: [string, string][] = [
    ['Course', tb.course ?? ''],
    ['Author', tb.author ?? ''],
    ['Date', tb.date ?? new Date().toISOString().slice(0, 10)],
    ['Rev', tb.revision ?? 'A'],
  ];
  cols.forEach(([k, v], i) => {
    const cx = x + (i % 2) * colW;
    const cy = y + titleH + Math.floor(i / 2) * rowH;
    if (i > 0) {
      lines.push(
        `<line x1="${n(cx)}" y1="${n(cy)}" x2="${n(cx)}" y2="${n(cy + rowH)}" stroke="${ink}" stroke-width="0.035"/>`,
      );
    }
    if (i >= 2) {
      lines.push(
        `<line x1="${n(x)}" y1="${n(cy)}" x2="${n(x + w)}" y2="${n(cy)}" stroke="${ink}" stroke-width="0.035"/>`,
      );
    }
    const size = rowH * 0.42;
    lines.push(
      `<text x="${n(cx + 0.24)}" y="${n(cy + rowH * 0.42)}" font-size="${n(size * 0.7)}" fill="${scene.theme.text.muted}">${esc(k)}</text>`,
    );
    lines.push(
      `<text x="${n(cx + 0.24)}" y="${n(cy + rowH * 0.86)}" font-size="${n(size)}" fill="${ink}">${esc(v)}</text>`,
    );
  });
  lines.push('</g>');
  return lines.join('');
}

/** Wrap an SVG document in a data URL suitable for an <img> or download. */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
