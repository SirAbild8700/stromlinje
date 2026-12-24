import { unitDevice, unitId, unitUid } from '../assembly/units';
import type { Draft } from 'immer';
import { boundsOfPoints, rotate, unionRect, type Rect } from './geometry';
import { newId } from './ids';
import { clampOpeningOffset } from './walls';
import { applyPlan, removePlanRoom } from '../plan/generate';
import { repairCombos } from '../assembly/check';
import type { Cable, Device, Dimension, FurnitureRun, ItemRef, Opening, Point, Project, Room, Sheet, TextNote, Wall } from './types';

type S = Sheet | Draft<Sheet>;

export function refKey(r: ItemRef): string {
  return `${r.kind}:${r.id}`;
}

export function refSet(refs: ItemRef[]): Set<string> {
  return new Set(refs.map(refKey));
}

export function idsOf(refs: ItemRef[], kind: ItemRef['kind']): Set<string> {
  return new Set(refs.filter((r) => r.kind === kind).map((r) => r.id));
}

/** Fjern referencer til elementer, der ikke findes længere. */
export function pruneSelection(sheet: Sheet | undefined, refs: ItemRef[]): ItemRef[] {
  if (!sheet) return [];
  return refs.filter((r) => findItem(sheet, r) !== undefined);
}

export function findItem(sheet: S, r: ItemRef): unknown {
  switch (r.kind) {
    case 'wall':
      return sheet.walls.find((x) => x.id === r.id);
    case 'opening':
      return sheet.openings.find((x) => x.id === r.id);
    case 'room':
      return sheet.rooms.find((x) => x.id === r.id);
    case 'device':
      return sheet.devices.find((x) => x.id === r.id);
    case 'cable':
      return sheet.cables.find((x) => x.id === r.id);
    case 'text':
      return sheet.texts.find((x) => x.id === r.id);
    case 'dimension':
      return sheet.dimensions.find((x) => x.id === r.id);
    case 'furniture':
      return (sheet.furniture ?? []).find((x) => x.id === r.id);
  }
}

const mv = (p: Draft<Point> | Point, dx: number, dy: number) => {
  p.x += dx;
  p.y += dy;
};

/** Sæt kabelender, der er forbundet til et symbol, til symbolets position. */
export function syncCablesToDevice(sheet: Draft<Sheet>, device: Device | Draft<Device>) {
  for (const c of sheet.cables) {
    if (c.points.length === 0) continue;
    if (c.fromDeviceId === device.id) {
      c.points[0].x = device.x;
      c.points[0].y = device.y;
    }
    if (c.toDeviceId === device.id) {
      const last = c.points[c.points.length - 1];
      last.x = device.x;
      last.y = device.y;
    }
  }
}

export function moveItems(sheet: Draft<Sheet>, refs: ItemRef[], dx: number, dy: number) {
  if (dx === 0 && dy === 0) return;
  const walls = idsOf(refs, 'wall');
  const rooms = idsOf(refs, 'room');
  const devices = idsOf(refs, 'device');
  const cables = idsOf(refs, 'cable');
  const texts = idsOf(refs, 'text');
  const dims = idsOf(refs, 'dimension');
  // Rumplanen flyttes samlet, hvis en af dens vægge eller rum flyttes.
  const plan = sheet.plan;
  if (plan) {
    const pw = new Set(plan.wallIds);
    const pr = new Set(plan.rooms.map((r) => r.roomId).filter((x): x is string => !!x));
    if ([...walls].some((id) => pw.has(id)) || [...rooms].some((id) => pr.has(id))) {
      pw.forEach((id) => walls.add(id));
      pr.forEach((id) => rooms.add(id));
      mv(plan.origin, dx, dy);
      if (plan.cells) for (const c of Object.values(plan.cells)) mv(c, dx, dy);
    }
  }
  for (const w of sheet.walls) if (walls.has(w.id)) (mv(w.a, dx, dy), mv(w.b, dx, dy));
  for (const r of sheet.rooms) if (rooms.has(r.id)) r.points.forEach((p) => mv(p, dx, dy));
  for (const t of sheet.texts) if (texts.has(t.id)) mv(t, dx, dy);
  for (const d of sheet.dimensions) if (dims.has(d.id)) (mv(d.a, dx, dy), mv(d.b, dx, dy));
  const furn = idsOf(refs, 'furniture');
  for (const f of sheet.furniture ?? []) if (furn.has(f.id)) mv(f, dx, dy);
  for (const c of sheet.cables) {
    if (cables.has(c.id)) {
      c.points.forEach((p) => mv(p, dx, dy));
      // Kabel flyttet uden sit symbol: afbryd forbindelsen.
      if (c.fromDeviceId && !devices.has(c.fromDeviceId)) c.fromDeviceId = undefined;
      if (c.toDeviceId && !devices.has(c.toDeviceId)) c.toDeviceId = undefined;
    }
  }
  for (const d of sheet.devices) {
    if (!devices.has(d.id)) continue;
    mv(d, dx, dy);
  }
  // Flyt ender på kabler, der ikke selv er valgt, men hvis symbol er flyttet.
  for (const c of sheet.cables) {
    if (cables.has(c.id) || c.points.length === 0) continue;
    if (c.fromDeviceId && devices.has(c.fromDeviceId)) mv(c.points[0], dx, dy);
    if (c.toDeviceId && devices.has(c.toDeviceId)) mv(c.points[c.points.length - 1], dx, dy);
  }
}

export function deleteItems(sheet: Draft<Sheet>, refs: ItemRef[]) {
  const walls = idsOf(refs, 'wall');
  const openings = idsOf(refs, 'opening');
  const rooms = idsOf(refs, 'room');
  const devices = idsOf(refs, 'device');
  const cables = idsOf(refs, 'cable');
  const texts = idsOf(refs, 'text');
  const dims = idsOf(refs, 'dimension');
  // Vægge fra rumplanen styres af målene; rum fra planen fjernes fra planen.
  const plan = sheet.plan;
  let planChanged = false;
  if (plan) {
    for (const id of plan.wallIds) walls.delete(id);
    for (const pr of [...plan.rooms])
      if (pr.roomId && rooms.has(pr.roomId)) {
        removePlanRoom(plan, sheet as Sheet, pr.id);
        planChanged = true;
      }
  }
  sheet.walls = sheet.walls.filter((w) => !walls.has(w.id));
  sheet.openings = sheet.openings.filter((o) => !openings.has(o.id) && !walls.has(o.wallId));
  sheet.rooms = sheet.rooms.filter((r) => !rooms.has(r.id));
  sheet.devices = sheet.devices.filter((d) => !devices.has(d.id));
  sheet.cables = sheet.cables.filter((c) => !cables.has(c.id));
  sheet.texts = sheet.texts.filter((t) => !texts.has(t.id));
  sheet.dimensions = sheet.dimensions.filter((d) => !dims.has(d.id));
  const furn = idsOf(refs, 'furniture');
  if (sheet.furniture && furn.size) sheet.furniture = sheet.furniture.filter((f) => !furn.has(f.id));
  if (planChanged) applyPlan(sheet as Sheet);
  // Fælles rammer: en slettet komponent må ikke efterlade rammen uden ejer.
  if (devices.size) repairCombos(sheet as Sheet);
  // Kabelender, styring, "styrer"-lister og smarthome-forbindelser til det slettede.
  if (devices.size) pruneSheetRefs(sheet);
}

/** Referencepunkt for et element (bruges til snap ved flytning). */
export function anchorOf(sheet: Sheet, r: ItemRef): Point | null {
  const it = findItem(sheet, r) as any;
  if (!it) return null;
  switch (r.kind) {
    case 'wall':
      return { ...(it as Wall).a };
    case 'room':
      return { ...(it as Room).points[0] };
    case 'device':
      return { x: (it as Device).x, y: (it as Device).y };
    case 'cable':
      return { ...(it as Cable).points[0] };
    case 'text':
      return { x: (it as TextNote).x, y: (it as TextNote).y };
    case 'dimension':
      return { ...(it as Dimension).a };
    case 'furniture':
      return { x: (it as FurnitureRun).x, y: (it as FurnitureRun).y };
    default:
      return null;
  }
}

export function selectionBounds(sheet: Sheet, refs: ItemRef[], symbolSize: number): Rect | null {
  let r: Rect | null = null;
  for (const ref of refs) r = unionRect(r, itemBounds(sheet, ref, symbolSize));
  return r;
}

export function itemBounds(sheet: Sheet, ref: ItemRef, symbolSize: number): Rect | null {
  const it = findItem(sheet, ref) as any;
  if (!it) return null;
  switch (ref.kind) {
    case 'wall': {
      const w = it as Wall;
      const b = boundsOfPoints([w.a, w.b])!;
      const h = w.thicknessMm / 2;
      return { x: b.x - h, y: b.y - h, w: b.w + 2 * h, h: b.h + 2 * h };
    }
    case 'room':
      return boundsOfPoints((it as Room).points);
    case 'device': {
      const d = it as Device;
      const h = symbolSize / 2;
      return { x: d.x - h, y: d.y - h, w: symbolSize, h: symbolSize };
    }
    case 'cable':
      return boundsOfPoints((it as Cable).points);
    case 'text': {
      const t = it as TextNote;
      return textBounds(t);
    }
    case 'dimension':
      return boundsOfPoints([(it as Dimension).a, (it as Dimension).b]);
    case 'opening': {
      const o = it as Opening;
      const w = sheet.walls.find((x) => x.id === o.wallId);
      return w ? itemBounds(sheet, { kind: 'wall', id: w.id }, symbolSize) : null;
    }
    case 'furniture':
      return boundsOfPoints(furnitureCorners(it as FurnitureRun));
  }
}

/** Inventarets fodaftryk (her for at undgå en løkke mellem modulerne). */
export function furnitureCorners(r: FurnitureRun): Point[] {
  const a = (r.rotationDeg * Math.PI) / 180;
  const u = { x: Math.cos(a), y: Math.sin(a) };
  const n = { x: -u.y * r.side, y: u.x * r.side };
  const L = r.modules.reduce((s, m) => s + m.widthMm, 0);
  const P = (s: number, d: number) => ({ x: r.x + u.x * s + n.x * d, y: r.y + u.y * s + n.y * d });
  return [P(0, 0), P(L, 0), P(L, r.depthMm), P(0, r.depthMm)];
}

export function textBounds(t: TextNote): Rect {
  const lines = t.text.split('\n');
  const width = Math.max(...lines.map((l) => l.length), 1) * t.sizeMm * 0.58;
  const height = lines.length * t.sizeMm * 1.2;
  return { x: t.x - width / 2, y: t.y - height / 2, w: width, h: height };
}

export function rotateItems(sheet: Draft<Sheet>, refs: ItemRef[], deg: number, symbolSize: number) {
  // Rumplanens vægge og rum styres af målene og drejes ikke.
  const plan = sheet.plan;
  if (plan) {
    const fixed = new Set([...plan.wallIds, ...plan.rooms.map((r) => r.roomId ?? '')]);
    refs = refs.filter((r) => !((r.kind === 'wall' || r.kind === 'room') && fixed.has(r.id)));
    if (refs.length === 0) return;
  }
  const onlyLocal = refs.every((r) => r.kind === 'device' || r.kind === 'text');
  const b = selectionBounds(sheet as Sheet, refs, symbolSize);
  if (!b) return;
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const rot = (p: Draft<Point>) => {
    const q = rotate(p, deg, c);
    p.x = q.x;
    p.y = q.y;
  };
  const ids = (k: ItemRef['kind']) => idsOf(refs, k);
  const devices = ids('device');
  for (const d of sheet.devices) {
    if (!devices.has(d.id)) continue;
    d.rotationDeg = (((d.rotationDeg + deg) % 360) + 360) % 360;
    if (!onlyLocal) rot(d);
  }
  for (const t of sheet.texts) {
    if (!ids('text').has(t.id)) continue;
    t.rotationDeg = (((t.rotationDeg + deg) % 360) + 360) % 360;
    if (!onlyLocal) rot(t);
  }
  if (onlyLocal) {
    for (const d of sheet.devices) if (devices.has(d.id)) syncCablesToDevice(sheet, d);
    return;
  }
  for (const w of sheet.walls) if (ids('wall').has(w.id)) (rot(w.a), rot(w.b));
  for (const r of sheet.rooms)
    if (ids('room').has(r.id)) {
      r.points.forEach(rot);
      if (r.labelOffset) r.labelOffset = rotate(r.labelOffset, deg);
    }
  for (const c2 of sheet.cables) if (ids('cable').has(c2.id)) c2.points.forEach(rot);
  for (const d of sheet.dimensions) if (ids('dimension').has(d.id)) (rot(d.a), rot(d.b));
  for (const f of sheet.furniture ?? [])
    if (ids('furniture').has(f.id)) {
      rot(f);
      f.rotationDeg = (((f.rotationDeg + deg) % 360) + 360) % 360;
    }
  for (const d of sheet.devices) if (devices.has(d.id)) syncCablesToDevice(sheet, d);
}

export interface Clipboard {
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  devices: Device[];
  cables: Cable[];
  texts: TextNote[];
  dimensions: Dimension[];
  furniture?: FurnitureRun[];
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function copyItems(sheet: Sheet, refs: ItemRef[]): Clipboard {
  const walls = idsOf(refs, 'wall');
  return clone({
    walls: sheet.walls.filter((w) => walls.has(w.id)),
    openings: sheet.openings.filter((o) => walls.has(o.wallId)),
    rooms: sheet.rooms.filter((r) => idsOf(refs, 'room').has(r.id)),
    devices: sheet.devices.filter((d) => idsOf(refs, 'device').has(d.id)),
    cables: sheet.cables.filter((c) => idsOf(refs, 'cable').has(c.id)),
    texts: sheet.texts.filter((t) => idsOf(refs, 'text').has(t.id)),
    dimensions: sheet.dimensions.filter((d) => idsOf(refs, 'dimension').has(d.id)),
    furniture: (sheet.furniture ?? []).filter((f) => idsOf(refs, 'furniture').has(f.id)),
  });
}

export function clipboardIsEmpty(c: Clipboard | null): boolean {
  if (!c) return true;
  return (
    c.walls.length + c.rooms.length + c.devices.length + c.cables.length + c.texts.length + c.dimensions.length + (c.furniture?.length ?? 0) === 0
  );
}

/** Indsæt elementer med nye id'er, forskudt med (dx, dy). Returnerer referencer til de nye elementer. */
export function pasteItems(sheet: Draft<Sheet>, clip: Clipboard, dx: number, dy: number, validGroupIds: Set<string>): ItemRef[] {
  const c = clone(clip);
  const refs: ItemRef[] = [];
  const wallMap = new Map<string, string>();
  const devMap = new Map<string, string>();
  const shift = (p: Point) => {
    p.x += dx;
    p.y += dy;
  };
  for (const w of c.walls) {
    const id = newId('wall');
    wallMap.set(w.id, id);
    w.id = id;
    delete w.fromPlan;
    shift(w.a);
    shift(w.b);
    sheet.walls.push(w);
    refs.push({ kind: 'wall', id });
  }
  for (const o of c.openings) {
    const wid = wallMap.get(o.wallId);
    if (!wid) continue;
    o.id = newId('open');
    o.wallId = wid;
    sheet.openings.push(o);
  }
  for (const r of c.rooms) {
    r.id = newId('room');
    r.points.forEach(shift);
    sheet.rooms.push(r);
    refs.push({ kind: 'room', id: r.id });
  }
  for (const d of c.devices) {
    const id = newId('dev');
    devMap.set(d.id, id);
    d.id = id;
    d.x += dx;
    d.y += dy;
    if (d.groupId && !validGroupIds.has(d.groupId)) d.groupId = undefined;
    for (const p of d.assembly?.parts ?? []) if (p.groupId && !validGroupIds.has(p.groupId)) delete p.groupId;
    sheet.devices.push(d);
    refs.push({ kind: 'device', id });
  }
  // Fælles rammer: kopierne får deres egne kombinationer.
  const comboMap = new Map<string, string>();
  for (const d of c.devices) {
    const cb = d.assembly?.combo;
    if (cb) {
      if (!comboMap.has(cb.id)) comboMap.set(cb.id, newId('kombi'));
      cb.id = comboMap.get(cb.id)!;
    }
  }
  if (comboMap.size) repairCombos(sheet as Sheet);
  // Smarthome-moduler: nye id'er; forbindelser til kopierede symboler følger med.
  for (const d of c.devices) {
    if (d.controllerId) d.controllerId = devMap.get(d.controllerId) ?? d.controllerId;
    for (const m of d.smart ?? []) {
      m.id = newId('smart');
      for (const ch of m.channels) ch.loadDeviceIds = ch.loadDeviceIds.map((id) => devMap.get(id) ?? id);
      for (const inp of m.inputs)
        if (inp.switchDeviceId) {
          const nd = devMap.get(unitDevice(inp.switchDeviceId));
          if (nd) inp.switchDeviceId = unitId(nd, unitUid(inp.switchDeviceId));
        }
    }
  }
  for (const cb of c.cables) {
    cb.id = newId('cab');
    cb.points.forEach(shift);
    cb.fromDeviceId = cb.fromDeviceId ? devMap.get(cb.fromDeviceId) : undefined;
    cb.toDeviceId = cb.toDeviceId ? devMap.get(cb.toDeviceId) : undefined;
    if (cb.groupId && !validGroupIds.has(cb.groupId)) cb.groupId = undefined;
    sheet.cables.push(cb);
    refs.push({ kind: 'cable', id: cb.id });
  }
  for (const t of c.texts) {
    t.id = newId('txt');
    t.x += dx;
    t.y += dy;
    sheet.texts.push(t);
    refs.push({ kind: 'text', id: t.id });
  }
  for (const d of c.dimensions) {
    d.id = newId('dim');
    shift(d.a);
    shift(d.b);
    sheet.dimensions.push(d);
    refs.push({ kind: 'dimension', id: d.id });
  }
  for (const f of c.furniture ?? []) {
    f.id = newId('inv');
    shift(f);
    (sheet.furniture ??= []).push(f);
    refs.push({ kind: 'furniture', id: f.id });
  }
  return refs;
}

/** Efter en væg er ændret: hold åbninger inden for væggens længde. */
export function clampOpeningsOnWall(sheet: Draft<Sheet>, wallId: string) {
  const w = sheet.walls.find((x) => x.id === wallId);
  if (!w) return;
  for (const o of sheet.openings) {
    if (o.wallId !== wallId) continue;
    o.offsetMm = clampOpeningOffset(w as Wall, o.widthMm, o.offsetMm);
  }
}

/** Alle elementer på arket som referencer. */
export function allRefs(sheet: Sheet): ItemRef[] {
  return [
    ...sheet.rooms.map((x) => ({ kind: 'room' as const, id: x.id })),
    ...sheet.walls.map((x) => ({ kind: 'wall' as const, id: x.id })),
    ...sheet.cables.map((x) => ({ kind: 'cable' as const, id: x.id })),
    ...sheet.devices.map((x) => ({ kind: 'device' as const, id: x.id })),
    ...sheet.texts.map((x) => ({ kind: 'text' as const, id: x.id })),
    ...sheet.dimensions.map((x) => ({ kind: 'dimension' as const, id: x.id })),
    ...(sheet.furniture ?? []).map((x) => ({ kind: 'furniture' as const, id: x.id })),
  ];
}

export function sheetContentBounds(sheet: Sheet, symbolSize: number, includeUnderlay: boolean): Rect | null {
  let r = selectionBounds(sheet, allRefs(sheet), symbolSize);
  if (includeUnderlay && sheet.underlay && sheet.underlay.visible) {
    const u = sheet.underlay;
    const corners = [
      { x: 0, y: 0 },
      { x: u.widthPx, y: 0 },
      { x: u.widthPx, y: u.heightPx },
      { x: 0, y: u.heightPx },
    ].map((p) => rotate({ x: u.x + p.x * u.mmPerPx, y: u.y + p.y * u.mmPerPx }, u.rotationDeg, { x: u.x, y: u.y }));
    r = unionRect(r, boundsOfPoints(corners));
  }
  return r;
}

/** "Fjern delen" i Komponenter: fjerner del nr. `index` fra symbolets dele og rydder op i henvisninger til en indsats med egne klemmer. */
export function removeAssemblyPart(sheet: Draft<Sheet>, deviceId: string, index: number) {
  const d = sheet.devices.find((x) => x.id === deviceId);
  if (!d?.assembly?.parts[index]) return;
  d.assembly.parts.splice(index, 1);
  pruneSheetRefs(sheet);
}

/** Findes symbolet – eller indsatsen '<symbol>/<uid>' – på arket? */
function unitExists(byId: Map<string, Device>, id: string): boolean {
  const d = byId.get(unitDevice(id));
  if (!d) return false;
  const uid = unitUid(id);
  return !uid || !!d.assembly?.parts.some((p) => p.uid === uid);
}

/**
 * Fjern henvisninger til symboler/indsatser, der ikke findes mere (v0.35.1): kabelender, styring,
 * hvilke lamper en afbryder styrer, Shelly-laster og -indgange. Skriver kun, hvor noget ændres.
 */
export function pruneSheetRefs(sheet: Draft<Sheet>) {
  const byId = new Map<string, Device>(sheet.devices.map((d) => [d.id, d as Device]));
  const ok = (id: string) => unitExists(byId, id);
  const keep = (ids: string[] | undefined) => (ids && ids.some((id) => !ok(id)) ? ids.filter(ok) : ids);
  for (const c of sheet.cables) {
    if (c.fromDeviceId && !byId.has(c.fromDeviceId)) c.fromDeviceId = undefined;
    if (c.toDeviceId && !byId.has(c.toDeviceId)) c.toDeviceId = undefined;
  }
  for (const d of sheet.devices) {
    if (d.controllerId && !byId.has(d.controllerId)) d.controllerId = undefined;
    const c1 = keep(d.controls);
    if (c1 !== d.controls) d.controls = c1;
    const c2 = keep(d.controls2);
    if (c2 !== d.controls2) d.controls2 = c2;
    if (d.unitControls) {
      for (const [uid, v] of Object.entries(d.unitControls)) {
        if (!d.assembly?.parts.some((p) => p.uid === uid)) {
          delete d.unitControls[uid];
          continue;
        }
        const a = keep(v.controls);
        if (a !== v.controls) v.controls = a;
        const b = keep(v.controls2);
        if (b !== v.controls2) v.controls2 = b;
      }
      if (!Object.keys(d.unitControls).length) delete d.unitControls;
    }
    for (const m of d.smart ?? []) {
      for (const ch of m.channels) if (ch.loadDeviceIds.some((id) => !byId.has(id))) ch.loadDeviceIds = ch.loadDeviceIds.filter((id) => byId.has(id));
      for (const inp of m.inputs) if (inp.switchDeviceId && !ok(inp.switchDeviceId)) inp.switchDeviceId = undefined;
    }
  }
}

/** Henvisninger uden for arket: en 24 V-forsyning i en tavle, der er slettet. */
export function pruneProjectRefs(p: Draft<Project>) {
  const ids = new Set(p.sheets.flatMap((s) => s.devices.map((d) => d.id)));
  for (const sup of p.dcSupplies ?? []) if (sup.boardDeviceId && !ids.has(sup.boardDeviceId)) sup.boardDeviceId = undefined;
}
