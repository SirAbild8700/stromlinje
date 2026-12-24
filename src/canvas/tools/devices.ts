/** Tegneværktøj: Symbol: placering, forhåndsvisning og klik (flyttet fra controller.ts i v0.27). */
import { linkDevice, resolveItem } from '../../catalog/catalog';
import { currentCatalog } from '../../catalog/store';
import { newId } from '../../model/ids';
import type { Device, DeviceAssembly, Point } from '../../model/types';
import { attachToWall, nearestWall } from '../../model/walls';
import { getSymbol } from '../../symbols/library';
import { standardKit } from '../../assembly/catalog';
import { roofGeom, snapToTruss, soffitHeightAt, trussMountHeight, zoneAt } from '../../roof/geometry';
import { PLACE_LABEL } from '../../furniture/catalog';
import { RI, tablesFrom, useTables } from '../../calc/tables';
import { furnitureHeight, placeOptions } from '../../furniture/geometry';
import { itemKey, noteSymbolUsed } from '../../store/recentSymbols';
import type { PointerInfo, ToolController } from '../controller';
import { defaultDcSupply } from './cables';

/**
 * Symbolet, som det sættes ind ved musen: på nærmeste væg, under taget eller ved inventaret. `opts.symbolId` og
 * `opts.assembly` bruges af "Byg stikkontakt/afbryder" (v0.33): så kobles ingen vare fra kataloget på.
 */
export function devicePlacement(tc: ToolController, cursor: Point, opts: { symbolId?: string; assembly?: DeviceAssembly } = {}): Device {
  const ed = tc.ed;
  const settings = tc.proj.settings;
  const sym = getSymbol(opts.symbolId ?? ed.activeSymbolId);
  const sheet = tc.sheet!;
  let x = cursor.x;
  let y = cursor.y;
  let rotationDeg = tc.previewRotation;
  const hit = sym.wallMounted ? nearestWall(sheet, cursor, settings.symbolSizeMm * 1.2 + 200) : null;
  if (hit) {
    const a = attachToWall(hit, settings.symbolSizeMm);
    x = a.x;
    y = a.y;
    rotationDeg = ((a.rotationDeg % 360) + 360) % 360;
  } else {
    const s = tc.snap(cursor);
    x = s.point.x;
    y = s.point.y;
  }
  // Under et tag: på spærene i loftrummet (valgt i værktøjslinjen) eller i udhænget (automatisk).
  let roofMount: Device['roofMount'];
  let roofHeight: number | undefined;
  const g = !sym.wallMounted ? roofGeom(sheet, settings) : null;
  if (g) {
    const zone = zoneAt(g, { x, y });
    if (zone === 'inde' && ed.roofPlace !== 'rum') {
      roofMount = ed.roofPlace;
      const p = snapToTruss(g, { x, y });
      x = p.x;
      y = p.y;
      roofHeight = Math.round(trussMountHeight(g, p, ed.roofPlace));
    } else if (zone === 'tagfod' || zone === 'gavl') {
      roofMount = 'udhæng';
      roofHeight = Math.round(soffitHeightAt(g, { x, y }));
    }
  }
  const dev: Device = {
    id: 'preview',
    ...(roofMount ? { roofMount } : {}),
    symbolId: sym.id,
    x,
    y,
    rotationDeg,
    mirrored: false,
    groupId: sym.lowVoltage ? undefined : (ed.activeGroupId ?? undefined),
    dcSupplyId: sym.lowVoltage ? defaultDcSupply(tc) : undefined,
    assembly: opts.assembly ?? standardKit(sym.id),
    label: '',
    props: {
      mountingHeightMm: roofHeight ?? sym.defaults?.mountingHeightMm,
      ipRating: sym.defaults?.ipRating,
      powerW: sym.defaults?.powerW,
      quantity: sym.defaults?.quantity,
      currentMa: sym.defaults?.currentMa,
    },
  };
  // Varen fra kataloget: valgt under "Mine varer", ellers symbolets standardvare
  const cat = currentCatalog();
  const chosen = ed.activeCatalogId ? resolveItem(cat, tc.proj, ed.activeCatalogId) : undefined;
  const item = chosen?.symbolId === sym.id ? chosen : resolveItem(cat, tc.proj, cat.standard[sym.id]);
  if (!opts.assembly && item && (!item.symbolId || item.symbolId === sym.id)) linkDevice(dev, item, !roofHeight);
  // Ved inventaret: fx stik over bordpladen – højden følger inventaret.
  if (!roofMount && sheet.furniture?.length) {
    const { def } = placeOptions(sheet, dev, settings);
    if (def && def !== 'fri') {
      const off = tablesFrom(useTables.getState()).get('inventar').values[RI.overWorktop][0];
      const h = furnitureHeight(sheet, dev, def, settings, off);
      if (h !== null) {
        dev.furniturePlace = def;
        dev.props.mountingHeightMm = h;
      }
    }
  }
  return dev;
}

export function devicePreview(tc: ToolController, cursor: Point) {
  if (!tc.sheet) return;
  const d = devicePlacement(tc, cursor);
  tc.api.setPreview({ shapes: [{ t: 'device', device: d }] });
  const sym = getSymbol(d.symbolId);
  const where = d.furniturePlace
    ? ` – ${PLACE_LABEL[d.furniturePlace].toLowerCase()} (${d.props.mountingHeightMm} mm over gulv)`
    : d.roofMount === 'udhæng'
      ? ` i udhænget (${d.props.mountingHeightMm} mm over gulv)`
      : d.roofMount === 'underflange'
        ? ' på spærets underflange'
        : d.roofMount === 'overflange'
          ? ` på skråspæret (${d.props.mountingHeightMm} mm over gulv)`
          : sym.wallMounted
            ? ' (sætter sig selv på nærmeste væg)'
            : '';
  tc.setStatus(`${sym.name}: klik for at placere${where} · R drejer · Esc afslutter`);
}

export function deviceClick(tc: ToolController, e: PointerInfo) {
  if (!tc.sheet) return;
  const d = { ...devicePlacement(tc, e.world), id: newId('dev') };
  // Fjern tomme egenskaber.
  for (const k of Object.keys(d.props) as (keyof typeof d.props)[]) if (d.props[k] === undefined) delete d.props[k];
  tc.mutateSheet((s) => {
    s.devices.push(d);
  });
  const { activeCatalogId } = tc.ed;
  noteSymbolUsed(activeCatalogId && d.catalogId === activeCatalogId ? itemKey(activeCatalogId) : d.symbolId);
}
