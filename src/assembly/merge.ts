/**
 * "Saml til ét symbol" (v0.19): symboler i samme ramme lægges sammen til én samlet komponent. Det øverste/første
 * symbol bliver tilbage; de øvrige bliver indsatser med funktion (egne klemmer) i det. Kabler, Shelly-indgange,
 * smarthome-moduler og "styrer" flyttes med.
 */
import type { AssemblyPart, Device, InsertFn, Sheet } from '../model/types';
import { profileOf } from '../wiring/terminals';
import { comboMembers } from './check';
import { FN_LABEL, newUid, unitId } from './units';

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
