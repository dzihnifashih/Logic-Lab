import type { Graphics } from 'pixi.js';

/**
 * Minimal SVG path reader for the subset our part silhouettes use:
 * M, L, H, V, C, Q, A, Z (absolute and relative), plus the shorthand S and T.
 *
 * Pixi's own `Graphics.svg()` re-parses a full SVG document, which needs a DOM
 * element to resolve `<defs>`; feeding it a bare `<path>` string throws. Parsing
 * the data here keeps the renderer independent of the document and is faster,
 * since silhouettes are re-used for every instance of a part.
 */

const CMD = /([MmLlHhVvCcSsQqTtAaZz])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/gi;

type Token = { cmd: string } | { num: number };

function tokenize(d: string): Token[] {
  const out: Token[] = [];
  let match: RegExpExecArray | null;
  CMD.lastIndex = 0;
  while ((match = CMD.exec(d)) !== null) {
    if (match[1]) out.push({ cmd: match[1] });
    else out.push({ num: Number(match[2]) });
  }
  return out;
}

function arcToCubics(
  x1: number,
  y1: number,
  rx: number,
  ry: number,
  rotationDeg: number,
  largeArc: boolean,
  sweep: boolean,
  x2: number,
  y2: number,
): number[][] {
  if (rx === 0 || ry === 0) return [[x1, y1, x2, y2, x2, y2]];
  rx = Math.abs(rx);
  ry = Math.abs(ry);

  const phi = (rotationDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  // Scale radii up if they are too small to span the endpoints.
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const sign = largeArc === sweep ? -1 : 1;
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const coef = sign * Math.sqrt(Math.max(0, num / den));
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const angle = (ux: number, uy: number, vx: number, vy: number): number => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    let a = Math.acos(Math.max(-1, Math.min(1, dot / (len || 1))));
    if (ux * vy - uy * vx < 0) a = -a;
    return a;
  };

  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let delta = angle(
    (x1p - cxp) / rx,
    (y1p - cyp) / ry,
    (-x1p - cxp) / rx,
    (-y1p - cyp) / ry,
  );
  if (!sweep && delta > 0) delta -= Math.PI * 2;
  if (sweep && delta < 0) delta += Math.PI * 2;

  const segments = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2)));
  const step = delta / segments;
  const k = (4 / 3) * Math.tan(step / 4);

  const out: number[][] = [];
  let t1 = theta1;
  for (let i = 0; i < segments; i++) {
    const t2 = t1 + step;
    const cos1 = Math.cos(t1);
    const sin1 = Math.sin(t1);
    const cos2 = Math.cos(t2);
    const sin2 = Math.sin(t2);

    const p1x = cx + rx * cos1 * cosPhi - ry * sin1 * sinPhi;
    const p1y = cy + rx * cos1 * sinPhi + ry * sin1 * cosPhi;
    const p2x = cx + rx * cos2 * cosPhi - ry * sin2 * sinPhi;
    const p2y = cy + rx * cos2 * sinPhi + ry * sin2 * cosPhi;

    const d1x = -rx * sin1 * cosPhi - ry * cos1 * sinPhi;
    const d1y = -rx * sin1 * sinPhi + ry * cos1 * cosPhi;
    const d2x = -rx * sin2 * cosPhi - ry * cos2 * sinPhi;
    const d2y = -rx * sin2 * sinPhi + ry * cos2 * cosPhi;

    out.push([
      p1x + k * d1x,
      p1y + k * d1y,
      p2x - k * d2x,
      p2y - k * d2y,
      p2x,
      p2y,
    ]);
    t1 = t2;
  }
  return out;
}

/** Append an SVG path to a Pixi Graphics object without re-parsing a document. */
export function buildPath(g: Graphics, d: string): void {
  const tokens = tokenize(d);
  let i = 0;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let prevCmd = '';
  let prevCtrlX = 0;
  let prevCtrlY = 0;

  const nextNum = (): number => {
    const t = tokens[i++];
    return t && 'num' in t ? t.num : 0;
  };

  while (i < tokens.length) {
    const head = tokens[i];
    let cmd: string;
    if (head && 'cmd' in head) {
      cmd = head.cmd;
      i++;
    } else {
      // Implicit repeat of the previous command; M repeats as L, m as l.
      cmd = prevCmd === 'M' ? 'L' : prevCmd === 'm' ? 'l' : prevCmd;
    }
    const rel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    switch (upper) {
      case 'M': {
        cx = nextNum() + (rel ? cx : 0);
        cy = nextNum() + (rel ? cy : 0);
        sx = cx;
        sy = cy;
        g.moveTo(cx, cy);
        break;
      }
      case 'L': {
        cx = nextNum() + (rel ? cx : 0);
        cy = nextNum() + (rel ? cy : 0);
        g.lineTo(cx, cy);
        break;
      }
      case 'H': {
        cx = nextNum() + (rel ? cx : 0);
        g.lineTo(cx, cy);
        break;
      }
      case 'V': {
        cy = nextNum() + (rel ? cy : 0);
        g.lineTo(cx, cy);
        break;
      }
      case 'C': {
        const x1 = nextNum() + (rel ? cx : 0);
        const y1 = nextNum() + (rel ? cy : 0);
        const x2 = nextNum() + (rel ? cx : 0);
        const y2 = nextNum() + (rel ? cy : 0);
        const x = nextNum() + (rel ? cx : 0);
        const y = nextNum() + (rel ? cy : 0);
        g.bezierCurveTo(x1, y1, x2, y2, x, y);
        prevCtrlX = x2;
        prevCtrlY = y2;
        cx = x;
        cy = y;
        break;
      }
      case 'S': {
        const x1 = 2 * cx - prevCtrlX;
        const y1 = 2 * cy - prevCtrlY;
        const x2 = nextNum() + (rel ? cx : 0);
        const y2 = nextNum() + (rel ? cy : 0);
        const x = nextNum() + (rel ? cx : 0);
        const y = nextNum() + (rel ? cy : 0);
        g.bezierCurveTo(x1, y1, x2, y2, x, y);
        prevCtrlX = x2;
        prevCtrlY = y2;
        cx = x;
        cy = y;
        break;
      }
      case 'Q': {
        const qx = nextNum() + (rel ? cx : 0);
        const qy = nextNum() + (rel ? cy : 0);
        const x = nextNum() + (rel ? cx : 0);
        const y = nextNum() + (rel ? cy : 0);
        g.quadraticCurveTo(qx, qy, x, y);
        prevCtrlX = qx;
        prevCtrlY = qy;
        cx = x;
        cy = y;
        break;
      }
      case 'T': {
        const qx = 2 * cx - prevCtrlX;
        const qy = 2 * cy - prevCtrlY;
        const x = nextNum() + (rel ? cx : 0);
        const y = nextNum() + (rel ? cy : 0);
        g.quadraticCurveTo(qx, qy, x, y);
        prevCtrlX = qx;
        prevCtrlY = qy;
        cx = x;
        cy = y;
        break;
      }
      case 'A': {
        const rx = nextNum();
        const ry = nextNum();
        const rot = nextNum();
        const large = nextNum() !== 0;
        const sweep = nextNum() !== 0;
        const x = nextNum() + (rel ? cx : 0);
        const y = nextNum() + (rel ? cy : 0);
        for (const cubic of arcToCubics(cx, cy, rx, ry, rot, large, sweep, x, y)) {
          g.bezierCurveTo(cubic[0], cubic[1], cubic[2], cubic[3], cubic[4], cubic[5]);
        }
        cx = x;
        cy = y;
        break;
      }
      case 'Z': {
        g.closePath();
        cx = sx;
        cy = sy;
        break;
      }
      default:
        // Unknown command: skip a single token so we cannot loop forever.
        i++;
        break;
    }
    prevCmd = cmd;
  }
}
