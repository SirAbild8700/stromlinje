/** Handlinger med kataloget fra brugerfladen (materialeliste, egenskaber, palette). */
import type { MaterialLine } from '../calc/materials';
import { getSymbol } from '../symbols/library';
import { DEFAULT_KITS } from '../assembly/catalog';
import { newId } from '../model/ids';
import type { CatalogItem, Device, DeviceAssembly, Project } from '../model/types';
import { draftSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { itemFromDevice, linkDevice, resolveItem, unlinkDevice, type Catalog } from './catalog';
import { useCatalog } from './store';
import { findReady, readyById, readyItem } from './ready';
import { LINE_DATA_FIELDS, overrideData, seriesName, writeLineData, type LineData } from './unify';

const now = () => new Date().toISOString();

/**
 * Gem varedata fra en materialelinje (navn, EL-nr., EAN, links, pris uden EL-nr.). Normalt i kataloget – så gælder de
 * alle projekter; er linjen sat til "kun dette projekt", i projektet. Giver varens id (null, når det gemmes i projektet).
 */
export function saveLineData(l: MaterialLine, patch: LineData): string | null {
  if (l.local) {
    useProject.getState().mutate((d) => {
      d.materials ??= { overrides: {}, extra: [] };
      const o = (d.materials.overrides[l.key] ??= {});
      for (const k of LINE_DATA_FIELDS) {
        const v = patch[k];
        if (v === undefined) continue;
        if (v === null || v === '' || (k === 'links' && !Object.keys(v as object).length)) delete o[k];
        else (o as Record<string, unknown>)[k] = v;
      }
      o.local = true;
    });
    return null;
  }
  const project = useProject.getState().project;
  let res: ReturnType<typeof writeLineData> | null = null;
  useCatalog.getState().update((c) => void (res = writeLineData(project, c as Catalog, l, patch, now(), () => newId('vare'))));
  const r = res as ReturnType<typeof writeLineData> | null;
  if (!r) return null;
  useProject.getState().mutate((d) => r.fixProject(d as Project));
  return r.itemId;
}

/**
 * Gem en materialelinje som vare i kataloget. Linjer fra symboler bliver til en vare på symbolet (og symbolerne kobles);
 * øvrige linjer kobles via nøglen, så de får varens navn, EL-nr. og pris i alle projekter.
 */
export function saveLineToCatalog(l: MaterialLine): string {
  return saveLineData({ ...l, local: false }, {})!;
}

/**
 * "Kun dette projekt" til/fra. Til: linjens nuværende værdier kopieres ind i projektet, så de kan rettes uden at
 * røre kataloget. Fra: projektets rettelser flyttes til kataloget.
 */
export function setLineLocal(l: MaterialLine, local: boolean) {
  const o = useProject.getState().project.materials?.overrides[l.key];
  if (local) {
    useProject.getState().mutate((d) => {
      d.materials ??= { overrides: {}, extra: [] };
      const x = (d.materials.overrides[l.key] ??= {});
      x.local = true;
      x.name ??= l.name;
      if (l.elNumber) x.elNumber ??= l.elNumber;
      if (l.manualPrice !== undefined) x.price ??= l.manualPrice;
      if (l.links && Object.keys(l.links).length) x.links ??= JSON.parse(JSON.stringify(l.links));
      if (l.ean) x.ean ??= l.ean;
    });
    return;
  }
  const data = overrideData(o);
  saveLineData({ ...l, local: false }, data);
  useProject.getState().mutate((d) => {
    const x = d.materials?.overrides[l.key];
    if (!x) return;
    delete x.local;
    if (!Object.keys(x).length) delete d.materials!.overrides[l.key];
  });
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

/** Læg en af programmets færdige varer i Mine varer (v0.35). Findes den allerede, gives den eksisterende. */
export function addReadyItem(readyId: string): CatalogItem | undefined {
  const r = readyById(readyId);
  if (!r) return undefined;
  const cat = useCatalog.getState();
  const have = findReady(cat.catalog.items, r);
  if (have) return have;
  const id = cat.add(readyItem(r));
  return useCatalog.getState().catalog.items.find((x) => x.id === id);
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

// --- Standardsæt (v0.23: standardvaren i kataloget) -------------------------------------------

/**
 * "Gem som standardsæt": symbolets dele gemmes som vare i kataloget og bliver standard for symbolet. Er symbolet
 * allerede koblet til en vare, der er et sæt, rettes den vare; ellers oprettes en ny. Symbolet kobles til varen.
 */
export function saveDeviceAsStandard(d: Device): string {
  const cat = useCatalog.getState();
  const sym = getSymbol(d.symbolId);
  const linked = d.catalogId ? cat.catalog.items.find((x) => x.id === d.catalogId && x.parts?.length && x.symbolId === d.symbolId) : undefined;
  const data = itemFromDevice(d, linked?.name ?? `${sym.name} – ${seriesName(d.assembly?.series)}`);
  let id: string;
  if (linked) {
    id = linked.id;
    cat.update((c) => {
      const it = c.items.find((x) => x.id === id)!;
      it.series = data.series;
      it.parts = data.parts;
      it.updatedAt = now();
      c.standard[d.symbolId] = id;
    });
  } else {
    id = cat.add({ ...data, favorite: false });
    useCatalog.getState().update((c) => void (c.standard[d.symbolId] = id));
  }
  const it = useCatalog.getState().catalog.items.find((x) => x.id === id)!;
  const sheetId = useEditor.getState().activeSheetId;
  useProject.getState().mutate((p) => {
    const dev = p.sheets.find((s) => s.id === sheetId)?.devices.find((x) => x.id === d.id);
    if (dev) linkDevice(dev as Device, it);
  });
  return id;
}

/** Symbolet har ikke længere en standardvare – programmets standardsæt bruges igen (varen bliver i kataloget). */
export function useProgramKit(symbolId: string) {
  useCatalog.getState().update((c) => void delete c.standard[symbolId]);
}

/** Symbolets standard: standardvaren i kataloget, ellers programmets standardsæt. */
export function standardFor(symbolId: string): { item?: CatalogItem; kit?: DeviceAssembly } {
  const c = useCatalog.getState().catalog;
  const item = resolveItem(c, useProject.getState().project, c.standard[symbolId]);
  if (item && (!item.symbolId || item.symbolId === symbolId)) return { item };
  const k = DEFAULT_KITS[symbolId];
  return k ? { kit: JSON.parse(JSON.stringify(k)) } : {};
}

/** Giv symbolerne (på det aktive ark) deres standard: standardvaren (koblet) eller programmets sæt. */
export function applyStandard(ids: string[]) {
  useProject.getState().mutate((p) => {
    const s = draftSheet(p, useEditor.getState().activeSheetId);
    for (const d of s?.devices ?? []) {
      if (!ids.includes(d.id)) continue;
      const st = standardFor(d.symbolId);
      if (st.item) linkDevice(d as Device, st.item);
      else if (st.kit) {
        unlinkDevice(d as Device);
        d.assembly = { ...st.kit, ...(d.assembly?.combo ? { combo: d.assembly.combo } : {}) };
      }
    }
  });
}
