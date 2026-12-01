# LogicLab

A digital logic studio for the browser: draw a circuit, wire it pin to pin, watch signals
move, and print the schematic as clean vector art.

LogicLab is a personal project. It is not a Logisim clone and not a product; it is the
simulator I wanted while studying digital logic — smoother animation, a lighter canvas, and
prints that look like a lab report instead of a screenshot.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 57 unit tests
npm run smoke      # headless UI walkthrough (needs the dev server running)
npm run typecheck
npm run build
npm run preview:app  # serve the production build on :5173, for installing
```

## Install as a desktop app

LogicLab is a PWA, so it can live on your desktop like a native app — its own window, no
address bar, and it opens with no server running.

```bash
npm run preview:app    # builds, then serves on http://localhost:5173
```

Open <http://localhost:5173> in Chrome or Edge, then install it:

- **Chrome** — address-bar install icon, or menu → *Cast, save and share* → *Install page as app*
- **Edge** — menu → *Apps* → *Install this site as an app*

Tick **Create desktop shortcut** (Chrome sometimes leaves it unticked). Windows adds the
Start-menu entry automatically.

**Use `localhost:5173`, not a different port.** The installed window shares its origin with
the dev server, which is where the `localStorage` autosave lives — install from another
origin and the app starts with an empty project.

Once installed, the service worker caches the shell, so the icon works offline. After
changing the app, run `npm run preview:app` and open it once to pick up the new build; it
keeps serving the cached version until then.

Icons are generated from the same vector mark as the favicon:

```bash
npm run icons          # writes apps/web/public/icons/*.png
```

The PNGs are committed, so a normal build never runs this.

## What works today

**Editing**
- Place parts from a searchable, category-grouped palette. Every part is drawn from its own
  path data, so each one is recognisable by silhouette alone.
- Move, marquee-select, rotate (90° either way), mirror, duplicate, delete.
- Drag from a pin to another pin to create a wire. Wires snap to a half-grid and route
  orthogonally. A wire endpoint dropped on another wire joins that net; two wires that merely
  cross do **not** connect.
- Undo / redo across every edit, including multi-step drags.
- Autosave to `localStorage`; project import/export as JSON.

**Simulation**
- Event-driven simulator with per-component propagation delay, running in pure TypeScript.
- Four-state logic (`0`, `1`, `X`, `Z`) and arbitrary-width buses.
- Combinational loops are detected and flagged as oscillating instead of hanging the tab.
- Clock parts, input pins, buttons, flip-flops, counters, registers, RAM/ROM.
- Run, pause, single-step, speed control, reset.

**Reading the circuit**
- Signal strength is encoded in **stroke weight**, not just colour: high is thick and dark,
  low is thin and pale, unknown/high-Z is dashed. The drawing still reads when printed in
  black and white.
- Signal pulses travel along the wires when a net changes.
- Chronogram panel: probe any net with `T` and watch it over time.

**Output**
- Print preview renders the same scene through a second backend that emits real SVG — not a
  canvas snapshot. Includes a title block, bus-width ticks, and A4/A3/Letter paper snapping.
- Download the SVG, or send it straight to the printer.

**Looks**
- Light canvas by default, with a dark theme and a monochrome print theme.
- ANSI and IEC symbol sets.

## Keyboard

| Key | Action |
| --- | --- |
| `V` / `W` | Select tool / wire tool |
| `R` / `Shift+R` | Rotate right / left |
| `M` | Mirror |
| `P` | Run or pause |
| `T` | Trace the selection in the chronogram |
| `F` | Fit the circuit in view |
| `Space` + drag | Pan |
| Arrows | Nudge selection (`Shift` = bigger step) |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Ctrl+D` | Duplicate |
| `Ctrl+S` | Export project |
| `Delete` | Delete selection |
| `Esc` | Back to select |
| `?` | Shortcut reminder |

## Architecture

Three pillars, each independent of the others:

```
packages/core       headless netlist + event-driven simulator (no DOM, no rendering)
packages/parts      declarative part table: geometry, pins, evaluation, attributes
packages/scene      turns a circuit + netlist into a renderer-agnostic scene
packages/render-pixi  WebGL backend for the live canvas
packages/render-svg   SVG backend for print and export
apps/web            React shell: editor state, simulation clock, UI
```

The important seam is `packages/scene`. Both backends consume the same `Scene`, so what you
see on screen and what comes out of the printer cannot drift apart.

`packages/core` has no rendering or React dependency at all, which is why the simulator is
testable in plain Node and could later run in a worker or on a server.

### Data model in one paragraph

A `Circuit` holds components and wires in grid units. `buildNetlist` flattens geometry into
nets: pins land on wires, wire endpoints merge, crossings do not. The `Simulator` then
propagates values through nets with a delay per component and records a change trace, which
drives both the pulse animation and the chronogram.

Each component also carries a `ref` designator (`U3`, `LED1`) assigned once on placement and
saved with the file, so the canvas, the inspector and the printed sheet all agree — and
deleting a part never renumbers its neighbours.

## Design rules

1. **Silhouette first.** Each part has a distinct outline, readable at 16 px in the palette.
2. **Weight carries meaning.** High/low differ by stroke thickness before colour, so the
   schematic survives monochrome printing and colour-blind viewing.
3. **Selection never recolours a part.** It draws an offset dashed outline instead, so the
   part's own colours keep their meaning.
4. **Animation degrades gracefully.** Above roughly 30 Hz of net activity, pulses collapse
   into a steady activity tint rather than a strobe.
5. **No additive glow on a light canvas.** Bright-on-bright bloom is unreadable on paper-white.

## Not included

Deliberately out of scope for now: FPGA board flashing, VHDL generation, a Tcl/Tk console,
and JVM plugin loading. A Logisim `.circ` importer is planned but not written yet.

## Credits

Type is Inter and JetBrains Mono, both under the SIL Open Font License 1.1 and self-hosted
from `apps/web/public/fonts` (licence texts sit beside the `.woff2` files) so the app needs
no network at runtime.

## Status

Milestones 0–4 of the plan are done: core simulator, part library, scene layer, both
renderers, and the editor shell. Next up: subcircuits/hierarchy, the `.circ` importer, Verilog
import/export, and a RISC-V RV32I subset CPU as a demo circuit.

The development plan lives at `~/.opencode/plan/logiclab-plan.md`.
