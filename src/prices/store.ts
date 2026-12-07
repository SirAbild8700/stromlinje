/** Prisbogen i hukommelsen; gemmes på computeren kort efter hver ændring. */
import { create } from 'zustand';
import { produce, type Draft } from 'immer';
import { readData, writeData } from '../userdata/io';
import { emptyPriceBook, normEl, parsePriceBook, today, type PriceBook, type SupplierId } from './pricebook';

interface PriceStore {
  book: PriceBook;
  loaded: boolean;
  /** Gemmes lige nu / sidst gemt. */
  saving: boolean;
  load: () => Promise<void>;
  /** Erstat prisbogen (indlæsning, gendannelse, ny datamappe) og gem. */
  replace: (book: PriceBook) => void;
  update: (fn: (b: Draft<PriceBook>) => void) => void;
  setQuote: (el: string, supplier: SupplierId, price: number | null, name?: string) => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave(get: () => PriceStore, set: (p: Partial<PriceStore>) => void) {
  if (saveTimer) clearTimeout(saveTimer);
  set({ saving: true });
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    await writeData('prisbog', JSON.stringify(get().book));
    set({ saving: false });
  }, 400);
}

let loading: Promise<void> | null = null;

export const usePrices = create<PriceStore>((set, get) => ({
  book: emptyPriceBook(),
  loaded: false,
  saving: false,
  load: () => {
    if (get().loaded) return Promise.resolve();
    loading ??= readData('prisbog').then((text) => {
      if (!get().loaded) set({ book: parsePriceBook(text), loaded: true });
    });
    return loading;
  },
  replace: (book) => {
    set({ book, loaded: true });
    scheduleSave(get, set);
  },
  update: (fn) => {
    set({ book: produce(get().book, fn) });
    scheduleSave(get, set);
  },
  setQuote: (elRaw, supplier, price, name) => {
    const el = normEl(elRaw);
    if (!el) return;
    get().update((b) => {
      let it = b.items[el];
      if (!it) {
        if (price === null) return;
        it = b.items[el] = { el, name: name?.trim() || el, quotes: {} };
      } else if (name && (!it.name || it.name === it.el)) it.name = name.trim();
      if (price === null) delete it.quotes[supplier];
      else it.quotes[supplier] = { price, date: today(), source: 'manuel' };
    });
  },
}));

/** Gem med det samme (fx før programmet lukker). */
export async function flushPrices() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
    await writeData('prisbog', JSON.stringify(usePrices.getState().book));
    usePrices.setState({ saving: false });
  }
}
