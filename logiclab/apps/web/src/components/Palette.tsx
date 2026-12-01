import { useMemo, useState, type CSSProperties } from 'react';
import {
  ALL_PARTS,
  CATEGORY_LABELS,
  PARTS_BY_CATEGORY,
  type Category,
  type PartDef,
} from '@logiclab/parts';
import type { Theme } from '@logiclab/scene';
import { CATEGORY_ACCENT } from '@logiclab/scene';

interface Props {
  theme: Theme;
  symbolSet: 'ansi' | 'iec';
  activeKind: string | null;
  onPick: (kind: string) => void;
}

const ORDER: Category[] = ['io', 'gates', 'plexers', 'arithmetic', 'seq', 'memory', 'wiring'];

/** Render a part's silhouette as a small SVG thumbnail. */
export function PartThumb({
  def,
  theme,
  symbolSet,
  width = 76,
  height = 40,
}: {
  def: PartDef;
  theme: Theme;
  symbolSet: 'ansi' | 'iec';
  width?: number;
  height?: number;
}) {
  const shapes = useMemo(() => {
    try {
      return symbolSet === 'iec' && def.shapesIec
        ? def.shapesIec(def.defaults)
        : def.shapes(def.defaults);
    } catch {
      return [];
    }
  }, [def, symbolSet]);

  const size = useMemo(() => {
    try {
      return def.size(def.defaults);
    } catch {
      return { w: 3, h: 2 };
    }
  }, [def]);

  const pad = 1.1;
  const vw = size.w + pad * 2;
  const vh = size.h + pad * 2;
  const cat = theme.category[def.category];
  const glyph = symbolSet === 'iec' ? (def.glyphIec ?? def.glyph) : def.glyph;
  const glyphAt = def.glyphAt ?? { x: size.w / 2, y: size.h / 2 };

  // Preserve aspect ratio by fitting the padded body into the thumbnail box.
  return (
    <svg viewBox={`${-pad} ${-pad} ${vw} ${vh}`} width={width} height={height} preserveAspectRatio="xMidYMid meet">
      {shapes.map((cmd, i) => {
        const fill =
          cmd.fill === 'body' ? cat.fill : cmd.fill === 'solid' ? cat.stroke : 'none';
        return (
          <path
            key={i}
            d={cmd.d}
            fill={fill}
            stroke={cmd.stroke === false ? 'none' : cat.stroke}
            strokeWidth={cmd.width ?? theme.stroke.body}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        );
      })}
      {glyph && !def.readout && (
        <text
          x={glyphAt.x}
          y={glyphAt.y}
          fontSize={(def.glyphSize ?? 1) * 0.55}
          fill={theme.text.onFill}
          textAnchor="middle"
          dominantBaseline="central"
          fontWeight={600}
        >
          {glyph}
        </text>
      )}
    </svg>
  );
}

export function Palette({ theme, symbolSet, activeKind, onPick }: Props) {
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<Set<Category>>(() => new Set());

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ORDER.map((cat) => ({ cat, parts: PARTS_BY_CATEGORY[cat] }));
    const parts = ALL_PARTS.filter(
      (p) => p.label.toLowerCase().includes(q) || p.kind.toLowerCase().includes(q) || p.category.includes(q),
    );
    return ORDER.map((cat) => ({ cat, parts: parts.filter((p) => p.category === cat) })).filter(
      (g) => g.parts.length > 0,
    );
  }, [query]);

  return (
    <>
      <div className="panel-head">
        <span className="panel-title">Parts</span>
        <span className="chip">{ALL_PARTS.length}</span>
      </div>

      <div className="search">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="text"
          placeholder="Search parts"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search parts"
        />
      </div>

      <div className="panel-scroll">
        {groups.map(({ cat, parts }) => {
          const isClosed = closed.has(cat);
          return (
            <div className="palette-group" key={cat} data-open={!isClosed}>
              <button
                className="palette-group-head"
                style={{ '--cat': CATEGORY_ACCENT[cat] } as CSSProperties}
                onClick={() =>
                  setClosed((prev) => {
                    const next = new Set(prev);
                    if (next.has(cat)) next.delete(cat);
                    else next.add(cat);
                    return next;
                  })
                }
              >
                <span className="chev">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </span>
                {CATEGORY_LABELS[cat]}
                <span style={{ marginLeft: 'auto', color: 'var(--text-3)', fontWeight: 500 }}>{parts.length}</span>
              </button>
              {!isClosed && (
                <div className="palette-group-body">
                  {parts.map((def) => (
                    <button
                      key={def.kind}
                      className="palette-item"
                      style={{ '--cat': CATEGORY_ACCENT[def.category] } as CSSProperties}
                      aria-pressed={activeKind === def.kind}
                      title={def.description ?? def.label}
                      onClick={() => onPick(def.kind)}
                    >
                      <span className="palette-thumb">
                        <PartThumb def={def} theme={theme} symbolSet={symbolSet} width={30} height={22} />
                      </span>
                      <span className="palette-label">{def.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {groups.length === 0 && <p className="hint">No parts match “{query}”.</p>}
      </div>
    </>
  );
}
