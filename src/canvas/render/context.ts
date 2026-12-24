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
}

export const RenderContext = createContext<RenderCtx | null>(null);

export function useRenderCtx(): RenderCtx {
  const c = useContext(RenderContext);
  if (!c) throw new Error('RenderContext mangler');
  return c;
}

/** Gennemsigtighed for det, der er filtreret fra. */
export const FILTER_DIM = 0.14;

export const INK = '#1b1d21';
export const PAPER = '#ffffff';
export const SELECT = '#ff7a00';
export const DEFAULT_CABLE = '#2b4c7e';

/** Tynd lys kant om en tekst, så en streg bagved ikke forstyrrer (v0.37). `size` = skriftstørrelsen. */
export const halo = (size: number) => ({ stroke: PAPER, strokeWidth: size * 0.22, strokeLinejoin: 'round' as const, paintOrder: 'stroke' as const });

/** Stregbredde i verdens-mm; på skærm aldrig tyndere end minPx. */
export function sw(ctx: RenderCtx, mm: number, minPx = 1): number {
  if (ctx.mode === 'print') return mm;
  return Math.max(mm, minPx / ctx.zoom);
}

export function groupColor(ctx: RenderCtx, groupId: string | undefined, fallback: string): string {
  if (!ctx.colorByGroup || !groupId) return fallback;
  return ctx.groups.get(groupId)?.color ?? fallback;
}

/** Farve for et symbol/kabel: lavvolt-forsyningens farve, ellers gruppens. */
export function itemColor(ctx: RenderCtx, item: { groupId?: string; dcSupplyId?: string }, fallback: string): string {
  if (ctx.colorByGroup && item.dcSupplyId) {
    const s = ctx.dcSupplies?.get(item.dcSupplyId);
    if (s) return s.color;
  }
  return groupColor(ctx, item.groupId, fallback);
}

export const ROOM_FILL: Record<string, string> = {
  almindeligt: '#f3f1ea',
  baderum: '#dbeefa',
  vådrum: '#e3f2fb',
  køkken: '#fcefd9',
  bryggers: '#eef4e2',
  teknikrum: '#ece6f5',
  garage: '#ebebeb',
  udhus: '#efe9e1',
  udendørs: '#e6f3e2',
  kælder: '#ededf2',
  loft: '#f4efe6',
  badekar: '#b9dcf5',
  brusebassin: '#b9dcf5',
};
