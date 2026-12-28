import type { ReactNode } from 'react';
import { CONTENT_SHORT } from '../../furniture/catalog';
import { hasWorktop, isHanging, runFrame, runPoint } from '../../furniture/geometry';
import type { FurnitureRun, Point } from '../../model/types';
import { sw, useRenderCtx } from './context';
import { Seen } from './Layers';

const pts = (p: Point[]) => p.map((q) => `${q.x},${q.y}`).join(' ');
const STROKE = 'var(--d-furn)';

/** Inventar set ovenfra: bordplade, moduler, hvidevarer; hængende skabe stiplet. */
export function FurnitureLayer({ runs }: { runs: FurnitureRun[] }) {
  // Hængende skabe tegnes øverst (stiplet oven på underskabene).
  const sorted = [...runs].sort((a, b) => Number(isHanging(a)) - Number(isHanging(b)));
  return (
    <g data-layer="furniture">
      <Seen kind="furniture" items={sorted}>
        {(r) => <RunShape key={r.id} run={r} />}
      </Seen>
    </g>
  );
}

export function RunShape({ run: r, preview }: { run: FurnitureRun; preview?: boolean }) {
  const ctx = useRenderCtx();
  const f = runFrame(r);
  const hanging = isHanging(r);
  const dash = hanging ? `${sw(ctx, 60, 5)} ${sw(ctx, 40, 3)}` : undefined;
  const fill = r.kind === 'hoejskab' ? 'var(--d-furn-tall)' : hasWorktop(r) ? 'var(--d-furn-top)' : hanging ? 'none' : 'var(--d-furn-low)';
  const ts = Math.min(ctx.settings.textSizeMm * 0.5, r.depthMm * 0.28);
  const D = r.depthMm;
  return (
    <g opacity={preview ? 0.7 : 1}>
      <polygon points={pts(f.corners)} fill={fill} fillOpacity={hanging ? 0 : 0.9} stroke={STROKE} strokeWidth={sw(ctx, 10, 1)} strokeDasharray={dash} />
      {r.kind === 'hoejskab' && (
        <>
          <line {...seg(f.corners[0], f.corners[2])} stroke={STROKE} strokeWidth={sw(ctx, 6, 0.6)} />
          <line {...seg(f.corners[1], f.corners[3])} stroke={STROKE} strokeWidth={sw(ctx, 6, 0.6)} />
        </>
      )}
      {r.modules.map((m, i) => {
        const s0 = f.starts[i];
        const s1 = s0 + m.widthMm;
        const mid = (s0 + s1) / 2;
        const out: ReactNode[] = [];
        if (i > 0) out.push(<line key="d" {...seg(runPoint(r, s0, 0), runPoint(r, s0, D))} stroke={STROKE} strokeWidth={sw(ctx, 6, 0.6)} strokeDasharray={dash} />);
        if (m.content === 'vask') {
          const c = runPoint(r, mid, D * 0.5);
          const w = Math.min(m.widthMm - 120, 500);
          const h = Math.min(D - 160, 400);
          const corners = [runPoint(r, mid - w / 2, D * 0.5 - h / 2), runPoint(r, mid + w / 2, D * 0.5 - h / 2), runPoint(r, mid + w / 2, D * 0.5 + h / 2), runPoint(r, mid - w / 2, D * 0.5 + h / 2)];
          out.push(<polygon key="v" points={pts(corners)} fill="var(--d-furn-appliance)" stroke={STROKE} strokeWidth={sw(ctx, 6, 0.7)} strokeLinejoin="round" />);
          out.push(<circle key="vh" cx={c.x} cy={c.y} r={Math.min(w, h) * 0.08} fill="none" stroke={STROKE} strokeWidth={sw(ctx, 5, 0.6)} />);
        } else if (m.content === 'kogeplade') {
          const rr = Math.min(m.widthMm, D) * 0.13;
          for (const [ds, dd] of [
            [-0.22, 0.3],
            [0.22, 0.3],
            [-0.22, 0.7],
            [0.22, 0.7],
          ]) {
            const c = runPoint(r, mid + ds * m.widthMm, dd * D);
            out.push(<circle key={`k${ds}${dd}`} cx={c.x} cy={c.y} r={rr} fill="none" stroke="var(--d-furn-text)" strokeWidth={sw(ctx, 8, 0.8)} />);
          }
        } else if (CONTENT_SHORT[m.content]) {
          if (!ctx.hideText?.other) {
            const c = runPoint(r, mid, D * 0.55);
            out.push(
              <text key="t" x={c.x} y={c.y} fontSize={ts} textAnchor="middle" dominantBaseline="central" fill="var(--d-furn-text)" style={{ fontFamily: 'Arial, sans-serif', fontWeight: 700 }}>
                {CONTENT_SHORT[m.content]}
              </text>,
            );
          }
          out.push(<line key="x1" {...seg(runPoint(r, s0 + 20, D - 20), runPoint(r, s1 - 20, D - 20))} stroke="var(--d-furn-2)" strokeWidth={sw(ctx, 5, 0.5)} />);
        } else if (m.content === 'pasliste') {
          out.push(<line key="p" {...seg(runPoint(r, s0, 0), runPoint(r, s1, D))} stroke="var(--d-furn-2)" strokeWidth={sw(ctx, 4, 0.5)} />);
        }
        return <g key={i}>{out}</g>;
      })}
      {r.name && !ctx.hideText?.other && (
        <text
          {...(() => {
            const c = runPoint(r, f.length / 2, D * 0.22);
            return { x: c.x, y: c.y };
          })()}
          fontSize={ts * 0.8}
          textAnchor="middle"
          dominantBaseline="central"
          fill="var(--d-ink-3)"
          style={{ fontFamily: 'Arial, sans-serif' }}
        >
          {r.name}
        </text>
      )}
    </g>
  );
}

const seg = (a: Point, b: Point) => ({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
