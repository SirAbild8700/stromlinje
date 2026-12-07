/**
 * Indsatser med egen funktion (v0.19): en samlet komponent (fx stikkontakt + afbryder i samme ramme) er ét symbol,
 * men hver indsats med funktion har egne klemmer, egen stilling i simuleringen og egne lamper ("styrer").
 * Symbolets egen funktion er "hovedenheden"; indsatser med `fn` og `uid` er ekstra enheder.
 * En enheds id er symbolets id (hovedenheden) eller '<symbol-id>/<uid>'.
 */
import type { AssemblyPart, Device, InsertFace, InsertFn } from '../model/types';

export const FN_LABEL: Record<InsertFn, string> = {
  switch1: 'Afbryder 1-polet',
  switch2pol: 'Afbryder 2-polet',
  korr: 'Korrespondanceafbryder',
  kryds: 'Krydsafbryder',
  krone: 'Krone-/serieafbryder',
  push: 'Trykknap',
  dimmer: 'Lysdæmper',
  pir: 'Bevægelsesmelder (PIR)',
  socket: 'Stikkontakt med jord',
  'socket-noearth': 'Stikkontakt uden jord',
};
/** Kort navn til klemmer og knapper. */
export const FN_SHORT: Record<InsertFn, string> = {
  switch1: 'Afbryder',
  switch2pol: '2-pol. afbryder',
  korr: 'Korrespondance',
  kryds: 'Kryds',
  krone: 'Krone',
  push: 'Tryk',
  dimmer: 'Dæmper',
  pir: 'PIR',
  socket: 'Stik',
  'socket-noearth': 'Stik',
};
/** Symbolet, der tegnes for funktionen (i den samlede komponents tegn). */
export const FN_SYMBOL: Record<InsertFn, string> = {
  switch1: 'afb-1',
  switch2pol: 'afb-2',
  korr: 'afb-korr',
  kryds: 'afb-kryds',
  krone: 'afb-krone',
  push: 'afb-tryk',
  dimmer: 'afb-dim',
  pir: 'afb-pir',
  socket: 'stik-1j',
  'socket-noearth': 'stik-1',
};
export const FNS = Object.keys(FN_LABEL) as InsertFn[];
export const isSwitchFn = (f: InsertFn) => f !== 'socket' && f !== 'socket-noearth';

/** Funktion ud fra indsatsens udseende (når en indsats tilføjes). */
export function fnFromFace(face: InsertFace | undefined): InsertFn | undefined {
  switch (face) {
    case 'afbryder':
      return 'switch1';
    case 'tryk':
      return 'push';
    case 'dæmper':
      return 'dimmer';
    case 'stik':
      return 'socket-noearth';
    case 'stik-jord':
    case 'stik-usb':
    case 'stik-ip44':
    case 'shaver':
      return 'socket';
    default:
      return undefined;
  }
}

/** Indsatsens udseende ud fra funktionen. */
export function faceFromFn(fn: InsertFn): InsertFace {
  if (fn === 'socket') return 'stik-jord';
  if (fn === 'socket-noearth') return 'stik';
  if (fn === 'push') return 'tryk';
  if (fn === 'dimmer') return 'dæmper';
  return 'afbryder';
}

export interface ExtraUnit {
  uid: string;
  fn: InsertFn;
  part: AssemblyPart;
}

/** Symbolets ekstra enheder (indsatser med funktion). */
export function extraUnits(d: Pick<Device, 'assembly'>): ExtraUnit[] {
  return (d.assembly?.parts ?? []).filter((p) => p.role === 'indsats' && p.fn && p.uid).map((p) => ({ uid: p.uid!, fn: p.fn!, part: p }));
}

export const unitId = (deviceId: string, uid?: string) => (uid ? `${deviceId}/${uid}` : deviceId);

/** Enhedens gruppe: indsatsens egen, ellers symbolets (v0.26). */
export function unitGroupId(d: Pick<Device, 'assembly' | 'groupId'>, uid?: string): string | undefined {
  if (!uid) return d.groupId;
  return d.assembly?.parts.find((p) => p.uid === uid)?.groupId ?? d.groupId;
}

/** Alle grupper i symbolet (symbolets og indsatsernes). */
export function deviceGroupIds(d: Pick<Device, 'assembly' | 'groupId'>): string[] {
  const out = new Set<string>();
  if (d.groupId) out.add(d.groupId);
  for (const p of d.assembly?.parts ?? []) if (p.fn && p.uid && p.groupId) out.add(p.groupId);
  return [...out];
}

/** Hører symbolet (eller en af dets indsatser) til gruppen? */
export const inGroup = (d: Pick<Device, 'assembly' | 'groupId'>, groupId: string) => deviceGroupIds(d).includes(groupId);

/**
 * En indsats med funktion som et "symbol" for sig (v0.26) – til beregning og regeltjek, der tæller stikkontakter,
 * grupper og udstyr i baderum. Id'et er enhedens ('<symbol>/<uid>'); brug `unitDevice` for at finde symbolet.
 * Effekt følger ikke med (den står på symbolet).
 */
export function unitAsDevice(d: Device, u: ExtraUnit): Device {
  const props = { ...d.props };
  delete props.powerW;
  delete props.typicalPowerW;
  delete props.elNumber;
  delete props.productName;
  delete props.quantity;
  return {
    id: unitId(d.id, u.uid),
    symbolId: FN_SYMBOL[u.fn],
    x: d.x,
    y: d.y,
    rotationDeg: d.rotationDeg,
    mirrored: d.mirrored,
    label: d.label,
    props,
    groupId: u.part.groupId ?? d.groupId,
    roofMount: d.roofMount,
    furniturePlace: d.furniturePlace,
  };
}

/** Symbolet og dets indsatser med funktion (som symboler). */
export function withUnits(d: Device): Device[] {
  const extra = extraUnits(d);
  return extra.length ? [d, ...extra.map((u) => unitAsDevice(d, u))] : [d];
}

/** Arkets symboler inkl. indsatser med funktion. */
export const sheetUnits = (sheet: { devices: Device[] }): Device[] => sheet.devices.flatMap(withUnits);
/** Symbolets id ud fra en enheds id. */
export const unitDevice = (id: string) => id.split('/')[0];
export const unitUid = (id: string): string | undefined => id.split('/')[1];

let counter = 0;
export const newUid = () => `i${Date.now().toString(36).slice(-4)}${(counter++).toString(36)}`;

/** Tegnenes placering for en samlet komponent: forskydning langs væggen (lokalt x) pr. tegn og tegnstørrelse. */
export function glyphLayout(d: Pick<Device, 'assembly' | 'symbolId'>, size: number): { symbolId: string; dx: number; scale: number; uid?: string }[] {
  const extra = extraUnits(d);
  if (!extra.length) return [{ symbolId: d.symbolId, dx: 0, scale: 1 }];
  const n = extra.length + 1;
  const scale = n === 2 ? 0.82 : 0.7;
  const gap = size * scale * 0.95;
  return [{ symbolId: d.symbolId }, ...extra.map((u) => ({ symbolId: FN_SYMBOL[u.fn], uid: u.uid }))].map((g, i) => ({ ...g, dx: (i - (n - 1) / 2) * gap, scale }));
}

/** Hvor bredt symbolet er (til at ramme det med musen). */
export function glyphHalfWidth(d: Pick<Device, 'assembly' | 'symbolId'>, size: number): number {
  const l = glyphLayout(d, size);
  return Math.max(...l.map((g) => Math.abs(g.dx))) + size * 0.55 * l[0].scale;
}
