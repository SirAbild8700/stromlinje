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

/**
 * Projektfilens format. Tælles op, når ældre filer skal laves om ved åbning (trin i `io/migrate.ts`).
 * 2 (v0.27): fælles rammer er lavet om til ét symbol.
 */
export const PROJECT_FORMAT_VERSION = 2;

export interface Project {
  format: 'stromlinje-project';
  formatVersion: number;
  /** Programversionen, filen sidst blev gemt med (v0.27). */
  savedWith?: string;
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
  /** Tjekliste til regeltjek (fase 3): status pr. punkt. */
  checklist?: Record<string, ChecklistEntry>;
  /** Regler, der er slået fra for dette projekt (med begrundelse). */
  ruleOverrides?: Record<string, { disabled: boolean; reason?: string }>;
  /** Lavvolt-forsyninger (fx 24 V DC på DIN-skinne i tavlen). */
  dcSupplies?: DcSupply[];
  /** Tavledesign: opbygning, ledere og varme (v0.9). */
  boards?: BoardDesign[];
  /** Tavlekomponenter: SPD, bimålere og omskiftere (v0.32). */
  boardParts?: BoardPart[];
  /** Kopi af de katalogvarer, projektet bruger – så filen kan åbnes på en anden computer (v0.18). */
  catalogCopy?: CatalogItem[];
  /** Etaper (v0.28): projektet delt op i omgange, fx "1: Køkken" og "2: Bad". */
  stages?: Stage[];
  /** Budget og tilbud (v0.28). */
  quote?: Quote;
  /** Måleskemaer (v0.29): ét pr. etape. Nøglen er etapens id, '' = hele projektet. */
  verifications?: Record<string, Verification>;
  /** Brugervejledning til huset (v0.29): egne tekster og placeringer. */
  guide?: HouseGuide;
  /** Samlet PDF-mappe (v0.29): dele, der ikke skal med (id'er som 'materialeliste', 'ark:<id>', 'maaleskema:<etape>'). */
  docFolder?: { omit: string[] };
}

/**
 * En etape (v0.28). Rummene bestemmer, hvad der hører til: symboler i rummene følger med, og et kabel følger symbolet
 * i den ende, der er længst fra tavlen. Symboler og kabler kan lægges i en anden etape med `stageId`.
 */
export interface Stage {
  id: Id;
  name: string;
  roomIds: Id[];
  color?: string;
}

/** En fast linje i et tilbud (fx arbejde, kørsel), beløb ekskl. moms. */
export interface QuoteLine {
  id: Id;
  text: string;
  amount: number;
}

/** Tilbud til andre (v0.28). Budgettet regnes altid; tilbuddet er det, der kommer på papir. */
export interface Quote {
  title: string;
  number: string;
  /** ÅÅÅÅ-MM-DD. */
  date: string;
  validDays: number;
  customer: { name: string; address: string; phone?: string; email?: string };
  /** Etaper med i tilbuddet (null = hele projektet). 'faelles' = det fælles (tavle m.m.). */
  stageIds: Id[] | null;
  /** Avance i procent på alle materialer. */
  markupPct: number;
  lines: QuoteLine[];
  /** Hvor meget af materialelisten der vises: hver linje, sum pr. kategori eller kun det samlede beløb. */
  detail: 'linjer' | 'kategorier' | 'total';
  intro?: string;
  /** Betingelser (tom = dine standardbetingelser fra Mine oplysninger). */
  terms?: string;
}

// --- Måleskema (v0.29) --------------------------------------------------------------

/** Svar i eftersynet: ja, nej eller ikke aktuelt. */
export type VerifyAnswer = 'ja' | 'nej' | 'ia';
export type OkFail = 'ok' | 'fejl';

/** Målinger på én gruppe (tomme felter er ikke målt). */
export interface GroupMeasure {
  /** Gennemgang af beskyttelseslederen til fjerneste punkt (Ω). */
  rpeOhm?: number;
  /** Isolationsmodstand (MΩ). */
  insMOhm?: number;
  /** Fejlsløjfeimpedans (Ω) – eller Ik. */
  zsOhm?: number;
  /** Kortslutningsstrøm i yderste punkt (A). */
  ikA?: number;
  /** Spændingsfald (%). */
  vdropPct?: number;
  /** Hvor der er målt (fx "Stik ved vask"). */
  point?: string;
  polarity?: OkFail;
  /** Funktionsprøve (afbrydere, lamper, styring). */
  func?: OkFail;
}

/** Afprøvning af én fejlstrømsafbryder (tider i ms). */
export interface RcdMeasure {
  /** 1 × IΔn, sinus 0° og 180°. */
  t1?: number;
  t1r?: number;
  /** 5 × IΔn, sinus 0°. */
  t5?: number;
  /** ½ × IΔn: udløser ikke. */
  half?: OkFail;
  /** Pulserende DC (type A/F/B) 1 × IΔn, 0° og 180°. */
  p1?: number;
  p1r?: number;
  /** Prøveknappen virker. */
  button?: OkFail;
}

/** Måleskema til slutkontrol (eftersyn og afprøvning) for hele projektet eller én etape. */
export interface Verification {
  /** ÅÅÅÅ-MM-DD. */
  date: string;
  address: string;
  orderNo?: string;
  /** Installationen udført af. */
  installer: string;
  /** Slutkontrol udført af. */
  inspector: string;
  /** Instrument (fabrikat, type, nr.). */
  instrument?: string;
  /** Eftersyn og afprøvning: svar pr. punkt. */
  answers: Record<string, VerifyAnswer>;
  /** Målinger pr. gruppe-id. */
  groups: Record<string, GroupMeasure>;
  /** RCD-afprøvning pr. fejlstrømsafbryder (fælles RCD-id eller 'egen:<gruppe>'). */
  rcds: Record<string, RcdMeasure>;
  /** Forsyning og jord. */
  supply: { raOhm?: number; insMOhm?: number; ikA?: number; phaseSeq?: OkFail; bonding?: OkFail };
  notes?: string;
}

/** Afsnit i brugervejledningen til huset (v0.29). */
export type GuideSection = 'grupper' | 'rcd' | 'smart' | 'tegninger';

/** Brugervejledning til huset (v0.29). Resten af indholdet findes på tegningen. */
export interface HouseGuide {
  /** Egen indledning øverst. */
  intro?: string;
  /** Egen tekst under hvert afsnit. */
  notes?: Partial<Record<GuideSection, string>>;
  /** Afsnit, der ikke kommer med. */
  omit?: GuideSection[];
  /** Hvor tavlen, hovedafbryderen og elmåleren sidder – skrevet i hånden (ellers fundet på tegningen). */
  boardPlace?: string;
  mainSwitchPlace?: string;
  meterPlace?: string;
  /** Hvem man kontakter ved fejl (ellers fra Mine oplysninger). */
  contact?: string;
}

// --- Varekatalog (v0.18) ----------------------------------------------------------

export type CatalogKind = 'materiel' | 'tavle' | 'kabel' | 'smart' | 'foering' | 'andet';

/** Symbolets data, som en katalogvare giver – og som slår igennem, når varen rettes. */
export type CatalogPropKey = 'ipRating' | 'powerW' | 'typicalPowerW' | 'ratedCurrentA' | 'recessDepthMm' | 'currentMa' | 'minVoltageV' | 'controllerType' | 'quantity';

/** Varens tavledata (sikring, fejlstrømsafbryder …) – bruges til at finde materialelinjen og til gruppens værn. */
export interface CatalogProtection {
  type: 'MCB' | 'RCBO' | 'RCD' | 'smeltesikring' | 'motorværn';
  curve?: string;
  ratingA?: number;
  poles?: number;
  ratingMa?: number;
  rcdType?: 'AC' | 'A' | 'F' | 'B';
}

/** En vare i ejerens katalog (gemt på computeren og fælles for alle projekter). */
export interface CatalogItem {
  id: Id;
  kind: CatalogKind;
  name: string;
  elNumber?: string;
  ean?: string;
  unit?: string;
  /** Pris uden forhandler (kr. ekskl. moms) for varer uden EL-nr. – med EL-nr. ligger prisen i prisbogen. */
  price?: number;
  /** Priser pr. forhandler for varer uden EL-nr. (v0.31) – med EL-nr. ligger de i prisbogen. */
  quotes?: Partial<Record<SupplierKey, ItemQuote>>;
  /** Foretrukken forhandler (låst). */
  supplier?: SupplierKey;
  links?: Partial<Record<SupplierKey, string>>;
  notes?: string;
  /** Kategori i varetræet (v0.31). Mangler: foreslås ud fra symbol/type. */
  categoryId?: string;
  /** Mærke/producent (fx LK, ELKO, Shelly). */
  brand?: string;
  /** Egne felter (kategoriens felter; nøgle = feltets id). */
  fields?: Record<string, string | number>;
  /** Vises under "Mine varer" øverst i symbolpaletten. */
  favorite?: boolean;
  /** Materialelinjer, varen bruges til (fx 'kanal:40×60' eller 'fast:kabelclips:PVIK 3G1,5'). */
  matchKeys?: string[];
  /** Materialelinjens tekst, da varen blev koblet til den (til visning). */
  matchLabel?: string;
  /** Materiel: symbolet, varen hører til. */
  symbolId?: string;
  props?: Partial<Pick<DeviceProps, CatalogPropKey>>;
  /** Montagehøjde, når symbolet sættes ind (følger ikke med, hvis varen rettes senere). */
  mountingHeightMm?: number;
  /** Sæt af dele (indsats, tangent, ramme, underlag …). Mangler: én vare med EL-nr. og navn. */
  parts?: AssemblyPart[];
  series?: SeriesId;
  /** Kabel: kabeltypen (vises også som kabelvalg på tegningen). */
  cable?: CableSpec;
  /** Tavle: sikringens/fejlstrømsafbryderens data. */
  protection?: CatalogProtection;
  /** Smarthome: produktet i smarthome-kataloget. */
  smartProductId?: string;
  /** Tavle: komponenten på DIN-skinnen og klemmeplanen fra databladet (v0.32). */
  board?: CatalogBoardSpec;
  /** Lavet ud fra en af programmets færdige varer (v0.35, id i `catalog/ready.ts`). */
  readyId?: string;
  updatedAt?: string;
}

/** En tavlevares komponent og klemmer (v0.32). */
export interface CatalogBoardSpec {
  kind: BoardItemKind;
  /** Bredde i moduler á 17,5 mm. */
  width?: number;
  /** Antal poler (til den typiske klemmeplan). */
  poles?: number;
  /** Klemmeplanen fra databladet. Tom = programmets typiske plan. */
  terminals?: BoardTerminalDef[];
  /** SPD: type. */
  spdType?: '1' | '1+2' | '2';
  /** Måler: Imax. Omskifter: In. */
  ratingA?: number;
  /** Måler/SPD: faser. */
  phases?: 1 | 3;
  /** Ekstra klemmer i den typiske plan. */
  aux?: BoardAux[];
  /** Effekttab (W) ved mærkestrøm fra databladet. */
  lossW?: number;
}

// --- Tavledesign -------------------------------------------------------------------

export type BoardItemKind =
  | 'hovedafbryder'
  | 'mcb'
  | 'rcbo'
  | 'rcd'
  | 'psu'
  | 'smart'
  | 'stik'
  | 'overspænding'
  | 'klemme'
  | 'n-skinne'
  | 'pe-skinne'
  | 'blind'
  | 'andet'
  | 'måler'
  | 'omskifter';

/** Klemmens rolle i komponenten (v0.32). */
export type BoardTermRole = 'ind' | 'ud' | 'kilde1' | 'kilde2' | 'fælles' | 'signal' | 'jord' | 'skinne';

/** Én klemme i komponentens klemmeplan (v0.32): påtrykt nummer/navn, side og hvilken leder der hører til. */
export interface BoardTerminalDef {
  /** Påtrykt nummer eller navn, fx '1', 'N', 'PE', '11', 'S0+'. */
  label: string;
  side: 'top' | 'bottom';
  /** Lederen, der hører til ('L' = en vilkårlig fase). Tom = hvad som helst (fx klemrække). */
  fn?: BoardWireKind;
  role?: BoardTermRole;
  /** Klemmer med samme forbindelse hænger sammen gennem komponenten, når den er slået til (fx 'p0' = pol 1 ind og ud). */
  link?: string;
  /** Største tværsnit, klemmen tager (mm²). */
  maxMm2?: number;
}

/** Ekstra klemmer: meldekontakt (11-12-14), S0-udgang eller Modbus. */
export type BoardAux = 'meld' | 'S0' | 'Modbus';

/** Komponent på en DIN-skinne i tavlen. */
export interface BoardItem {
  id: Id;
  kind: BoardItemKind;
  /** Række (0 = øverst). */
  row: number;
  /** Første modul (0 = længst til venstre). */
  pos: number;
  /** Bredde i moduler á 17,5 mm. */
  width: number;
  /** Antal poler/klemmer pr. side. */
  poles: number;
  label: string;
  /** Kobling til projektet (så den kan følge med, når projektet ændres). */
  groupId?: Id;
  rcdUnitId?: Id;
  dcSupplyId?: Id;
  smart?: { deviceId: Id; moduleId: Id };
  /** Mærkestrøm (A) til varmeberegning, hvis den ikke kommer fra projektet. */
  ratingA?: number;
  /** Effekttab (W) ved mærkestrøm – overstyrer tabelværdien. */
  lossW?: number;
  /** Tavlekomponent i projektet (SPD, bimåler eller omskifter, v0.32). */
  partId?: Id;
  /** Varen i kataloget, valgt i hånden i tavledesigneren (v0.32). */
  catalogId?: Id;
  /** Klemmeplanen fra varen i kataloget (kopi, holdes ajour automatisk). Mangler = programmets typiske plan. */
  terminals?: BoardTerminalDef[];
  /** Ekstra klemmer i den typiske plan (følger tavlekomponenten). */
  aux?: BoardAux[];
}

/** Tavlekomponenter, der ikke er grupper eller fejlstrømsafbrydere (v0.32). */
export type BoardPartKind = 'spd' | 'maaler' | 'omskifter';

/**
 * En tavlekomponent i projektet (v0.32): overspændingsbeskyttelse (SPD), bimåler på DIN-skinne eller
 * omskifter 1-0-2 mellem to forsyninger. Sættes i tavlen som en komponent med `partId`.
 */
export interface BoardPart {
  id: Id;
  kind: BoardPartKind;
  /** Betegnelse i tavlen, fx "SPD1", "M1", "Q1". */
  name: string;
  /** Varen i kataloget (navn, EL-nr., pris og klemmeplan). */
  catalogId?: Id;
  /** Bredde i moduler (mangler = typisk bredde). */
  width?: number;
  /** SPD: 1 = 1+1 (L+N), 3 = 3+1 (L1–L3+N). Måler: 1- eller 3-faset. */
  phases?: 1 | 3;
  /** SPD: type 1, 1+2 eller 2. */
  spdType?: '1' | '1+2' | '2';
  /** SPD: meldekontakt (11-12-14). */
  signal?: boolean;
  /** Måler: største strøm (Imax, A). Omskifter: mærkestrøm (In, A). */
  ratingA?: number;
  /** Måler: udgang til aflæsning. */
  output?: 'S0' | 'Modbus' | 'ingen';
  /** Måler: de grupper, den måler. Omskifter: grupperne på forsyning II (tom = hele tavlen). */
  groupIds?: Id[];
  /** Omskifter: antal poler (2 = L+N, 4 = 3 faser + N). */
  poles?: number;
  /** Omskifter: navnet på forsyning II, fx "Generator" eller "Batteri/inverter". */
  source2?: string;
  notes?: string;
}

export type BoardWireStyle = 'kanal' | 'bundt' | 'bag' | 'bue' | 'lige';
export type BoardWireKind = 'L' | 'L1' | 'L2' | 'L3' | 'N' | 'PE' | 'DC+' | 'DC-' | 'styring';

/** Endepunkt for en leder: klemme på en komponent eller ind/ud ved tavlens kant. */
export type BoardTerminal =
  | { itemId: Id; side: 'top' | 'bottom'; pole: number }
  | { edge: 'top' | 'bottom'; x: number; label?: string };

export interface BoardWire {
  id: Id;
  from: BoardTerminal;
  to: BoardTerminal;
  kind: BoardWireKind;
  crossSectionMm2: number;
  /** Egen stil for denne leder (ellers tavlens). */
  style?: BoardWireStyle;
  /** Knækpunkter sat i hånden (mm i tavlen). */
  waypoints?: Point[];
}

/** Kamskinne over klemmerne på en række. */
export interface BoardBusbar {
  id: Id;
  row: number;
  /** Første og sidste modul, skinnen dækker. */
  from: number;
  to: number;
  side: 'top' | 'bottom';
  phases: 1 | 3;
}

export interface BoardDesign {
  id: Id;
  name: string;
  rows: number;
  modulesPerRow: number;
  /** Afstand mellem DIN-skinnerne (mm). */
  railPitchMm: number;
  /** Afstand fra bagpladen til DIN-skinnens forside (mm) – plads til ledere bag skinnen. */
  railStandoffMm?: number;
  depthMm: number;
  material: 'plast' | 'metal';
  mounting: 'påvæg' | 'indbygget';
  /** Tavlens største effekttab efter databladet (W). */
  maxLossW?: number;
  ambientC: number;
  style: BoardWireStyle;
  /** Kabelkanaler mellem rækkerne og i siderne. */
  ducts: boolean;
  ductMm: number;
  items: BoardItem[];
  wires: BoardWire[];
  busbars: BoardBusbar[];
}

/** En lavvolt-strømforsyning (SELV/PELV) i tavlen, fx 24 V DC. */
export interface DcSupply {
  id: Id;
  /** Betegnelse i tavlen, fx "PSU1". */
  name: string;
  /** Udgangsspænding (V DC). */
  outputV: number;
  /** Mærkestrøm på udgangen (A). */
  ratedA: number;
  color: string;
  /** 230 V-gruppen, der føder forsyningen. */
  groupId?: Id;
  /** Tavlesymbolet, forsyningen sidder i (hvis der er flere tavler). */
  boardDeviceId?: Id;
  system: 'SELV' | 'PELV';
  /** Sikring på DC-siden (A), hvis der er en. */
  fuseA?: number;
  /** Virkningsgrad (0–1) til belastningen på 230 V-siden. Standard 0,88. */
  efficiency?: number;
  elNumber?: string;
  productName?: string;
  notes?: string;
}

export type BusType = '1-Wire' | 'RS485/Modbus' | 'I2C' | 'CAN' | 'Ethernet' | 'Digitalt signal' | 'Analogt signal' | 'Andet';

export interface RcdUnit {
  id: Id;
  /** Betegnelse i tavlen, fx "RCD1". */
  name: string;
  ratingA: number;
  ratingMa: number;
  type: 'AC' | 'A' | 'F' | 'B';
  poles: number;
}

/** Grossist (fase 4): Lemvigh-Müller, Solar eller Brdr. Dahl. */
/** Forhandlerens id i prisbogen ('lm', 'solar', 'dahl' eller en egen forhandler, v0.31). */
export type SupplierKey = string;

/** En pris hos én forhandler (samme form som prisbogens). */
export interface ItemQuote {
  /** Nettopris ekskl. moms pr. enhed (kr.). */
  price: number;
  /** ÅÅÅÅ-MM-DD. */
  date: string;
  source: 'manuel' | 'import' | 'auto';
  unit?: string;
}

export interface MaterialLineOverride {
  elNumber?: string;
  name?: string;
  hidden?: boolean;
  /** Varen er låst til denne grossist (ellers bruges den billigste pris). */
  supplier?: SupplierKey;
  /** Pris (kr. ekskl. moms) skrevet i hånden på en linje uden EL-nr. – gælder kun projektet. */
  price?: number;
  /** Direkte links til varen hos grossisterne (linjer uden EL-nr.; ellers ligger de i prisbogen). */
  links?: Partial<Record<SupplierKey, string>>;
  /** EAN-nummer (samme hos alle grossister). */
  ean?: string;
  /**
   * Rettelserne (navn, EL-nr., EAN, links, pris) gælder kun dette projekt (v0.23). Ellers ligger de i varekataloget
   * og gælder alle projekter; projektfiler fra før v0.23 flyttes ind i kataloget, når de åbnes.
   */
  local?: boolean;
}

export interface ExtraMaterial {
  id: Id;
  elNumber: string;
  name: string;
  quantity: number;
  unit: string;
  supplier?: SupplierKey;
  /** Pris (kr. ekskl. moms), når linjen ikke har et EL-nr. */
  price?: number;
  links?: Partial<Record<SupplierKey, string>>;
  ean?: string;
  /** Etape (v0.28); mangler = det fælles. */
  stageId?: Id;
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
  /** Oplysninger om bygningen til regeltjekket (fase 3). */
  building?: BuildingSettings;
}

export interface BuildingSettings {
  /** Ny installation eller ændring/udvidelse af eksisterende (BEK 1082 kap. 4 og 5). */
  installation: 'ny' | 'ændring';
  /** Bygningstype – boligreglerne i BEK 1082 §§ 52–58 gælder for boliger. */
  kind: 'enfamiliehus' | 'lejlighed' | 'fritidshus' | 'andet';
  /** Samlet boligareal efter BBR (m²) til § 56. Hvis undefined: summen af tegnede rum. */
  dwellingAreaM2?: number;
  /** Boligen er opført efter 1. juli 2017 (§ 54, stk. 3). */
  builtAfter2017?: boolean;
}

export type ChecklistStatus = 'ok' | 'mangler' | 'ikke relevant';

export interface ChecklistEntry {
  status: ChecklistStatus | null;
  note?: string;
  date?: string;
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
  /** Rumplan: rum med indvendige mål, som vægge og rum beregnes ud fra. */
  plan?: RoomPlan;
  /** Saddeltag med gitterspær over arkets ydervægge (v0.12). */
  roof?: Roof;
  /** Inventar: køkkenskabe, bordplader, bad, garderobe … (v0.15). */
  furniture?: FurnitureRun[];
}

export type FurnitureKind = 'underskab' | 'overskab' | 'hoejskab' | 'oe' | 'vaskeskab' | 'spejlskab' | 'fri';
export type FurnitureContent =
  | 'skuffer'
  | 'låger'
  | 'åben'
  | 'pasliste'
  | 'opvasker'
  | 'ovn'
  | 'mikro'
  | 'kogeplade'
  | 'vask'
  | 'køleskab'
  | 'fryser'
  | 'emhætte'
  | 'vaskemaskine'
  | 'tørretumbler';

export interface FurnitureModule {
  widthMm: number;
  content: FurnitureContent;
}

/**
 * En række inventar (fx underskabe med bordplade langs en væg). Bagkanten starter i (x, y) og går i retningen
 * `rotationDeg`; dybden går til den side, `side` angiver (1 = venstre for retningen set ovenfra med y nedad).
 * Længden er summen af modulernes bredder.
 */
export interface FurnitureRun {
  id: Id;
  kind: FurnitureKind;
  name?: string;
  x: number;
  y: number;
  rotationDeg: number;
  side: 1 | -1;
  depthMm: number;
  /** Korpusets underkant og overkant over gulv (mm). Underskab: sokkel → korpus (uden bordplade). */
  bottomMm: number;
  topMm: number;
  /** Bordplade (underskab, ø, vaskeskab): tykkelse i mm. 0/undefined = ingen. */
  worktopMm?: number;
  modules: FurnitureModule[];
}

/** Hvor et symbol sidder ved inventaret; højden følger inventaret (undtagen 'fri'). */
export type FurniturePlace = 'over-bord' | 'under-bordkant' | 'i-underskab' | 'i-overskab' | 'i-hoejskab' | 'under-overskab' | 'oven-paa' | 'fri';

export type RoofCovering = 'tegl' | 'betontagsten' | 'fibercement' | 'tagpap' | 'stål';
export type SoffitKind = 'vandret' | 'skrå' | 'åben';

/**
 * Saddeltag med gitterspær. Omridset følger ydervæggenes yderside (rektangel);
 * spær, kip og udhæng beregnes ud fra målene her (src/roof/geometry.ts).
 */
export interface Roof {
  kind: 'saddeltag';
  truss: 'gitterspær';
  /** Kippens retning på tegningen: 'auto' = langs bygningens lange side. */
  ridge: 'auto' | 'x' | 'y';
  /** Taghældning i grader. */
  pitchDeg: number;
  /** Udhæng ved tagfoden (vandret fra murens yderside til sternbrættet), mm. */
  eaveOverhangMm: number;
  /** Udhæng ved gavlene, mm. */
  gableOverhangMm: number;
  /** Største afstand mellem spærene (c/c), mm. Spærene fordeles jævnt mellem gavlene. */
  trussSpacingMm: number;
  /** Overflangens højde (fx 45 × 120), mm. */
  topChordMm: number;
  /** Underflangens højde, mm. */
  bottomChordMm: number;
  /** Spærenes bredde (tykkelse), mm. */
  chordWidthMm: number;
  /** Fra loftsfladen op til underflangens underside (forskalling + loftsbeklædning), mm. */
  ceilingBuildUpMm: number;
  /** Udhængsbeklædning: vandret, skrå (under spærene) eller åben (synlige spærender). */
  soffit: SoffitKind;
  covering: RoofCovering;
}

/** Hvor et symbol sidder i forhold til taget. 'ingen' = aldrig automatisk i udhænget. */
export type RoofMount = 'underflange' | 'overflange' | 'udhæng' | 'ingen';

export type PlanSide = 'n' | 's' | 'e' | 'w';
export type PlanAlign = 'start' | 'end' | 'center' | 'offset' | 'free';

export interface PlanRoom {
  id: Id;
  name: string;
  type: RoomType;
  /** Indvendig bredde (vandret på tegningen, vest–øst), mm. */
  widthMm: number;
  /** Indvendig dybde (lodret på tegningen, nord–syd), mm. */
  depthMm: number;
  /** L-form: et ekstra rektangel ud fra en af siderne (uden væg imellem). */
  ext?: {
    side: PlanSide;
    /** Længde langs siden (mm). */
    lengthMm: number;
    /** Hvor langt det stikker ud (mm). */
    depthMm: number;
    align: 'start' | 'end';
  };
  /** Id på det rum på arket, der er lavet ud fra planen. */
  roomId?: Id;
  /**
   * Væggen på sider uden nabo-rum (v0.21): fx en indervæg mod et rum tegnet i fri hånd. Nøgle 'n'/'s'/'e'/'w'
   * for rummet og 'ext-n' osv. for L-delen. Mangler: ydervæg med planens tykkelse.
   */
  sideWalls?: Record<string, PlanSideWall>;
}

/** Vægtype (og evt. låst tykkelse) på en side af et rum i rumplanen. */
export interface PlanSideWall {
  kind: WallKind;
  lockedMm?: number;
}

/** Placering af et rum (b) i forhold til et andet (a), med væggen imellem. */
export interface PlanLink {
  id: Id;
  /** Celle-id: rummets id, eller rummets id + ':ext' for L-tilbygningen. */
  a: string;
  b: string;
  side: PlanSide;
  align: PlanAlign;
  offsetMm?: number;
  wallKind: WallKind;
  /** Låst tykkelse (mm). Hvis undefined: beregnes. */
  lockedMm?: number;
}

export interface RoomPlan {
  rooms: PlanRoom[];
  links: PlanLink[];
  /** Standard tykkelse for indervægge (mm) – bruges som udgangspunkt. */
  interiorMm: number;
  /** Ydervæggenes tykkelse (mm). Beregnes, hvis udvendige mål er angivet og den ikke er låst. */
  exteriorMm: number;
  exteriorLocked?: boolean;
  /** Husets udvendige mål (mm), hvis kendt. */
  outerWidthMm?: number;
  outerDepthMm?: number;
  /** Huset er rektangulært udvendigt (facaderne flugter). */
  rectangular: boolean;
  /** Placering af første rums indvendige nordvestlige hjørne. */
  origin: Point;
  /** Vægge lavet ud fra planen (erstattes ved hver opdatering). */
  wallIds: Id[];
  /** Rummenes indvendige rektangler ved seneste opdatering (til at flytte indhold med). */
  cells?: Record<string, { x: number; y: number; w: number; d: number }>;
  /** Hvor hver planvæg kommer fra: 'link:<id>' eller 'side:<celle>:<side>' (v0.21). */
  wallRefs?: Record<Id, string[]>;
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
  /** Væggen er lavet ud fra rumplanen. */
  fromPlan?: boolean;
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
  | 'loft'
  | 'badekar'
  | 'brusebassin';

export interface Room {
  id: Id;
  name: string;
  type: RoomType;
  points: Point[];
  /** Placering af rumnavn (relativt til tyngdepunkt). Hvis undefined: tyngdepunkt. */
  labelOffset?: Point;
  ceilingHeightMm?: number;
  /** Rum tegnet i fri hånd med vægge udenom (v0.21): vægge, der hører til rummet. */
  wallIds?: Id[];
  /** Rum tegnet i fri hånd op ad rumplanen: følger planens side, når planen ændres. face/along = sidens ydre flade og start ved sidste opdatering. */
  anchor?: { cell: string; side: PlanSide; face: number; along: number };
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
  /** Smarthome-moduler, der sidder i/bag symbolet (fx Shelly bag en afbryder). */
  smart?: SmartModule[];
  /** Lavvolt: forsyningen, symbolet får strøm fra. */
  dcSupplyId?: Id;
  /** Lavvolt: styringen (fx ESP32/PLC), sensoren er tilsluttet. */
  controllerId?: Id;
  /** Fysisk opbygning: indsats, tangent, ramme og underlag (v0.11). */
  assembly?: DeviceAssembly;
  /** Sidder på et spær (under- eller overflange) eller i udhænget (v0.12). Højden følger taget. */
  roofMount?: RoofMount;
  /** Sidder ved inventaret (fx over bordpladen); højden følger inventaret (v0.15). */
  furniturePlace?: FurniturePlace;
  /** Ledernes forbindelser i symbolet, rettet i hånden (v0.16). Mangler: forbindes automatisk. */
  wiring?: DeviceWiring;
  /** Afbryder: lamper/udtag, den styrer (udgang 1). Mangler: udledes automatisk. */
  controls?: Id[];
  /** Krone-/serieafbryder: lamper på udgang 2. */
  controls2?: Id[];
  /** Ekstra indsatser med funktion (afbrydere): lamper, de styrer – pr. indsats-uid (v0.19). */
  unitControls?: Record<string, { controls?: Id[]; controls2?: Id[] }>;
  /** Varen i kataloget (v0.18): data og dele følger varen, når den rettes. */
  catalogId?: Id;
  /** Felter rettet i hånden på dette symbol (følger ikke varen): CatalogPropKey eller 'product' (EL-nr./dele). */
  catalogLocal?: string[];
  /** Etape valgt i hånden (v0.28); mangler = rummets etape. 'faelles' = det fælles. */
  stageId?: Id;
}

/** Hvor en lederende er forbundet i symbolet: 'T:<klemme>', 'J:<samleklemme>', 'M:<modul>:<klemme>' eller 'X' (isoleret/reserve). */
export interface WireEnd {
  cableId: Id;
  core: number;
  to: string;
}

export interface WireJunction {
  id: Id;
  label: string;
}

export interface DeviceWiring {
  ends: WireEnd[];
  junctions: WireJunction[];
  /** Lus/forbindelser i dåsen mellem to klemmer (fx Shelly-udgang → lampens L). */
  bridges?: [string, string][];
}

export type CoreColor = 'brun' | 'blå' | 'gulgrøn' | 'sort' | 'grå' | 'hvid' | 'rød' | 'orange';

/** En leder i et kabel (farve, evt. ommærkning, reserve). */
export interface CableCore {
  color: CoreColor;
  /** Ommærket (tape) til denne farve, fx blå brugt som tilbageleder → 'brun'. */
  mark?: CoreColor;
  /** Ubrugt leder, isoleret i begge ender. */
  spare?: boolean;
}

export type SeriesId = 'fuga' | 'opus' | 'elko' | 'exxact' | 'generisk';
/** En indsats' funktion med egne klemmer (v0.19): afbrydere og stikkontakter i en samlet komponent. */
export type InsertFn = 'switch1' | 'switch2pol' | 'korr' | 'kryds' | 'krone' | 'push' | 'dimmer' | 'pir' | 'socket' | 'socket-noearth';
/** Dele i en komponent. 'teknik' = teknikramme mellem dåse og indsatser (v0.33). */
export type AssemblyRole = 'indsats' | 'tangent' | 'ramme' | 'underlag' | 'blind' | 'teknik';
/** Underlag/dåse. 'forfra' = forfradåse til montering forfra i en eksisterende væg (v0.33). */
export type MountKind = 'indmuring' | 'forfra' | 'hulmur' | 'panel' | 'påvæg';
export type InsertFace = 'stik' | 'stik-jord' | 'stik-usb' | 'stik-ip44' | 'shaver' | 'afbryder' | 'tryk' | 'dæmper' | 'data' | 'antenne' | 'andet';

export interface AssemblyPart {
  role: AssemblyRole;
  name: string;
  elNumber?: string;
  /** Antal (fx 2 indsatser i en dobbelt stikkontakt). */
  qty?: number;
  /** Indsats/tangent/blind: bredde i moduler. Ramme: plads i moduler i alt. */
  modules?: number;
  /** Indsatsens udseende i 3D. */
  face?: InsertFace;
  /** Underlag/dåse: hvordan den sidder. */
  mount?: MountKind;
  /** Ramme: antal pladser (dåser). */
  positions?: number;
  /** Indsats: hvilken plads (dåse) i rammen den sidder i (0 = første). Mangler: fyldes i rækkefølge. */
  column?: number;
  /** Indsats med egen funktion og egne klemmer (fx afbryderen i en stikkontakt-komponent). Mangler: kun materiel. */
  fn?: InsertFn;
  /** Fast id for indsatsen med funktion (bruges i klemmer, stillinger og "styrer"). */
  uid?: string;
  /** Indsats med funktion: egen gruppe (fx stik på gr. 3 og afbryder på lysgruppen, v0.26). Mangler: symbolets gruppe. */
  groupId?: Id;
  /** Indsats med funktion: symbolet, den kom fra ved "Saml til ét symbol" (bruges af "Gør til eget symbol", v0.26). */
  fromSymbolId?: string;
}

export interface DeviceAssembly {
  series: SeriesId;
  parts: AssemblyPart[];
  /** Indsatserne i en plads: under hinanden (dansk standard, vandret vippe) eller ved siden af hinanden. */
  insertDir?: 'lodret' | 'vandret';
  /** Pladserne (dåserne) i rammen: ved siden af hinanden eller under hinanden. */
  arrange?: 'vandret' | 'lodret';
  /** Én komplet vare med ramme og dåse (fx påvægs-stikkontakt) – der mangler ikke dele (v0.18). */
  complete?: boolean;
  /** Flere symboler i samme ramme. Rammen og underlaget ligger på "leader". */
  combo?: { id: Id; index: number; leader: boolean; orientation: 'vandret' | 'lodret'; count?: number };
}

export interface SmartChannel {
  /** Symboler (lamper, udtag …) som kanalen styrer. */
  loadDeviceIds: Id[];
  label?: string;
}

export interface SmartInput {
  /** Afbryder/tryk, der er forbundet til indgangen. */
  switchDeviceId?: Id;
  mode?: 'afbryder' | 'tryk';
}

export interface SmartModule {
  id: Id;
  productId: string;
  /** Navn i appen, fx "Stue loft". */
  name?: string;
  channels: SmartChannel[];
  inputs: SmartInput[];
  /** Der er ført nul frem til dåsen. */
  neutralAvailable?: boolean;
  /** Energimåler: måler hovedforsyningen. */
  measuresSupply?: boolean;
  /** Energimåler: grupper der måles. */
  measuresGroupIds?: Id[];
  notes?: string;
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
  /** Stikkontaktens mærkestrøm (A) – til BEK 1082 § 45. Hvis undefined: 13 A antages for almindelige stikkontakter. */
  ratedCurrentA?: number;
  /** Forsynet ved SELV/PELV (ekstra lav spænding). */
  selv?: boolean;
  /** Lavvolt: strømforbrug (mA) ved forsyningsspændingen. */
  currentMa?: number;
  /** Lavvolt: mindste driftsspænding (V). */
  minVoltageV?: number;
  /** Lavvolt: indgang/port på styringen, fx "GPIO4" eller "DI3". */
  port?: string;
  /** Styring: type, fx ESP32, Raspberry Pi eller PLC. */
  controllerType?: string;
  /** Indbygningsdybde (fx spot i udhænget), mm. */
  recessDepthMm?: number;
  /**
   * Typisk effekt (W), fx gennemsnit over et vaskeprogram. Gruppens belastning Ib regnes af den;
   * `powerW` er den største effekt. Hvis undefined: maks. × procent fra tabellen 'typisk-effekt'.
   */
  typicalPowerW?: number;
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
  /** Ydre diameter (mm) til kanalers og rørs fyldning. Hvis undefined: skønnes ud fra ledere og tværsnit. */
  outerDiameterMm?: number;
}

/** Kanal og rør for et kabel (v0.14). */
export interface CableContainment {
  /** Kabelkanalens størrelse, fx '20×40'. Hvis undefined: automatisk (mindste, der kan rumme kablerne). */
  ductSize?: string;
  /** Installationsrørets udvendige Ø (mm). Hvis undefined: 20 mm. */
  conduitMm?: number;
  /** Røret ligger synligt på overfladen (rørclips). */
  conduitSurface?: boolean;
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
  /** Kabelkanal/installationsrør (v0.14). */
  containment?: CableContainment;
  /** Ledernes farver og ommærkning, rettet i hånden (v0.16). Mangler: standardfarver. */
  cores?: CableCore[];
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
  /** Jordkabel: dybde under færdigt terræn (mm) – BEK 1082 § 41. */
  burialDepthMm?: number;
  /** Jordkabel: mekanisk beskyttelse/markering – BEK 1082 § 41. */
  groundProtection?: 'rør' | 'U-profil' | 'dækplade' | 'markeringsbånd' | 'ingen';
  /** Lavvolt: kablet fører strøm fra denne forsyning. */
  dcSupplyId?: Id;
  /** Lavvolt: bus/signal i kablet. */
  bus?: BusType;
  label: string;
  notes?: string;
  /** Etape valgt i hånden (v0.28); mangler = symbolets i den ende, der er længst fra tavlen. */
  stageId?: Id;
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
  /** Tekst på gruppefortegnelsen og i brugervejledningen (v0.29). Tom = programmets beskrivelse af, hvad gruppen forsyner. */
  directoryText?: string;
  /** Hvor meget gruppen bruges – til tabet i kablerne under Kabelvalg (v0.30). Mangler: tabellens driftstimer. */
  usage?: GroupUsage;
}

/** Driftstid: timer pr. år ved typisk effekt, eller årligt forbrug i kWh. Uden værdi: tabellens forslag (timer). */
export interface GroupUsage {
  kind: 'timer' | 'kwh';
  value?: number;
}

export type CircuitKind = 'belysning' | 'stikkontakter' | 'fast tilslutning' | 'motor' | 'varme' | 'andet';

/** Alle elementtyper på et ark, til markering. */
export type ItemKind = 'wall' | 'opening' | 'room' | 'device' | 'cable' | 'text' | 'dimension' | 'furniture';

export interface ItemRef {
  kind: ItemKind;
  id: Id;
}
