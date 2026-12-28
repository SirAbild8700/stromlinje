import { isSwitchProfile, profileOf, unitsOf } from '../../wiring/terminals';
import { deviceGroupIds, glyphLayout } from '../../assembly/units';
import { Fragment, memo, useMemo, type ReactNode } from 'react';
import { ZONE_ROOM_TYPES, cableSpecLabel } from '../../model/catalog';
import { dimensionGeometry } from '../../model/dimension';
import { add, cross, dist, formatNumber, rotate, scale, sub } from '../../model/geometry';
import { openingGeometry, wallPolygons } from '../../model/walls';
import { roomLabels } from '../../calc/cache';
import { byView, openingView } from '../../filter/fade';
import type { Cable, Device, Dimension, ItemKind, Opening, Point, Room, Sheet, TextNote, Underlay, Wall } from '../../model/types';
import { getSymbol } from '../../symbols/library';
import { brandLetter, getProduct } from '../../smart/catalog';
import { DEFAULT_CABLE, INK, PAPER, ROOM_FILL, halo, itemColor, sw, useRenderCtx } from './context';
import { SymbolGlyph } from './SymbolGlyph';

const FONT = { fontFamily: 'Arial, Helvetica, sans-serif' };

/**
 * Tegn elementerne så tydeligt, som de skal vises (filteret og det, der er dæmpet eller skjult i hånden): de svage
 * nederst, samlet pr. gennemsigtighed, de normale øverst, og de skjulte slet ikke.
 */
export function Seen<T extends { id: string }>({ kind, items, children }: { kind: ItemKind; items: readonly T[]; children: (x: T) => ReactNode }) {
  const { view } = useRenderCtx();
  return byView(view, kind, items).map((g) =>
    g.strength === 1 ? (
      <Fragment key="1">{g.items.map(children)}</Fragment>
    ) : (
      <g key={g.strength} opacity={g.strength} data-dim={kind}>
        {g.items.map(children)}
      </g>
    ),
  );
}

/** På en mørk tegning vendes plantegningens lyst og mørkt (farverne bevares), så papiret ikke lyser op (v0.39). */
const DARK_UNDERLAY = { filter: 'invert(1) hue-rotate(180deg)', mixBlendMode: 'screen' as const };

export const UnderlayLayer = memo(function UnderlayLayer({ underlay }: { underlay?: Underlay }) {
  const { dark } = useRenderCtx();
  if (!underlay || !underlay.visible) return null;
  const u = underlay;
  return (
    <image
      href={u.dataUrl}
      x={u.x}
      y={u.y}
      width={u.widthPx * u.mmPerPx}
      height={u.heightPx * u.mmPerPx}
      opacity={u.opacity}
      transform={u.rotationDeg ? `rotate(${u.rotationDeg} ${u.x} ${u.y})` : undefined}
      preserveAspectRatio="none"
      style={{ imageRendering: 'auto', ...(dark ? DARK_UNDERLAY : undefined) }}
    />
  );
});

export const RoomsLayer = memo(function RoomsLayer({ rooms }: { rooms: Room[] }) {
  const ctx = useRenderCtx();
  return (
    <g>
      <Seen kind="room" items={rooms}>
        {(r) => {
          if (r.points.length < 3) return null;
          const zone = ZONE_ROOM_TYPES.has(r.type);
          return (
            <polygon
              key={r.id}
              points={r.points.map((p) => `${p.x},${p.y}`).join(' ')}
              fill={ROOM_FILL[r.type] ?? ROOM_FILL.almindeligt}
              stroke={zone ? 'var(--d-zone)' : 'none'}
              strokeWidth={zone ? sw(ctx, 10, 1) : undefined}
            />
          );
        }}
      </Seen>
    </g>
  );
});

/**
 * Rummenes navne og areal. Tegnes oven på væggene, men under kabler og symboler; pladsen findes i `model/roomLabels`
 * (ledig plads, eller der hvor navnet er trukket hen) (v0.37).
 */
export function RoomNamesLayer({ sheet }: { sheet: Sheet }) {
  const ctx = useRenderCtx();
  if (ctx.hideText?.rooms) return null;
  const labels = roomLabels(sheet, ctx.settings, ctx.labelSheet);
  return (
    <g>
      <Seen kind="room" items={sheet.rooms}>
        {(r) => {
          const l = labels.get(r.id);
          if (!l) return null;
          const zone = ZONE_ROOM_TYPES.has(r.type);
          return (
            <g key={r.id} className="room-name" data-room-name={r.id}>
              {ctx.mode === 'screen' && <rect x={l.box.x} y={l.box.y} width={l.box.w} height={l.box.h} fill="transparent" />}
              {l.lines.map((t, i) => (
                <text key={i} x={l.x} y={l.y + t.dy} fontSize={t.size} textAnchor="middle" fill={zone ? 'var(--d-zone-text)' : t.bold ? INK : 'var(--d-ink-2)'} fontWeight={t.bold ? 600 : 400} {...halo(t.size)} style={FONT}>
                  {t.text}
                </text>
              ))}
            </g>
          );
        }}
      </Seen>
    </g>
  );
}

const WALL_FILL: Record<string, string> = { ydervæg: 'var(--d-wall-ext)', indervæg: 'var(--d-wall-int)', letvæg: 'var(--d-wall-light)' };

export const WallsLayer = memo(function WallsLayer({ walls, openings }: { walls: Wall[]; openings: Opening[] }) {
  const ctx = useRenderCtx();
  // Samlingerne regnes af alle vægge, så en væg ikke skifter form, fordi naboen er skjult
  const polys = useMemo(() => wallPolygons(walls), [walls]);
  return byView(ctx.view, 'wall', walls).map((g) => (
    <g key={g.strength} opacity={g.strength === 1 ? undefined : g.strength} data-dim={g.strength === 1 ? undefined : 'wall'}>
      <WallGroup walls={g.items} openings={openings} polys={polys} />
    </g>
  ));
});

/** Nogle af væggene med deres døre og vinduer. */
function WallGroup({ walls, openings, polys }: { walls: Wall[]; openings: Opening[]; polys: Map<string, Point[]> }) {
  const ctx = useRenderCtx();
  const outline = sw(ctx, 12, 1.2);
  const byWall = new Map<string, Wall>(walls.map((w) => [w.id, w]));
  return (
    <>
      <g strokeLinejoin="miter">
        {walls.map((w) => {
          const poly = polys.get(w.id);
          return poly ? <polygon key={w.id} points={poly.map((p) => `${p.x},${p.y}`).join(' ')} fill={INK} stroke={INK} strokeWidth={outline * 2} /> : null;
        })}
      </g>
      <g>
        {/* Tykke vægge tegnes sidst, så tynde vægge ikke ses inde i dem. */}
        {[...walls]
          .sort((a, b) => a.thicknessMm - b.thicknessMm)
          .map((w) => {
            const poly = polys.get(w.id);
            return poly ? <polygon key={w.id} points={poly.map((p) => `${p.x},${p.y}`).join(' ')} fill={WALL_FILL[w.kind] ?? 'var(--d-wall-int)'} /> : null;
          })}
      </g>
      {openings.map((o) => {
        const w = byWall.get(o.wallId);
        if (!w) return null;
        // I en dæmpet væg er døren allerede dæmpet sammen med væggen
        const s = ctx.view ? openingView(ctx.view, o) : 1;
        return <OpeningShape key={o.id} wall={w} opening={o} strength={s > 0 && ctx.view && ctx.view('wall', w.id) < 1 ? 1 : s} />;
      })}
      {ctx.showWallLengths && walls.map((w) => <WallLength key={'l' + w.id} wall={w} />)}
    </>
  );
}

/** Væggens længde (centerlinje) skrevet langs væggen. */
function WallLength({ wall: w }: { wall: Wall }) {
  const ctx = useRenderCtx();
  const len = dist(w.a, w.b);
  if (len < 200) return null;
  const ts = ctx.settings.textSizeMm * 0.6;
  let ang = (Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI;
  const flip = ang > 90 || ang <= -90;
  if (flip) ang += ang > 0 ? -180 : 180;
  const mid = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
  const rad = (ang * Math.PI) / 180;
  const up = { x: Math.sin(rad), y: -Math.cos(rad) };
  const off = w.thicknessMm / 2 + ts * 0.7;
  const p = { x: mid.x + up.x * off, y: mid.y + up.y * off };
  return (
    <text
      x={p.x}
      y={p.y}
      fontSize={ts}
      fill="var(--d-draft)"
      textAnchor="middle"
      dominantBaseline="central"
      transform={`rotate(${ang} ${p.x} ${p.y})`}
      style={FONT}
    >
      {formatNumber(Math.round(len))}
    </text>
  );
}

/** Dør, vindue eller hul. `strength` 0–1: dæmpes eller skjules den, er hullet i væggen der stadig. */
export function OpeningShape({ wall, opening, stroke = INK, strength = 1 }: { wall: Wall; opening: Opening; stroke?: string; strength?: number }) {
  const ctx = useRenderCtx();
  const g = openingGeometry(wall, opening);
  const h = g.halfThickness + sw(ctx, 12, 1.2) + 0.5;
  const n = g.normal;
  const corners = [add(g.start, scale(n, h)), add(g.end, scale(n, h)), add(g.end, scale(n, -h)), add(g.start, scale(n, -h))];
  const thin = sw(ctx, 8, 1);
  const pts = corners.map((p) => `${p.x},${p.y}`).join(' ');
  const jamb = (p: { x: number; y: number }) => {
    const a = add(p, scale(n, g.halfThickness));
    const b = add(p, scale(n, -g.halfThickness));
    return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={stroke} strokeWidth={thin} />;
  };
  let detail = null;
  if (opening.kind === 'dør') {
    const side = opening.swingRight ? 1 : -1;
    const hingeBase = opening.hingeRight ? g.end : g.start;
    const otherBase = opening.hingeRight ? g.start : g.end;
    const H = add(hingeBase, scale(n, side * g.halfThickness));
    const J = add(otherBase, scale(n, side * g.halfThickness));
    const L = add(H, scale(n, side * opening.widthMm));
    const r = dist(H, J);
    const sweep = cross(sub(L, H), sub(J, H)) > 0 ? 1 : 0;
    detail = (
      <g fill="none" stroke={stroke}>
        <line x1={H.x} y1={H.y} x2={L.x} y2={L.y} strokeWidth={sw(ctx, 14, 1.2)} />
        <path d={`M ${L.x} ${L.y} A ${r} ${r} 0 0 ${sweep} ${J.x} ${J.y}`} strokeWidth={thin} strokeDasharray={ctx.mode === 'print' ? '40 30' : undefined} />
      </g>
    );
  } else if (opening.kind === 'vindue') {
    const off = g.halfThickness * 0.35;
    const a1 = add(g.start, scale(n, off));
    const b1 = add(g.end, scale(n, off));
    const a2 = add(g.start, scale(n, -off));
    const b2 = add(g.end, scale(n, -off));
    const o1 = add(g.start, scale(n, g.halfThickness));
    const o2 = add(g.end, scale(n, g.halfThickness));
    const i1 = add(g.start, scale(n, -g.halfThickness));
    const i2 = add(g.end, scale(n, -g.halfThickness));
    detail = (
      <g stroke={stroke} strokeWidth={thin}>
        <line x1={o1.x} y1={o1.y} x2={o2.x} y2={o2.y} />
        <line x1={i1.x} y1={i1.y} x2={i2.x} y2={i2.y} />
        <line x1={a1.x} y1={a1.y} x2={b1.x} y2={b1.y} />
        <line x1={a2.x} y1={a2.y} x2={b2.x} y2={b2.y} />
      </g>
    );
  }
  return (
    <g>
      <polygon points={pts} fill={PAPER} stroke="none" />
      {strength > 0 && (
        <g opacity={strength === 1 ? undefined : strength} data-dim={strength === 1 ? undefined : 'opening'}>
          {jamb(g.start)}
          {jamb(g.end)}
          {detail}
        </g>
      )}
    </g>
  );
}

export const CablesLayer = memo(function CablesLayer({ cables }: { cables: Cable[] }) {
  return (
    <g fill="none" strokeLinejoin="round" strokeLinecap="round">
      <Seen kind="cable" items={cables}>
        {(c) => <CableShape key={c.id} cable={c} />}
      </Seen>
    </g>
  );
});

export function cableDash(c: Cable, width: number): string | undefined {
  if (c.spec.kind === 'data' || c.spec.kind === 'antenne') return `${width * 4} ${width * 2.5}`;
  if (c.spec.kind === 'svagstrøm') return `${width * 1.5} ${width * 2}`;
  if (c.routing === 'i jord') return `${width * 6} ${width * 2} ${width} ${width * 2}`;
  if (c.routing === 'på overflade' || c.routing === 'på kabelbakke') return undefined;
  return undefined;
}

export function CableShape({ cable: c, color, widthMul = 1 }: { cable: Cable; color?: string; widthMul?: number }) {
  const ctx = useRenderCtx();
  if (c.points.length < 2) return null;
  const w = sw(ctx, 16, 1.6) * widthMul;
  const stroke = color ?? itemColor(ctx, c, DEFAULT_CABLE);
  const d = c.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  let label = null;
  if (ctx.showCableLabels && !color) {
    // Etiket på det længste stykke.
    let best = 1;
    let bestLen = 0;
    for (let i = 1; i < c.points.length; i++) {
      const l = dist(c.points[i - 1], c.points[i]);
      if (l > bestLen) (bestLen = l), (best = i);
    }
    const a = c.points[best - 1];
    const b = c.points[best];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180;
    if (ang <= -90) ang += 180;
    const ts = ctx.settings.textSizeMm * 0.6;
    label = (
      <text
        x={mid.x}
        y={mid.y - ts * 0.5}
        fontSize={ts}
        fill={stroke}
        {...halo(ts)}
        textAnchor="middle"
        transform={`rotate(${ang} ${mid.x} ${mid.y})`}
        style={FONT}
      >
        {c.label || cableSpecLabel(c.spec)}
      </text>
    );
  }
  return (
    <g>
      <path d={d} stroke={stroke} strokeWidth={w} strokeDasharray={cableDash(c, w)} fill="none" />
      {label}
    </g>
  );
}

export const DevicesLayer = memo(function DevicesLayer({ devices }: { devices: Device[] }) {
  return (
    <g>
      <Seen kind="device" items={devices}>
        {(d) => <DeviceShape key={d.id} device={d} />}
      </Seen>
    </g>
  );
});

export function DeviceShape({ device: d, color }: { device: Device; color?: string }) {
  const ctx = useRenderCtx();
  const size = ctx.settings.symbolSizeMm;
  const stroke = color ?? itemColor(ctx, d, INK);
  const unit = sw(ctx, size * 0.055, 1.3) / size;
  const group = d.groupId ? ctx.groups.get(d.groupId) : undefined;
  const psu = d.dcSupplyId ? ctx.dcSupplies?.get(d.dcSupplyId) : undefined;
  // Indsatser med egen gruppe: alle gruppenumre, fx "1+3" (v0.26)
  const groupNums = deviceGroupIds(d)
    .map((id) => ctx.groups.get(id)?.number)
    .filter((n): n is string => !!n);
  const groupTag = groupNums.length > 1 ? [...new Set(groupNums)].sort((a, b) => a.localeCompare(b, 'da', { numeric: true })).join('+') : group?.number;
  const number = psu?.name ?? groupTag;
  const fullTag = [number, d.label].filter(Boolean).join(' · ');
  const tag = [ctx.hideText?.numbers ? '' : number, ctx.hideText?.names ? '' : d.label].filter(Boolean).join(' · ');
  const ts = size * 0.4;
  const sim = ctx.mode === 'screen' && !color ? ctx.sim : undefined;
  const lit = sim?.lamps.get(d.id);
  // Samlet komponent (fx stik + afbryder): tegnene side om side langs væggen
  const glyphs = glyphLayout(d, size);
  const many = glyphs.length > 1;
  const at = (dx: number) => {
    const o = rotate({ x: d.mirrored ? -dx : dx, y: 0 }, d.rotationDeg);
    return { x: d.x + o.x, y: d.y + o.y };
  };
  const units = sim ? unitsOf(d) : [];
  const right = many ? Math.max(...glyphs.map((g) => g.dx)) : 0;
  return (
    <g>
      {/* Skjult navn/nummer vises, når musen holdes over symbolet (cirklen gør hele symbolet følsomt) */}
      {!color && tag !== fullTag && (
        <g data-hidden-tag={d.id}>
          <title>{fullTag}</title>
          <circle cx={d.x} cy={d.y} r={size * 0.5} fill="transparent" />
        </g>
      )}
      {lit && <circle cx={d.x} cy={d.y} r={size * 0.75} fill="#ffd400" fillOpacity={0.45} stroke="#f0b400" strokeWidth={sw(ctx, size * 0.02, 1)} data-lit={d.id} />}
      {glyphs.map((g, i) => {
        const p = at(g.dx);
        return <SymbolGlyph key={i} symbolId={g.symbolId} x={p.x} y={p.y} rotationDeg={d.rotationDeg} mirrored={d.mirrored} size={size * g.scale} color={stroke} strokeUnit={unit / g.scale} />;
      })}
      {units.map((u) => {
        const g = glyphs.find((x) => (x.uid ?? undefined) === u.uid) ?? glyphs[0];
        const p = at(g.dx);
        const sz = size * g.scale;
        const sock = sim?.sockets.get(u.id);
        const isSw = sim && sim.switches !== undefined && isSwitchProfile(u.profile);
        const pos = sim?.switches[u.id] ?? 0;
        return (
          <g key={u.id}>
            {sock && (
              <circle
                cx={p.x - sz * 0.45}
                cy={p.y - sz * 0.45}
                r={sz * 0.12}
                fill={sock.swapped ? '#e07b18' : sock.live ? (sock.pe ? 'var(--d-on)' : 'var(--d-live)') : 'var(--d-off)'}
                stroke={PAPER}
                strokeWidth={sw(ctx, size * 0.02, 1)}
              >
                <title>{sock.swapped ? 'Fase og nul byttet om' : sock.live ? (sock.pe ? 'Spænding – OK' : 'Spænding, men ingen jord') : 'Ingen spænding'}</title>
              </circle>
            )}
            {isSw && (
              <text x={p.x} y={p.y + sz * 0.85 + (many ? size * 0.1 : 0)} fontSize={sz * 0.34} textAnchor="middle" fontWeight={700} fill={pos ? 'var(--d-on)' : 'var(--d-ink-3)'} style={FONT} data-sw={u.id}>
                {u.profile === 'korr' || u.profile === 'kryds' ? (pos ? 'B' : 'A') : u.profile === 'krone' ? `${pos & 1 ? '1' : '–'}/${pos & 2 ? '2' : '–'}` : pos ? 'TIL' : 'FRA'}
              </text>
            )}
          </g>
        );
      })}
      {sim?.tripped && profileOf(d) === 'board' && (
        <text x={d.x} y={d.y - size * 0.75} fontSize={size * 0.32} textAnchor="middle" fontWeight={800} fill="var(--d-live)" style={FONT}>
          UDLØST
        </text>
      )}
      {tag && !color && (
        <text x={d.x + size * 0.45 + (many ? Math.abs(right) : 0)} y={d.y - size * 0.45} fontSize={ts} fill={stroke} fontWeight={700} {...halo(ts)} style={FONT} data-tag={d.id}>
          {tag}
        </text>
      )}
      {d.smart && d.smart.length > 0 && !color && <SmartBadge device={d} size={size} />}
    </g>
  );
}

const SMART_COLOR = '#0f8b7d';

/** Lille mærke på symbolet, når der sitter smarthome-moduler i det. */
function SmartBadge({ device: d, size }: { device: Device; size: number }) {
  const mods = d.smart ?? [];
  const letters = [...new Set(mods.map((m) => brandLetter(getProduct(m.productId))))].join('');
  const text = mods.length > 1 && letters.length === 1 ? `${letters}${mods.length}` : letters;
  const w = size * (0.3 + 0.24 * text.length);
  const h = size * 0.46;
  const x = d.x - size * 0.5 - w * 0.5;
  const y = d.y + size * 0.35;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={h * 0.3} fill={SMART_COLOR} />
      <text x={x + w / 2} y={y + h / 2} fontSize={h * 0.72} fontWeight={700} fill="#fff" textAnchor="middle" dominantBaseline="central" style={FONT}>
        {text}
      </text>
    </g>
  );
}

export const TextsLayer = memo(function TextsLayer({ texts }: { texts: TextNote[] }) {
  return (
    <g>
      <Seen kind="text" items={texts}>
        {(t) => <TextShape key={t.id} text={t} />}
      </Seen>
    </g>
  );
});

export function TextShape({ text: t, color = INK }: { text: TextNote; color?: string }) {
  const lines = t.text.split('\n');
  const lh = t.sizeMm * 1.2;
  const y0 = t.y - ((lines.length - 1) * lh) / 2;
  return (
    <text
      x={t.x}
      y={y0}
      fontSize={t.sizeMm}
      fill={color}
      textAnchor="middle"
      dominantBaseline="central"
      transform={t.rotationDeg ? `rotate(${t.rotationDeg} ${t.x} ${t.y})` : undefined}
      style={FONT}
    >
      {lines.map((l, i) => (
        <tspan key={i} x={t.x} dy={i === 0 ? 0 : lh}>
          {l || ' '}
        </tspan>
      ))}
    </text>
  );
}

export const DimensionsLayer = memo(function DimensionsLayer({ dimensions }: { dimensions: Dimension[] }) {
  return (
    <g>
      <Seen kind="dimension" items={dimensions}>
        {(d) => <DimensionShape key={d.id} dim={d} />}
      </Seen>
    </g>
  );
});

export function DimensionShape({ dim: d, color = INK }: { dim: Dimension; color?: string }) {
  const ctx = useRenderCtx();
  const g = dimensionGeometry(d);
  const w = sw(ctx, 8, 1);
  const ts = ctx.settings.textSizeMm * 0.75;
  const ext = Math.sign(d.offsetMm || 1) * ts * 0.4;
  const e1 = add(g.p1, scale(g.normal, ext));
  const e2 = add(g.p2, scale(g.normal, ext));
  const tick = ts * 0.35;
  const tdir = { x: (g.dir.x + g.normal.x) * Math.SQRT1_2, y: (g.dir.y + g.normal.y) * Math.SQRT1_2 };
  const tk = (p: { x: number; y: number }) => (
    <line x1={p.x - tdir.x * tick} y1={p.y - tdir.y * tick} x2={p.x + tdir.x * tick} y2={p.y + tdir.y * tick} strokeWidth={w * 1.8} />
  );
  const rad = (g.angleDeg * Math.PI) / 180;
  const up = { x: Math.sin(rad), y: -Math.cos(rad) };
  const labelPos = add(g.mid, scale(up, ts * 0.6));
  return (
    <g stroke={color} fill="none">
      <line x1={d.a.x} y1={d.a.y} x2={e1.x} y2={e1.y} strokeWidth={w} />
      <line x1={d.b.x} y1={d.b.y} x2={e2.x} y2={e2.y} strokeWidth={w} />
      <line x1={g.p1.x} y1={g.p1.y} x2={g.p2.x} y2={g.p2.y} strokeWidth={w} />
      {tk(g.p1)}
      {tk(g.p2)}
      <text
        x={labelPos.x}
        y={labelPos.y}
        fontSize={ts}
        fill={color}
        stroke="none"
        textAnchor="middle"
        dominantBaseline="central"
        transform={`rotate(${g.angleDeg} ${labelPos.x} ${labelPos.y})`}
        style={FONT}
      >
        {formatNumber(Math.round(g.length))}
      </text>
    </g>
  );
}

export function isWallMountedSymbol(symbolId: string) {
  return getSymbol(symbolId).wallMounted;
}
