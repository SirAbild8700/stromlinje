/** Varekataloget i hukommelsen; gemmes på computeren kort efter hver ændring (som prisbogen). */
import { create } from 'zustand';
import { produce, type Draft } from 'immer';
import { newId } from '../model/ids';
import type { CatalogItem } from '../model/types';
import { readData, writeData } from '../userdata/io';
import { setOwnKits } from '../assembly/catalog';
import { emptyCatalog, parseCatalog, type Catalog } from './catalog';
import { kitsFromCatalog } from './unify';

interface CatalogStore {
  catalog: Catalog;
  loaded: boolean;
  saving: boolean;
  load: () => Promise<void>;
  /** Erstat kataloget (indlæsning, gendannelse, ny datamappe) og gem. */
  replace: (catalog: Catalog) => void;
  update: (fn: (c: Draft<Catalog>) => void) => void;
  /** Tilføj en vare; giver dens id. */
  add: (item: Omit<CatalogItem, 'id'>) => string;
  /** Ret en vare (felter med undefined fjernes). */
  patch: (id: string, patch: Partial<CatalogItem>) => void;
  remove: (id: string) => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let loading: Promise<void> | null = null;

function scheduleSave(get: () => CatalogStore, set: (p: Partial<CatalogStore>) => void) {
  if (saveTimer) clearTimeout(saveTimer);
  set({ saving: true });
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    await writeData('katalog', JSON.stringify(get().catalog));
    set({ saving: false });
  }, 400);
}

export const useCatalog = create<CatalogStore>((set, get) => ({
  catalog: emptyCatalog(),
  loaded: false,
  saving: false,
  load: () => {
    if (get().loaded) return Promise.resolve();
    loading ??= readData('katalog').then((text) => {
      if (!get().loaded) set({ catalog: parseCatalog(text), loaded: true });
    });
    return loading;
  },
  replace: (catalog) => {
    set({ catalog, loaded: true });
    scheduleSave(get, set);
  },
  update: (fn) => {
    set({ catalog: produce(get().catalog, fn) });
    scheduleSave(get, set);
  },
  add: (item) => {
    const id = newId('vare');
    get().update((c) => void c.items.push({ ...(item as CatalogItem), id, updatedAt: new Date().toISOString() }));
    return id;
  },
  patch: (id, patch) =>
    get().update((c) => {
      const it = c.items.find((x) => x.id === id);
      if (!it) return;
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || v === '') delete (it as Record<string, unknown>)[k];
        else (it as Record<string, unknown>)[k] = v;
      }
      it.updatedAt = new Date().toISOString();
    }),
  remove: (id) =>
    get().update((c) => {
      c.items = c.items.filter((x) => x.id !== id);
      for (const [sym, v] of Object.entries(c.standard)) if (v === id) delete c.standard[sym];
    }),
}));

export const currentCatalog = () => useCatalog.getState().catalog;

// Dine standardsæt = standardvarerne i kataloget, der er sæt af dele (bruges, når et symbol sættes ind)
useCatalog.subscribe((s, p) => {
  if (s.catalog !== p.catalog) setOwnKits(kitsFromCatalog(s.catalog));
});

/** Gem med det samme (fx før programmet lukker). */
export async function flushCatalog() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
    await writeData('katalog', JSON.stringify(useCatalog.getState().catalog));
    useCatalog.setState({ saving: false });
  }
}
