import { create } from 'zustand';
import { applyUiSize, readUiSize, saveUiSize, type UiSize } from './uiSize';
import { applyTheme, isDark, readTheme, saveTheme, type Theme, type ThemePrefs } from './theme';
import { readTextPrefs, saveTextPrefs, toggleText, type TextKinds } from './drawText';
import { readProblemView, saveProblemView, type ProblemView } from './problemView';
import type { FurnitureKind, ItemKind, ItemRef, Point, WallKind } from '../model/types';
import { EMPTY_FILTER, type DrawingFilter } from '../filter/types';
import { NO_FADE, reveal, type FadeState } from '../filter/fade';

export type ToolId =
  | 'select'
  | 'pan'
  | 'wall'
  | 'door'
  | 'window'
  | 'room'
  | 'device'
  | 'builder'
  | 'cable'
  | 'text'
  | 'dimension'
  | 'calibrate'
  | 'plan'
  | 'furniture';

/**
 * Værktøjet "Hus" (v0.26): fire tegneværktøjer (rumplan, rum, væg, kalibrér) samlet under én knap. Måden vælges
 * øverst; genvejstasterne P, U, W og L virker stadig.
 */
export type HouseMode = 'plan' | 'fri' | 'vaegge' | 'underlag' | 'rum';
export const HOUSE_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>(['plan', 'room', 'wall', 'calibrate']);

/** Hvilken måde under "Hus" der er i brug (null = et andet værktøj). */
export function houseModeOf(s: { tool: ToolId; roomMode: 'klik' | 'hjørner'; roomWalls: boolean }): HouseMode | null {
  switch (s.tool) {
    case 'plan':
      return 'plan';
    case 'wall':
      return 'vaegge';
    case 'calibrate':
      return 'underlag';
    case 'room':
      return s.roomMode === 'hjørner' && s.roomWalls ? 'fri' : 'rum';
    default:
      return null;
  }
}

export interface Viewport {
  /** Verdens-koordinat i øverste venstre hjørne af lærredet. */
  x: number;
  y: number;
  /** Skærm-pixel pr. verdens-mm. */
  zoom: number;
}

export type LayerId = 'underlay' | 'grid' | 'rooms' | 'zones' | 'walls' | 'furniture' | 'roof' | 'cables' | 'devices' | 'texts' | 'dimensions';

export type RightPanelTab = 'egenskaber' | 'rumplan' | 'grupper' | 'projekt';
/** Faner i Egenskaber for symboler (v0.24). Den valgte fane huskes fra symbol til symbol. */
export type PropsTab = 'generelt' | 'komponenter' | 'ledere' | 'smart' | 'vare';

export type ViewMode = '2d' | 'split' | '3d';

/** Kabelvalg: gruppe, tværsnit der prøves, og om kablerne er nye eller skal skiftes ud. */
export interface CableChoiceState {
  groupId: string;
  sizes: Record<string, number>;
  mode: 'nyt' | 'udskiftning';
  /** Andre udgifter ved udskiftning (kr. inkl. moms). */
  extraKr: number;
}

/** Programmets hovedsider. */
export type Section =
  | 'tegning'
  | 'tavle'
  | 'tavledesign'
  | 'stroemveje'
  | 'fortegnelse'
  | 'kabelvalg'
  | 'materialer'
  | 'priser'
  | 'katalog'
  | 'sammenlign'
  | 'tilbud'
  | 'regler'
  | 'maaleskema'
  | 'dokumentation'
  | 'tabeller'
  | 'data';

export interface View3DOptions {
  /** Gennemsigtige vægge, så kabler i væggene kan ses. */
  xray: boolean;
  /** Vis alle etager stablet, ellers kun det aktive ark. */
  allFloors: boolean;
  rooms: boolean;
  labels: boolean;
  zones: boolean;
  /** Tagdækningen: vist, gennemsigtig eller skjult. */
  roof: 'vis' | 'gennemsigtig' | 'skjul';
  /** Gitterspærene. */
  trusses: boolean;
  /** Gavltrekanter, rem, sternbræt og udhængsbeklædning. */
  roofTrim: boolean;
}

interface EditorState {
  activeSheetId: string | null;
  tool: ToolId;
  selection: ItemRef[];
  viewport: Viewport;
  canvasSize: { w: number; h: number };
  snapGrid: boolean;
  snapObjects: boolean;
  ortho: boolean;
  layers: Record<LayerId, boolean>;
  activeSymbolId: string;
  activeCablePresetId: string;
  activeWallKind: WallKind;
  wallThicknessMm: number;
  /** Tegn vægge som linjer (kæde) eller som rektangel (4 vægge). */
  wallMode: 'linje' | 'rektangel';
  /** Rum-værktøj: klik inde mellem vægge, eller tegn hjørnerne selv. */
  roomMode: 'klik' | 'hjørner';
  /** Rum i fri hånd (hjørner = indvendige mål): læg vægge udenom (v0.21). */
  roomWalls: boolean;
  /** Væg-værktøjet: længder til væggens midte eller inderside (v0.21). */
  wallMeasure: 'midte' | 'inderside';
  /** Sidst brugte måde under "Hus" (knappen vælger den igen). */
  houseMode: HouseMode;
  doorWidthMm: number;
  windowWidthMm: number;
  hingeRight: boolean;
  /** Tekststørrelse for nye tekster (null = projektets standard). */
  textSizeMm: number | null;
  activeGroupId: string | null;
  /** Farv kabler og symboler efter gruppe. */
  colorByGroup: boolean;
  /** Teksterne på tegningen (v0.36): navne, gruppenumre, rumnavne, kabelbetegnelser …; huskes. */
  text: TextKinds;
  /** Det, der vistes, før al tekst blev skjult. */
  textBefore: TextKinds | null;
  /** Menuen "Tekst ▾" i statuslinjen er åben. */
  textMenu: boolean;
  /** Regeltjekkets fejl og advarsler på tegningen: mærker og liste (v0.37); huskes. */
  problems: ProblemView;
  /** Tekst og knapper: kompakt, normal eller stor (v0.37). */
  uiSize: UiSize;
  /** Lyst, mørkt eller som Windows (v0.39); `dark` = det, der vises nu. */
  theme: Theme;
  whitePaper: boolean;
  dark: boolean;
  rightTab: RightPanelTab;
  propsTab: PropsTab;
  /** Højre panels bredde i px (træk i venstre kant; huskes). */
  rightWidth: number;
  /** Højre panel skjult, så tegningen får hele bredden (F4). */
  rightHidden: boolean;
  cursorWorld: Point | null;
  statusMessage: string | null;
  showHelp: boolean;
  /** Søgevinduet (Ctrl+K, v0.25). */
  showSearch: boolean;
  /** Vinduet "Hvad er nyt" (v0.25). */
  showWhatsNew: boolean;
  /** Noget, søgningen har bedt en side om at vise (regel, tabel eller hjælpeemne): rul hen til det og fold det ud. */
  focusTarget: { kind: 'rule' | 'table' | 'help'; id: string } | null;
  /** Vis en komponent eller leder i tavledesigneren (fra regeltjekket, v0.32). */
  boardFocus: { boardId: string; itemId?: string; wireId?: string } | null;
  showPrint: boolean;
  viewMode: ViewMode;
  view3d: View3DOptions;
  section: Section;
  /** Vælg et symbol på tegningen til en smarthome-kanal eller -indgang. */
  smartPick: { hostId: string; moduleId: string; target: 'last' | 'indgang' | 'styring' | 'sensor'; index: number } | null;
  /** Lavvolt-forsyning, som nye lavvolt-symboler og -kabler får. */
  activeDcSupplyId: string | null;
  /** Nye symboler (ikke vægmonterede) inde i huset under et tag: i rummet eller på spærene. */
  roofPlace: 'rum' | 'underflange' | 'overflange';
  /** Simuleret strøm: afbrydernes stilling og slåede sikringer (v0.16). */
  sim: { on: boolean; switches: Record<string, number>; mcbOff: string[] };
  /** Forbindelsesvinduet er åbent for dette symbol. */
  wiringDeviceId: string | null;
  /** Filter på tegningen: vis kun bestemte kabler, symboler, grupper eller materialelinjer (v0.17). */
  filter: DrawingFilter;
  /** Dæmpet og skjult i hånden (v0.40): kun visningen, pr. ark; alt vises igen, når projektet åbnes. */
  fade: FadeState;
  /** Filterpanelet er åbent. */
  showFilter: boolean;
  /** Katalogvare valgt under "Mine varer" – bruges, når symbolet sættes ind (v0.18). */
  activeCatalogId: string | null;
  /** Varen, der er åben på katalogsiden. */
  catalogItemId: string | null;
  /** Varer: kortet "Forhandlere" er foldet ud (v0.31). */
  suppliersOpen: boolean;
  /** Materialelistens udsnit: '' = hele projektet, et ark-id eller 'etape:<id>' (v0.28). */
  materialsScope: string;
  /** Kabelvalg (v0.30): valgt gruppe og de tværsnit, der prøves (pr. kabel-id) – huskes, mens programmet kører. */
  cableChoice: CableChoiceState;
  /** Inventar-værktøjet: type, række eller enkelt modul, og modulbredde. */
  furnitureKind: FurnitureKind;
  furnitureMode: 'række' | 'modul';
  furnitureModuleMm: number;

  setTool: (tool: ToolId) => void;
  /** Vælg en måde under "Hus" (sætter værktøjet og rum-indstillingerne). */
  setHouseMode: (mode: HouseMode) => void;
  setSelection: (sel: ItemRef[]) => void;
  addToSelection: (refs: ItemRef[]) => void;
  toggleSelection: (ref: ItemRef) => void;
  clearSelection: () => void;
  setViewport: (vp: Viewport) => void;
  setCanvasSize: (w: number, h: number) => void;
  setActiveSheet: (id: string) => void;
  set: (partial: Partial<EditorState>) => void;
  toggleLayer: (id: LayerId) => void;
}

/** Standardbredde for højre panel (dobbeltklik på kanten nulstiller). */
export const RIGHT_PANEL_WIDTH = 320;
const PANEL_KEY = 'stromlinje.panel.v1';

/** Panelets bredde og skjult/vist huskes i browserlageret (kun en bekvemmelighed – virker også uden). */
const panelPrefs: { width?: number; hidden?: boolean } = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(PANEL_KEY) ?? '{}');
    return { width: typeof v.width === 'number' && v.width > 0 ? v.width : undefined, hidden: v.hidden === true };
  } catch {
    return {};
  }
})();

export function savePanelPrefs(width: number, hidden: boolean) {
  try {
    localStorage.setItem(PANEL_KEY, JSON.stringify({ width: Math.round(width), hidden }));
  } catch {
    /* ikke vigtigt */
  }
}

const themePrefs = readTheme();
const textPrefs = readTextPrefs();

export const useEditor = create<EditorState>((set, get) => ({
  activeSheetId: null,
  tool: 'select',
  selection: [],
  viewport: { x: -1000, y: -1000, zoom: 0.08 },
  canvasSize: { w: 800, h: 600 },
  snapGrid: true,
  snapObjects: true,
  // Vægge, kabler, rum og mål låses til vandret/lodret fra start (v0.20); Shift giver 15°-trin.
  ortho: true,
  layers: {
    underlay: true,
    grid: true,
    rooms: true,
    zones: true,
    walls: true,
    furniture: true,
    roof: true,
    cables: true,
    devices: true,
    texts: true,
    dimensions: true,
  },
  activeSymbolId: 'stik-2j',
  activeCablePresetId: 'pvik-3g1.5',
  activeWallKind: 'indervæg',
  wallThicknessMm: 110,
  wallMode: 'linje',
  roomMode: 'klik',
  roomWalls: false,
  wallMeasure: 'midte',
  houseMode: 'plan',
  doorWidthMm: 900,
  windowWidthMm: 1200,
  hingeRight: false,
  textSizeMm: null,
  activeGroupId: null,
  colorByGroup: true,
  text: textPrefs.now,
  textBefore: textPrefs.before,
  textMenu: false,
  problems: readProblemView(),
  uiSize: readUiSize(),
  theme: themePrefs.theme,
  whitePaper: themePrefs.whitePaper,
  dark: isDark(themePrefs.theme),
  rightTab: 'egenskaber',
  propsTab: 'generelt',
  rightWidth: panelPrefs.width ?? RIGHT_PANEL_WIDTH,
  rightHidden: panelPrefs.hidden ?? false,
  cursorWorld: null,
  statusMessage: null,
  showHelp: false,
  showSearch: false,
  showWhatsNew: false,
  focusTarget: null,
  boardFocus: null,
  showPrint: false,
  viewMode: '2d',
  section: 'tegning',
  smartPick: null,
  activeDcSupplyId: null,
  roofPlace: 'rum',
  sim: { on: false, switches: {}, mcbOff: [] },
  wiringDeviceId: null,
  filter: EMPTY_FILTER,
  fade: NO_FADE,
  showFilter: false,
  activeCatalogId: null,
  catalogItemId: null,
  suppliersOpen: false,
  materialsScope: '',
  cableChoice: { groupId: '', sizes: {}, mode: 'nyt', extraKr: 0 },
  furnitureKind: 'underskab',
  furnitureMode: 'række',
  furnitureModuleMm: 600,
  view3d: { xray: false, allFloors: false, rooms: true, labels: true, zones: true, roof: 'gennemsigtig', trusses: true, roofTrim: true },

  setTool: (tool) => {
    // Tegneværktøjer virker i 2D; skift til delt visning, hvis kun 3D vises.
    const viewMode = get().viewMode === '3d' && tool !== 'select' && tool !== 'pan' ? 'split' : get().viewMode;
    const houseMode = houseModeOf({ ...get(), tool }) ?? get().houseMode;
    set({ tool, statusMessage: null, viewMode, houseMode, ...(tool === 'plan' ? { rightTab: 'rumplan' as const } : {}) });
    // En ny tekst skal kunne ses, når den er skrevet
    if (tool === 'text' && !get().text.notes) setDrawText({ notes: true });
  },
  setHouseMode: (mode) => {
    // Rum ved klik: start med "Klik i rummet" (har man valgt "Hjørner" til et badekar, beholdes det)
    if (mode === 'rum' && houseModeOf(get()) !== 'rum') set({ roomMode: 'klik' });
    if (mode === 'rum') set({ roomWalls: false });
    if (mode === 'fri') set({ roomMode: 'hjørner', roomWalls: true });
    const tool: ToolId = mode === 'plan' ? 'plan' : mode === 'vaegge' ? 'wall' : mode === 'underlag' ? 'calibrate' : 'room';
    get().setTool(tool);
  },
  // Bliver noget skjult markeret (søgning, "Vis", en fejl i regeltjekket), kommer det frem igen (v0.40)
  setSelection: (selection) => set({ selection, fade: reveal(get().fade, get().activeSheetId, selection) }),
  addToSelection: (refs) => {
    const cur = get().selection;
    const key = (r: ItemRef) => r.kind + ':' + r.id;
    const seen = new Set(cur.map(key));
    set({ selection: [...cur, ...refs.filter((r) => !seen.has(key(r)))] });
  },
  toggleSelection: (ref) => {
    const cur = get().selection;
    const exists = cur.some((r) => r.kind === ref.kind && r.id === ref.id);
    set({ selection: exists ? cur.filter((r) => !(r.kind === ref.kind && r.id === ref.id)) : [...cur, ref] });
  },
  clearSelection: () => set({ selection: [] }),
  setViewport: (viewport) => {
    // Beskyt mod ugyldig zoom (fx fra et skjult lærred).
    if (!(viewport.zoom > 0) || !Number.isFinite(viewport.zoom) || !Number.isFinite(viewport.x) || !Number.isFinite(viewport.y)) return;
    set({ viewport });
  },
  setCanvasSize: (w, h) => set({ canvasSize: { w, h } }),
  setActiveSheet: (id) => set({ activeSheetId: id, selection: [] }),
  set: (partial) => set(partial),
  toggleLayer: (id) => set({ layers: { ...get().layers, [id]: !get().layers[id] } }),
}));

export const isSelected = (sel: ItemRef[], kind: ItemKind, id: string) => sel.some((r) => r.kind === kind && r.id === id);

/** Vis/skjul højre panel (F4, knappen i panelet, og når noget skal rettes under Egenskaber). */
export function setRightHidden(hidden: boolean) {
  const ed = useEditor.getState();
  if (ed.rightHidden !== hidden) ed.set({ rightHidden: hidden });
  savePanelPrefs(ed.rightWidth, hidden);
}

/** Vis/skjul en eller flere slags tekst på tegningen (huskes). */
export function setDrawText(patch: Partial<TextKinds>) {
  const ed = useEditor.getState();
  const text = { ...ed.text, ...patch };
  ed.set({ text });
  saveTextPrefs(text, ed.textBefore);
}

/** Vis/skjul al tekst på tegningen (Shift+T og knappen "Tekst" i statuslinjen). */
export function toggleDrawText() {
  const ed = useEditor.getState();
  const t = toggleText(ed.text, ed.textBefore);
  ed.set({ text: t.now, textBefore: t.before });
  saveTextPrefs(t.now, t.before);
}

/** Vis/skjul fejl og advarsler på tegningen, eller fold listen (huskes). */
export function setProblemView(patch: Partial<ProblemView>) {
  const problems = { ...useEditor.getState().problems, ...patch };
  useEditor.getState().set({ problems });
  saveProblemView(problems);
}

/** Vis → Størrelse (v0.37). */
export function setUiSize(uiSize: UiSize) {
  useEditor.getState().set({ uiSize });
  applyUiSize(uiSize);
  saveUiSize(uiSize);
}

/** Vis → Tema (v0.39). Uden ændring: slå op igen (Windows skiftede mellem lyst og mørkt). */
export function setTheme(patch: Partial<ThemePrefs> = {}) {
  const ed = useEditor.getState();
  const p: ThemePrefs = { theme: ed.theme, whitePaper: ed.whitePaper, ...patch };
  ed.set({ ...p, dark: applyTheme(p.theme) });
  saveTheme(p);
}

/** Er selve tegningen (2D, 3D og tavlen) mørk? Den kan holdes hvid i det mørke tema. */
export const darkDrawing = (s: { dark: boolean; whitePaper: boolean }) => s.dark && !s.whitePaper;
