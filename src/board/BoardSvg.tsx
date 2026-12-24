/** Tegning af tavlen (mm-koordinater). Bruges både i designeren og til udskrift. */
import type { ReactNode } from 'react';
import type { BoardDesign, BoardItem, BoardTerminal, BoardWire, Point, Project } from '../model/types';
import { itemLabel, MODULE_MM, WIRE_COLORS, wireWidthMm } from './catalog';
import { BODY_H, ductRects, itemRect, terminalPos, terminalX, type BoardGeom, type WireRoute } from './layout';
import { sideDefs, terminalText } from './terminals';

const BODY_FILL: Record<string, string> = {
  hovedafbryder: '#f1e6d6',
  rcd: '#e6eef8',
  rcbo: '#e9f3ec',
  mcb: '#fbfbfb',
  psu: '#efe7f7',
  smart: '#e3f4f1',
  stik: '#fbfbfb',
  overspænding: '#fdf3d8',
  klemme: '#eef0f3',
  'n-skinne': '#dfe9fb',
  'pe-skinne': '#e3f3dd',
  blind: '#e8eaed',
  andet: '#f3f3f3',
  måler: '#eef3fa',
  omskifter: '#f6ecd9',
};

export type BoardSel = { kind: 'item' | 'wire' | 'busbar'; id: string } | null;

export interface BoardSvgProps {
  board: BoardDesign;
  project: Project;
  geom: BoardGeom;
  routes: Map<string, WireRoute>;
  sel?: BoardSel;
  /** Komponent, der trækkes: vises her i stedet. */
  ghost?: { item: BoardItem; row: number; pos: number; ok: boolean } | null;
  showTerminals?: boolean;
  hoverTerminal?: string | null;
  draft?: Point[] | null;
  onItemDown?: (e: React.PointerEvent, it: BoardItem) => void;
  onWireDown?: (e: React.PointerEvent, w: BoardWire) => void;
  onBusbarDown?: (e: React.PointerEvent, id: string) => void;
  onTerminal?: (e: React.PointerEvent, t: BoardTerminal) => void;
  onTerminalHover?: (key: string | null) => void;
  onHandleDown?: (e: React.PointerEvent, wireId: string, index: number) => void;
  print?: boolean;
}

export const termKey = (t: BoardTerminal) => ('edge' in t ? `edge:${t.edge}:${Math.round(t.x)}` : `${t.itemId}:${t.side}:${t.pole}`);

function WirePath({ w, r, selected, dim, onDown }: { w: BoardWire; r: WireRoute; selected: boolean; dim: boolean; onDown?: (e: React.PointerEvent) => void }) {
  const width = wireWidthMm(w.crossSectionMm2);
  const color = WIRE_COLORS[w.kind];
  return (
    <g opacity={dim ? 0.45 : 1}>
      {selected && <path d={r.d} fill="none" stroke="#ff7a00" strokeWidth={width + 4} strokeLinecap="round" strokeLinejoin="round" opacity={0.55} />}
      <path d={r.d} fill="none" stroke="var(--d-wire-edge)" strokeWidth={width + 0.8} strokeLinecap="round" strokeLinejoin="round" />
      <path d={r.d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
      {w.kind === 'PE' && <path d={r.d} fill="none" stroke="#f2d218" strokeWidth={width * 0.45} strokeDasharray="6 6" strokeLinecap="butt" />}
      {onDown && <path d={r.d} fill="none" stroke="transparent" strokeWidth={Math.max(8, width + 6)} style={{ cursor: 'pointer' }} onPointerDown={onDown} data-wire={w.id} />}
    </g>
  );
}

function ItemShape({ it, label, x, y, selected, ghost, ok, onDown, print }: { it: BoardItem; label: string; x: number; y: number; selected: boolean; ghost?: boolean; ok?: boolean; onDown?: (e: React.PointerEvent) => void; print?: boolean }) {
  const w = it.width * MODULE_MM;
  const isBar = it.kind === 'n-skinne' || it.kind === 'pe-skinne';
  const isBreaker = it.kind === 'mcb' || it.kind === 'rcbo' || it.kind === 'rcd' || it.kind === 'hovedafbryder';
  const fs = Math.min(7, Math.max(4, (w - 2) / Math.max(4, label.length) * 1.7));
  return (
    <g opacity={ghost ? 0.65 : 1} onPointerDown={onDown} style={onDown ? { cursor: 'grab' } : undefined} data-item={it.id}>
      <rect
        x={x + 0.6}
        y={y}
        width={w - 1.2}
        height={BODY_H}
        rx={2.5}
        fill={ghost ? (ok ? '#d7f0dd' : '#f9d6d2') : BODY_FILL[it.kind] ?? '#fff'}
        stroke={selected ? '#ff7a00' : '#4b5563'}
        strokeWidth={selected ? 1.6 : 0.6}
      />
      {isBar ? (
        <rect x={x + 3} y={y + BODY_H / 2 - 4} width={w - 6} height={8} rx={1} fill={it.kind === 'n-skinne' ? '#3b82f6' : '#22a046'} opacity={0.75} />
      ) : (
        <>
          {/* Front: mærkefelt og håndtag */}
          <rect x={x + 2} y={y + 24} width={w - 4} height={14} rx={1} fill="#ffffff" stroke="#c7ccd3" strokeWidth={0.4} />
          {isBreaker && (
            <rect x={x + w / 2 - Math.min(4, w / 4)} y={y + 44} width={Math.min(8, w / 2)} height={16} rx={1.5} fill={it.kind === 'rcd' ? '#2563eb' : it.kind === 'hovedafbryder' ? '#c2410c' : '#374151'} />
          )}
          {it.kind === 'rcd' && <circle cx={x + w - 6} cy={y + 66} r={2.6} fill="#facc15" stroke="#92400e" strokeWidth={0.4} />}
          {it.kind === 'psu' && (
            <text x={x + w / 2} y={y + 56} fontSize={5.5} textAnchor="middle" fill="#6b21a8" style={{ fontFamily: 'system-ui, sans-serif' }}>
              DC
            </text>
          )}
          {it.kind === 'smart' && <circle cx={x + w / 2} cy={y + 52} r={3} fill="#0f8b7d" />}
        </>
      )}
      <text x={x + w / 2} y={y + 31.5} fontSize={fs} textAnchor="middle" dominantBaseline="central" fill="#111827" style={{ fontFamily: 'system-ui, sans-serif', fontWeight: 600 }}>
        {label}
      </text>
      {it.kind === 'måler' && (
        <>
          <rect x={x + w / 2 - Math.min(12, w / 2 - 3)} y={y + 43} width={Math.min(24, w - 6)} height={9} rx={1} fill="#9fb8a0" stroke="#4b5563" strokeWidth={0.4} />
          <text x={x + w / 2} y={y + 47.7} fontSize={4.2} textAnchor="middle" dominantBaseline="central" fill="#1f2937" style={{ fontFamily: 'monospace' }}>
            kWh
          </text>
          <text x={x + w / 2} y={y + 58} fontSize={4} textAnchor="middle" fill="#4b5563" style={{ fontFamily: 'system-ui, sans-serif' }}>
            ↓ ind · ud ↓
          </text>
        </>
      )}
      {it.kind === 'omskifter' && (
        <>
          <circle cx={x + w / 2} cy={y + 52} r={Math.min(8, w / 2 - 2)} fill="#fff" stroke="#6b7280" strokeWidth={0.5} />
          <rect x={x + w / 2 - 1.6} y={y + 52 - Math.min(7, w / 2 - 3)} width={3.2} height={2 * Math.min(7, w / 2 - 3)} rx={1.2} fill="#b91c1c" />
          <text x={x + w / 2 - Math.min(10, w / 2 - 1)} y={y + 42} fontSize={3.6} fill="#374151" style={{ fontFamily: 'system-ui, sans-serif' }}>
            I
          </text>
          <text x={x + w / 2} y={y + 42} fontSize={3.6} textAnchor="middle" fill="#374151" style={{ fontFamily: 'system-ui, sans-serif' }}>
            0
          </text>
          <text x={x + w / 2 + Math.min(10, w / 2 - 1)} y={y + 42} fontSize={3.6} textAnchor="end" fill="#374151" style={{ fontFamily: 'system-ui, sans-serif' }}>
            II
          </text>
        </>
      )}
      {it.kind === 'overspænding' && <rect x={x + w / 2 - 3} y={y + 46} width={6} height={6} rx={1} fill="#22a046" stroke="#14532d" strokeWidth={0.4} />}
      {/* Klemmeskruer med påtrykt nummer */}
      {(['top', 'bottom'] as const).flatMap((side) => {
        const defs = sideDefs(it, side);
        const sy = y + BODY_H / 2 + (side === 'top' ? -36 : 36);
        const step = w / Math.max(1, defs.length);
        const fsT = Math.max(2.2, Math.min(3.6, step * 0.42));
        // Omskifter: forsyning I og II markeres over klemmerne.
        const groups = side === 'top' ? groupSpans(defs.map((d) => (d.role === 'kilde1' ? 'I' : d.role === 'kilde2' ? 'II' : ''))) : [];
        return [
          ...defs.map((d, p) => {
            const cx = terminalX({ x, w }, it, side, p);
            return (
              <g key={side + p}>
                <circle cx={cx} cy={sy} r={2} fill="#d1d5db" stroke="#6b7280" strokeWidth={0.4} />
                {!isBar && it.kind !== 'blind' && (
                  <text x={cx} y={sy + (side === 'top' ? 5.6 : -3.6)} fontSize={fsT} textAnchor="middle" fill="#374151" style={{ fontFamily: 'system-ui, sans-serif' }}>
                    {d.label}
                  </text>
                )}
              </g>
            );
          }),
          ...groups.map((gr) => (
            <g key={side + 'g' + gr.from}>
              <line x1={x + gr.from * step + 1} x2={x + (gr.to + 1) * step - 1} y1={sy + 8.6} y2={sy + 8.6} stroke="#9ca3af" strokeWidth={0.4} />
              <text x={x + ((gr.from + gr.to + 1) / 2) * step} y={sy + 12} fontSize={3} textAnchor="middle" fill="#6b7280" style={{ fontFamily: 'system-ui, sans-serif' }}>
                {gr.label}
              </text>
            </g>
          )),
        ];
      })}
      {print && null}
    </g>
  );
}

/** Én komponent alene (forhåndsvisning af en vares klemmeplan i Mine varer). */
export function ItemPreview({ item, label, scale = 2.6 }: { item: BoardItem; label: string; scale?: number }) {
  const w = item.width * MODULE_MM;
  return (
    <svg className="term-preview" viewBox={`-4 -4 ${w + 8} ${BODY_H + 8}`} width={(w + 8) * scale} height={(BODY_H + 8) * scale} data-testid="term-preview">
      <ItemShape it={item} label={label} x={0} y={0} selected={false} />
    </svg>
  );
}

/** Sammenhængende klemmer med samme mærke (fx forsyning I og II på en omskifter). */
function groupSpans(marks: string[]): { label: string; from: number; to: number }[] {
  const out: { label: string; from: number; to: number }[] = [];
  marks.forEach((m, i) => {
    if (!m) return;
    const last = out[out.length - 1];
    if (last && last.label === m && last.to === i - 1) last.to = i;
    else out.push({ label: m, from: i, to: i });
  });
  return out;
}

export function BoardSvg(props: BoardSvgProps): ReactNode {
  const { board: b, project, geom: g, routes, sel } = props;
  const ducts = ductRects(b, g);
  const exitLabels = new Map<string, { x: number; label: string }>();
  for (const w of b.wires)
    for (const t of [w.from, w.to])
      if ('edge' in t && t.edge === 'bottom' && t.label) {
        const cur = exitLabels.get(t.label);
        exitLabels.set(t.label, { x: cur ? Math.min(cur.x, t.x) : t.x, label: t.label });
      }
  return (
    <g>
      {/* Kassen */}
      <rect x={0} y={0} width={g.W} height={g.H} rx={6} fill={b.material === 'metal' ? 'var(--d-case-metal)' : 'var(--d-case)'} stroke="var(--d-case-line)" strokeWidth={1.2} />
      <rect x={4} y={4} width={g.W - 8} height={g.H - 8} rx={4} fill="none" stroke="var(--d-case-line-2)" strokeWidth={0.6} />
      {/* Kanaler under lederne */}
      {ducts.map((d, i) => (
        <rect key={'db' + i} x={d.x} y={d.y} width={d.w} height={d.h} fill="var(--d-duct)" stroke="var(--d-duct-line)" strokeWidth={0.5} />
      ))}
      {/* DIN-skinner */}
      {Array.from({ length: b.rows }, (_, r) => (
        <rect key={'rail' + r} x={g.railX0 - 6} y={g.railY(r) - 3.75} width={g.railX1 - g.railX0 + 12} height={7.5} fill="#a8adb4" stroke="#7b8088" strokeWidth={0.4} />
      ))}
      {/* Ledere, der løber bag skinnerne (komponenterne tegnes ovenpå) */}
      {b.wires.map((w) => {
        const r = routes.get(w.id);
        if (!r || !r.backD) return null;
        return (
          <WirePath
            key={w.id}
            w={w}
            r={r}
            selected={sel?.kind === 'wire' && sel.id === w.id}
            dim={false}
            onDown={props.onWireDown ? (e) => props.onWireDown!(e, w) : undefined}
          />
        );
      })}
      {/* Komponenter */}
      {b.items.map((it) => {
        if (props.ghost && props.ghost.item.id === it.id) return null;
        const r = itemRect(g, it);
        return (
          <ItemShape
            key={it.id}
            it={it}
            label={itemLabel(it, project)}
            x={r.x}
            y={r.y}
            selected={sel?.kind === 'item' && sel.id === it.id}
            onDown={props.onItemDown ? (e) => props.onItemDown!(e, it) : undefined}
            print={props.print}
          />
        );
      })}
      {props.ghost && (
        <ItemShape
          it={props.ghost.item}
          label={itemLabel(props.ghost.item, project)}
          x={g.railX0 + props.ghost.pos * MODULE_MM}
          y={g.railY(props.ghost.row) - BODY_H / 2}
          selected={false}
          ghost
          ok={props.ghost.ok}
        />
      )}
      {/* Kamskinner */}
      {b.busbars.map((bb) => {
        const x0 = g.railX0 + bb.from * MODULE_MM + 2;
        const x1 = g.railX0 + (bb.to + 1) * MODULE_MM - 2;
        const y = g.railY(bb.row) + (bb.side === 'top' ? -36 : 36);
        const selected = sel?.kind === 'busbar' && sel.id === bb.id;
        return (
          <g key={bb.id} onPointerDown={props.onBusbarDown ? (e) => props.onBusbarDown!(e, bb.id) : undefined} style={props.onBusbarDown ? { cursor: 'pointer' } : undefined}>
            <rect x={x0} y={y - 3.5} width={x1 - x0} height={7} rx={1.5} fill="#c98a3a" fillOpacity={0.85} stroke={selected ? '#ff7a00' : '#8a5a1f'} strokeWidth={selected ? 1.4 : 0.5} />
            <text x={(x0 + x1) / 2} y={y} fontSize={4} textAnchor="middle" dominantBaseline="central" fill="#fff" style={{ fontFamily: 'system-ui, sans-serif' }}>
              kamskinne {bb.phases === 3 ? '3P' : '1P'}
            </text>
          </g>
        );
      })}
      {/* Ledere i kanalerne (under kanalernes låg) */}
      {b.wires.map((w) => {
        const r = routes.get(w.id);
        if (!r || !r.inDuct || r.backD) return null;
        return (
          <WirePath
            key={w.id}
            w={w}
            r={r}
            selected={sel?.kind === 'wire' && sel.id === w.id}
            dim={false}
            onDown={props.onWireDown ? (e) => props.onWireDown!(e, w) : undefined}
          />
        );
      })}
      {/* Kanalernes låg (lederne inde i kanalerne ses svagt) */}
      {ducts.map((d, i) => (
        <g key={'dl' + i} pointerEvents="none">
          <rect x={d.x} y={d.y} width={d.w} height={d.h} fill="var(--d-duct-lid)" fillOpacity={0.72} stroke="var(--d-duct-line)" strokeWidth={0.5} />
          {d.w > d.h
            ? Array.from({ length: Math.floor(d.w / 12) }, (_, k) => <line key={k} x1={d.x + 6 + k * 12} y1={d.y} x2={d.x + 6 + k * 12} y2={d.y + 3} stroke="var(--d-duct-line)" strokeWidth={0.5} />)
            : Array.from({ length: Math.floor(d.h / 12) }, (_, k) => <line key={k} x1={d.x} y1={d.y + 6 + k * 12} x2={d.x + 3} y2={d.y + 6 + k * 12} stroke="var(--d-duct-line)" strokeWidth={0.5} />)}
        </g>
      ))}
      {/* Øvrige ledere (oven på kanalerne) */}
      {b.wires.map((w) => {
        const r = routes.get(w.id);
        if (!r || r.inDuct || r.backD) return null;
        return (
          <WirePath
            key={w.id}
            w={w}
            r={r}
            selected={sel?.kind === 'wire' && sel.id === w.id}
            dim={false}
            onDown={props.onWireDown ? (e) => props.onWireDown!(e, w) : undefined}
          />
        );
      })}
      {/* Skjulte stykker bag skinnerne vises stiplet */}
      {b.wires.map((w) => {
        const r = routes.get(w.id);
        if (!r?.backD) return null;
        return (
          <g key={'bk' + w.id} fill="none" strokeDasharray="5 3" opacity={sel?.kind === 'wire' && sel.id === w.id ? 1 : 0.85} pointerEvents="none">
            <path d={r.backD} stroke="var(--d-wire-halo)" strokeWidth={2.4} />
            <path d={r.backD} stroke={WIRE_COLORS[w.kind]} strokeWidth={1.4} />
          </g>
        );
      })}
      {/* Afgange */}
      {[...exitLabels.values()].map((e) => (
        <text key={e.label} x={e.x} y={g.H - 12} fontSize={5} fill="var(--d-ink-2)" textAnchor="start" transform={`rotate(-90 ${e.x} ${g.H - 12})`} style={{ fontFamily: 'system-ui, sans-serif' }}>
          {e.label}
        </text>
      ))}
      {/* Knækpunkter på valgt leder */}
      {sel?.kind === 'wire' &&
        props.onHandleDown &&
        (() => {
          const r = routes.get(sel.id);
          if (!r) return null;
          return r.points.slice(1, -1).map((p, i) => (
            <rect
              key={i}
              x={p.x - 3}
              y={p.y - 3}
              width={6}
              height={6}
              fill="#fff"
              stroke="#ff7a00"
              strokeWidth={1}
              style={{ cursor: 'move' }}
              onPointerDown={(e) => props.onHandleDown!(e, sel.id, i + 1)}
              data-handle={i + 1}
            />
          ));
        })()}
      {/* Klemmer, når der tegnes ledere */}
      {props.showTerminals &&
        b.items.flatMap((it) =>
          (['top', 'bottom'] as const).flatMap((side) =>
            sideDefs(it, side).map((d, pole) => {
              const t: BoardTerminal = { itemId: it.id, side, pole };
              const p = terminalPos(b, g, t)!.p;
              const key = termKey(t);
              const hot = props.hoverTerminal === key;
              const r = Math.min(3.2, (it.width * MODULE_MM) / Math.max(1, sideDefs(it, side).length) / 2 - 0.3);
              return (
                <circle
                  key={key}
                  cx={p.x}
                  cy={p.y}
                  r={hot ? r + 1 : r}
                  fill={hot ? '#ff7a00' : '#ffffff'}
                  stroke="#ff7a00"
                  strokeWidth={1}
                  style={{ cursor: 'crosshair' }}
                  onPointerDown={(e) => props.onTerminal?.(e, t)}
                  onPointerEnter={() => props.onTerminalHover?.(key)}
                  onPointerLeave={() => props.onTerminalHover?.(null)}
                  data-term={key}
                >
                  <title>{terminalText(d)}</title>
                </circle>
              );
            }),
          ),
        )}
      {props.draft && props.draft.length > 1 && (
        <polyline points={props.draft.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#ff7a00" strokeWidth={1.5} strokeDasharray="4 3" pointerEvents="none" />
      )}
    </g>
  );
}
