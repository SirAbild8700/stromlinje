import type { CableRouting, CableSpec, FasteningMethod, InstallMethod, RoomType, WallKind } from './types';

export interface CablePreset {
  id: string;
  label: string;
  spec: CableSpec;
}

const lv = (type: string, cores: number, cs: number): CableSpec => ({ type, cores, crossSectionMm2: cs, hasEarth: false, conductor: 'Cu', kind: 'svagstrøm' });

const power = (type: string, cores: number, cs: number, hasEarth = true): CableSpec => ({
  type,
  cores,
  crossSectionMm2: cs,
  hasEarth,
  conductor: 'Cu',
  kind: 'stærkstrøm',
});

export const CABLE_PRESETS: CablePreset[] = [
  { id: 'pvik-3g1.5', label: 'PVIK 3G1,5', spec: power('PVIK', 3, 1.5) },
  { id: 'pvik-3g2.5', label: 'PVIK 3G2,5', spec: power('PVIK', 3, 2.5) },
  { id: 'pvik-4g1.5', label: 'PVIK 4G1,5', spec: power('PVIK', 4, 1.5) },
  { id: 'pvik-5g1.5', label: 'PVIK 5G1,5', spec: power('PVIK', 5, 1.5) },
  { id: 'pvik-5g2.5', label: 'PVIK 5G2,5', spec: power('PVIK', 5, 2.5) },
  { id: 'pvik-5g6', label: 'PVIK 5G6', spec: power('PVIK', 5, 6) },
  { id: 'pvik-5g10', label: 'PVIK 5G10', spec: power('PVIK', 5, 10) },
  { id: 'noiklx-3g1.5', label: 'NOIKLX 3G1,5', spec: power('NOIKLX', 3, 1.5) },
  { id: 'noiklx-3g2.5', label: 'NOIKLX 3G2,5', spec: power('NOIKLX', 3, 2.5) },
  { id: 'noiklx-5g2.5', label: 'NOIKLX 5G2,5', spec: power('NOIKLX', 5, 2.5) },
  { id: 'noiklx-5g6', label: 'NOIKLX 5G6', spec: power('NOIKLX', 5, 6) },
  { id: 'h07v-u-1.5', label: 'H07V-U 1,5 (enkeltleder)', spec: power('H07V-U', 1, 1.5, false) },
  { id: 'h07v-u-2.5', label: 'H07V-U 2,5 (enkeltleder)', spec: power('H07V-U', 1, 2.5, false) },
  { id: 'h07rn-f-3g1.5', label: 'H07RN-F 3G1,5', spec: power('H07RN-F', 3, 1.5) },
  { id: 'h07rn-f-3g2.5', label: 'H07RN-F 3G2,5', spec: power('H07RN-F', 3, 2.5) },
  { id: 'n1xv-5g2.5', label: 'N1XV 5G2,5 (jordkabel)', spec: power('N1XV', 5, 2.5) },
  { id: 'n1xv-5g6', label: 'N1XV 5G6 (jordkabel)', spec: power('N1XV', 5, 6) },
  { id: 'n1xv-5g10', label: 'N1XV 5G10 (jordkabel)', spec: power('N1XV', 5, 10) },
  {
    id: 'cat6',
    label: 'Data Cat6 U/UTP',
    spec: { type: 'Cat6 U/UTP', cores: 8, crossSectionMm2: 0.25, hasEarth: false, conductor: 'Cu', kind: 'data' },
  },
  {
    id: 'coax',
    label: 'Antenne coax',
    spec: { type: 'Coax', cores: 1, crossSectionMm2: 1, hasEarth: false, conductor: 'Cu', kind: 'antenne' },
  },
  {
    id: 'svag-2x0.8',
    label: 'Svagstrøm 2x0,8',
    spec: { type: 'Svagstrøm', cores: 2, crossSectionMm2: 0.5, hasEarth: false, conductor: 'Cu', kind: 'svagstrøm' },
  },
  // Lavvolt (24 V DC) og bus
  { id: 'liyy-2x0.5', label: 'LiYY 2x0,5 (24 V)', spec: lv('LiYY', 2, 0.5) },
  { id: 'liyy-2x0.75', label: 'LiYY 2x0,75 (24 V)', spec: lv('LiYY', 2, 0.75) },
  { id: 'liyy-4x0.5', label: 'LiYY 4x0,5 (24 V + signal)', spec: lv('LiYY', 4, 0.5) },
  { id: 'liycy-4x0.5', label: 'LiYCY 4x0,5 skærmet (24 V + RS485)', spec: lv('LiYCY', 4, 0.5) },
  { id: 'h05vv-f-2x1.5', label: 'H05VV-F 2x1,5 (24 V, lange føringer)', spec: lv('H05VV-F', 2, 1.5) },
  { id: 'jysty-2x2x0.8', label: 'J-Y(St)Y 2x2x0,8 (bus)', spec: { ...lv('J-Y(St)Y', 4, 0.5), kind: 'data' } },
];

export const CABLE_TYPES = ['PVIK', 'NOIKLX', 'H07V-U', 'H07V-K', 'H07RN-F', 'N1XV', 'NYM-J', 'PFXP', 'Cat6 U/UTP', 'Coax', 'Svagstrøm', 'LiYY', 'LiYCY', 'H05VV-F', 'J-Y(St)Y'];

export const BUS_TYPES = ['1-Wire', 'RS485/Modbus', 'I2C', 'CAN', 'Ethernet', 'Digitalt signal', 'Analogt signal', 'Andet'] as const;

export const CONTROLLER_TYPES = ['ESP32', 'ESP8266', 'Arduino', 'Raspberry Pi', 'PLC', 'Shelly Plus Uni', 'Andet'];

export const CROSS_SECTIONS = [0.14, 0.25, 0.34, 0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120];

export const CABLE_ROUTINGS: CableRouting[] = [
  'skjult i væg',
  'skjult i loft',
  'skjult i gulv',
  'på overflade',
  'i installationsrør',
  'i kabelkanal',
  'på kabelbakke',
  'i jord',
  'i fri luft',
];

export const INSTALL_METHODS: { id: InstallMethod; label: string }[] = [
  { id: 'A1', label: 'A1 – enkeltledere i rør i termisk isoleret væg' },
  { id: 'A2', label: 'A2 – flerlederkabel i rør i termisk isoleret væg' },
  { id: 'B1', label: 'B1 – enkeltledere i rør på/i væg' },
  { id: 'B2', label: 'B2 – flerlederkabel i rør på/i væg' },
  { id: 'C', label: 'C – kabel direkte på/i væg' },
  { id: 'D1', label: 'D1 – kabel i rør i jord' },
  { id: 'D2', label: 'D2 – kabel direkte i jord' },
  { id: 'E', label: 'E – flerlederkabel i fri luft/perforeret bakke' },
  { id: 'F', label: 'F – enkeltledere, berørende, i fri luft' },
  { id: 'G', label: 'G – enkeltledere, adskilt, i fri luft' },
];

/** Forslag til installationsmetode ud fra føringsvej (kan altid rettes). */
export const ROUTING_DEFAULT_METHOD: Record<CableRouting, InstallMethod> = {
  'skjult i væg': 'C',
  'skjult i loft': 'C',
  'skjult i gulv': 'C',
  'på overflade': 'C',
  'i installationsrør': 'B2',
  'i kabelkanal': 'B2',
  'på kabelbakke': 'E',
  'i jord': 'D1',
  'i fri luft': 'E',
};

export const ROUTING_DEFAULT_FASTENING: Record<CableRouting, FasteningMethod> = {
  'skjult i væg': 'kabelclips',
  'skjult i loft': 'kabelclips',
  'skjult i gulv': 'kabelclips',
  'på overflade': 'kabelbøjle',
  'i installationsrør': 'ingen (i rør/kanal)',
  'i kabelkanal': 'ingen (i rør/kanal)',
  'på kabelbakke': 'kabelbinder',
  'i jord': 'ingen (i rør/kanal)',
  'i fri luft': 'kabelbøjle',
};

export const FASTENING_METHODS: FasteningMethod[] = [
  'ingen (i rør/kanal)',
  'kabelclips',
  'sømclips',
  'kabelbøjle',
  'kabelbinder',
  'kabelbakke/stige',
  'indmuret/indstøbt',
  'andet',
];

export const ROOM_TYPES: RoomType[] = [
  'almindeligt',
  'baderum',
  'vådrum',
  'køkken',
  'bryggers',
  'teknikrum',
  'garage',
  'udhus',
  'udendørs',
  'kælder',
  'loft',
  'badekar',
  'brusebassin',
];

/** Rumtyper, der er zoner i et baderum (område 0/1) – ikke egentlige rum. */
export const ZONE_ROOM_TYPES = new Set(['badekar', 'brusebassin']);

export const ROOM_TYPE_LABEL: Record<string, string> = {
  almindeligt: 'almindeligt rum',
  baderum: 'baderum',
  vådrum: 'vådrum/wc',
  køkken: 'køkken',
  bryggers: 'bryggers',
  teknikrum: 'teknikrum',
  garage: 'garage/carport',
  udhus: 'udhus/skur',
  udendørs: 'udendørs',
  kælder: 'kælder',
  loft: 'loftsrum',
  badekar: 'badekar (område 0/1)',
  brusebassin: 'brusebassin (område 0/1)',
};

export const WALL_KINDS: { id: WallKind; label: string; thicknessMm: number }[] = [
  { id: 'ydervæg', label: 'Ydervæg', thicknessMm: 350 },
  { id: 'indervæg', label: 'Indervæg (muret)', thicknessMm: 110 },
  { id: 'letvæg', label: 'Letvæg', thicknessMm: 95 },
];

/** Farver til grupper – tydelige og forskellige. */
export const GROUP_COLORS = [
  '#d62728',
  '#1f77b4',
  '#2ca02c',
  '#ff7f0e',
  '#9467bd',
  '#8c564b',
  '#e377c2',
  '#17becf',
  '#bcbd22',
  '#7f7f7f',
  '#0b6e4f',
  '#c2185b',
];

export const IP_RATINGS = ['IP20', 'IP21', 'IP23', 'IP44', 'IP45', 'IP54', 'IP55', 'IP65', 'IP66', 'IP67', 'IPX4', 'IPX5'];

export function cableSpecLabel(spec: CableSpec): string {
  if (spec.kind !== 'stærkstrøm') return spec.type;
  const cs = spec.crossSectionMm2.toLocaleString('da-DK');
  if (spec.cores === 1) return `${spec.type} ${cs} mm²`;
  return `${spec.type} ${spec.cores}${spec.hasEarth ? 'G' : 'x'}${cs}`;
}
