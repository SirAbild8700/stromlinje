import { dimensionGeometry } from '../model/dimension';
import { normalizeRect } from '../model/geometry';
import { furnitureCorners, idsOf, textBounds } from '../model/ops';
import type { ItemRef, Sheet } from '../model/types';
import { smartLinks } from '../smart/links';
import { formatM, solutionFor } from '../plan/actions';
import { openingGeometry } from '../model/walls';
import { CableShape, DeviceShape, DimensionShape, OpeningShape, TextShape } from './render/Layers';
import { glyphHalfWidth } from '../assembly/units';
import { RunShape } from './render/FurnitureLayer';
import { PAPER, SELECT, legible, sw, useRenderCtx } from './render/context';
import type { Handle, Preview } from './preview';

export function SelectionOverlay({ sheet, selection, handles }: { sheet: Sheet; selection: ItemRef[]; handles: Handle[] }) {
  const ctx = useRenderCtx();
  const z = ctx.zoom;
  const w = 2.5 / z;
  const ids = (k: ItemRef['kind']) => idsOf(selection, k);
  const walls = ids('wall');
  const rooms = ids('room');
  const devices = ids('device');
  const cables = ids('cable');
  const texts = ids('text');
  const dims = ids('dimension');
  const openings = ids('opening');
  const furn = ids('furniture');
  const size = ctx.settings.symbolSizeMm;
  return (
    <g pointerEvents="none">
      {(sheet.furniture ?? [])
        .filter((f) => furn.has(f.id))
        .map((f) => (
          <polygon
            key={f.id}
            points={furnitureCorners(f)
              .map((p) => `${p.x},${p.y}`)
              .join(' ')}
            fill={SELECT}
            fillOpacity={0.1}
            stroke={SELECT}
            strokeWidth={w}
          />
        ))}
      {sheet.rooms
        .filter((r) => rooms.has(r.id))
        .map((r) => (
          <polygon
            key={r.id}
            points={r.points.map((p) => `${p.x},${p.y}`).join(' ')}
            fill={SELECT}
            fillOpacity={0.08}
            stroke={SELECT}
            strokeWidth={w}
            strokeDasharray={`${8 / z} ${5 / z}`}
          />
        ))}
      {sheet.walls
        .filter((x) => walls.has(x.id))
        .map((x) => (
          <line key={x.id} x1={x.a.x} y1={x.a.y} x2={x.b.x} y2={x.b.y} stroke={SELECT} strokeOpacity={0.45} strokeWidth={x.thicknessMm + 6 / z} strokeLinecap="square" />
        ))}
      {sheet.openings
        .filter((o) => openings.has(o.id))
        .map((o) => {
          const wall = sheet.walls.find((x) => x.id === o.wallId);
          if (!wall) return null;
          const g = openingGeometry(wall, o);
          return (
            <line key={o.id} x1={g.start.x} y1={g.start.y} x2={g.end.x} y2={g.end.y} stroke={SELECT} strokeOpacity={0.6} strokeWidth={wall.thicknessMm + 10 / z} />
          );
        })}
      {sheet.cables
        .filter((c) => cables.has(c.id))
        .map((c) => (
          <polyline
            key={c.id}
            points={c.points.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke={SELECT}
            strokeOpacity={0.5}
            strokeWidth={sw(ctx, 16, 1.6) + 6 / z}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      {sheet.devices
        .filter((d) => devices.has(d.id))
        .map((d) => {
          // Samlet komponent: en aflang markering om alle tegnene
          const hw = glyphHalfWidth(d, size);
          if (hw <= size * 0.56) return <circle key={d.id} cx={d.x} cy={d.y} r={size * 0.62} fill={SELECT} fillOpacity={0.12} stroke={SELECT} strokeWidth={w} />;
          const r = size * 0.5;
          return (
            <rect
              key={d.id}
              x={d.x - hw - size * 0.08}
              y={d.y - r - size * 0.08}
              width={2 * (hw + size * 0.08)}
              height={2 * (r + size * 0.08)}
              rx={r}
              transform={`rotate(${d.rotationDeg} ${d.x} ${d.y})`}
              fill={SELECT}
              fillOpacity={0.12}
              stroke={SELECT}
              strokeWidth={w}
            />
          );
        })}
      {sheet.texts
        .filter((t) => texts.has(t.id))
        .map((t) => {
          const b = textBounds(t);
          return (
            <rect
              key={t.id}
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              fill="none"
              stroke={SELECT}
              strokeWidth={w}
              transform={t.rotationDeg ? `rotate(${t.rotationDeg} ${t.x} ${t.y})` : undefined}
            />
          );
        })}
      {sheet.dimensions
        .filter((d) => dims.has(d.id))
        .map((d) => {
          const g = dimensionGeometry(d);
          return <line key={d.id} x1={g.p1.x} y1={g.p1.y} x2={g.p2.x} y2={g.p2.y} stroke={SELECT} strokeOpacity={0.5} strokeWidth={8 / z} />;
        })}
      <SmartLinkLines sheet={sheet} selection={selection} />
      <ControllerLinkLines sheet={sheet} selection={selection} />
      {handles.map((h, i) => (
        <rect
          key={i}
          x={h.at.x - 4.5 / z}
          y={h.at.y - 4.5 / z}
          width={9 / z}
          height={9 / z}
          fill={h.kind === 'dim-offset' ? SELECT : PAPER}
          stroke={SELECT}
          strokeWidth={1.5 / z}
        />
      ))}
    </g>
  );
}

export function PreviewOverlay({ preview }: { preview: Preview | null }) {
  const ctx = useRenderCtx();
  if (!preview) return null;
  const z = ctx.zoom;
  return (
    <g pointerEvents="none">
      {preview.shapes.map((s, i) => {
        switch (s.t) {
          case 'wall':
            return (
              <line
                key={i}
                x1={s.a.x}
                y1={s.a.y}
                x2={s.b.x}
                y2={s.b.y}
                stroke="#5b8def"
                strokeOpacity={0.55}
                strokeWidth={s.thicknessMm}
                strokeLinecap="square"
              />
            );
          case 'polyline':
            return (
              <polyline
                key={i}
                points={(s.closed ? [...s.points, s.points[0]] : s.points).map((p) => `${p.x},${p.y}`).join(' ')}
                fill={s.closed ? (s.color ?? '#2a7') : 'none'}
                fillOpacity={s.closed ? 0.12 : 0}
                stroke={legible(s.color ?? 'var(--d-cable)', ctx.dark)}
                strokeWidth={(s.width ?? 1.5) / z}
                strokeDasharray={s.dashed ? `${6 / z} ${4 / z}` : undefined}
              />
            );
          case 'device':
            return (
              <g key={i} opacity={0.7}>
                <DeviceShape device={s.device} />
              </g>
            );
          case 'opening':
            return (
              <g key={i} opacity={0.85}>
                <OpeningShape wall={s.wall} opening={s.opening} stroke="var(--d-draft)" />
              </g>
            );
          case 'dimension':
            return <DimensionShape key={i} dim={s.dim} color="var(--d-draft)" />;
          case 'furniture':
            return <RunShape key={i} run={s.run} preview />;
          case 'label':
            return <Label key={i} at={s.at} text={s.text} z={z} />;
          case 'marker':
            return (
              <g key={i} stroke="var(--d-draft)" strokeWidth={1.2 / z}>
                <line x1={s.at.x - 7 / z} y1={s.at.y} x2={s.at.x + 7 / z} y2={s.at.y} />
                <line x1={s.at.x} y1={s.at.y - 7 / z} x2={s.at.x} y2={s.at.y + 7 / z} />
              </g>
            );
        }
      })}
      {preview.snap && <SnapMarker at={preview.snap.point} kind={preview.snap.kind} z={z} />}
      {preview.box && <SelectionBox a={preview.box.a} b={preview.box.b} z={z} />}
    </g>
  );
}

function Label({ at, text, z }: { at: { x: number; y: number }; text: string; z: number }) {
  const fs = 12 / z;
  const w = (text.length * 7 + 10) / z;
  const x = at.x + 12 / z;
  const y = at.y + 14 / z;
  return (
    <g>
      <rect x={x} y={y - fs} width={w} height={fs * 1.45} rx={3 / z} fill="#1d2433" fillOpacity={0.85} />
      <text x={x + 5 / z} y={y} fontSize={fs} fill="#fff" style={{ fontFamily: 'system-ui, sans-serif' }}>
        {text}
      </text>
    </g>
  );
}

function SnapMarker({ at, kind, z }: { at: { x: number; y: number }; kind: string; z: number }) {
  const r = 6 / z;
  const common = { fill: 'none', stroke: '#e0007a', strokeWidth: 1.8 / z };
  if (kind === 'endpoint' || kind === 'vertex') return <rect x={at.x - r} y={at.y - r} width={r * 2} height={r * 2} {...common} />;
  if (kind === 'midpoint')
    return <polygon points={`${at.x},${at.y - r} ${at.x + r},${at.y + r} ${at.x - r},${at.y + r}`} {...common} />;
  if (kind === 'device') return <circle cx={at.x} cy={at.y} r={r * 1.3} {...common} />;
  return null;
}

function SelectionBox({ a, b, z }: { a: { x: number; y: number }; b: { x: number; y: number }; z: number }) {
  const r = normalizeRect(a, b);
  const crossing = b.x < a.x;
  return (
    <rect
      x={r.x}
      y={r.y}
      width={r.w}
      height={r.h}
      fill={crossing ? '#2a7' : 'var(--d-draft)'}
      fillOpacity={0.08}
      stroke={crossing ? '#2a7' : 'var(--d-draft)'}
      strokeWidth={1 / z}
      strokeDasharray={crossing ? `${5 / z} ${3 / z}` : undefined}
    />
  );
}

export { CableShape, TextShape };

/** Stiplede linjer fra et valgt smarthome-modul til dets laster og indgange (og omvendt). */
function SmartLinkLines({ sheet, selection }: { sheet: Sheet; selection: ItemRef[] }) {
  const ctx = useRenderCtx();
  const z = ctx.zoom;
  const sel = new Set(selection.filter((r) => r.kind === 'device').map((r) => r.id));
  if (sel.size === 0) return null;
  const links = smartLinks(sheet).filter((l) => sel.has(l.hostId) || sel.has(l.targetId));
  if (links.length === 0) return null;
  const byId = new Map(sheet.devices.map((d) => [d.id, d]));
  return (
    <g>
      {links.map((l, i) => {
        const a = byId.get(l.hostId);
        const b = byId.get(l.targetId);
        if (!a || !b) return null;
        const load = l.kind === 'last';
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        return (
          <g key={i}>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={load ? 'var(--d-load)' : 'var(--d-input)'}
              strokeWidth={2 / z}
              strokeDasharray={load ? `${8 / z} ${5 / z}` : `${2 / z} ${4 / z}`}
            />
            <text x={mx} y={my - 6 / z} fontSize={11 / z} fill={load ? 'var(--d-load)' : 'var(--d-input)'} textAnchor="middle" style={{ fontFamily: 'system-ui, sans-serif' }}>
              {load ? `kanal ${l.index + 1}` : `indgang ${l.index + 1}`}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** Rumplan: indvendige mål i rummene og beregnede vægtykkelser (kun på skærmen). */
export function PlanOverlay({ sheet }: { sheet: Sheet }) {
  const ctx = useRenderCtx();
  const plan = sheet.plan;
  if (!plan || plan.rooms.length === 0) return null;
  const z = ctx.zoom;
  const sol = solutionFor(plan);
  const fs = 11 / z;
  const font = { fontFamily: 'system-ui, sans-serif' };
  return (
    <g pointerEvents="none">
      {plan.rooms.map((r) => {
        const c = sol.cells.get(r.id);
        if (!c) return null;
        const bad = sol.warnings.some((w) => w.roomId === r.id && w.level !== 'info');
        return (
          <g key={r.id}>
            <rect x={c.x} y={c.y} width={c.w} height={c.d} fill="none" stroke="var(--d-draft)" strokeOpacity={0.5} strokeWidth={1.2 / z} strokeDasharray={`${6 / z} ${4 / z}`} />
            {/* Mål langs nord- og vestsiden */}
            <text x={c.x + c.w / 2} y={c.y + fs * 1.4} fontSize={fs} fill={bad ? 'var(--d-bad)' : 'var(--d-draft)'} textAnchor="middle" style={font}>
              {formatM(r.widthMm)}
            </text>
            <text
              x={c.x + fs * 1.4}
              y={c.y + c.d / 2}
              fontSize={fs}
              fill={bad ? 'var(--d-bad)' : 'var(--d-draft)'}
              textAnchor="middle"
              transform={`rotate(-90 ${c.x + fs * 1.4} ${c.y + c.d / 2})`}
              style={font}
            >
              {formatM(r.depthMm)}
            </text>
          </g>
        );
      })}
      {sol.links
        .filter((l) => !l.link.open)
        .map(({ link, thicknessMm }) => {
          const A = sol.cells.get(link.a);
          const B = sol.cells.get(link.b);
          if (!A || !B) return null;
          const horiz = link.side === 'e' || link.side === 'w';
          const [L, R] = link.side === 'e' || link.side === 's' ? [A, B] : [B, A];
          const at = horiz
            ? { x: (L.x + L.w + R.x) / 2, y: (Math.max(A.y, B.y) + Math.min(A.y + A.d, B.y + B.d)) / 2 }
            : { x: (Math.max(A.x, B.x) + Math.min(A.x + A.w, B.x + B.w)) / 2, y: (L.y + L.d + R.y) / 2 };
          const warn = sol.warnings.some((w) => w.linkId === link.id && w.level !== 'info');
          const text = `${Math.round(thicknessMm)}${link.lockedMm !== undefined ? ' 🔒' : ''}`;
          const w = (text.length * 6.5 + 8) / z;
          return (
            <g key={link.id}>
              <rect x={at.x - w / 2} y={at.y - fs * 0.8} width={w} height={fs * 1.6} rx={3 / z} fill={warn ? 'var(--d-tag-bad)' : 'var(--d-tag)'} fillOpacity={0.9} />
              <text x={at.x} y={at.y} fontSize={fs} fill="#fff" textAnchor="middle" dominantBaseline="central" style={font}>
                {text}
              </text>
            </g>
          );
        })}
    </g>
  );
}

/** Stiplede linjer mellem en valgt styring og dens sensorer (og omvendt). */
function ControllerLinkLines({ sheet, selection }: { sheet: Sheet; selection: ItemRef[] }) {
  const ctx = useRenderCtx();
  const z = ctx.zoom;
  const sel = new Set(selection.filter((r) => r.kind === 'device').map((r) => r.id));
  if (sel.size === 0) return null;
  const byId = new Map(sheet.devices.map((d) => [d.id, d]));
  const pairs = sheet.devices.filter((d) => d.controllerId && (sel.has(d.id) || sel.has(d.controllerId)));
  if (pairs.length === 0) return null;
  return (
    <g>
      {pairs.map((s) => {
        const c = byId.get(s.controllerId!);
        if (!c) return null;
        return (
          <g key={s.id}>
            <line x1={c.x} y1={c.y} x2={s.x} y2={s.y} stroke="var(--d-control)" strokeWidth={2 / z} strokeDasharray={`${3 / z} ${4 / z}`} />
            {s.props.port && (
              <text x={(c.x + s.x) / 2} y={(c.y + s.y) / 2 - 6 / z} fontSize={11 / z} fill="var(--d-control)" textAnchor="middle" style={{ fontFamily: 'system-ui, sans-serif' }}>
                {s.props.port}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
