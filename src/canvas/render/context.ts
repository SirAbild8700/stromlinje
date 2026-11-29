import { createContext, useContext } from 'react';
import type { Group, ProjectSettings } from '../../model/types';

export interface RenderCtx {
  mode: 'screen' | 'print';
  /** Skærm-px pr. mm (kun relevant på skærm). */
  zoom: number;
  settings: ProjectSettings;
  groups: Map<string, Group>;
  colorByGroup: boolean;
  showCableLabels: boolean;
  showWallLengths?: boolean;
}

export const RenderContext = createContext<RenderCtx | null>(null);

export function useRenderCtx(): RenderCtx {
  const c = useContext(RenderContext);
  if (!c) throw new Error('RenderContext mangler');
  return c;
}

export const INK = '#1b1d21';
export const PAPER = '#ffffff';
export const SELECT = '#ff7a00';
export const DEFAULT_CABLE = '#2b4c7e';

/** Stregbredde i verdens-mm; på skærm aldrig tyndere end minPx. */
export function sw(ctx: RenderCtx, mm: number, minPx = 1): number {
  if (ctx.mode === 'print') return mm;
  return Math.max(mm, minPx / ctx.zoom);
}

export function groupColor(ctx: RenderCtx, groupId: string | undefined, fallback: string): string {
  if (!ctx.colorByGroup || !groupId) return fallback;
  return ctx.groups.get(groupId)?.color ?? fallback;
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
