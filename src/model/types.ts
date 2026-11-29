/**
 * Datamodel for et Strømlinje-projekt.
 *
 * Alle koordinater på et ark er i millimeter i virkeligheden (verdenskoordinater).
 * y-aksen peger nedad (som i SVG).
 */

export type Id = string;

export interface Point {
  x: number;
  y: number;
}

export const PROJECT_FORMAT_VERSION = 1;

export interface Project {
  format: 'stromlinje-project';
  formatVersion: number;
  id: Id;
  name: string;
  createdAt: string;
  modifiedAt: string;
  settings: ProjectSettings;
  sheets: Sheet[];
  groups: Group[];
  /** Fælles fejlstrømsafbrydere i tavlen (fase 2). */
  rcdUnits?: RcdUnit[];
  /** Tilpasninger af materialelisten (fase 2). */
  materials?: MaterialSettings;
}

export interface RcdUnit {
  id: Id;
  /** Betegnelse i tavlen, fx "RCD1". */
  name: string;
  ratingA: number;
  ratingMa: number;
  type: 'AC' | 'A' | 'F' | 'B';
  poles: number;
}

export interface MaterialLineOverride {
  elNumber?: string;
  name?: string;
  hidden?: boolean;
}

export interface ExtraMaterial {
  id: Id;
  elNumber: string;
  name: string;
  quantity: number;
  unit: string;
}

export interface MaterialSettings {
  /** Tilpasninger pr. automatisk linje (nøgle = linjens id). */
  overrides: Record<string, MaterialLineOverride>;
  /** Linjer tilføjet i hånden. */
  extra: ExtraMaterial[];
}

export interface ProjectSettings {
  /** Symbolstørrelse i verdens-mm (diameter/bredde på et symbol). */
  symbolSizeMm: number;
  /** Standard tekststørrelse i verdens-mm. */
  textSizeMm: number;
  /** Standard rumhøjde (til lodrette kabeltillæg). */
  ceilingHeightMm: number;
  /** Standard lodret tillæg pr. kabelende i mm. */
  verticalAllowancePerEndMm: number;
  /** Ekstra tillæg til spild/reserve i procent. */
  wastePercent: number;
  /** Gitterafstand i mm. */
  gridMm: number;
  /** Forsyning – bruges i senere faser til dimensionering og regeltjek. */
  supply: SupplySettings;
}

export interface SupplySettings {
  system: 'TN-C-S' | 'TN-S' | 'TT' | 'IT';
  voltageV: number;
  phases: 1 | 3;
  mainFuseA?: number;
  /** Impedans i forsyningspunktet (Ze), ohm. */
  zeOhm?: number;
  /** Kortslutningsstrøm i forsyningspunktet, kA. */
  ikKa?: number;
}

export interface Sheet {
  id: Id;
  name: string;
  underlay?: Underlay;
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  devices: Device[];
  cables: Cable[];
  texts: TextNote[];
  dimensions: Dimension[];
  /** Senest brugte visning (gemmes så arket åbner samme sted). */
  view?: { x: number; y: number; zoom: number };
  /** Gulvkote i mm (højde over stueetagens gulv). Bruges til at stable etager i 3D. */
  elevationMm?: number;
}

export interface Underlay {
  /** Billede som data-URL (PDF-sider gemmes som PNG). */
  dataUrl: string;
  /** Pixelstørrelse på billedet. */
  widthPx: number;
  heightPx: number;
  /** Placering af billedets øverste venstre hjørne i verdens-mm. */
  x: number;
  y: number;
  /** mm pr. pixel. */
  mmPerPx: number;
  /** Rotation i grader om øverste venstre hjørne. */
  rotationDeg: number;
  opacity: number;
  locked: boolean;
  visible: boolean;
  sourceName: string;
  calibrated: boolean;
}

export type WallKind = 'ydervæg' | 'indervæg' | 'letvæg';

export interface Wall {
  id: Id;
  a: Point;
  b: Point;
  thicknessMm: number;
  kind: WallKind;
  /** Væghøjde i mm. Hvis undefined: projektets loftshøjde. */
  heightMm?: number;
}

export type OpeningKind = 'dør' | 'vindue' | 'åbning';

export interface Opening {
  id: Id;
  wallId: Id;
  kind: OpeningKind;
  /** Afstand fra væggens start (a) til åbningens midte, i mm. */
  offsetMm: number;
  widthMm: number;
  /** Dør: hængsel i venstre (false) eller højre (true) side set fra væggens a→b. */
  hingeRight: boolean;
  /** Dør: åbner til venstre (false) eller højre (true) side af væggen. */
  swingRight: boolean;
  /** Højde på åbningen i mm (dør: 2100, vindue: 1200 som standard). */
  heightMm?: number;
  /** Brystningshøjde i mm (vindue: 900, dør: 0 som standard). */
  sillMm?: number;
}

export type RoomType =
  | 'almindeligt'
  | 'baderum'
  | 'vådrum'
  | 'køkken'
  | 'bryggers'
  | 'teknikrum'
  | 'garage'
  | 'udhus'
  | 'udendørs'
  | 'kælder'
  | 'loft';

export interface Room {
  id: Id;
  name: string;
  type: RoomType;
  points: Point[];
  /** Placering af rumnavn (relativt til tyngdepunkt). Hvis undefined: tyngdepunkt. */
  labelOffset?: Point;
  ceilingHeightMm?: number;
}

export interface Device {
  id: Id;
  symbolId: string;
  x: number;
  y: number;
  rotationDeg: number;
  mirrored: boolean;
  groupId?: Id;
  /** Fri tekst ved symbolet, fx "S1" eller "Køkken". */
  label: string;
  props: DeviceProps;
}

export interface DeviceProps {
  mountingHeightMm?: number;
  ipRating?: string;
  powerW?: number;
  /** Antal (fx 2 for dobbelt stikkontakt, hvis symbolet ikke selv angiver det). */
  quantity?: number;
  /** EL-nummer til materialeliste og priser (fase 2–3). */
  elNumber?: string;
  productName?: string;
  notes?: string;
}

export type CableRouting =
  | 'skjult i væg'
  | 'skjult i loft'
  | 'skjult i gulv'
  | 'på overflade'
  | 'i installationsrør'
  | 'i kabelkanal'
  | 'på kabelbakke'
  | 'i jord'
  | 'i fri luft';

/** Referenceinstallationsmetoder (DS/HD 60364-5-52, tabel B.52.1). */
export type InstallMethod = 'A1' | 'A2' | 'B1' | 'B2' | 'C' | 'D1' | 'D2' | 'E' | 'F' | 'G';

export type FasteningMethod =
  | 'ingen (i rør/kanal)'
  | 'kabelclips'
  | 'sømclips'
  | 'kabelbøjle'
  | 'kabelbinder'
  | 'kabelbakke/stige'
  | 'indmuret/indstøbt'
  | 'andet';

export interface CableSpec {
  /** Kabeltype, fx "PVIK", "NOIKLX", "H07V-U". */
  type: string;
  /** Antal ledere inkl. beskyttelsesleder. */
  cores: number;
  /** Tværsnit pr. leder i mm². */
  crossSectionMm2: number;
  /** Om en af lederne er beskyttelsesleder (G/J). */
  hasEarth: boolean;
  conductor: 'Cu' | 'Al';
  kind: 'stærkstrøm' | 'data' | 'antenne' | 'svagstrøm';
  /** Isolationsmateriale (til strømværdi). Hvis undefined: udledes af kabeltypen. */
  insulation?: 'PVC' | 'XLPE';
}

export interface CableFastening {
  method: FasteningMethod;
  /** Afstand mellem fastgørelser vandret, mm. */
  horizontalSpacingMm?: number;
  /** Afstand mellem fastgørelser lodret, mm. */
  verticalSpacingMm?: number;
}

export interface Cable {
  id: Id;
  points: Point[];
  fromDeviceId?: Id;
  toDeviceId?: Id;
  groupId?: Id;
  spec: CableSpec;
  routing: CableRouting;
  installMethod: InstallMethod;
  fastening: CableFastening;
  /** Lodret tillæg i alt (mm). Hvis undefined: projektets standard pr. ende. */
  verticalAllowanceMm?: number;
  /** Fast længde i meter, der overstyrer beregningen. */
  lengthOverrideM?: number;
  /** Højde over gulv for kablets vandrette føring (mm). Hvis undefined: standard ud fra føringsvej. */
  routeHeightMm?: number;
  /** Data til dimensionering (fase 2). */
  ambientTempC?: number;
  /** Antal samlet førte kredse (til korrektionsfaktor). */
  groupedCircuits?: number;
  inThermalInsulation?: boolean;
  label: string;
  notes?: string;
}

export interface TextNote {
  id: Id;
  x: number;
  y: number;
  text: string;
  sizeMm: number;
  rotationDeg: number;
}

export interface Dimension {
  id: Id;
  a: Point;
  b: Point;
  /** Vinkelret forskydning af målelinjen i mm. */
  offsetMm: number;
}

export type ProtectionType = 'MCB' | 'RCBO' | 'smeltesikring' | 'motorværn' | 'ingen';

export interface Group {
  id: Id;
  /** Gruppenummer som vist på tegningen, fx "1", "Q3". */
  number: string;
  name: string;
  color: string;
  protection: {
    type: ProtectionType;
    /** Karakteristik: B, C, D eller gG. */
    curve: string;
    ratingA: number;
    poles: number;
  };
  rcd: {
    present: boolean;
    ratingMa: number;
    type: 'AC' | 'A' | 'F' | 'B';
  };
  phase: 'L1' | 'L2' | 'L3' | '3-faset' | '2-faset';
  notes?: string;
  /** Kredsens art (bruges til spændingsfaldsgrænse og materialeliste). Hvis undefined: udledes af symbolerne. */
  circuitKind?: CircuitKind;
  /** Belastningsstrøm Ib angivet i hånden (A). Hvis undefined: beregnes af effekterne. */
  designCurrentA?: number;
  /** Effektfaktor (cos φ). Standard 1. */
  cosPhi?: number;
  /** Fælles fejlstrømsafbryder, som gruppen sidder under. */
  rcdUnitId?: Id;
}

export type CircuitKind = 'belysning' | 'stikkontakter' | 'fast tilslutning' | 'motor' | 'varme' | 'andet';

/** Alle elementtyper på et ark, til markering. */
export type ItemKind = 'wall' | 'opening' | 'room' | 'device' | 'cable' | 'text' | 'dimension';

export interface ItemRef {
  kind: ItemKind;
  id: Id;
}
