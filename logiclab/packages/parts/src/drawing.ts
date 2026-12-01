/** Path builders for part silhouettes. All coordinates are local grid units. */

export function rect(x: number, y: number, w: number, h: number): string {
  return `M${x},${y} L${x + w},${y} L${x + w},${y + h} L${x},${y + h} Z`;
}

export function circle(cx: number, cy: number, r: number): string {
  return `M${cx - r},${cy} a${r},${r} 0 1,0 ${r * 2},0 a${r},${r} 0 1,0 ${-r * 2},0 Z`;
}

export function line(x1: number, y1: number, x2: number, y2: number): string {
  return `M${x1},${y1} L${x2},${y2}`;
}

/** Classic "D" silhouette of an AND gate. Body width is 3. */
export function andBody(h: number): string {
  const r = h / 2;
  const x = 3 - r;
  return `M0,0 L${x},0 A${r},${r} 0 0 1 ${x},${h} L0,${h} Z`;
}

/** Curved shield of an OR gate. Body width is 3. */
export function orBody(h: number): string {
  const mid = h / 2;
  return (
    `M0,0 Q${3 * 0.62},0 3,${mid} ` +
    `Q${3 * 0.62},${h} 0,${h} ` +
    `Q${3 * 0.28},${mid} 0,0 Z`
  );
}

/** The extra arc that turns an OR into an XOR. */
export function xorArc(h: number): string {
  return `M-0.42,0 Q${-0.42 + 0.84},${h / 2} -0.42,${h}`;
}

/** Triangle used by NOT, buffer and tristate gates. */
export function triBody(h: number): string {
  return `M0,0 L3,${h / 2} L0,${h} Z`;
}

/** Narrowing trapezoid: a multiplexer. */
export function trapIn(h: number, w = 2): string {
  const inset = Math.min(0.45, h / 4);
  return `M0,0 L${w},${inset} L${w},${h - inset} L0,${h} Z`;
}

/** Widening trapezoid: a decoder or demultiplexer. */
export function trapOut(h: number, w = 2): string {
  const inset = Math.min(0.45, h / 4);
  return `M0,${inset} L${w},0 L${w},${h} L0,${h - inset} Z`;
}

/** Clock notch: the small triangle drawn on a clock pin. */
export function clockNotch(x: number, cy: number, size = 0.3): string {
  return `M${x},${cy - size} L${x + size},${cy} L${x},${cy + size} Z`;
}

/** A square-wave glyph, used on clock generators. */
export function squareWave(x: number, y: number, w: number, h: number): string {
  const step = w / 4;
  return (
    `M${x},${y + h} L${x},${y} L${x + step},${y} L${x + step},${y + h} ` +
    `L${x + step * 2},${y + h} L${x + step * 2},${y} L${x + step * 3},${y} ` +
    `L${x + step * 3},${y + h} L${x + w},${y + h}`
  );
}

/** Zebra edge used to signal a bus width change or a splitter. */
export function chevron(x: number, y: number, size = 0.2): string {
  return `M${x},${y} l${size},${size} l${-size},${size}`;
}
