import { useCurrentTables } from '../../calc/tables';
import { memo, roomLabels, sheetZones } from '../../calc/cache';
import type { BathZone } from '../../calc/zones';
import { boundsOfPoints, pointInPolygon, polygonArea, polygonCentroid } from '../../model/geometry';
import { labelObstacles, placeText, textWidth, type LabelSettings } from '../../model/roomLabels';
import type { Point, Sheet } from '../../model/types';
import { useProject } from '../../store/projectStore';
import { halo, sw, useRenderCtx, type RenderCtx } from './context';

/** Ringe som én sti (lige-ulige-reglen giver huller, fx karret i område 2). */
const path = (rings: Point[][]) => rings.map((r) => 'M' + r.map((q) => `${q.x},${q.y}`).join('L') + 'Z').join(' ');
const largest = (rings: Point[][]) => rings.reduce((a, r) => (Math.abs(polygonArea(r)) > Math.abs(polygonArea(a)) ? r : a), rings[0]);

/** Er punktet i området (lige-ulige-reglen)? */
const inRings = (p: Point, rings: Point[][]) => rings.reduce((n, r) => n + (pointInPolygon(p, r) ? 1 : 0), 0) % 2 === 1;

interface ZoneText {
  key: string;
  zone: string;
  at: Point;
  size: number;
  lines: string[];
}

/** Teksternes plads inde i områderne, uden om væg, symboler, kabler og navne (v0.37). */
function zoneTexts(sheet: Sheet, zones: BathZone[], set: LabelSettings): ZoneText[] {
  const ts = set.textSizeMm * 0.55;
  const blocked = [...labelObstacles(sheet, set), ...[...roomLabels(sheet, set).values()].map((l) => ({ weight: 1, rect: l.box, box: l.box }))];
  const out: ZoneText[] = [];
  const put = (zone: string, key: string, lines: string[], size: number, rings: Point[][], start: Point) => {
    // Linjerne står midt for hinanden med grundlinje i 0, 1,15 · størrelsen …
    const rects = lines.map((t, i) => ({ x: -textWidth(t, size) / 2, y: i * size * 1.15 - size * 0.78, w: textWidth(t, size), h: size }));
    const place = placeText(rects, start, boundsOfPoints(rings.flat())!, (p) => inRings(p, rings), blocked, size * 0.2);
    out.push({ key, zone, at: place.at, size, lines });
    for (const r of rects) {
      const box = { ...r, x: r.x + place.at.x, y: r.y + place.at.y };
      blocked.push({ weight: 1, rect: box, box });
    }
  };
  for (const z of zones) {
    if (!z.zone1.length) continue;
    const c = polygonCentroid(largest(z.zone1));
    put(z.id, z.id + ':1', [z.basin === 'uden bassin' ? 'Område 1' : 'Område 0/1', `op til ${z.heightMm} mm`], ts * 0.8, z.zone1, { x: c.x, y: c.y + ts * 1.4 });
    if (z.zone2?.length) {
      const top = z.zone2.flat().reduce((a, p) => (p.y < a.y ? p : a), z.zone2[0][0]);
      put(z.id, z.id + ':2', ['Område 2'], ts, z.zone2, { x: top.x, y: top.y + ts * 1.3 });
    }
  }
  return out;
}

/** Er badekarret eller bruseren dæmpet eller skjult i hånden, er områderne omkring det også (v0.40). */
const strengthOf = (ctx: RenderCtx, z: BathZone) => ctx.view?.(z.source.kind, z.source.id, true) ?? 1;

/** Områder 0/1/2 i rum med bad eller bruser (DS/HD 60364-7-701), kun på skærmen. */
export function ZonesLayer({ sheet }: { sheet: Sheet }) {
  const ctx = useRenderCtx();
  const project = useProject((s) => s.project);
  const T = useCurrentTables();
  const zones = sheetZones(project, sheet, T);
  if (zones.length === 0) return null;
  const dash = `${sw(ctx, 40, 4)} ${sw(ctx, 30, 3)}`;
  return (
    <g pointerEvents="none">
      {zones.map((z) =>
        z.zone1.length && strengthOf(ctx, z) > 0 ? (
          <g key={z.id} opacity={strengthOf(ctx, z)}>
            {z.zone2 && <path d={path(z.zone2)} fillRule="evenodd" fill="#3d8fd6" fillOpacity={0.08} stroke="#3d8fd6" strokeWidth={sw(ctx, 8, 1)} strokeDasharray={dash} />}
            <path d={path(z.zone1)} fillRule="evenodd" fill="#3d8fd6" fillOpacity={0.16} stroke="var(--d-zone)" strokeWidth={sw(ctx, 10, 1.2)} strokeDasharray={dash} />
          </g>
        ) : null,
      )}
    </g>
  );
}

const SHOWER = 'bruser';

/** Har de to udgaver af arket de samme områder (rum, vægge og brusere er ikke ændret)? */
function sameZones(a: Sheet, b: Sheet): boolean {
  if (a.rooms !== b.rooms || a.walls !== b.walls) return false;
  const [x, y] = [a, b].map((s) => s.devices.filter((d) => d.symbolId === SHOWER));
  return x.length === y.length && x.every((d, i) => d === y[i]);
}

/** Områdernes tekster. Tegnes oven på væggene, så de ikke klippes (v0.37). */
export function ZoneTextsLayer({ sheet }: { sheet: Sheet }) {
  const ctx = useRenderCtx();
  const project = useProject((s) => s.project);
  const T = useCurrentTables();
  if (ctx.hideText?.other) return null;
  const zones = sheetZones(project, sheet, T);
  if (zones.length === 0) return null;
  const set = ctx.settings;
  // Mens der trækkes i noget, bliver teksterne stående, medmindre områderne selv flytter sig
  const src = ctx.labelSheet && sameZones(ctx.labelSheet, sheet) ? ctx.labelSheet : sheet;
  const texts = memo(src, 'zoneTexts:' + src.id, [project.settings, T], () => zoneTexts(src, src === sheet ? zones : sheetZones(project, src, T), set));
  const strength = new Map(zones.map((z) => [z.id, strengthOf(ctx, z)]));
  return (
    <g pointerEvents="none">
      {texts.map((t) => strength.get(t.zone) !== 0 && (
        <text key={t.key} opacity={strength.get(t.zone)} fontSize={t.size} textAnchor="middle" fill="var(--d-zone-text)" {...halo(t.size)} style={{ fontFamily: 'Arial, sans-serif' }} data-zone-text={t.key}>
          {t.lines.map((l, i) => (
            <tspan key={i} x={t.at.x} y={t.at.y + i * t.size * 1.15}>
              {l}
            </tspan>
          ))}
        </text>
      ))}
    </g>
  );
}
