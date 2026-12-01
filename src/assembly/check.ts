/** Kontrol af komponenternes dele og fælles rammer. */
import { getSymbol } from '../symbols/library';
import { newId } from '../model/ids';
import type { AssemblyPart, Device, Sheet } from '../model/types';
import { deviceIntoWall } from '../model/heights';
import { fmtMod, hasAssembly, MOUNT_LABEL, NEEDS_COVER, standardKit } from './catalog';

export interface AssemblyIssue {
  level: 'fejl' | 'advarsel' | 'info';
  message: string;
}

export function comboMembers(sheet: Sheet, comboId: string): Device[] {
  return sheet.devices.filter((d) => d.assembly?.combo?.id === comboId).sort((a, b) => a.assembly!.combo!.index - b.assembly!.combo!.index);
}

const qty = (p: AssemblyPart) => p.qty ?? 1;

/** Moduler, som indsatser og blindafdækninger fylder. */
export function usedModules(devs: Device[]): number {
  return devs.reduce((s, d) => s + (d.assembly?.parts ?? []).filter((p) => p.role === 'indsats' || p.role === 'blind').reduce((t, p) => t + (p.modules ?? 1.5) * qty(p), 0), 0);
}

export function assemblyIssues(d: Device, sheet: Sheet): AssemblyIssue[] {
  if (!hasAssembly(d.symbolId)) return [];
  const a = d.assembly;
  if (!a) return [{ level: 'info', message: 'Ingen dele angivet (indsats, ramme, underlag).' }];
  const out: AssemblyIssue[] = [];
  const parts = a.parts;
  // Komplet vare (fx påvægs-stikkontakt med ramme og dåse): kun en vare skal være angivet
  if (a.complete && !a.combo) return parts.length ? [] : [{ level: 'advarsel', message: 'Ingen vare angivet.' }];
  const inserts = parts.filter((p) => p.role === 'indsats');
  if (!inserts.length) out.push({ level: 'advarsel', message: 'Mangler indsats.' });
  const needCover = inserts.filter((p) => p.face && NEEDS_COVER.has(p.face)).reduce((s, p) => s + qty(p), 0);
  const covers = parts.filter((p) => p.role === 'tangent').reduce((s, p) => s + qty(p), 0);
  if (covers < needCover) out.push({ level: 'advarsel', message: `Mangler ${needCover - covers > 1 ? `${needCover - covers} tangenter/knapper` : 'tangent/knap'}.` });
  const combo = a.combo;
  if (combo && !combo.leader) {
    const lead = comboMembers(sheet, combo.id).find((x) => x.assembly?.combo?.leader);
    if (!lead) out.push({ level: 'advarsel', message: 'Hører til en fælles ramme, som ikke findes længere.' });
    return out;
  }
  const members = combo ? comboMembers(sheet, combo.id) : [d];
  const frame = parts.find((p) => p.role === 'ramme');
  const box = parts.find((p) => p.role === 'underlag');
  if (!frame) out.push({ level: 'fejl', message: 'Mangler ramme – indsatsen står uden afdækning.' });
  if (!box) out.push({ level: 'advarsel', message: 'Mangler underlag/dåse.' });
  if (frame?.modules) {
    const need = usedModules(members);
    if (need > frame.modules + 0.01) out.push({ level: 'fejl', message: `Rammen er for lille: ${fmtMod(frame.modules)} modul, men indsatserne fylder ${fmtMod(need)} modul.` });
    else if (need < frame.modules - 0.01) out.push({ level: 'advarsel', message: `Ledig plads i rammen (${fmtMod(frame.modules - need)} modul) – mangler blindafdækning.` });
  }
  if (members.some((m) => m.assembly && m.assembly.series !== a.series)) out.push({ level: 'advarsel', message: 'Blandede serier i samme ramme.' });
  return out;
}

/** Alle komponenter med problemer på et ark (til mærket i 2D). */
export function sheetAssemblyIssues(sheet: Sheet): Map<string, AssemblyIssue[]> {
  const m = new Map<string, AssemblyIssue[]>();
  for (const d of sheet.devices) {
    const iss = assemblyIssues(d, sheet).filter((x) => x.level !== 'info');
    if (iss.length) m.set(d.id, iss);
  }
  return m;
}

// --- Fælles rammer ----------------------------------------------------------------------

/** Montagehøjde (angivet eller symbolets standard) – afgør rækkefølgen i en lodret ramme. */
const heightOf = (d: Device) => d.props.mountingHeightMm ?? getSymbol(d.symbolId).defaults?.mountingHeightMm ?? 0;

/** Vandret retning langs væggen (til højre, set forfra). */
export function alongWall(d: Device): { x: number; y: number } {
  const into = deviceIntoWall(d);
  return { x: -into.y, y: into.x };
}

/** Saml komponenterne i én ramme og ét underlag (på den første). */
export function combine(sheet: Sheet, ids: string[]): boolean {
  const devs = sheet.devices.filter((d) => ids.includes(d.id) && hasAssembly(d.symbolId));
  if (devs.length < 2) return false;
  for (const d of devs) if (!d.assembly) d.assembly = standardKit(d.symbolId);
  const hs = devs.map(heightOf);
  const orientation: 'vandret' | 'lodret' = Math.max(...hs) - Math.min(...hs) >= 40 ? 'lodret' : 'vandret';
  const dir = alongWall(devs[0]);
  devs.sort((a, b) => (orientation === 'lodret' ? heightOf(b) - heightOf(a) : a.x * dir.x + a.y * dir.y - (b.x * dir.x + b.y * dir.y)));
  const lead = devs[0];
  const oldBox = devs.map((d) => d.assembly!.parts.find((p) => p.role === 'underlag')).find(Boolean);
  const mount = oldBox?.mount ?? 'indmuring';
  for (const d of devs) d.assembly!.parts = d.assembly!.parts.filter((p) => p.role !== 'ramme' && p.role !== 'underlag' && p.role !== 'blind');
  // Under hinanden (forskellig højde): én plads med alle modulerne – fx korrespondance + afbryder i en 2-modul ramme.
  // Ved siden af hinanden: én plads (dåse) pr. komponent, lige høje.
  for (const d of devs) for (const p of d.assembly!.parts) delete p.column;
  if (orientation === 'lodret') {
    const cap = usedModules(devs);
    lead.assembly!.parts.push(
      { role: 'ramme', name: `Ramme ${fmtMod(cap)} modul`, modules: cap, positions: 1 },
      { role: 'underlag', name: MOUNT_LABEL[mount], mount, positions: 1 },
    );
  } else {
    const n = devs.length;
    const per = Math.max(...devs.map((d) => usedModules([d])));
    // Pladser med ledig plads lukkes med blindafdækning (fx 1-modul afbryder ved siden af en 1½-modul stikkontakt).
    for (const d of devs) {
      const free = per - usedModules([d]);
      if (free > 0.01) d.assembly!.parts.push({ role: 'blind', name: `Blindafdækning ${fmtMod(free)} modul`, modules: free });
    }
    lead.assembly!.parts.push(
      { role: 'ramme', name: `Ramme ${n} × ${fmtMod(per)} modul`, modules: per * n, positions: n },
      { role: 'underlag', name: `${MOUNT_LABEL[mount]} ${n}-fag`, mount, positions: n },
    );
  }
  const id = newId('kombi');
  devs.forEach((d, i) => (d.assembly!.combo = { id, index: i, leader: i === 0, orientation, count: devs.length }));
  return true;
}

/** Del en fælles ramme op: hver komponent får sin egen ramme og sit eget underlag. */
export function splitCombo(sheet: Sheet, comboId: string) {
  const devs = comboMembers(sheet, comboId);
  const mount = devs.find((d) => d.assembly?.combo?.leader)?.assembly?.parts.find((p) => p.role === 'underlag')?.mount;
  for (const d of devs) {
    const a = d.assembly!;
    delete a.combo;
    a.parts = a.parts.filter((p) => p.role !== 'ramme' && p.role !== 'underlag' && p.role !== 'blind');
    for (const p of a.parts) delete p.column;
    const std = standardKit(d.symbolId);
    for (const p of std?.parts ?? []) if (p.role === 'ramme' || p.role === 'underlag' || p.role === 'blind') a.parts.push(p.role === 'underlag' && mount ? { ...p, mount, name: `${MOUNT_LABEL[mount]}${(p.positions ?? 1) > 1 ? ` ${p.positions}-fag` : ''}` } : { ...p });
  }
}

/** Ryd op efter sletning/indsættelse: fælles rammer med én komponent deles op, mangler der en leder, samles de igen. */
export function repairCombos(sheet: Sheet) {
  const ids = new Set(sheet.devices.map((d) => d.assembly?.combo?.id).filter((x): x is string => !!x));
  for (const id of ids) {
    const m = comboMembers(sheet, id);
    const lead = m.find((d) => d.assembly?.combo?.leader);
    if (m.length <= 1) splitCombo(sheet, id);
    // Mangler lederen, eller er der fjernet komponenter, laves rammen om til det, der er tilbage.
    else if (!lead || (lead.assembly!.combo!.count ?? m.length) !== m.length) combine(sheet, m.map((d) => d.id));
  }
}
