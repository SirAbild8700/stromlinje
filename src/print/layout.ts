import { cableSpecLabel } from '../model/catalog';
import { sheetContentBounds } from '../model/ops';
import type { Cable, Project, Sheet } from '../model/types';
import type { Rect } from '../model/geometry';

export type PaperSize = 'A4' | 'A3';

export interface PrintOptions {
  sheetIds: string[];
  paper: PaperSize;
  landscape: boolean;
  /** Målestok (fx 50 for 1:50) eller 'fit'. */
  scale: number | 'fit';
  legend: boolean;
  underlay: boolean;
  color: boolean;
  cableLabels: boolean;
  wallLengths?: boolean;
  footer: boolean;
  /** Se bort fra filteret (PDF-mappen viser altid hele tegningen). */
  noFilter?: boolean;
}

export const PAPER_MM: Record<PaperSize, { w: number; h: number }> = {
  A4: { w: 297, h: 210 },
  A3: { w: 420, h: 297 },
};

export const NICE_SCALES = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 2500, 5000];

export interface PageLayout {
  paperW: number;
  paperH: number;
  margin: number;
  drawing: Rect;
  legend: Rect | null;
  footer: Rect | null;
  scale: number;
  /** Udsnit af verden (mm) der vises i tegningsfeltet. */
  world: Rect;
}

export function pageLayout(project: Project, sheet: Sheet, o: PrintOptions): PageLayout {
  const p = PAPER_MM[o.paper];
  const paperW = o.landscape ? p.w : p.h;
  const paperH = o.landscape ? p.h : p.w;
  const margin = 10;
  const footerH = o.footer ? 7 : 0;
  const legendW = o.legend ? (o.paper === 'A3' ? 78 : 64) : 0;
  const gap = o.legend ? 4 : 0;
  const drawing: Rect = {
    x: margin,
    y: margin,
    w: paperW - margin * 2 - legendW - gap,
    h: paperH - margin * 2 - footerH,
  };
  const legend = o.legend ? { x: paperW - margin - legendW, y: margin, w: legendW, h: drawing.h } : null;
  const footer = o.footer ? { x: margin, y: paperH - margin - footerH + 2, w: paperW - margin * 2, h: footerH - 2 } : null;
  const b = sheetContentBounds(sheet, project.settings.symbolSizeMm, o.underlay) ?? { x: 0, y: 0, w: 10000, h: 7000 };
  const pad = project.settings.symbolSizeMm;
  const bw = b.w + pad * 2;
  const bh = b.h + pad * 2;
  let scale: number;
  if (o.scale === 'fit') {
    const req = Math.max(bw / drawing.w, bh / drawing.h);
    scale = NICE_SCALES.find((s) => s >= req) ?? Math.ceil(req);
  } else scale = o.scale;
  const ww = drawing.w * scale;
  const wh = drawing.h * scale;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  return { paperW, paperH, margin, drawing, legend, footer, scale, world: { x: cx - ww / 2, y: cy - wh / 2, w: ww, h: wh } };
}

export function requiredFitScale(project: Project, sheet: Sheet, o: PrintOptions): number {
  return pageLayout(project, sheet, { ...o, scale: 'fit' }).scale;
}

export interface LegendCable {
  key: string;
  label: string;
  sample: Cable;
}

export function legendData(project: Project, sheet: Sheet) {
  const symbolIds = [...new Set(sheet.devices.map((d) => d.symbolId))];
  const cables = new Map<string, LegendCable>();
  for (const c of sheet.cables) {
    const label = cableSpecLabel(c.spec);
    const key = label + '|' + c.spec.kind + '|' + (c.routing === 'i jord' ? 'jord' : '');
    if (!cables.has(key)) cables.set(key, { key, label: label + (c.routing === 'i jord' ? ' (i jord)' : ''), sample: c });
  }
  const usedGroups = new Set([...sheet.devices.map((d) => d.groupId), ...sheet.cables.map((c) => c.groupId)].filter(Boolean));
  const groups = project.groups.filter((g) => usedGroups.has(g.id));
  return { symbolIds, cables: [...cables.values()], groups };
}
