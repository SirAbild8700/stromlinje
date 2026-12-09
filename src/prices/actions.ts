/** Handlinger med forhandlerne (v0.31): opret, ret, flyt, skjul/vis og slet – på tværs af prisbog, katalog og projekt. */
import { useCatalog } from '../catalog/store';
import { useProject } from '../store/projectStore';
import { DEFAULT_SUPPLIERS, newSupplier, removeSupplier, today, type PriceBook, type Supplier, type SupplierId } from './pricebook';
import { usePrices } from './store';

const now = () => new Date().toISOString();

/** Opret en forhandler; giver dens id. */
export function addSupplier(name: string, patch: Partial<Supplier> = {}): SupplierId {
  const s = { ...newSupplier(usePrices.getState().book.suppliers, name, now()), ...patch };
  usePrices.getState().update((b) => void b.suppliers.push(s));
  return s.id;
}

/** Ret en forhandler (tomme felter fjernes; navn og kort navn må ikke være tomme). */
export function updateSupplier(id: SupplierId, patch: Partial<Supplier>) {
  usePrices.getState().update((b) => {
    const s = b.suppliers.find((x) => x.id === id);
    if (!s) return;
    for (const [k, v] of Object.entries(patch)) {
      if ((k === 'name' || k === 'short') && !String(v ?? '').trim()) continue;
      if (v === undefined || v === '' || v === false) delete (s as unknown as Record<string, unknown>)[k];
      else (s as unknown as Record<string, unknown>)[k] = v;
    }
    s.changed = now();
  });
}

export const setSupplierHidden = (id: SupplierId, hidden: boolean) => updateSupplier(id, { hidden });

/** Flyt en forhandler op/ned i rækkefølgen (kolonner, knapper og lister følger den). */
export function moveSupplier(id: SupplierId, dir: -1 | 1) {
  usePrices.getState().update((b) => {
    const i = b.suppliers.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= b.suppliers.length) return;
    [b.suppliers[i], b.suppliers[j]] = [b.suppliers[j], b.suppliers[i]];
    const t = now();
    b.suppliers[i].changed = t;
    b.suppliers[j].changed = t;
  });
}

/** Hvad der forsvinder, hvis forhandleren slettes (til bekræftelsen). */
export function supplierUsage(book: PriceBook, id: SupplierId): { prices: number; links: number; items: number; lines: number } {
  let prices = 0;
  let links = 0;
  for (const it of Object.values(book.items)) {
    if (it.quotes[id]) prices++;
    if (it.links?.[id]) links++;
  }
  const cat = useCatalog.getState().catalog;
  let items = 0;
  for (const it of cat.items) {
    if (it.quotes?.[id]) prices++;
    if (it.links?.[id]) links++;
    if (it.supplier === id) items++;
  }
  const m = useProject.getState().project.materials;
  const lines = Object.values(m?.overrides ?? {}).filter((o) => o.supplier === id).length + (m?.extra ?? []).filter((e) => e.supplier === id).length;
  return { prices, links, items, lines };
}

/** Slet en egen forhandler: dens priser, links og importopsætning, valget på varer og (det åbne projekts) linjer. */
export function deleteSupplier(id: SupplierId): boolean {
  if (DEFAULT_SUPPLIERS.some((s) => s.id === id)) return false;
  usePrices.getState().update((b) => void removeSupplier(b as PriceBook, id));
  const cat = useCatalog.getState().catalog;
  if (cat.items.some((it) => it.quotes?.[id] || it.links?.[id] || it.supplier === id)) {
    useCatalog.getState().update((c) => {
      for (const it of c.items) {
        let hit = false;
        if (it.quotes?.[id]) {
          delete it.quotes[id];
          if (!Object.keys(it.quotes).length) delete it.quotes;
          hit = true;
        }
        if (it.links?.[id]) {
          delete it.links[id];
          if (!Object.keys(it.links).length) delete it.links;
          hit = true;
        }
        if (it.supplier === id) {
          delete it.supplier;
          hit = true;
        }
        if (hit) it.updatedAt = now();
      }
    });
  }
  const m = useProject.getState().project.materials;
  if (Object.values(m?.overrides ?? {}).some((o) => o.supplier === id || o.links?.[id]) || (m?.extra ?? []).some((e) => e.supplier === id || e.links?.[id])) {
    useProject.getState().mutate((d) => {
      for (const o of [...Object.values(d.materials?.overrides ?? {}), ...(d.materials?.extra ?? [])]) {
        if (o.supplier === id) delete o.supplier;
        if (o.links?.[id]) delete o.links[id];
      }
    });
  }
  return true;
}

/** Pris hos én forhandler på en vare uden EL-nr. (null fjerner prisen). */
export function setItemQuote(itemId: string, supplier: SupplierId, price: number | null) {
  useCatalog.getState().update((c) => {
    const it = c.items.find((x) => x.id === itemId);
    if (!it) return;
    if (price === null) {
      if (it.quotes) delete it.quotes[supplier];
      if (it.quotes && !Object.keys(it.quotes).length) delete it.quotes;
    } else (it.quotes ??= {})[supplier] = { price, date: today(), source: 'manuel' };
    it.updatedAt = now();
  });
}
