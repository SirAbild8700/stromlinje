/** Dæmp og skjul det markerede, og vis det igen (v0.40): knapperne i Egenskaber, Vis-menuen, genvejene og linjen over tegningen. */
import { allFaded, clearFade, fadeRefs, itemView, setFade, type FadeMode, type ItemView, type SheetFade } from '../filter/fade';
import { filterMatch } from '../filter/filter';
import { itemsText } from '../model/itemLabels';
import { pruneSelection } from '../model/ops';
import type { ItemRef, Project, Sheet } from '../model/types';
import { useEditor } from '../store/editorStore';
import { findSheet, useProject } from '../store/projectStore';
import { noteAction, refsText } from './errorLog';

const ed = () => useEditor.getState();

/** Hvor tydeligt hvert element på arket vises lige nu (undefined = alt normalt). */
export function sheetView(project: Project, sheet: Sheet): ItemView | undefined {
  return itemView(filterMatch(project, sheet, ed().filter), ed().fade.sheets[sheet.id]);
}

/** Uden det, der er skjult: det kan ikke markeres. */
export function visibleRefs(project: Project, sheet: Sheet, refs: ItemRef[]): ItemRef[] {
  const view = sheetView(project, sheet);
  return view ? refs.filter((r) => view(r.kind, r.id) > 0) : refs;
}

/** De dæmpede og skjulte elementer, der stadig findes på arket. */
export function fadedOn(sheet: Sheet, fade: SheetFade | undefined): Record<FadeMode, ItemRef[]> {
  return { dim: pruneSelection(sheet, fadeRefs(fade, 'dim')), hide: pruneSelection(sheet, fadeRefs(fade, 'hide')) };
}

/** Er alt det markerede dæmpet i forvejen? */
export const selectionDimmed = (s: { activeSheetId: string | null; selection: ItemRef[]; fade: { sheets: Readonly<Record<string, SheetFade>> } }): boolean =>
  allFaded(s.activeSheetId ? s.fade.sheets[s.activeSheetId] : undefined, s.selection, 'dim');

function apply(mode: FadeMode | null, message: (what: string) => string) {
  const { activeSheetId: id, selection } = ed();
  if (!id) return;
  if (!selection.length) return ed().set({ statusMessage: 'Markér først det på tegningen, der skal dæmpes eller skjules.' });
  noteAction(`${mode === 'hide' ? 'Skjul' : mode === 'dim' ? 'Dæmp' : 'Vis normalt'}: ${refsText(selection)}`);
  // Markeringen slippes, så man ser virkningen og ikke de orange streger
  ed().set({ fade: setFade(ed().fade, id, selection, mode), selection: [], statusMessage: message(itemsText(selection)) });
}

const HOW = 'Shift+V viser alt igen.';

/** Dæmp det markerede (Shift+D). Er det dæmpet i forvejen, vises det normalt. */
export function dimSelection() {
  if (selectionDimmed(ed())) return apply(null, (what) => `Vises normalt: ${what}.`);
  apply('dim', (what) => `Dæmpet: ${what}. ${HOW}`);
}

/** Skjul det markerede (Shift+S). */
export function hideSelection() {
  apply('hide', (what) => `Skjult: ${what}. ${HOW}`);
}

/** Vis alt på arket igen (Shift+V). */
export function showAllAgain() {
  const { activeSheetId: id, fade } = ed();
  if (!id || !fade.sheets[id]) return;
  noteAction('Vis alt igen');
  ed().set({ fade: clearFade(fade, id), statusMessage: 'Alt på arket vises igen.' });
}

/** Vis det skjulte svagt, så noget af det kan markeres og vises igen. */
export function hiddenToDim() {
  const { activeSheetId: id, fade } = ed();
  if (id) ed().set({ fade: setFade(fade, id, fadeRefs(fade.sheets[id], 'hide'), 'dim'), statusMessage: 'Det skjulte vises svagt. Markér det, du vil have frem, og tryk "Vis normalt".' });
}

/** Er noget dæmpet eller skjult på arket? */
export function anyFaded(): boolean {
  const { activeSheetId: id, fade } = ed();
  const sheet = findSheet(useProject.getState().project, id);
  if (!sheet) return false;
  const f = fadedOn(sheet, fade.sheets[sheet.id]);
  return f.dim.length + f.hide.length > 0;
}
