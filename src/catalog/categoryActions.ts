/** Handlinger med kategorier og flere varer på én gang (v0.31). */
import type { CatalogItem, Device } from '../model/types';
import { useProject } from '../store/projectStore';
import { itemFromDevice, linkDevice } from './catalog';
import { autoCategory, removeCategory, type CatalogCategory } from './categories';
import { useCatalog } from './store';

const now = () => new Date().toISOString();

/** Gem en kategori (ny eller rettet). */
export function saveCategory(cat: CatalogCategory) {
  useCatalog.getState().update((c) => {
    const x = { ...JSON.parse(JSON.stringify(cat)), changed: now() } as CatalogCategory;
    const i = c.categories.findIndex((k) => k.id === cat.id);
    if (i >= 0) c.categories[i] = x;
    else {
      // En ny underkategori lægges efter de andre i hovedkategorien
      const last = x.parentId ? c.categories.map((k, j) => (k.id === x.parentId || k.parentId === x.parentId ? j : -1)).reduce((a, b) => Math.max(a, b), -1) : -1;
      if (last >= 0) c.categories.splice(last + 1, 0, x);
      else c.categories.push(x);
    }
    // En hovedkategori, der bliver underkategori, kan ikke have underkategorier (to niveauer)
    if (x.parentId) for (const k of c.categories) if (k.parentId === x.id) delete k.parentId;
  });
}

/** Slet en kategori og dens underkategorier; varerne flyttes op (eller får automatisk kategori). */
export function deleteCategory(id: string): number {
  let moved = 0;
  useCatalog.getState().update((c) => {
    const before = new Map(c.items.map((it) => [it.id, it.categoryId]));
    const r = removeCategory(c.categories as CatalogCategory[], c.items as CatalogItem[], id);
    c.categories = r.cats;
    moved = r.moved;
    const t = now();
    for (const it of c.items) if (before.get(it.id) !== it.categoryId) it.updatedAt = t;
  });
  return moved;
}

/** Flyt en kategori op/ned blandt sine søskende. */
export function moveCategory(id: string, dir: -1 | 1) {
  useCatalog.getState().update((c) => {
    const i = c.categories.findIndex((k) => k.id === id);
    if (i < 0) return;
    const parent = c.categories[i].parentId;
    let j = i + dir;
    while (j >= 0 && j < c.categories.length && c.categories[j].parentId !== parent) j += dir;
    if (j < 0 || j >= c.categories.length) return;
    [c.categories[i], c.categories[j]] = [c.categories[j], c.categories[i]];
    c.categories[i].changed = c.categories[j].changed = now();
  });
}

/** Ret flere varer på én gang. */
export function patchItems(ids: string[], fn: (it: CatalogItem) => void) {
  const set = new Set(ids);
  useCatalog.getState().update((c) => {
    const t = now();
    for (const it of c.items) {
      if (!set.has(it.id)) continue;
      fn(it as CatalogItem);
      it.updatedAt = t;
    }
  });
}

/** Læg varerne i en kategori (null = automatisk ud fra symbol/type). */
export function setItemsCategory(ids: string[], categoryId: string | null) {
  patchItems(ids, (it) => {
    if (categoryId) it.categoryId = categoryId;
    else delete it.categoryId;
  });
}

/** Symboler i projektet uden vare, samlet pr. symbol og data (til "Ny vare fra symbol"). */
export interface DeviceGroup {
  key: string;
  symbolId: string;
  name: string;
  elNumber?: string;
  count: number;
  /** Ark-id og symbol-id for hvert symbol i gruppen. */
  refs: { sheetId: string; id: string }[];
  sample: Device;
}

export function uncataloguedDevices(project: { sheets: { id: string; devices: Device[] }[] }, symbolName: (id: string) => string): DeviceGroup[] {
  const m = new Map<string, DeviceGroup>();
  for (const s of project.sheets)
    for (const d of s.devices) {
      if (d.catalogId) continue;
      const name = d.props.productName?.trim() || symbolName(d.symbolId);
      const el = d.props.elNumber?.trim() || undefined;
      const key = `${d.symbolId}|${name}|${el ?? ''}`;
      const g = m.get(key) ?? { key, symbolId: d.symbolId, name, elNumber: el, count: 0, refs: [], sample: d };
      g.count++;
      g.refs.push({ sheetId: s.id, id: d.id });
      m.set(key, g);
    }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'da'));
}

/** Ny vare ud fra symboler i projektet; symbolerne kobles til varen. Giver varens id. */
export function itemFromDevices(g: DeviceGroup, categoryId?: string): string {
  const base = itemFromDevice(g.sample, g.name);
  const cats = useCatalog.getState().catalog.categories;
  const cat = categoryId ?? autoCategory(base, cats)?.id;
  const id = useCatalog.getState().add({ ...base, ...(cat ? { categoryId: cat } : {}) });
  const it = useCatalog.getState().catalog.items.find((x) => x.id === id)!;
  const ids = new Set(g.refs.map((r) => `${r.sheetId}|${r.id}`));
  useProject.getState().mutate((p) => {
    for (const s of p.sheets) for (const d of s.devices) if (ids.has(`${s.id}|${d.id}`) && !d.catalogId) linkDevice(d as Device, it);
  });
  return id;
}
