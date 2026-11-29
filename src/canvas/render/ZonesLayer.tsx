import { useMemo } from 'react';
import { tablesFrom, useTables } from '../../calc/tables';
import { bathZones } from '../../calc/zones';
import { polygonCentroid } from '../../model/geometry';
import type { Point, Sheet } from '../../model/types';
import { useProject } from '../../store/projectStore';
import { sw, useRenderCtx } from './context';

const pts = (p: Point[]) => p.map((q) => `${q.x},${q.y}`).join(' ');

/** Områder 0/1/2 i rum med bad eller bruser (DS/HD 60364-7-701), kun på skærmen. */
export function ZonesLayer({ sheet }: { sheet: Sheet }) {
  const ctx = useRenderCtx();
  const project = useProject((s) => s.project);
  const values = useTables((s) => s.values);
  const zones = useMemo(() => bathZones(project, sheet, tablesFrom({ values, verified: {} })), [project, sheet, values]);
  if (zones.length === 0) return null;
  const ts = ctx.settings.textSizeMm * 0.55;
  const dash = `${sw(ctx, 40, 4)} ${sw(ctx, 30, 3)}`;
  return (
    <g pointerEvents="none">
      {zones.map((z) => {
        const c1 = polygonCentroid(z.zone1);
        return (
          <g key={z.id}>
            {z.zone2 && <polygon points={pts(z.zone2)} fill="#3d8fd6" fillOpacity={0.08} stroke="#3d8fd6" strokeWidth={sw(ctx, 8, 1)} strokeDasharray={dash} />}
            <polygon points={pts(z.zone1)} fill="#3d8fd6" fillOpacity={0.16} stroke="#2370b5" strokeWidth={sw(ctx, 10, 1.2)} strokeDasharray={dash} />
            <text x={c1.x} y={c1.y + ts * 1.4} fontSize={ts * 0.8} textAnchor="middle" fill="#1d5d99" style={{ fontFamily: 'Arial, sans-serif' }}>
              {z.basin === 'uden bassin' ? 'Område 1' : 'Område 0/1'} · op til {z.heightMm} mm
            </text>
            {z.zone2 && (
              <text
                x={z.zone2.reduce((a, p) => (p.y < a.y ? p : a), z.zone2[0]).x}
                y={z.zone2.reduce((a, p) => (p.y < a.y ? p : a), z.zone2[0]).y + ts * 1.3}
                fontSize={ts}
                textAnchor="middle"
                fill="#1d5d99"
                style={{ fontFamily: 'Arial, sans-serif' }}
              >
                Område 2
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
