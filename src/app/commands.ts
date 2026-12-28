import { changedText, historyWorksOn } from './history';
import { getController, zoomToFit } from '../canvas/DrawingCanvas';
import { newProject, newSheet } from '../model/defaults';
import { newId } from '../model/ids';
import {
  allRefs,
  clipboardIsEmpty,
  copyItems,
  deleteItems,
  moveItems,
  pasteItems,
  pruneProjectRefs,
  pruneSelection,
  pruneSheetRefs,
  rotateItems,
  selectionBounds,
  type Clipboard,
} from '../model/ops';
import type { Draft } from 'immer';
import { PROJECT_FORMAT_VERSION, type Project, type Sheet } from '../model/types';
import { parseProjectFile, ProjectFileError, serializeProject, type ParsedProject } from '../io/projectFile';
import { migrateProject, type MigrationNote } from '../io/migrate';
import { CURRENT_VERSION } from '../help/whatsNew';
import { shortVersion } from '../help/changelog';
import { loadImage, makeUnderlay, pdfPageCount, renderPdfPage } from '../io/underlay';
import { platform } from '../platform/platform';
import { draftSheet, findSheet, useProject } from '../store/projectStore';
import { setRightHidden, useEditor } from '../store/editorStore';
import { alertDialog, choose, confirmDialog, promptText } from '../ui/dialogs';
import { NO_FADE, setFade } from '../filter/fade';
import { visibleRefs } from './fade';
import { cableTypeKey, EMPTY_FILTER, filterMatch, sheetsForRefs, type DrawingFilter } from '../filter/filter';
import { usedItems } from '../catalog/catalog';
import { currentCatalog } from '../catalog/store';
import { syncProjectToCatalog } from '../catalog/wire';
import { unifyItems } from '../catalog/migrate';
import { materialsFor } from '../calc/derived';
import { inGroup } from '../assembly/units';
import { countOldCombos } from '../assembly/convert';
import { noteAction, refsText } from './errorLog';

const ed = () => useEditor.getState();
const ps = () => useProject.getState();

export function activeSheet() {
  return findSheet(ps().project, ed().activeSheetId);
}

function mutateActiveSheet(fn: (s: Draft<Sheet>) => void) {
  const id = ed().activeSheetId;
  ps().mutate((d) => {
    const s = draftSheet(d, id);
    if (s) fn(s);
  });
}

// --- Fil ---------------------------------------------------------------------

/** Spørg om ændringer skal gemmes. Returnerer false hvis brugeren annullerer. */
export async function confirmDiscard(): Promise<boolean> {
  if (!ps().dirty) return true;
  const r = await choose('Ikke gemte ændringer', `Vil du gemme ændringerne i "${ps().project.name}"?`, [
    { id: 'cancel', label: 'Annuller' },
    { id: 'discard', label: 'Gem ikke', danger: true },
    { id: 'save', label: 'Gem', primary: true },
  ]);
  if (r === 'save') return saveProject(false);
  return r === 'discard';
}

// --- Seneste projekter (kun skrivebordsprogrammet kender stierne) ---------------------

const RECENT_KEY = 'stromlinje.seneste.v1';

export interface RecentFile {
  path: string;
  name: string;
  openedAt: string;
}

export function recentFiles(): RecentFile[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as RecentFile[]).slice(0, 8) : [];
  } catch {
    return [];
  }
}

function rememberRecent(path: string | null, name: string | null) {
  if (!path || !name || !window.stromlinje) return;
  try {
    const list = [{ path, name, openedAt: new Date().toISOString() }, ...recentFiles().filter((r) => r.path !== path)].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* ignorer */
  }
}

export function forgetRecent(path: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(recentFiles().filter((r) => r.path !== path)));
  } catch {
    /* ignorer */
  }
}

/**
 * Vis projektet i editoren. `opened` = læst fra en fil (`parseProjectFile`): var filen i et ældre format, vises en
 * oversigt over, hvad der er lavet om, og første gem lægger en kopi af den gamle fil i Mine data\Backup\Projekter.
 */
export function loadProjectIntoEditor(project: Project, path: string | null, name: string | null, opened?: Pick<ParsedProject, 'from' | 'savedWith' | 'notes'>) {
  ps().load(project, path, name);
  let notes: MigrationNote[] = opened?.notes ?? [];
  // Ikke læst fra en fil, men med fælles rammer (fx gendannelse fra en ældre udgave): lav om her
  if (!opened && countOldCombos(project)) ps().syncExternal((d) => void (notes = migrateProject(d as Project, 1)), true);
  // Løse henvisninger til slettede symboler (fx et kabel, der blev gjort færdigt fra et slettet symbol før v0.35.1)
  // ryddes op uden fortryd; filen ændres først, når projektet gemmes.
  ps().syncExternal((d) => {
    for (const s of d.sheets) pruneSheetRefs(s);
    pruneProjectRefs(d);
  }, false);
  const old = !!opened && opened.from < PROJECT_FORMAT_VERSION;
  if (old) useProject.setState({ oldFormat: { from: opened!.from, savedWith: opened!.savedWith }, ...(notes.length ? { dirty: true } : {}) });
  if (notes.length) showMigrationNotes(notes, old && !!path && !!window.stromlinje);
  syncProjectToCatalog(false);
  // v0.23: projektets rettelser i materialelisten flyttes til kataloget (med oversigt)
  void unifyItems({ project: true });
  rememberRecent(path, name);
  const first = project.sheets[0];
  const f = ed().filter;
  ed().set({
    activeSheetId: first.id,
    selection: [],
    activeGroupId: null,
    activeDcSupplyId: null,
    tool: 'select',
    filter: { ...EMPTY_FILTER, mode: f.mode, in3d: f.in3d, inPrint: f.inPrint },
    fade: NO_FADE,
    showFilter: false,
  });
  requestAnimationFrame(() => {
    if (first.view) ed().setViewport(first.view);
    else zoomToFit();
  });
}

/** Oversigt over, hvad der er lavet om i et projekt fra en ældre udgave. */
function showMigrationNotes(notes: MigrationNote[], copyOnSave: boolean) {
  const max = 15;
  const body = notes
    .map((n) => {
      const list = n.lines.slice(0, max).map((x) => `• ${x}`).join('\n') + (n.lines.length > max ? `\n• … og ${n.lines.length - max} mere` : '');
      return `${notes.length > 1 ? n.title + ':\n' : ''}${list}${n.after ? '\n\n' + n.after : ''}`;
    })
    .join('\n\n');
  const tail = copyOnSave
    ? 'Filen ændres først, når du gemmer. Første gang gemmes en kopi af den gamle fil i Mine data\\Backup\\Projekter.'
    : 'Filen ændres først, når du gemmer.';
  void alertDialog(notes.length === 1 ? notes[0].title : 'Projektet er opdateret', `${body}\n\n${tail}`);
}

export async function newProjectCmd() {
  if (!(await confirmDiscard())) return;
  const name = await promptText('Nyt projekt', 'Nyt projekt', 'Navn på projektet (fx adressen)');
  if (name === null) return;
  loadProjectIntoEditor(newProject(name || 'Nyt projekt'), null, null);
  await platform.clearRecovery();
}

export async function openProjectCmd() {
  if (!(await confirmDiscard())) return;
  const f = await platform.openProject();
  if (!f) return;
  openProjectContent(f.content, f.path, f.name);
}

export async function openProjectPath(path: string) {
  if (!(await confirmDiscard())) return;
  const f = await platform.readProject(path);
  if (!f) {
    forgetRecent(path);
    await alertDialog('Kunne ikke åbne', `Filen kunne ikke læses (er den flyttet eller slettet?):\n${path}`);
    return;
  }
  openProjectContent(f.content, f.path, f.name);
}

function openProjectContent(content: string, path: string, name: string) {
  try {
    const r = parseProjectFile(content);
    loadProjectIntoEditor(r.project, path, name, r);
  } catch (e) {
    void alertDialog('Kunne ikke åbne projektet', e instanceof ProjectFileError ? e.message : String(e));
  }
}

function storeViews() {
  // Gem visningen for det aktive ark, så det åbner samme sted næste gang.
  const id = ed().activeSheetId;
  const vp = ed().viewport;
  const sheet = activeSheet();
  if (!sheet) return;
  if (sheet.view && sheet.view.x === vp.x && sheet.view.y === vp.y && sheet.view.zoom === vp.zoom) return;
  ps().mutateTransient((d) => {
    const s = draftSheet(d, id);
    if (s) s.view = { ...vp };
  });
}

export async function saveProject(saveAs: boolean): Promise<boolean> {
  storeViews();
  const { project, filePath, oldFormat } = ps();
  // Kopi af de katalogvarer, projektet bruger (så filen kan åbnes på en anden computer)
  const copy = usedItems(project, currentCatalog(), materialsFor(project).map((l) => l.key));
  const content = serializeProject({ ...project, savedWith: CURRENT_VERSION, catalogCopy: copy.length ? copy : undefined });
  const target = saveAs || !filePath || !window.stromlinje ? null : filePath;
  // Første gem af en fil i et ældre format: kopi af den gamle fil, hvis den overskrives (v0.27)
  const backup = oldFormat && filePath && window.stromlinje ? { of: filePath, label: `før ${shortVersion(CURRENT_VERSION)}` } : undefined;
  try {
    const r = await platform.saveProject(target, content, project.name, backup);
    if (!r) return false;
    ps().markSaved(r.path, r.name);
    useProject.setState({ oldFormat: null });
    rememberRecent(r.path, r.name);
    await platform.clearRecovery();
    ed().set({ statusMessage: r.backup ? `Gemt: ${r.name} · den gamle fil er kopieret til Mine data\\Backup\\Projekter\\${r.backup}` : `Gemt: ${r.name}` });
    return true;
  } catch (e) {
    await alertDialog('Kunne ikke gemme', String(e));
    return false;
  }
}

export async function importUnderlayCmd() {
  const sheet = activeSheet();
  if (!sheet) return;
  if (sheet.underlay) {
    const ok = await confirmDialog('Erstat plantegning?', 'Arket har allerede en plantegning som underlag. Vil du erstatte den?', 'Erstat');
    if (!ok) return;
  }
  const f = await platform.openUnderlay();
  if (!f) return;
  try {
    let page;
    let scaleDen: number | null = null;
    if (f.ext === 'pdf') {
      const n = await pdfPageCount(f.data);
      let pageNo = 1;
      if (n > 1) {
        const a = await promptText('Vælg side', '1', `PDF'en har ${n} sider. Hvilken side skal bruges?`);
        if (a === null) return;
        pageNo = Math.min(Math.max(parseInt(a, 10) || 1, 1), n);
      }
      const s = await promptText(
        'Målestok',
        '50',
        'Hvilken målestok er tegningen i? Skriv fx 50 for 1:50 eller 100 for 1:100. Lad feltet være tomt, hvis du vil kalibrere bagefter.',
      );
      if (s === null) return;
      const v = parseFloat(s.replace(',', '.').replace(/^1:/, ''));
      scaleDen = Number.isFinite(v) && v > 0 ? v : null;
      ed().set({ statusMessage: 'Indlæser PDF…' });
      page = await renderPdfPage(f.data, pageNo);
    } else {
      page = await loadImage(f.data, f.ext);
    }
    const u = makeUnderlay(page, f.name, scaleDen);
    // Placér underlaget hvor der allerede er tegnet, ellers ved origo.
    mutateActiveSheet((s) => {
      s.underlay = u;
    });
    ed().set({ layers: { ...ed().layers, underlay: true } });
    zoomToFit();
    if (!u.calibrated) {
      const go = await confirmDialog(
        'Kalibrér plantegningen',
        'Plantegningens målestok er ukendt. Klik på to punkter med et kendt mål (fx en væglængde), og skriv den rigtige afstand.',
        'Kalibrér nu',
      );
      if (go) ed().setTool('calibrate');
    } else {
      ed().set({ statusMessage: `Plantegning indlæst i 1:${scaleDen}. Tjek eventuelt målestokken under Hus → Over en plantegning (L).` });
    }
  } catch (e) {
    await alertDialog('Kunne ikke indlæse plantegningen', String(e));
  }
}

export async function removeUnderlayCmd() {
  if (!activeSheet()?.underlay) return;
  if (!(await confirmDialog('Fjern plantegning', 'Vil du fjerne plantegningen fra dette ark?', 'Fjern'))) return;
  mutateActiveSheet((s) => {
    delete s.underlay;
  });
}

// --- Rediger -------------------------------------------------------------------

let clipboard: Clipboard | null = null;
let pasteCount = 0;

/** Besked om, hvad der blev fortrudt – det kan være ændret på en anden side end den, man ser på. */
function sayHistory(what: string, before: Project) {
  const t = changedText(before, ps().project);
  ed().set({ statusMessage: t ? `${what}: ${t}` : what });
}

export function undo() {
  if (!ps().past.length || !historyWorksOn(ed().section)) return;
  noteAction('Fortryd');
  const before = ps().project;
  getController()?.reset();
  ps().undo();
  ed().setSelection(pruneSelection(activeSheet(), ed().selection));
  forgetDeleted();
  sayHistory('Fortrudt', before);
}

export function redo() {
  if (!ps().future.length || !historyWorksOn(ed().section)) return;
  noteAction('Gentag');
  const before = ps().project;
  getController()?.reset();
  ps().redo();
  ed().setSelection(pruneSelection(activeSheet(), ed().selection));
  forgetDeleted();
  sayHistory('Gentaget', before);
}

export function deleteSelection() {
  const sel = ed().selection;
  if (sel.length === 0) return;
  noteAction(`Slet: ${refsText(sel)}`);
  const plan = activeSheet()?.plan;
  const planWalls = plan ? sel.filter((r) => r.kind === 'wall' && plan.wallIds.includes(r.id)).length : 0;
  // Et træk i gang eller et halvt tegnet kabel fra et symbol, der nu slettes, stoppes (v0.35.1).
  const ctl = getController();
  if (ctl && (ctl.drag.mode !== 'none' || (ctl.fromDeviceId && sel.some((r) => r.kind === 'device' && r.id === ctl.fromDeviceId)))) ctl.reset();
  const id = ed().activeSheetId;
  ps().mutate((d) => {
    const s = draftSheet(d, id);
    if (!s) return;
    deleteItems(s, sel);
    pruneProjectRefs(d);
  });
  ed().clearSelection();
  forgetDeleted();
  if (planWalls > 0 && planWalls === sel.length)
    ed().set({ statusMessage: 'Vægge fra rumplanen styres af rummenes mål. Ret eller slet rummet i fanen Rumplan.' });
}

/** Vinduer og valg, der peger på et symbol, som ikke findes mere, lukkes (v0.35.1). */
function forgetDeleted() {
  const sheet = activeSheet();
  const e = ed();
  const has = (id: string | null | undefined) => !!id && !!sheet?.devices.some((d) => d.id === id);
  const patch: Partial<ReturnType<typeof ed>> = {};
  if (e.wiringDeviceId && !has(e.wiringDeviceId)) patch.wiringDeviceId = null;
  if (e.smartPick && !has(e.smartPick.hostId)) patch.smartPick = null;
  if (Object.keys(patch).length) e.set(patch);
}

export function copySelection(): boolean {
  const sheet = activeSheet();
  const sel = ed().selection;
  if (!sheet || sel.length === 0) return false;
  clipboard = copyItems(sheet, sel);
  pasteCount = 0;
  ed().set({ statusMessage: `${sel.length} element(er) kopieret` });
  return true;
}

export function cutSelection() {
  if (copySelection()) deleteSelection();
}

export function paste() {
  if (clipboardIsEmpty(clipboard)) return;
  pasteCount++;
  const step = (ps().project.settings.gridMm || 100) * 5 * pasteCount;
  const groups = new Set(ps().project.groups.map((g) => g.id));
  let refs: ReturnType<typeof pasteItems> = [];
  mutateActiveSheet((s) => {
    refs = pasteItems(s, clipboard!, step, step, groups);
  });
  ed().setSelection(refs);
}

export function duplicateSelection() {
  const sheet = activeSheet();
  const sel = ed().selection;
  if (!sheet || sel.length === 0) return;
  const clip = copyItems(sheet, sel);
  const step = (ps().project.settings.gridMm || 100) * 5;
  const groups = new Set(ps().project.groups.map((g) => g.id));
  let refs: ReturnType<typeof pasteItems> = [];
  mutateActiveSheet((s) => {
    refs = pasteItems(s, clip, step, step, groups);
  });
  ed().setSelection(refs);
}

export function selectAll() {
  const sheet = activeSheet();
  // Det skjulte markeres ikke – ellers kunne man slette noget, man ikke ser
  if (sheet) ed().setSelection(visibleRefs(ps().project, sheet, allRefs(sheet)));
}

export function rotateSelection(deg: number) {
  const sel = ed().selection;
  if (sel.length === 0) return;
  const size = ps().project.settings.symbolSizeMm;
  mutateActiveSheet((s) => rotateItems(s, sel, deg, size));
}

export function nudgeSelection(dx: number, dy: number) {
  const sel = ed().selection.filter((r) => r.kind !== 'opening');
  if (sel.length === 0) return;
  mutateActiveSheet((s) => moveItems(s, sel, dx, dy));
}

export function zoomToSelection() {
  const sheet = activeSheet();
  const sel = ed().selection;
  if (!sheet || sel.length === 0) return zoomToFit();
  const b = selectionBounds(sheet, sel, ps().project.settings.symbolSizeMm);
  if (!b) return;
  const { w, h } = ed().canvasSize;
  // Lærredet kan være skjult (størrelse 1) lige efter et sideskift – brug så en rimelig standard.
  const W = w > 200 ? w : 1000;
  const H = h > 200 ? h : 700;
  const raw = Math.min((W - 160) / Math.max(b.w, 3000), (H - 160) / Math.max(b.h, 3000));
  const z = Math.max(0.002, Math.min(2, Number.isFinite(raw) ? raw : 0.05));
  ed().setViewport({ x: b.x + b.w / 2 - W / z / 2, y: b.y + b.h / 2 - H / z / 2, zoom: z });
}

// --- Ark -------------------------------------------------------------------------

export function switchSheet(id: string) {
  storeViews();
  getController()?.reset();
  ed().setActiveSheet(id);
  const s = findSheet(ps().project, id);
  requestAnimationFrame(() => {
    if (s?.view) ed().setViewport(s.view);
    else zoomToFit();
  });
}

export async function addSheetCmd() {
  const n = ps().project.sheets.length + 1;
  const name = await promptText('Nyt ark', n === 2 ? '1. sal' : `Ark ${n}`, 'Navn på arket (fx etage eller bygning)');
  if (name === null) return;
  const sheet = newSheet(name || `Ark ${n}`);
  ps().mutate((d) => {
    d.sheets.push(sheet);
  });
  switchSheet(sheet.id);
}

export async function renameSheetCmd(id: string) {
  const s = findSheet(ps().project, id);
  if (!s) return;
  const name = await promptText('Omdøb ark', s.name);
  if (!name) return;
  ps().mutate((d) => {
    const x = draftSheet(d, id);
    if (x) x.name = name;
  });
}

export async function duplicateSheetCmd(id: string) {
  const s = findSheet(ps().project, id);
  if (!s) return;
  const copy = JSON.parse(JSON.stringify(s));
  copy.id = newId('sheet');
  copy.name = s.name + ' (kopi)';
  ps().mutate((d) => {
    const i = d.sheets.findIndex((x) => x.id === id);
    d.sheets.splice(i + 1, 0, copy);
  });
  switchSheet(copy.id);
}

export async function deleteSheetCmd(id: string) {
  const p = ps().project;
  if (p.sheets.length <= 1) {
    await alertDialog('Kan ikke slette', 'Et projekt skal have mindst ét ark.');
    return;
  }
  const s = findSheet(p, id);
  if (!s) return;
  if (!(await confirmDialog('Slet ark', `Vil du slette arket "${s.name}" og alt på det?`, 'Slet'))) return;
  const idx = p.sheets.findIndex((x) => x.id === id);
  ps().mutate((d) => {
    d.sheets = d.sheets.filter((x) => x.id !== id);
  });
  const next = ps().project.sheets[Math.max(0, idx - 1)];
  switchSheet(next.id);
}

export function moveSheet(id: string, dir: -1 | 1) {
  ps().mutate((d) => {
    const i = d.sheets.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= d.sheets.length) return;
    const [s] = d.sheets.splice(i, 1);
    d.sheets.splice(j, 0, s);
  });
}

// --- Grupper -----------------------------------------------------------------------

export function assignGroupToSelection(groupId: string | undefined) {
  const sel = ed().selection;
  const devs = new Set(sel.filter((r) => r.kind === 'device').map((r) => r.id));
  const cabs = new Set(sel.filter((r) => r.kind === 'cable').map((r) => r.id));
  if (devs.size + cabs.size === 0) return;
  mutateActiveSheet((s) => {
    for (const d of s.devices) if (devs.has(d.id)) d.groupId = groupId;
    for (const c of s.cables) if (cabs.has(c.id)) c.groupId = groupId;
  });
}

export function selectGroupItems(groupId: string) {
  const sheet = activeSheet();
  if (!sheet) return;
  const refs = [
    ...sheet.devices.filter((d) => inGroup(d, groupId)).map((d) => ({ kind: 'device' as const, id: d.id })),
    ...sheet.cables.filter((c) => c.groupId === groupId).map((c) => ({ kind: 'cable' as const, id: c.id })),
  ];
  ed().setSelection(visibleRefs(ps().project, sheet, refs));
}

export async function deleteGroupCmd(groupId: string) {
  const g = ps().project.groups.find((x) => x.id === groupId);
  if (!g) return;
  if (!(await confirmDialog('Slet gruppe', `Slet gruppe ${g.number} "${g.name}"? Symboler og kabler beholdes, men mister gruppen.`, 'Slet')))
    return;
  ps().mutate((d) => {
    d.groups = d.groups.filter((x) => x.id !== groupId);
    for (const s of d.sheets) {
      for (const dv of s.devices) {
        if (dv.groupId === groupId) dv.groupId = undefined;
        for (const p of dv.assembly?.parts ?? []) if (p.groupId === groupId) delete p.groupId;
      }
      for (const c of s.cables) if (c.groupId === groupId) c.groupId = undefined;
    }
  });
  if (ed().activeGroupId === groupId) ed().set({ activeGroupId: null });
}

// --- Filter og "vis på tegningen" (v0.17) ---------------------------------------------

/**
 * Gå til tegningen, sæt filteret, markér elementerne og zoom ind på dem.
 * `refs` kan ligge på flere ark – arket med flest (eller det aktive) vises.
 */
export function showOnDrawing(refs: { sheetId: string; kind: 'device' | 'cable'; id: string }[], patch: Partial<DrawingFilter>) {
  const cur = ed().filter;
  ed().set({ section: 'tegning', rightTab: 'egenskaber', filter: { ...EMPTY_FILTER, mode: cur.mode, in3d: cur.in3d, inPrint: cur.inPrint, ...patch } });
  setRightHidden(false);
  const sheets = sheetsForRefs(ps().project, refs);
  const active = ed().activeSheetId;
  const target = active && sheets.includes(active) ? active : sheets[0];
  if (target && target !== active) switchSheet(target);
  const mine = refs.filter((r) => r.sheetId === target).map((r) => ({ kind: r.kind, id: r.id }));
  // Var noget af det dæmpet eller skjult, vises det normalt igen
  if (target) ed().set({ fade: setFade(ed().fade, target, mine, null) });
  ed().setSelection(mine);
  const kinds = { device: mine.filter((r) => r.kind === 'device').length, cable: mine.filter((r) => r.kind === 'cable').length };
  const what = [kinds.cable && `${kinds.cable} ${kinds.cable === 1 ? 'kabel' : 'kabler'}`, kinds.device && `${kinds.device} ${kinds.device === 1 ? 'symbol' : 'symboler'}`].filter(Boolean).join(' og ');
  const other = sheets.filter((s) => s !== target).map((id) => findSheet(ps().project, id)?.name).filter(Boolean);
  ed().set({
    statusMessage: mine.length
      ? `${what} markeret – ${mine.length === 1 ? 'ret det' : 'ret dem samlet'} under Egenskaber.${other.length ? ` Findes også på ${other.join(', ')}.` : ''}`
      : 'Intet på tegningen passer på filteret.',
  });
  // Efter arkskiftet (som selv sætter visningen i næste billede)
  requestAnimationFrame(() => requestAnimationFrame(() => (mine.length ? zoomToSelection() : undefined)));
}

/** Markér alt på arket, der passer på filteret. */
export function selectFiltered() {
  const sheet = activeSheet();
  const m = sheet ? filterMatch(ps().project, sheet, ed().filter) : null;
  if (!sheet || !m) return;
  const refs = [...[...m.cables].map((id) => ({ kind: 'cable' as const, id })), ...[...m.devices].map((id) => ({ kind: 'device' as const, id }))];
  ed().setSelection(visibleRefs(ps().project, sheet, refs));
  ed().set({ rightTab: 'egenskaber' });
  setRightHidden(false);
  zoomToSelection();
}

export function clearFilter() {
  const cur = ed().filter;
  ed().set({ filter: { ...EMPTY_FILTER, mode: cur.mode, in3d: cur.in3d, inPrint: cur.inPrint }, statusMessage: null });
}

/** "Find alle af denne type": alle kabler med samme kabeltype eller alle symboler af samme slags i projektet. */
export function showAllOfType(kind: 'cable' | 'device', key: string) {
  const refs: { sheetId: string; kind: 'device' | 'cable'; id: string }[] = [];
  for (const s of ps().project.sheets) {
    if (kind === 'cable') for (const c of s.cables) if (cableTypeKey(c) === key) refs.push({ sheetId: s.id, kind, id: c.id });
    if (kind === 'device') for (const d of s.devices) if (d.symbolId === key) refs.push({ sheetId: s.id, kind, id: d.id });
  }
  showOnDrawing(refs, kind === 'cable' ? { cableTypes: [key] } : { symbolIds: [key] });
}
