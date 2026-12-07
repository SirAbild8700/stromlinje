/**
 * "Saml til ét symbol" (v0.19): symboler i samme ramme lægges sammen til én samlet komponent. Det øverste/første
 * symbol bliver tilbage; de øvrige bliver indsatser med funktion (egne klemmer) i det. Kabler, Shelly-indgange,
 * smarthome-moduler og "styrer" flyttes med.
 */
import type { AssemblyPart, Device, InsertFn, Sheet } from '../model/types';
import { newId } from '../model/ids';
import { profileOf } from '../wiring/terminals';
import { fmtMod, standardKit } from './catalog';
import { alongWall, combine, comboMembers } from './check';
import { FN_LABEL, FN_SYMBOL, isSwitchFn, newUid, unitId } from './units';

/** Læg en fælles ramme sammen til ét symbol. Giver id'et på det symbol, der bliver tilbage. */
export function mergeCombo(sheet: Sheet, comboId: string): string | null {
  const members = comboMembers(sheet, comboId).sort((a, b) => (a.assembly?.combo?.index ?? 0) - (b.assembly?.combo?.index ?? 0));
  if (members.length < 2) return null;
  const lead = members.find((m) => m.assembly?.combo?.leader) ?? members[0];
  const la = lead.assembly!;
  const moved = new Map<string, string>(); // gammelt enheds-id → nyt
  for (const m of members) {
    if (m === lead) continue;
    const prof = profileOf(m);
    const fn = prof && prof in FN_LABEL ? (prof as InsertFn) : undefined;
    const uid = fn ? newUid() : undefined;
    let first = true;
    const parts: AssemblyPart[] = (m.assembly?.parts ?? [])
      .filter((p) => p.role === 'indsats' || p.role === 'tangent' || p.role === 'blind')
      .map((p) => {
        const c: AssemblyPart = { ...p };
        delete c.column;
        if (c.role === 'indsats' && first && !c.fn && fn) {
          first = false;
          c.fn = fn;
          c.uid = uid;
          // Anden gruppe end symbolet, den lægges ind i: indsatsen beholder sin gruppe (v0.26)
          if (m.groupId && lead.groupId && m.groupId !== lead.groupId) c.groupId = m.groupId;
          if (m.symbolId !== FN_SYMBOL[fn]) c.fromSymbolId = m.symbolId;
        }
        return c;
      });
    la.parts.push(...parts);
    if (uid) moved.set(m.id, unitId(lead.id, uid));
    for (const p of parts) if (p.uid && p.uid !== uid) moved.set(unitId(m.id, p.uid), unitId(lead.id, p.uid));
    // Lamper, afbryderen styrer
    if (uid && (m.controls || m.controls2)) (lead.unitControls ??= {})[uid] = { ...(m.controls ? { controls: [...m.controls] } : {}), ...(m.controls2 ? { controls2: [...m.controls2] } : {}) };
    for (const [k, v] of Object.entries(m.unitControls ?? {})) (lead.unitControls ??= {})[k] = v;
    // Kabler til symbolet går nu til den samlede komponent
    for (const c of sheet.cables) {
      if (c.fromDeviceId === m.id) {
        c.fromDeviceId = lead.id;
        c.points[0] = { x: lead.x, y: lead.y };
      }
      if (c.toDeviceId === m.id) {
        c.toDeviceId = lead.id;
        c.points[c.points.length - 1] = { x: lead.x, y: lead.y };
      }
    }
    // Smarthome-moduler bag symbolet flyttes med
    if (m.smart?.length) lead.smart = [...(lead.smart ?? []), ...m.smart];
    if (!lead.groupId && m.groupId) lead.groupId = m.groupId;
    if (!lead.label && m.label) lead.label = m.label;
  }
  const gone = new Set(members.filter((m) => m !== lead).map((m) => m.id));
  for (const d of sheet.devices)
    for (const mod of d.smart ?? []) {
      for (const inp of mod.inputs) if (inp.switchDeviceId && moved.has(inp.switchDeviceId)) inp.switchDeviceId = moved.get(inp.switchDeviceId);
      for (const ch of mod.channels) ch.loadDeviceIds = [...new Set(ch.loadDeviceIds.map((id) => (gone.has(id) ? lead.id : id)))];
    }
  for (const d of sheet.devices) {
    if (d.controls) d.controls = d.controls.filter((id) => !gone.has(id));
    if (d.controllerId && gone.has(d.controllerId)) d.controllerId = lead.id;
  }
  delete la.combo;
  delete lead.wiring; // forbindes automatisk igen
  sheet.devices = sheet.devices.filter((d) => !gone.has(d.id));
  return lead.id;
}

/** Hvor mange moduler indsatser og blindafdækninger fylder i et symbol. */
export function insertModules(d: Device): number {
  return (d.assembly?.parts ?? []).filter((p) => p.role === 'indsats' || p.role === 'blind').reduce((s, p) => s + (p.modules ?? 1.5) * (p.qty ?? 1), 0);
}

/**
 * "Saml til ét symbol" på flere valgte symboler (v0.26): de lægges i én ramme og bliver ét symbol, hvor de øvrige
 * bliver indsatser med funktion (egne klemmer, egen gruppe). Giver id'et på symbolet, der bliver tilbage.
 */
export function combineToOne(sheet: Sheet, ids: string[]): string | null {
  if (!combine(sheet, ids)) return null;
  const lead = sheet.devices.find((d) => ids.includes(d.id) && d.assembly?.combo?.leader);
  return lead ? mergeCombo(sheet, lead.assembly!.combo!.id) : null;
}

/** Afbrydere med vippe har en tangent (ikke dæmper og PIR). */
const hasTangent = (fn: InsertFn) => isSwitchFn(fn) && fn !== 'dimmer' && fn !== 'pir';

/**
 * "Gør til eget symbol" (v0.26): en indsats med funktion tages ud af den samlede komponent og bliver et symbol for
 * sig ved siden af (med standardsæt i samme serie). Lamper, den styrer, Shelly-indgange og gruppen følger med.
 * Giver det nye symbols id.
 */
export function splitUnit(sheet: Sheet, deviceId: string, uid: string, opts: { sizeMm: number; heightMm?: number }): string | null {
  const d = sheet.devices.find((x) => x.id === deviceId);
  const a = d?.assembly;
  const i = a ? a.parts.findIndex((p) => p.uid === uid && p.fn) : -1;
  if (!d || !a || i < 0) return null;
  const part = a.parts[i];
  const fn = part.fn!;
  const symbolId = part.fromSymbolId && profileOf({ symbolId: part.fromSymbolId } as Device) === fn ? part.fromSymbolId : FN_SYMBOL[fn];
  const id = newId('dev');
  const dir = alongWall(d);
  const kit = standardKit(symbolId);
  if (kit) kit.series = a.series;
  const nd: Device = {
    id,
    symbolId,
    x: Math.round(d.x + dir.x * opts.sizeMm * 0.9),
    y: Math.round(d.y + dir.y * opts.sizeMm * 0.9),
    rotationDeg: d.rotationDeg,
    mirrored: false,
    label: '',
    props: opts.heightMm !== undefined ? { mountingHeightMm: opts.heightMm } : {},
    ...(part.groupId ?? d.groupId ? { groupId: part.groupId ?? d.groupId } : {}),
    ...(kit ? { assembly: kit } : {}),
  };
  // Delene: indsatsen ud (og én tangent, hvis det er en afbryder med vippe); rammen gøres mindre
  a.parts.splice(i, 1);
  if (hasTangent(fn)) {
    let t = -1;
    a.parts.forEach((p, k) => p.role === 'tangent' && (t = k));
    if (t >= 0) {
      const tp = a.parts[t];
      if ((tp.qty ?? 1) > 1) tp.qty = (tp.qty ?? 1) - 1;
      else a.parts.splice(t, 1);
    }
  }
  const need = a.parts.filter((p) => p.role === 'indsats' || p.role === 'blind').reduce((sum, p) => sum + (p.modules ?? 1.5) * (p.qty ?? 1), 0);
  const frame = a.parts.find((p) => p.role === 'ramme');
  if (frame && (frame.positions ?? 1) <= 1 && need > 0 && (frame.modules ?? 0) > need + 0.01) {
    frame.modules = need;
    frame.name = `Ramme ${fmtMod(need)} modul`;
  }
  delete a.complete;
  // Lamper, indsatsen styrede
  const uc = d.unitControls?.[uid];
  if (uc) {
    if (uc.controls?.length) nd.controls = [...uc.controls];
    if (uc.controls2?.length) nd.controls2 = [...uc.controls2];
    delete d.unitControls![uid];
    if (!Object.keys(d.unitControls!).length) delete d.unitControls;
  }
  // Shelly-indgange, der brugte indsatsen
  const old = unitId(d.id, uid);
  for (const x of sheet.devices) for (const m of x.smart ?? []) for (const inp of m.inputs) if (inp.switchDeviceId === old) inp.switchDeviceId = id;
  delete d.wiring; // forbindes automatisk igen
  sheet.devices.push(nd);
  return id;
}
