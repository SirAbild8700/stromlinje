/** Hold symboler på spær og i udhænget i trit med taget (kaldes efter hver ændring). */
import type { Draft } from 'immer';
import { syncCablesToDevice } from '../model/ops';
import type { Device, Project, ProjectSettings, Sheet } from '../model/types';
import { getSymbol } from '../symbols/library';
import { roofGeom, snapToTruss, soffitHeightAt, trussMountHeight, zoneAt, type RoofGeom } from './geometry';

const TRUSS = new Set(['underflange', 'overflange']);

/** Tagets højde for et symbol (null = symbolet følger ikke taget). */
export function roofHeightFor(g: RoofGeom, d: Device): number | null {
  if (d.roofMount === 'underflange' || d.roofMount === 'overflange') return Math.round(trussMountHeight(g, d, d.roofMount));
  if (d.roofMount === 'udhæng') return Math.round(soffitHeightAt(g, d));
  return null;
}

/** Ret position og højde for symboler på spær og i udhænget. Ændrer kun det, der faktisk er forkert. */
export function syncRoofDevices(sheet: Draft<Sheet>, settings: ProjectSettings) {
  const g = sheet.roof ? roofGeom(sheet as Sheet, settings) : null;
  for (const d of sheet.devices) {
    const mount = d.roofMount;
    if (!g) {
      // Uden tag: dåser på spær og udhæng mister tilknytningen (højden bliver stående).
      if (mount && mount !== 'ingen') delete d.roofMount;
      continue;
    }
    const sym = getSymbol(d.symbolId);
    if (sym.wallMounted) {
      if (mount && mount !== 'ingen') delete d.roofMount;
      continue;
    }
    if (mount && TRUSS.has(mount)) {
      const p = snapToTruss(g, d);
      if (Math.abs(p.x - d.x) > 0.5 || Math.abs(p.y - d.y) > 0.5) {
        d.x = p.x;
        d.y = p.y;
        syncCablesToDevice(sheet, d);
      }
    } else if (mount !== 'ingen') {
      // Udhænget følger placeringen: alt (ikke vægmonteret) under tagets udhæng sidder i beklædningen.
      const z = zoneAt(g, d);
      const inOverhang = z === 'tagfod' || z === 'gavl';
      if (inOverhang && mount !== 'udhæng') d.roofMount = 'udhæng';
      else if (!inOverhang && mount === 'udhæng') {
        delete d.roofMount;
        const def = sym.defaults?.mountingHeightMm;
        if (def !== undefined) d.props.mountingHeightMm = def;
        else delete d.props.mountingHeightMm;
      }
    }
    const h = roofHeightFor(g, d as Device);
    if (h !== null && d.props.mountingHeightMm !== h) d.props.mountingHeightMm = h;
  }
}

/** For alle ark med tag (eller med symboler, der stadig peger på et fjernet tag). */
export function syncAllRoofs(p: Draft<Project>) {
  for (const s of p.sheets) {
    if (s.roof || s.devices.some((d) => d.roofMount && d.roofMount !== 'ingen')) syncRoofDevices(s, p.settings);
  }
}
