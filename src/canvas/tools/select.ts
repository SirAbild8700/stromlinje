/** Tegneværktøj: Vælg: markering, flyt, træk i håndtag og plantegning (flyttet fra controller.ts i v0.27). */
import { offsetThrough } from '../../model/dimension';
import { roomLabels } from '../../calc/cache';
import { add, dist, formatNumber, polygonCentroid, projectOnSegment, rotate, sub } from '../../model/geometry';
import { hitTest } from '../../model/hittest';
import { anchorOf, clampOpeningsOnWall, moveItems, refKey, syncCablesToDevice } from '../../model/ops';
import { hitRoomLabel } from '../../model/roomLabels';
import type { Point } from '../../model/types';
import { attachToWall, clampOpeningOffset, nearestWall } from '../../model/walls';
import { useProject } from '../../store/projectStore';
import { useEditor } from '../../store/editorStore';
import { getSymbol } from '../../symbols/library';
import { switchUnitAt, toggleSwitch } from '../../wiring/useWiring';
import { handlesForSelection, hitHandle } from '../handles';
import type { PreviewShape } from '../preview';
import type { Drag, PointerInfo, ToolController } from '../controller';
import { openingDistanceLabels } from './openings';

export function selectDown(tc: ToolController, e: PointerInfo) {
  const sheet = tc.sheet;
  if (!sheet) return;
  const ed = tc.ed;
  // Simuleret strøm: klik på en afbryder skifter den
  if (ed.sim.on && !e.shift) {
    const hit = hitTest(sheet, e.world, tc.hitOpts());
    const d = hit?.kind === 'device' ? sheet.devices.find((x) => x.id === hit.id) : undefined;
    const u = d ? switchUnitAt(d, tc.proj.settings.symbolSizeMm, e.world) : undefined;
    if (u) {
      toggleSwitch(u.id, u.profile === 'krone');
      return;
    }
  }
  // Håndtag på enkelt valgt element.
  const handles = handlesForSelection(sheet, ed.selection);
  const h = hitHandle(handles, e.world, 7 / tc.api.zoom());
  if (h && !e.shift) {
    if (e.alt && h.kind === 'cable-vertex') {
      tc.mutateSheet((s) => {
        const c = s.cables.find((x) => x.id === h.id);
        if (c && c.points.length > 2) {
          c.points.splice(h.index, 1);
          if (h.index === 0) c.fromDeviceId = undefined;
          if (h.index === c.points.length) c.toDeviceId = undefined;
        }
      });
      return;
    }
    if (e.alt && h.kind === 'room-vertex') {
      tc.mutateSheet((s) => {
        const r = s.rooms.find((x) => x.id === h.id);
        if (r && r.points.length > 3) r.points.splice(h.index, 1);
      });
      return;
    }
    useProject.getState().beginGesture();
    const joined: { wallId: string; end: 'a' | 'b' }[] = [];
    if (h.kind === 'wall-a' || h.kind === 'wall-b') {
      const eps = 1;
      for (const w of sheet.walls) {
        if (w.id === h.id) continue;
        if (dist(w.a, h.at) < eps) joined.push({ wallId: w.id, end: 'a' });
        if (dist(w.b, h.at) < eps) joined.push({ wallId: w.id, end: 'b' });
      }
    }
    tc.drag = { mode: 'handle', handle: h, origin: { ...h.at }, joined };
    return;
  }
  const hit = hitTest(sheet, e.world, tc.hitOpts());
  if (!hit) {
    const u = sheet.underlay;
    if (u && u.visible && !u.locked && ed.layers.underlay && insideUnderlay(tc, e.world)) {
      useProject.getState().beginGesture();
      tc.drag = { mode: 'underlay', start: e.world, origin: { x: u.x, y: u.y } };
      return;
    }
    tc.drag = { mode: 'box', a: e.world };
    return;
  }
  // Rumnavnet kan trækkes et andet sted hen (v0.37). Ligger der et symbol eller kabel oven på, vælges det i stedet.
  if (hit.kind === 'room' && !e.shift && ed.text.rooms && ed.layers.rooms && ed.selection.length <= 1) {
    const labels = roomLabels(sheet, tc.proj.settings);
    const id = hitRoomLabel(sheet, labels, e.world, 0);
    const l = id ? labels.get(id) : undefined;
    if (id && l) {
      ed.setSelection([{ kind: 'room', id }]);
      useProject.getState().beginGesture();
      tc.drag = { mode: 'room-name', roomId: id, start: e.world, grab: sub(e.world, l), moved: false };
      return;
    }
  }
  let sel = ed.selection;
  const isSel = sel.some((r) => refKey(r) === refKey(hit));
  if (e.shift) {
    ed.toggleSelection(hit);
    sel = useEditor.getState().selection;
    if (!sel.some((r) => refKey(r) === refKey(hit))) return;
  } else if (!isSel) {
    ed.setSelection([hit]);
    sel = [hit];
  }
  if (hit.kind === 'opening') {
    // Åbninger trækkes langs væggen.
    useProject.getState().beginGesture();
    tc.drag = { mode: 'handle', handle: { kind: 'opening-move', id: hit.id, index: -1, at: e.world }, origin: e.world, joined: [] };
    return;
  }
  const movable = sel.filter((r) => r.kind !== 'opening');
  const anchor = anchorOf(sheet, hit) ?? e.world;
  useProject.getState().beginGesture();
  let singleDevice: { id: string; grab: Point; wallMounted: boolean } | undefined;
  if (movable.length === 1 && movable[0].kind === 'device') {
    const dv = sheet.devices.find((x) => x.id === movable[0].id)!;
    singleDevice = { id: dv.id, grab: sub(e.world, { x: dv.x, y: dv.y }), wallMounted: getSymbol(dv.symbolId).wallMounted };
  }
  tc.drag = {
    mode: 'move',
    start: e.world,
    refs: movable,
    anchor,
    applied: { x: 0, y: 0 },
    moved: false,
    clickRef: isSel && !e.shift && sel.length > 1 ? hit : null,
    singleDevice,
  };
}

export function insideUnderlay(tc: ToolController, p: Point): boolean {
  const u = tc.sheet?.underlay;
  if (!u) return false;
  const local = rotate(p, -u.rotationDeg, { x: u.x, y: u.y });
  return local.x >= u.x && local.y >= u.y && local.x <= u.x + u.widthPx * u.mmPerPx && local.y <= u.y + u.heightPx * u.mmPerPx;
}

export function selectMove(tc: ToolController, e: PointerInfo) {
  const d = tc.drag;
  if (d.mode === 'box') {
    tc.api.setPreview({ shapes: [], box: { a: d.a, b: e.world } });
    return;
  }
  if (d.mode === 'underlay') {
    const dx = e.world.x - d.start.x;
    const dy = e.world.y - d.start.y;
    tc.mutateSheet((s) => {
      if (!s.underlay) return;
      s.underlay.x = d.origin.x + dx;
      s.underlay.y = d.origin.y + dy;
    }, true);
    return;
  }
  if (d.mode === 'room-name') {
    if (!d.moved && dist(d.start, e.world) < 3 / tc.api.zoom()) return;
    d.moved = true;
    const at = sub(e.world, d.grab);
    tc.mutateSheet((s) => {
      const r = s.rooms.find((x) => x.id === d.roomId);
      if (!r) return;
      const o = sub(at, polygonCentroid(r.points as Point[]));
      r.labelOffset = { x: Math.round(o.x), y: Math.round(o.y) };
    }, true);
    return;
  }
  if (d.mode === 'move') {
    if (!d.moved && dist(d.start, e.world) < 3 / tc.api.zoom()) return;
    d.moved = true;
    if (d.singleDevice) {
      moveSingleDevice(tc, d.singleDevice, e.world);
      return;
    }
    const exclude = new Set(d.refs.map((r) => r.id));
    const target = tc.snap(add(d.anchor, sub(e.world, d.start)), { exclude });
    const total = sub(target.point, d.anchor);
    const inc = sub(total, d.applied);
    d.applied = total;
    tc.mutateSheet((s) => moveItems(s, d.refs, inc.x, inc.y), true);
    tc.api.setPreview({ shapes: [], snap: target.kind !== 'none' && target.kind !== 'grid' ? target : null });
    return;
  }
  if (d.mode === 'handle') {
    dragHandle(tc, d, e);
    return;
  }
  // Hover: vis snap-markør ikke nødvendig i vælg-værktøj.
}

export function moveSingleDevice(tc: ToolController, sd: { id: string; grab: Point; wallMounted: boolean }, cursor: Point) {
  const settings = tc.proj.settings;
  const sheet = tc.sheet!;
  const raw = sub(cursor, sd.grab);
  let placement: { x: number; y: number; rotationDeg?: number };
  const hit = sd.wallMounted ? nearestWall(sheet, raw, settings.symbolSizeMm * 1.2 + 200) : null;
  if (hit) placement = attachToWall(hit, settings.symbolSizeMm);
  else placement = tc.snap(raw, { exclude: new Set([sd.id]) }).point;
  tc.mutateSheet((s) => {
    const dv = s.devices.find((x) => x.id === sd.id);
    if (!dv) return;
    dv.x = placement.x;
    dv.y = placement.y;
    if (placement.rotationDeg !== undefined) dv.rotationDeg = ((placement.rotationDeg % 360) + 360) % 360;
    syncCablesToDevice(s, dv);
  }, true);
}

export function dragHandle(tc: ToolController, d: Extract<Drag, { mode: 'handle' }>, e: PointerInfo) {
  const h = d.handle;
  const sheet = tc.sheet!;
  if (h.kind === 'opening-move') {
    // Åbning langs væg.
    const op = sheet.openings.find((o) => o.id === h.id);
    const w = op && sheet.walls.find((x) => x.id === op.wallId);
    if (!op || !w) return;
    const pr = projectOnSegment(e.world, w.a, w.b);
    let off = dist(w.a, pr.point);
    if (tc.ed.snapGrid) off = Math.round(off / 10) * 10;
    off = clampOpeningOffset(w, op.widthMm, off);
    tc.mutateSheet((s) => {
      const o = s.openings.find((x) => x.id === h.id);
      if (o) o.offsetMm = off;
    }, true);
    tc.api.setPreview({ shapes: openingDistanceLabels(w, { ...op, offsetMm: off }) });
    return;
  }
  if (h.kind === 'dim-offset') {
    tc.mutateSheet((s) => {
      const dm = s.dimensions.find((x) => x.id === h.id);
      if (dm) dm.offsetMm = offsetThrough(dm.a, dm.b, e.world);
    }, true);
    return;
  }
  let origin: Point | null = null;
  if (h.kind === 'wall-a' || h.kind === 'wall-b') {
    const w = sheet.walls.find((x) => x.id === h.id);
    if (w) origin = h.kind === 'wall-a' ? w.b : w.a;
  } else if (h.kind === 'cable-vertex') {
    const c = sheet.cables.find((x) => x.id === h.id);
    if (c) origin = c.points[h.index - 1] ?? c.points[h.index + 1] ?? null;
  }
  const isCableEnd = h.kind === 'cable-vertex' && (() => {
    const c = sheet.cables.find((x) => x.id === h.id);
    return !!c && (h.index === 0 || h.index === c.points.length - 1);
  })();
  const exclude = new Set([h.id, ...d.joined.map((j) => j.wallId)]);
  const s0 = tc.snap(e.world, { origin, devices: isCableEnd, exclude });
  const p = s0.point;
  tc.mutateSheet((s) => {
    switch (h.kind) {
      case 'wall-a':
      case 'wall-b': {
        const w = s.walls.find((x) => x.id === h.id);
        if (!w) return;
        if (h.kind === 'wall-a') w.a = { ...p };
        else w.b = { ...p };
        for (const j of d.joined) {
          const ow = s.walls.find((x) => x.id === j.wallId);
          if (ow) ow[j.end] = { ...p };
          clampOpeningsOnWall(s, j.wallId);
        }
        clampOpeningsOnWall(s, h.id);
        break;
      }
      case 'cable-vertex': {
        const c = s.cables.find((x) => x.id === h.id);
        if (!c) return;
        c.points[h.index] = { ...p };
        if (h.index === 0) c.fromDeviceId = s0.deviceId;
        if (h.index === c.points.length - 1 && h.index !== 0) c.toDeviceId = s0.deviceId;
        break;
      }
      case 'room-vertex': {
        const r = s.rooms.find((x) => x.id === h.id);
        if (r) r.points[h.index] = { ...p };
        break;
      }
      case 'dim-a':
      case 'dim-b': {
        const dm = s.dimensions.find((x) => x.id === h.id);
        if (!dm) return;
        if (h.kind === 'dim-a') dm.a = { ...p };
        else dm.b = { ...p };
        break;
      }
    }
  }, true);
  const shapes: PreviewShape[] = [];
  if ((h.kind === 'wall-a' || h.kind === 'wall-b') && origin) {
    shapes.push({ t: 'label', at: p, text: formatNumber(Math.round(dist(origin, p))) + ' mm' });
  }
  tc.api.setPreview({ shapes, snap: s0.kind !== 'none' && s0.kind !== 'grid' ? s0 : null });
}
