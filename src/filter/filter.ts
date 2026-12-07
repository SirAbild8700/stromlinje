/**
 * Filter på tegningen (v0.17): vis kun bestemte kabeltyper, symboltyper, grupper eller materialelinjer.
 * Resten nedtones eller skjules i 2D, i 3D (valgfrit) og ved udskrift (valgfrit).
 *
 * Regel: "hvad" (kabeltype, symboltype, materialelinje) er ELLER – et element passer, hvis det passer på én af dem.
 * Gruppe er OG – elementet skal også ligge i en af de valgte grupper. Tavlen passer altid på gruppefilteret.
 */
import { buildMaterials, type MaterialLine } from '../calc/materials';
import { tablesFrom, useTables } from '../calc/tables';
import { currentCatalog } from '../catalog/store';
import { cableSpecLabel } from '../model/catalog';
import type { Cable, Device, Project, Sheet } from '../model/types';
import { getSymbol } from '../symbols/library';
import type { DrawingFilter } from './types';
import { deviceGroupIds } from '../assembly/units';

export { EMPTY_FILTER, type DrawingFilter } from './types';

export const isFilterActive = (f: DrawingFilter | null | undefined): f is DrawingFilter =>
  !!f && (f.cableTypes.length > 0 || f.symbolIds.length > 0 || f.groupIds.length > 0 || f.materialKeys.length > 0);

export const cableTypeKey = (c: Cable) => `${cableSpecLabel(c.spec)}|${c.spec.conductor}`;
export const cableTypeLabel = (key: string) => {
  const [label, cond] = key.split('|');
  return cond === 'Al' ? `${label} (Al)` : label;
};

/** De elementer på arket, der passer på filteret. */
export interface FilterMatch {
  devices: Set<string>;
  cables: Set<string>;
  mode: 'dim' | 'hide';
}

// Materialelisten for hele projektet (kilder pr. linje), gemt pr. projekt og tabeller.
let cache: { project: Project; tables: unknown; catalog: unknown; lines: MaterialLine[] } | null = null;
export function projectMaterials(project: Project): MaterialLine[] {
  const tables = useTables.getState();
  const catalog = currentCatalog();
  if (cache && cache.project === project && cache.tables === tables && cache.catalog === catalog) return cache.lines;
  const lines = buildMaterials(project, null, tablesFrom(tables), catalog);
  cache = { project, tables, catalog, lines };
  return lines;
}

const cableGroup = (sheet: Sheet, c: Cable) =>
  c.groupId ?? sheet.devices.find((d) => d.id === c.fromDeviceId)?.groupId ?? sheet.devices.find((d) => d.id === c.toDeviceId)?.groupId;

export function filterMatch(project: Project, sheet: Sheet, f: DrawingFilter | null | undefined): FilterMatch | null {
  if (!isFilterActive(f)) return null;
  const matDev = new Set<string>();
  const matCab = new Set<string>();
  if (f.materialKeys.length) {
    const keys = new Set(f.materialKeys);
    for (const l of projectMaterials(project))
      if (keys.has(l.key))
        for (const r of l.refs ?? []) if (r.sheetId === sheet.id) (r.kind === 'device' ? matDev : matCab).add(r.id);
  }
  const kindActive = f.cableTypes.length > 0 || f.symbolIds.length > 0 || f.materialKeys.length > 0;
  const groups = new Set(f.groupIds);
  const groupOk = (g: string | undefined) => !groups.size || groups.has(g ?? '');
  // Et symbol passer også, hvis en af dets indsatser har gruppen (v0.26).
  const devGroupOk = (d: Device) => groupOk(d.groupId) || (groups.size > 0 && deviceGroupIds(d).some((g) => groups.has(g)));
  const devOk = (d: Device) =>
    (!kindActive || f.symbolIds.includes(d.symbolId) || matDev.has(d.id)) && (devGroupOk(d) || (groups.size > 0 && d.symbolId.startsWith('tavle')));
  const cabOk = (c: Cable) => (!kindActive || f.cableTypes.includes(cableTypeKey(c)) || matCab.has(c.id)) && groupOk(cableGroup(sheet, c));
  return {
    devices: new Set(sheet.devices.filter(devOk).map((d) => d.id)),
    cables: new Set(sheet.cables.filter(cabOk).map((c) => c.id)),
    mode: f.mode,
  };
}

export interface FilterOption {
  value: string;
  label: string;
  count: number;
  color?: string;
  category?: string;
}

/** Valgmuligheder med antal (i hele projektet eller på ét ark). */
export function filterOptions(project: Project, sheet?: Sheet) {
  const sheets = sheet ? [sheet] : project.sheets;
  const cables = new Map<string, number>();
  const symbols = new Map<string, number>();
  const groups = new Map<string, number>();
  for (const s of sheets) {
    for (const c of s.cables) {
      const k = cableTypeKey(c);
      cables.set(k, (cables.get(k) ?? 0) + 1);
      const g = cableGroup(s, c) ?? '';
      groups.set(g, (groups.get(g) ?? 0) + 1);
    }
    for (const d of s.devices) {
      symbols.set(d.symbolId, (symbols.get(d.symbolId) ?? 0) + 1);
      if (d.symbolId.startsWith('tavle')) continue;
      const g = d.groupId ?? '';
      groups.set(g, (groups.get(g) ?? 0) + 1);
    }
  }
  const cableTypes: FilterOption[] = [...cables].map(([value, count]) => ({ value, label: cableTypeLabel(value), count })).sort((a, b) => a.label.localeCompare(b.label, 'da', { numeric: true }));
  const symbolTypes: FilterOption[] = [...symbols]
    .map(([value, count]) => ({ value, label: getSymbol(value).name, count, category: getSymbol(value).category }))
    .sort((a, b) => (a.category ?? '').localeCompare(b.category ?? '', 'da') || a.label.localeCompare(b.label, 'da'));
  const groupOpts: FilterOption[] = [
    ...project.groups.map((g) => ({ value: g.id, label: `Gr. ${g.number}${g.name ? ` – ${g.name}` : ''}`, count: groups.get(g.id) ?? 0, color: g.color })),
    ...(groups.has('') ? [{ value: '', label: 'Uden gruppe', count: groups.get('') ?? 0 }] : []),
  ];
  const materials: FilterOption[] = projectMaterials(project)
    .filter((l) => (l.refs ?? []).some((r) => !sheet || r.sheetId === sheet.id))
    .map((l) => ({ value: l.key, label: l.name, count: (l.refs ?? []).filter((r) => !sheet || r.sheetId === sheet.id).length, category: l.category }));
  return { cableTypes, symbolTypes, groups: groupOpts, materials };
}

/** Kort tekst til banneret og udskriften, fx "PVIK 3G1,5 · Gr. 3". */
export function filterSummary(project: Project, f: DrawingFilter): string {
  const parts: string[] = [];
  parts.push(...f.cableTypes.map(cableTypeLabel));
  parts.push(...f.symbolIds.map((id) => getSymbol(id).name));
  if (f.materialKeys.length) {
    const names = new Map(projectMaterials(project).map((l) => [l.key, l.name]));
    parts.push(...f.materialKeys.map((k) => names.get(k) ?? k));
  }
  const what = parts.join(' eller ');
  const grp = f.groupIds.map((id) => (id ? `Gr. ${project.groups.find((g) => g.id === id)?.number ?? '?'}` : 'uden gruppe')).join(', ');
  return [what, grp && (what ? `i ${grp}` : grp)].filter(Boolean).join(' ');
}

/** Ark, hvor materialelinjen har elementer, flest først. */
export function sheetsForRefs(project: Project, refs: { sheetId: string }[]): string[] {
  const n = new Map<string, number>();
  for (const r of refs) n.set(r.sheetId, (n.get(r.sheetId) ?? 0) + 1);
  return project.sheets.filter((s) => n.has(s.id)).sort((a, b) => (n.get(b.id) ?? 0) - (n.get(a.id) ?? 0)).map((s) => s.id);
}
