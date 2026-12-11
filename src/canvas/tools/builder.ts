/**
 * Værktøjet "Stik/afbryder (byg sammen)" (v0.33): klik på væggen → dialogen, hvor komponenten bygges fag for fag og
 * montagen vælges. Den sidste kombination huskes (Enter sætter den ind igen; Shift+klik springer dialogen over).
 */
import { create } from 'zustand';
import { buildComponent, configSummary, DEFAULT_BUILDER, parseConfig, sameConfig, type BuilderConfig, type BuilderContext } from '../../assembly/builder';
import { useKits } from '../../assembly/catalog';
import { allItems, itemForKey } from '../../catalog/catalog';
import { currentCatalog, useCatalog } from '../../catalog/store';
import { newId } from '../../model/ids';
import type { Point } from '../../model/types';
import { useProject } from '../../store/projectStore';
import { getSymbol } from '../../symbols/library';
import type { PointerInfo, ToolController } from '../controller';
import { devicePlacement } from './devices';

const KEY = 'stromlinje.bygger.v1';
const MAX_RECENT = 6;

function loadPrefs(): { last: BuilderConfig; recent: BuilderConfig[] } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    const recent = Array.isArray(v?.recent) ? (v.recent as unknown[]).map(parseConfig).filter((x): x is BuilderConfig => !!x).slice(0, MAX_RECENT) : [];
    return { last: parseConfig(v?.last) ?? DEFAULT_BUILDER, recent };
  } catch {
    return { last: DEFAULT_BUILDER, recent: [] };
  }
}

interface BuilderState {
  /** Åben dialog: hvor komponenten skal sidde (klikket på tegningen) og drejningen. */
  req: { at: Point; rotation: number } | null;
  /** Sidst indsatte kombination (dialogen starter med den). */
  last: BuilderConfig;
  /** Seneste forskellige kombinationer (nyeste først). */
  recent: BuilderConfig[];
  open: (at: Point, rotation: number) => void;
  close: () => void;
  remember: (cfg: BuilderConfig) => void;
}

export const useBuilder = create<BuilderState>((set, get) => ({
  req: null,
  ...loadPrefs(),
  open: (at, rotation) => set({ req: { at, rotation } }),
  close: () => set({ req: null }),
  remember: (cfg) => {
    const recent = [cfg, ...get().recent.filter((x) => !sameConfig(x, cfg))].slice(0, MAX_RECENT);
    set({ last: cfg, recent });
    try {
      localStorage.setItem(KEY, JSON.stringify({ last: cfg, recent }));
    } catch {
      /* browserlageret er ikke til rådighed – huskes kun, mens programmet kører */
    }
  },
}));

export const isBuilderOpen = () => useBuilder.getState().req !== null;

/** Mine varer og standardsættene til opslag af delene. */
export function builderContext(): BuilderContext {
  return { items: allItems(currentCatalog(), useProject.getState().project), kits: useKits.getState().kits };
}

export function builderPreview(tc: ToolController, cursor: Point) {
  if (!tc.sheet) return;
  const last = useBuilder.getState().last;
  const r = buildComponent(last, builderContext(), () => 'preview');
  if (r.error) return tc.setStatus(r.error);
  const d = devicePlacement(tc, cursor, { symbolId: r.symbolId, assembly: r.assembly });
  tc.api.setPreview({ shapes: [{ t: 'device', device: d }] });
  tc.setStatus(`Stik/afbryder: klik, hvor den skal sidde, og byg den · Shift+klik sætter det samme ind igen (${configSummary(last)}) · R drejer · Esc afslutter`);
}

export function builderClick(tc: ToolController, e: PointerInfo) {
  if (!tc.sheet) return;
  if (e.shift) insertBuilt(tc, e.world, tc.previewRotation, useBuilder.getState().last);
  else {
    tc.api.setPreview(null);
    useBuilder.getState().open(e.world, tc.previewRotation);
  }
}

/** Sæt den byggede komponent ind ved punktet. Giver symbolets id (null ved fejl). */
export function insertBuilt(tc: ToolController, at: Point, rotation: number, cfg: BuilderConfig): string | null {
  if (!tc.sheet) return null;
  const r = buildComponent(cfg, builderContext());
  if (r.error) {
    tc.setStatus(r.error);
    return null;
  }
  const keep = tc.previewRotation;
  tc.previewRotation = rotation;
  const d = { ...devicePlacement(tc, at, { symbolId: r.symbolId, assembly: r.assembly }), id: newId('dev') };
  tc.previewRotation = keep;
  for (const k of Object.keys(d.props) as (keyof typeof d.props)[]) if (d.props[k] === undefined) delete d.props[k];
  tc.mutateSheet((s) => {
    s.devices.push(d);
  });
  useBuilder.getState().remember(cfg);
  tc.setStatus(`${getSymbol(r.symbolId).name} sat ind (${configSummary(cfg)}) · Ctrl+Z fortryder`);
  return d.id;
}

/**
 * Giv en del et EL-nr. fra dialogen: gemmes i Mine varer som en vare koblet til delens linje (nøglen), så den findes
 * næste gang – i alle projekter. Findes varen allerede (uden EL-nr.), rettes den.
 */
export function saveBuilderPartEl(part: { key: string; name: string; itemId?: string }, elNumber: string) {
  const el = elNumber.trim();
  if (!el) return;
  const cat = useCatalog.getState();
  const it = part.itemId ? cat.catalog.items.find((x) => x.id === part.itemId) : itemForKey(cat.catalog.items, part.key);
  if (it) cat.patch(it.id, { elNumber: el });
  else cat.add({ kind: 'andet', name: part.name, unit: 'stk', elNumber: el, matchKeys: [part.key], matchLabel: part.name });
}
