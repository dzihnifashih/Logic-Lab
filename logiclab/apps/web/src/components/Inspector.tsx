import { getPart, type AttrSpec } from '@logiclab/parts';
import type { Scene, SceneComponent } from '@logiclab/scene';
import { PART_REGISTRY } from '@logiclab/parts';
import type { Editor } from '../useEditor';

interface Props {
  editor: Editor;
  scene: Scene;
  /** Netlist net count, so this panel agrees with the status bar. */
  netCount: number;
}

function AttrField({
  spec,
  value,
  onChange,
}: {
  spec: AttrSpec;
  value: string | number | boolean | undefined;
  onChange: (value: string | number | boolean) => void;
}) {
  if (spec.type === 'bool') {
    return (
      <div className="toggle-row">
        <span>{spec.label}</span>
        <button
          className="switch"
          role="switch"
          aria-checked={Boolean(value)}
          aria-label={spec.label}
          onClick={() => onChange(!value)}
        />
      </div>
    );
  }

  if (spec.type === 'choice') {
    return (
      <div className="field">
        <div className="field-label">{spec.label}</div>
        <select value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          {spec.options?.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (spec.type === 'int') {
    return (
      <div className="field">
        <div className="field-label">
          <span>{spec.label}</span>
          {spec.min !== undefined && spec.max !== undefined && (
            <span className="value-badge">
              {spec.min}–{spec.max}
            </span>
          )}
        </div>
        <input
          type="number"
          value={typeof value === 'number' ? value : Number(value ?? 0)}
          min={spec.min}
          max={spec.max}
          step={1}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (!Number.isFinite(n)) return;
            let v = Math.round(n);
            if (spec.min !== undefined) v = Math.max(spec.min, v);
            if (spec.max !== undefined) v = Math.min(spec.max, v);
            onChange(v);
          }}
        />
      </div>
    );
  }

  return (
    <div className="field">
      <div className="field-label">{spec.label}</div>
      <input
        type="text"
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/** Live values of a part's pins, as an instrument rather than a form field. */
function ReadoutCard({ comp, scene }: { comp: SceneComponent | null; scene: Scene }) {
  if (!comp) return null;
  const pins = comp.pins.slice(0, 8);
  if (pins.length === 0) return null;

  const labelFor = (id: string): string => {
    const match = /^in(\d+)$/.exec(id);
    if (match) {
      const index = Number(match[1]);
      return index < 3 ? ['A', 'B', 'C'][index] : `In${index}`;
    }
    if (id === 'out') return 'Out';
    return id.toUpperCase();
  };

  const valueFor = (netId: number | undefined, state: string): string => {
    if (netId === undefined) return '–';
    const wire = scene.wires.find((w) => w.netId === netId);
    if (wire?.text) return wire.text;
    return state === 'high' ? '1' : state === 'low' ? '0' : state === 'x' ? 'X' : 'Z';
  };

  return (
    <div className="readout-card">
      <div className="readout-head">
        <span>Live readout</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, textTransform: 'none', letterSpacing: 0 }}>
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: comp.readoutState === 'high' ? 'var(--accent)' : 'var(--border-strong)',
            }}
          />
          {comp.busWidth > 1 ? `${comp.busWidth}-bit` : '1-bit'}
        </span>
      </div>
      <div className="readout-grid">
        {pins.map((pin) => (
          <div className="readout-cell" key={pin.id} data-state={pin.state}>
            <span className="readout-pin">{labelFor(pin.id)}</span>
            <span className="readout-value">{valueFor(pin.netId, pin.state)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Inspector({ editor, scene, netCount }: Props) {
  const { selection, circuit, project } = editor;
  const comps = circuit.components.filter((c) => selection.comps.includes(c.id));
  const wires = circuit.wires.filter((w) => selection.wires.includes(w.id));
  const single = comps.length === 1 && wires.length === 0 ? comps[0] : null;
  const def = single ? getPart(single.kind) : null;
  const sceneComp = single ? (scene.components.find((c) => c.id === single.id) ?? null) : null;

  return (
    <>
      <div className={single ? 'panel-head inspector-head' : 'panel-head'}>
        {single ? (
          <>
            <div style={{ minWidth: 0 }}>
              <div className="panel-eyebrow">Selected part</div>
              <div className="panel-heading">
                {def?.label ?? single.kind}
                {sceneComp ? ` (${sceneComp.designator})` : ''}
              </div>
            </div>
            <span className="chip">{sceneComp && sceneComp.busWidth > 1 ? `${sceneComp.busWidth}-bit` : '1-bit'}</span>
          </>
        ) : (
          <>
            <span className="panel-title">Inspector</span>
            {comps.length + wires.length > 0 && (
              <span className="chip">{comps.length + wires.length} selected</span>
            )}
          </>
        )}
      </div>

      <div className="inspector-body">
        {single && def && (
          <>
            <div className="field">
              <div className="field-label">
                <span>Label</span>
              </div>
              <input
                type="text"
                value={single.label ?? ''}
                placeholder={sceneComp?.designator ?? 'Optional name'}
                onChange={(e) => editor.setLabel(single.id, e.target.value)}
              />
            </div>

            <div className="section-title">Appearance</div>
            <div className="field">
              <div className="field-label">
                <span>Rotation</span>
              </div>
              <div className="segmented" role="group" aria-label="Rotation">
                {([0, 90, 180, 270] as const).map((deg) => (
                  <button
                    key={deg}
                    aria-pressed={single.rot === deg}
                    onClick={() => {
                      const delta = (((deg - single.rot + 360) % 360) as 0 | 90 | 180 | 270);
                      if (delta === 0) return;
                      editor.rotateSelection(delta === 270 ? -90 : (delta as 90 | 180));
                    }}
                    title={`Rotate to ${deg}°`}
                  >
                    {deg}°
                  </button>
                ))}
              </div>
            </div>

            <div className="toggle-row">
              <span>Mirror horizontally</span>
              <button
                className="switch"
                role="switch"
                aria-checked={single.mirror}
                aria-label="Mirror horizontally"
                onClick={() => editor.mirrorSelection()}
              />
            </div>

            <ReadoutCard comp={sceneComp} scene={scene} />

            {(def.attrSpecs?.length ?? 0) > 0 && (
              <>
                <div className="section-title">Properties</div>
                {def.attrSpecs?.map((spec) => (
                  <AttrField
                    key={spec.key}
                    spec={spec}
                    value={single.attrs[spec.key] ?? def.defaults[spec.key]}
                    onChange={(v) => editor.setAttr(single.id, spec.key, v)}
                  />
                ))}
              </>
            )}

            <div className="btn-row">
              <button className="ghost" onClick={() => editor.duplicateSelection()} title="Duplicate (Ctrl+D)">
                Duplicate
              </button>
              <button className="ghost" style={{ color: 'var(--danger)' }} onClick={() => editor.removeSelection()}>
                Delete
              </button>
            </div>

            {def.description && <p className="hint">{def.description}</p>}
          </>
        )}

        {!single && comps.length + wires.length > 0 && (
          <>
            <div className="kv">
              <span>Components</span>
              <b>{comps.length}</b>
            </div>
            <div className="kv">
              <span>Wires</span>
              <b>{wires.length}</b>
            </div>
            {wires.length > 0 && (
              <div className="kv">
                <span>Net width</span>
                <b>
                  {Math.max(
                    1,
                    ...wires.map((w) => {
                      const net = scene.wires.find((s) => s.id === w.id);
                      return net?.width ?? 1;
                    }),
                  )}{' '}
                  bit
                </b>
              </div>
            )}
            <div className="btn-row">
              <button className="ghost" onClick={() => editor.rotateSelection(90)}>
                ⟳ Rotate
              </button>
              <button className="ghost" onClick={() => editor.mirrorSelection()}>
                ⇋ Mirror
              </button>
              <button className="ghost" onClick={() => editor.duplicateSelection()}>
                Duplicate
              </button>
              <button className="ghost" style={{ color: 'var(--danger)' }} onClick={() => editor.removeSelection()}>
                Delete
              </button>
            </div>
          </>
        )}

        {!single && comps.length + wires.length === 0 && (
          <>
            <p className="inspector-empty" style={{ padding: '4px 0 8px' }}>
              Select a part or wire to edit it. Click an input pin to poke its value while the circuit runs.
            </p>

            <div className="section-title" style={{ marginTop: 4 }}>
              Project
            </div>
            <div className="kv">
              <span>Circuit</span>
              <b>{circuit.name}</b>
            </div>
            <div className="kv">
              <span>Parts</span>
              <b>{circuit.components.length}</b>
            </div>
            <div className="kv">
              <span>Wires</span>
              <b>{circuit.wires.length}</b>
            </div>
            <div className="kv">
              <span>Nets</span>
              <b>{netCount}</b>
            </div>

            <div className="section-title">Canvas</div>
            <div className="toggle-row">
              <span>Grid</span>
              <button
                className="switch"
                role="switch"
                aria-checked={project.settings.showGrid}
                aria-label="Show grid"
                onClick={() => editor.setSettings({ showGrid: !project.settings.showGrid })}
              />
            </div>
            <div className="toggle-row">
              <span>Bus width labels</span>
              <button
                className="switch"
                role="switch"
                aria-checked={project.settings.showBusLabels}
                aria-label="Show bus width labels"
                onClick={() => editor.setSettings({ showBusLabels: !project.settings.showBusLabels })}
              />
            </div>
            <div className="toggle-row">
              <span>Signal animation</span>
              <button
                className="switch"
                role="switch"
                aria-checked={project.settings.animate}
                aria-label="Signal animation"
                onClick={() => editor.setSettings({ animate: !project.settings.animate })}
              />
            </div>

            <div className="field" style={{ marginTop: 10 }}>
              <div className="field-label">
                <span>Clock period</span>
                <span className="value-badge">{project.settings.clockMs} ms</span>
              </div>
              <input
                type="range"
                min={80}
                max={2000}
                step={20}
                value={project.settings.clockMs}
                onChange={(e) => editor.setSettings({ clockMs: Number(e.target.value) })}
              />
            </div>

            <div className="section-title">Signal legend</div>
            {(
              [
                ['High', scene.theme.signal.high, 'thick'],
                ['Low', scene.theme.signal.low, 'thin'],
                ['Unknown', scene.theme.signal.x, 'dashed'],
                ['High-Z', scene.theme.signal.z, 'dashed'],
              ] as const
            ).map(([label, color, note]) => (
              <div className="kv" key={label}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 26, height: 0, borderTop: `${note === 'thick' ? 3 : 1.5}px ${note === 'dashed' ? 'dashed' : 'solid'} ${color}` }} />
                  {label}
                </span>
                <span style={{ fontSize: 10.5, color: 'var(--text-3)' }}>{note}</span>
              </div>
            ))}

            <p className="hint">
              Strokes get heavier for high signals, so the schematic still reads when printed in black and white.
            </p>
          </>
        )}
      </div>
    </>
  );
}
