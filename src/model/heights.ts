import { getSymbol } from '../symbols/library';
import { add, rotate, scale } from './geometry';
import type { Cable, CableRouting, Device, Opening, Point, Project, ProjectSettings, Roof, Sheet, Wall } from './types';

/** Standard etageadskillelse oven på loftshøjden (bjælkelag/dæk). */
export const DEFAULT_SLAB_MM = 300;

export function defaultSheetElevation(settings: ProjectSettings, index: number): number {
  return index * (settings.ceilingHeightMm + DEFAULT_SLAB_MM);
}

export function sheetElevation(project: Project, sheet: Sheet): number {
  if (sheet.elevationMm !== undefined) return sheet.elevationMm;
  const i = project.sheets.findIndex((s) => s.id === sheet.id);
  return defaultSheetElevation(project.settings, Math.max(0, i));
}

export function wallHeight(w: Wall, settings: ProjectSettings): number {
  return w.heightMm ?? settings.ceilingHeightMm;
}

export const OPENING_DEFAULTS: Record<Opening['kind'], { sillMm: number; heightMm: number }> = {
  dør: { sillMm: 0, heightMm: 2100 },
  vindue: { sillMm: 900, heightMm: 1200 },
  åbning: { sillMm: 0, heightMm: 2100 },
};

export function openingSill(o: Opening): number {
  return o.sillMm ?? OPENING_DEFAULTS[o.kind].sillMm;
}

export function openingHeight(o: Opening): number {
  return o.heightMm ?? OPENING_DEFAULTS[o.kind].heightMm;
}

/** Montagehøjde (mm over gulv) for et symbol. */
export function deviceHeight(d: Device, settings: ProjectSettings): number {
  if (d.props.mountingHeightMm !== undefined) return d.props.mountingHeightMm;
  const sym = getSymbol(d.symbolId);
  if (sym.defaults?.mountingHeightMm !== undefined) return sym.defaults.mountingHeightMm;
  return sym.wallMounted ? 300 : settings.ceilingHeightMm;
}

/** Retning ind mod væggen for et vægmonteret symbol (enhedsvektor i planen). */
export function deviceIntoWall(d: Device): Point {
  return rotate({ x: 0, y: 1 }, d.rotationDeg);
}

/**
 * Punktet hvor symbolet sidder fysisk. For vægmonterede symboler er det på vægfladen
 * (symbolets midte på tegningen ligger en halv symbolstørrelse ude fra væggen).
 */
export function deviceMountPoint(d: Device, settings: ProjectSettings): Point {
  if (!getSymbol(d.symbolId).wallMounted) return { x: d.x, y: d.y };
  return add({ x: d.x, y: d.y }, scale(deviceIntoWall(d), settings.symbolSizeMm / 2));
}

/** Omvendt: tegningens midtpunkt ud fra et punkt på vægfladen. */
export function deviceCenterFromMountPoint(d: Device, mount: Point, settings: ProjectSettings): Point {
  if (!getSymbol(d.symbolId).wallMounted) return mount;
  return add(mount, scale(deviceIntoWall(d), -settings.symbolSizeMm / 2));
}

export function defaultRouteHeight(routing: CableRouting, settings: ProjectSettings): number {
  switch (routing) {
    case 'skjult i loft':
      return settings.ceilingHeightMm;
    case 'skjult i gulv':
      return 0;
    case 'i jord':
      return -600;
    case 'på kabelbakke':
      return Math.max(0, settings.ceilingHeightMm - 300);
    default:
      return Math.max(0, settings.ceilingHeightMm - 200);
  }
}

/** Ydervæggenes højde (vægtoppen, hvor spærene ligger af). */
export function exteriorWallTopMm(sheet: Sheet, settings: ProjectSettings): number {
  const ext = sheet.walls.filter((w) => w.kind === 'ydervæg');
  const ws = ext.length ? ext : sheet.walls;
  return ws.length ? Math.max(...ws.map((w) => wallHeight(w, settings))) : settings.ceilingHeightMm;
}

/** Underflangens underside over gulvet (vægtop + forskalling og loftsbeklædning). */
export function roofBearingMm(roof: Roof, sheet: Sheet, settings: ProjectSettings): number {
  return exteriorWallTopMm(sheet, settings) + roof.ceilingBuildUpMm;
}

/**
 * Kablets føringshøjde. Med gitterspær ligger kabler "skjult i loft" oven på underflangerne i loftrummet.
 */
export function cableRouteHeight(c: Cable, settings: ProjectSettings, sheet?: Sheet): number {
  if (c.routeHeightMm != null) return c.routeHeightMm;
  if (c.routing === 'skjult i loft' && sheet?.roof) return roofBearingMm(sheet.roof, sheet, settings) + sheet.roof.bottomChordMm;
  return defaultRouteHeight(c.routing, settings);
}
