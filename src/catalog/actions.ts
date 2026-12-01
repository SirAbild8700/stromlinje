/** Handlinger med kataloget fra brugerfladen (materialeliste, egenskaber, palette). */
import type { MaterialLine } from '../calc/materials';
import { getSymbol } from '../symbols/library';
import type { CatalogItem, CatalogProtection, Device, Project } from '../model/types';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { cableKey, groupProtectionKey, itemFromDevice, kindForKey, linkDevice, unlinkDevice } from './catalog';
import { useCatalog } from './store';

/** Tavledata ud fra en materialelinjes nøgle (fra en gruppe eller RCD i projektet). */
function protectionForKey(project: Project, key: string): CatalogProtection | undefined {
  for (const g of project.groups) {
    if (groupProtectionKey(g) === key) {
      const p = g.protection;
      if (p.type === 'ingen') continue;
      return {
        type: p.type,
        curve: p.curve,
        ratingA: p.ratingA,
        poles: p.poles,
        ...(p.type === 'RCBO' ? { ratingMa: g.rcd.ratingMa, rcdType: g.rcd.type } : {}),
      };
    }
    if (`rcd-egen:${g.rcd.ratingMa}:${g.rcd.type}` === key) return { type: 'RCD', ratingMa: g.rcd.ratingMa, rcdType: g.rcd.type };
  }
  for (const r of project.rcdUnits ?? [])
    if (`rcd:${r.ratingA}:${r.ratingMa}:${r.type}:${r.poles}` === key) return { type: 'RCD', ratingA: r.ratingA, ratingMa: r.ratingMa, rcdType: r.type, poles: r.poles };
  return undefined;
}

/**
 * Gem en materialelinje som vare i kataloget. Linjer fra symboler bliver til en vare på symbolet (og symbolerne kobles);
 * øvrige linjer kobles via nøglen, så de får varens navn, EL-nr. og pris i alle projekter.
 */
export function saveLineToCatalog(l: MaterialLine): string {
  const project = useProject.getState().project;
  const base: Omit<CatalogItem, 'id'> = {
    kind: kindForKey(l.key),
    name: l.name,
    unit: l.unit,
    ...(l.elNumber ? { elNumber: l.elNumber } : {}),
    ...(l.manualPrice !== undefined ? { price: l.manualPrice } : {}),
    ...(l.supplier ? { supplier: l.supplier } : {}),
    ...(l.links ? { links: l.links } : {}),
    ...(l.ean ? { ean: l.ean } : {}),
  };
  // Linjen kommer fra symboler af én slags uden dele: en vare på symbolet
  const devs = (l.refs ?? [])
    .filter((r) => r.kind === 'device')
    .map((r) => project.sheets.find((s) => s.id === r.sheetId)?.devices.find((d) => d.id === r.id))
    .filter((d): d is Device => !!d);
  const symbols = [...new Set(devs.map((d) => d.symbolId))];
  const fromSymbol = (l.key.startsWith('sym:') || l.key.startsWith('el:')) && symbols.length === 1 && devs.every((d) => !d.assembly?.parts.length && !d.smart?.length);
  let item: Omit<CatalogItem, 'id'>;
  if (fromSymbol) {
    item = { ...itemFromDevice(devs[0], l.name), ...base, kind: 'materiel', symbolId: symbols[0] };
  } else {
    item = { ...base, matchKeys: [l.key], matchLabel: l.name };
    if (item.kind === 'kabel') {
      const c = project.sheets.flatMap((s) => s.cables).find((x) => cableKey(x.spec) === l.key);
      if (c) item.cable = JSON.parse(JSON.stringify(c.spec));
    }
    if (item.kind === 'tavle') {
      const p = protectionForKey(project, l.key);
      if (p) item.protection = p;
    }
    if (item.kind === 'smart') item.smartProductId = l.key.slice('smart:'.length);
  }
  const cat = useCatalog.getState();
  const id = cat.add(item);
  if (fromSymbol && !cat.catalog.standard[symbols[0]]) cat.update((c) => void (c.standard[symbols[0]] = id));
  const it = useCatalog.getState().catalog.items.find((x) => x.id === id)!;
  // Projektets rettelser af linjen er nu i kataloget
  useProject.getState().mutate((d) => {
    const o = d.materials?.overrides[l.key];
    if (o) {
      for (const k of ['elNumber', 'name', 'price', 'supplier', 'links', 'ean'] as const) delete o[k];
      if (!Object.keys(o).length) delete d.materials!.overrides[l.key];
    }
    if (fromSymbol) {
      const ids = new Set(devs.map((x) => x.id));
      for (const s of d.sheets) for (const x of s.devices) if (ids.has(x.id) && !x.catalogId) linkDevice(x as Device, it);
    }
  });
  return id;
}

/** Gem et symbol som ny vare (data og dele) og kobl symbolet til den. */
export function saveDeviceToCatalog(d: Device, name: string, asStandard: boolean): string {
  const cat = useCatalog.getState();
  const id = cat.add(itemFromDevice(d, name));
  if (asStandard) cat.update((c) => void (c.standard[d.symbolId] = id));
  const it = useCatalog.getState().catalog.items.find((x) => x.id === id)!;
  const sheetId = useEditor.getState().activeSheetId;
  useProject.getState().mutate((p) => {
    const dev = p.sheets.find((s) => s.id === sheetId)?.devices.find((x) => x.id === d.id);
    if (dev) linkDevice(dev as Device, it);
  });
  return id;
}

/** Sæt en vare på de valgte symboler (eller fjern koblingen). */
export function setDevicesItem(ids: string[], itemId: string | null) {
  const it = itemId ? useCatalog.getState().catalog.items.find((x) => x.id === itemId) : undefined;
  const sheetId = useEditor.getState().activeSheetId;
  useProject.getState().mutate((p) => {
    const s = p.sheets.find((x) => x.id === sheetId);
    for (const d of s?.devices ?? []) {
      if (!ids.includes(d.id)) continue;
      if (it) linkDevice(d as Device, it);
      else unlinkDevice(d as Device);
    }
  });
}

/** Brug katalogets værdier igen (glem rettelser i hånden). */
export function resetDevicesToItem(ids: string[]) {
  const sheetId = useEditor.getState().activeSheetId;
  useProject.getState().mutate((p) => {
    const s = p.sheets.find((x) => x.id === sheetId);
    for (const d of s?.devices ?? []) if (ids.includes(d.id) && d.catalogId) delete d.catalogLocal;
  });
}

/** Åbn varen på katalogsiden. */
export function openCatalogItem(id: string) {
  useEditor.getState().set({ section: 'katalog', catalogItemId: id });
}

/** Vælg en vare under "Mine varer" og sæt den ind på tegningen. */
export function placeCatalogItem(it: CatalogItem) {
  if (!it.symbolId) return;
  const ed = useEditor.getState();
  ed.set({ activeSymbolId: it.symbolId, activeCatalogId: it.id, tool: 'device', statusMessage: `${it.name} (${getSymbol(it.symbolId).name}): klik for at placere · Esc afslutter` });
}

/** Slet en vare: symbolerne i det åbne projekt beholder deres data, men følger ikke længere varen. */
export function deleteCatalogItem(id: string) {
  useCatalog.getState().remove(id);
  const p = useProject.getState().project;
  if (!p.sheets.some((s) => s.devices.some((d) => d.catalogId === id)) && !p.catalogCopy?.some((x) => x.id === id)) return;
  useProject.getState().mutate((d) => {
    for (const s of d.sheets) for (const x of s.devices) if (x.catalogId === id) unlinkDevice(x as Device);
    if (d.catalogCopy) d.catalogCopy = d.catalogCopy.filter((x) => x.id !== id);
  });
}
