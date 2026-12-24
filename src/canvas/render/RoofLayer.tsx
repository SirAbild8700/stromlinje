import { formatNumber } from '../../model/geometry';
import type { Point, Sheet } from '../../model/types';
import { fromLocal, roofGeom, roofOutline } from '../../roof/geometry';
import { sw, useRenderCtx } from './context';

const pts = (p: Point[]) => p.map((q) => `${q.x},${q.y}`).join(' ');
const ROOF = 'var(--d-roof)';
const TRUSS = 'var(--d-truss)';

/** Saddeltaget set ovenfra: tagfod (udhæng), kip og spær. Kan ikke vælges – rettes under Ark → Tag. */
export function RoofLayer({ sheet }: { sheet: Sheet }) {
  const ctx = useRenderCtx();
  const g = roofGeom(sheet, ctx.settings);
  if (!g) return null;
  const C0 = g.c0 - g.e;
  const C1 = g.c1 + g.e;
  const A0 = g.a0 - g.g;
  const A1 = g.a1 + g.g;
  const mid = (g.c0 + g.c1) / 2;
  const ts = ctx.settings.textSizeMm * 0.55;
  const dash = (a: number, b: number, pa: number, pb: number) => `${sw(ctx, a, pa)} ${sw(ctx, b, pb)}`;
  const r0 = fromLocal(g, A0, mid);
  const r1 = fromLocal(g, A1, mid);
  const label = fromLocal(g, (g.a0 + g.a1) / 2, mid);
  const rot = g.axis === 'x' ? 0 : 90;
  return (
    <g pointerEvents="none" data-layer="roof">
      {g.trusses.map((a, i) => {
        const p = fromLocal(g, a, C0);
        const q = fromLocal(g, a, C1);
        return (
          <line
            key={i}
            x1={p.x}
            y1={p.y}
            x2={q.x}
            y2={q.y}
            stroke={TRUSS}
            strokeOpacity={0.75}
            strokeWidth={sw(ctx, g.roof.chordWidthMm, 0.9)}
            strokeDasharray={dash(90, 50, 6, 4)}
          />
        );
      })}
      <polygon points={pts(roofOutline(g))} fill="none" stroke={ROOF} strokeWidth={sw(ctx, 14, 1.3)} strokeDasharray={dash(160, 70, 10, 5)} />
      <line x1={r0.x} y1={r0.y} x2={r1.x} y2={r1.y} stroke={ROOF} strokeWidth={sw(ctx, 16, 1.5)} strokeDasharray={dash(260, 60, 14, 4) + ' ' + dash(30, 60, 2, 4)} />
      {!ctx.hideText?.other && (
        <text
          x={label.x}
          y={label.y}
          transform={rot ? `rotate(${rot} ${label.x} ${label.y})` : undefined}
          dy={-ts * 0.5}
          fontSize={ts}
          textAnchor="middle"
          fill={ROOF}
          style={{ fontFamily: 'Arial, sans-serif' }}
        >
          Kip · {formatNumber(g.roof.pitchDeg, 0)}° · {g.trusses.length} gitterspær c/c {Math.round(g.spacing)} mm
        </text>
      )}
    </g>
  );
}
