/** Tegneværktøj: Kabel (flyttet fra controller.ts i v0.27). */
import { CABLE_PRESETS } from '../../model/catalog';
import { newCable } from '../../model/defaults';
import { dist, formatNumber } from '../../model/geometry';
import { resolveItem } from '../../catalog/catalog';
import { currentCatalog } from '../../catalog/store';
import type { Device, Point } from '../../model/types';
import { isLowVoltageSymbol } from '../../calc/dc';
import type { PreviewShape } from '../preview';
import type { PointerInfo, ToolController } from '../controller';
import { ANGLE_HINT } from './common';

export function cablePreview(tc: ToolController, cursor: Point) {
  const last = tc.pts[tc.pts.length - 1] ?? null;
  const s = tc.snap(cursor, { origin: last, devices: true });
  const shapes: PreviewShape[] = [{ t: 'marker', at: s.point }];
  if (tc.pts.length > 0) {
    const pts = [...tc.pts, s.point];
    const group = cableGroupId(tc, s.deviceId);
    const color = group ? tc.proj.groups.find((g) => g.id === group)?.color : undefined;
    shapes.push({ t: 'polyline', points: pts, color: color ?? 'var(--d-cable)', width: 1.6 });
    const l = pts.reduce((sum, p, i) => (i === 0 ? 0 : sum + dist(pts[i - 1], p)), 0);
    shapes.push({ t: 'label', at: s.point, text: tc.typed ? `${tc.typed} ↵` : `${formatNumber(l / 1000, 2)} m` });
  }
  tc.api.setPreview({ shapes, snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null });
  tc.setStatus(
    tc.pts.length === 0
      ? 'Klik på et symbol (eller et punkt) for at starte kablet.'
      : `Klik for knækpunkt · klik på et symbol for at slutte · tast længde/vinkel (fx 2m<90) + Enter · ${ANGLE_HINT(tc.ed.ortho)} · dobbeltklik/Enter afslutter · Backspace fortryder`,
  );
}

/** Aktiv lavvolt-forsyning – eller den eneste, hvis der kun er én. */
export function defaultDcSupply(tc: ToolController): string | undefined {
  const list = tc.proj.dcSupplies ?? [];
  const a = tc.ed.activeDcSupplyId;
  if (a && list.some((x) => x.id === a)) return a;
  return list.length === 1 ? list[0].id : undefined;
}

export function cableGroupId(tc: ToolController, toDeviceId?: string): string | undefined {
  const sheet = tc.sheet;
  const g1 = tc.fromDeviceId ? sheet?.devices.find((d) => d.id === tc.fromDeviceId)?.groupId : undefined;
  const g2 = toDeviceId ? sheet?.devices.find((d) => d.id === toDeviceId)?.groupId : undefined;
  return tc.ed.activeGroupId ?? g1 ?? g2 ?? undefined;
}

export function cableClick(tc: ToolController, e: PointerInfo) {
  const last = tc.pts[tc.pts.length - 1] ?? null;
  const s = tc.snap(e.world, { origin: last, devices: true });
  if (tc.pts.length === 0) {
    tc.pts = [s.point];
    tc.fromDeviceId = s.deviceId;
    cablePreview(tc, e.world);
    return;
  }
  if (last && dist(last, s.point) < 1) return;
  tc.pts.push(s.point);
  if (s.deviceId && (s.deviceId !== tc.fromDeviceId || tc.pts.length > 2)) {
    commitCable(tc, s.deviceId);
    tc.pts = [];
    tc.fromDeviceId = undefined;
    tc.api.setPreview(null);
    cablePreview(tc, e.world);
    return;
  }
  cablePreview(tc, e.world);
}

export function commitCable(tc: ToolController, toDeviceId: string | undefined) {
  const pts = [...tc.pts];
  if (pts.length < 2) return;
  const presetId = tc.ed.activeCablePresetId;
  const preset = CABLE_PRESETS.find((p) => p.id === presetId)?.id;
  const cable = newCable(pts, preset);
  // Kabel fra kataloget
  const mine = presetId.startsWith('vare:') ? resolveItem(currentCatalog(), tc.proj, presetId.slice(5)) : undefined;
  if (mine?.cable) cable.spec = JSON.parse(JSON.stringify(mine.cable));
  cable.fromDeviceId = tc.fromDeviceId;
  cable.toDeviceId = toDeviceId;
  const kind = cable.spec.kind;
  if (kind === 'svagstrøm' || kind === 'data') {
    // Lavvolt-/signalkabel: forsyning i stedet for 230 V-gruppe.
    const sheet = tc.sheet;
    const ends = [cable.fromDeviceId, toDeviceId].map((id) => sheet?.devices.find((d) => d.id === id)).filter((d): d is Device => !!d);
    const lvEnd = ends.find((d) => d.dcSupplyId)?.dcSupplyId;
    const anyLv = ends.some((d) => isLowVoltageSymbol(d.symbolId));
    cable.dcSupplyId = kind === 'svagstrøm' ? (defaultDcSupply(tc) ?? lvEnd) : anyLv ? (lvEnd ?? defaultDcSupply(tc)) : undefined;
    if (cable.dcSupplyId)
      tc.mutateSheet((s) => {
        s.cables.push(cable);
        for (const d of s.devices)
          if ((d.id === cable.fromDeviceId || d.id === cable.toDeviceId) && isLowVoltageSymbol(d.symbolId) && !d.dcSupplyId) d.dcSupplyId = cable.dcSupplyId;
      });
    else tc.mutateSheet((s) => void s.cables.push(cable));
    return;
  }
  cable.groupId = cableGroupId(tc, toDeviceId);
  tc.mutateSheet((s) => {
    s.cables.push(cable);
    if (cable.groupId) {
      for (const d of s.devices) {
        if ((d.id === cable.fromDeviceId || d.id === cable.toDeviceId) && !d.groupId) d.groupId = cable.groupId;
      }
    }
  });
}
