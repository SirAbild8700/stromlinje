import { createContext, useContext } from 'react';
import type { DcSupply, Group, ProjectSettings, Sheet } from '../../model/types';

export interface RenderCtx {
  mode: 'screen' | 'print';
  /** Skærm-px pr. mm (kun relevant på skærm). */
  zoom: number;
  settings: ProjectSettings;
  groups: Map<string, Group>;
  /** Lavvolt-forsyninger (farve og navn på symboler og kabler). */
  dcSupplies?: Map<string, DcSupply>;
  /** Simuleret strøm (kun på skærmen). */
  sim?: {
    lamps: Map<string, boolean>;
    sockets: Map<string, { live: boolean; swapped: boolean; pe: boolean }>;
    switches: Record<string, number>;
    tripped: boolean;
  };
  /** Filter: kun disse symboler/kabler vises normalt; resten nedtones eller skjules (v0.17). */
  filter?: { devices: Set<string>; cables: Set<string>; mode: 'dim' | 'hide' } | null;
  colorByGroup: boolean;
  showCableLabels: boolean;
  showWallLengths?: boolean;
  /** Tekster, der er skjult på tegningen (v0.36). Mangler (fx udskrift) = alt vises. */
  hideText?: { names: boolean; numbers: boolean; rooms: boolean; other: boolean };
  /** Arket før det igangværende træk: rumnavnene finder først ny plads, når trækket er slut (v0.37). */
  labelSheet?: Sheet;
  /** Mørk tegning (v0.39): gruppernes og forsyningernes egne farver gøres lyse nok til den mørke baggrund. */
  dark?: boolean;
}

export const RenderContext = createContext<RenderCtx | null>(null);

export function useRenderCtx(): RenderCtx {
  const c = useContext(RenderContext);
  if (!c) throw new Error('RenderContext mangler');
  return c;
}

/** Gennemsigtighed for det, der er filtreret fra. */
export const FILTER_DIM = 0.14;

/** Farverne står i styles/base.css (`--d-…`), så tegningen følger temaet, og papir (`.light`) altid er lyst. */
export const INK = 'var(--d-ink)';
export const PAPER = 'var(--d-paper)';
export const SELECT = '#ff7a00';
export const DEFAULT_CABLE = 'var(--d-cable)';

/** Tynd kant i papirets farve om en tekst, så en streg bagved ikke forstyrrer (v0.37). `size` = skriftstørrelsen. */
export const halo = (size: number) => ({ stroke: PAPER, strokeWidth: size * 0.22, strokeLinejoin: 'round' as const, paintOrder: 'stroke' as const });

/** Stregbredde i verdens-mm; på skærm aldrig tyndere end minPx. */
export function sw(ctx: RenderCtx, mm: number, minPx = 1): number {
  if (ctx.mode === 'print') return mm;
  return Math.max(mm, minPx / ctx.zoom);
}

/** En farve, ejeren selv har valgt: på mørk baggrund gøres den lys nok til at kunne ses – samme kulør. */
export const legible = (color: string, dark: boolean | undefined): string => (dark ? `oklch(from ${color} max(l, 0.7) c h)` : color);

export function groupColor(ctx: RenderCtx, groupId: string | undefined, fallback: string): string {
  if (!ctx.colorByGroup || !groupId) return fallback;
  const color = ctx.groups.get(groupId)?.color;
  return color ? legible(color, ctx.dark) : fallback;
}

/** Farve for et symbol/kabel: lavvolt-forsyningens farve, ellers gruppens. */
export function itemColor(ctx: RenderCtx, item: { groupId?: string; dcSupplyId?: string }, fallback: string): string {
  if (ctx.colorByGroup && item.dcSupplyId) {
    const s = ctx.dcSupplies?.get(item.dcSupplyId);
    if (s) return legible(s.color, ctx.dark);
  }
  return groupColor(ctx, item.groupId, fallback);
}

export const ROOM_FILL: Record<string, string> = {
  almindeligt: 'var(--d-room)',
  baderum: 'var(--d-room-bath)',
  vådrum: 'var(--d-room-wet)',
  køkken: 'var(--d-room-kitchen)',
  bryggers: 'var(--d-room-utility)',
  teknikrum: 'var(--d-room-tech)',
  garage: 'var(--d-room-garage)',
  udhus: 'var(--d-room-shed)',
  udendørs: 'var(--d-room-outdoor)',
  kælder: 'var(--d-room-basement)',
  loft: 'var(--d-room-attic)',
  badekar: 'var(--d-room-basin)',
  brusebassin: 'var(--d-room-basin)',
};
