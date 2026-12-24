/**
 * Mærker for regeltjekkets fejl og advarsler (v0.37). Tegnes kun på skærmen, oven på tegningen – udskriften bruger
 * `SheetDrawing` og får dem aldrig med. Stort mærke = fejlen er ved netop dette symbol eller kabel; lille prik = den
 * gælder hele gruppen.
 */
import { glyphHalfWidth } from '../../assembly/units';
import { roomLabels } from '../../calc/cache';
import type { Mark } from '../../calc/problems';
import { dist } from '../../model/geometry';
import { itemBounds } from '../../model/ops';
import type { ItemRef, Point, Sheet } from '../../model/types';
import { useRenderCtx } from './context';

export const PROBLEM_COLOR = { fejl: '#c62828', advarsel: '#b25b00' } as const;
const LEVEL = { fejl: 'Fejl', advarsel: 'Advarsel' } as const;

/** Midt på kablets længste stykke. */
function cableMid(pts: Point[]): Point {
  let best = 1;
  for (let i = 2; i < pts.length; i++) if (dist(pts[i - 1], pts[i]) > dist(pts[best - 1], pts[best])) best = i;
  const [a, b] = [pts[best - 1], pts[best] ?? pts[best - 1]];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function ProblemMarks({ sheet, marks, onPick }: { sheet: Sheet; marks: Mark[]; onPick?: (refs: ItemRef[]) => void }) {
  const ctx = useRenderCtx();
  const size = ctx.settings.symbolSizeMm;
  // Fast størrelse på skærmen, men mindre når der er zoomet langt ud
  const big = Math.max(5, Math.min(10, size * ctx.zoom * 0.42)) / ctx.zoom;
  const at = (m: Mark, r: number): Point | null => {
    const { kind, id } = m.ref;
    if (kind === 'device') {
      const d = sheet.devices.find((x) => x.id === id);
      return d ? { x: d.x - Math.max(size * 0.45, glyphHalfWidth(d, size)), y: d.y - size * 0.45 - r * 0.3 } : null;
    }
    if (kind === 'cable') {
      const c = sheet.cables.find((x) => x.id === id);
      return c && c.points.length ? cableMid(c.points) : null;
    }
    if (kind === 'room') {
      const l = roomLabels(sheet, ctx.settings, ctx.labelSheet).get(id);
      return l ? { x: l.box.x - r * 1.4, y: l.box.y + l.lines[0].size * 0.4 } : null;
    }
    const b = itemBounds(sheet, m.ref, size);
    return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null;
  };
  // Fejl øverst; prikkerne nederst
  const order = [...marks].sort((a, b) => Number(b.small) - Number(a.small) || (a.level === b.level ? 0 : a.level === 'fejl' ? 1 : -1));
  return (
    <g data-testid="problem-marks">
      {order.map((m) => {
        const r = m.small ? big * 0.5 : big;
        const p = at(m, r);
        if (!p) return null;
        return (
          <g
            key={`${m.ref.kind}:${m.ref.id}`}
            data-mark={m.ref.id}
            data-level={m.level}
            data-small={m.small || undefined}
            style={onPick ? { cursor: 'pointer' } : { pointerEvents: 'none' }}
            onPointerDown={
              onPick &&
              ((e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                onPick([m.ref]);
              })
            }
          >
            <title>{m.problems.map((x) => `${LEVEL[x.level]}: ${x.message}`).join('\n')}</title>
            {/* Større klikflade end selve mærket */}
            <circle cx={p.x} cy={p.y} r={Math.max(r * 1.2, 9 / ctx.zoom)} fill="transparent" />
            <circle cx={p.x} cy={p.y} r={r} fill={PROBLEM_COLOR[m.level]} stroke="#fff" strokeWidth={r * 0.2} />
            {!m.small && (
              <text x={p.x} y={p.y} fontSize={r * 1.5} fontWeight={800} fill="#fff" textAnchor="middle" dominantBaseline="central" style={{ fontFamily: 'Arial, Helvetica, sans-serif', userSelect: 'none' }}>
                !
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
