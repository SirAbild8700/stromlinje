/**
 * Menuerne (Fil, Rediger, Vis, Hjælp) som data (v0.25), så både menulinjen og søgningen (Ctrl+K) kan bruge dem.
 * Tilstanden læses, når menuen bygges; menulinjen bygger den igen, når noget relevant ændrer sig.
 */
import {
  addSheetCmd,
  copySelection,
  cutSelection,
  deleteSelection,
  duplicateSelection,
  importUnderlayCmd,
  newProjectCmd,
  openProjectCmd,
  openProjectPath,
  paste,
  recentFiles,
  redo,
  rotateSelection,
  saveProject,
  selectAll,
  undo,
  zoomToSelection,
} from './commands';
import { zoomBy, zoomToFit } from '../canvas/DrawingCanvas';
import { createRoof } from '../panels/RoofSection';
import { openWhatsNew } from '../panels/WhatsNewDialog';
import { anyText } from '../store/drawText';
import { UI_SIZES } from '../store/uiSize';
import { THEMES } from '../store/theme';
import { anyFaded, dimSelection, hideSelection, selectionDimmed, showAllAgain } from './fade';
import { setDrawText, setProblemView, setRightHidden, setTheme, setUiSize, toggleDrawText, useEditor, type LayerId } from '../store/editorStore';
import { historyWorksOn } from './history';
import { canPrintPage, printPage } from './pagePrint';
import { useProject } from '../store/projectStore';

export type MenuItem = { label: string; shortcut?: string; action: () => void; checked?: boolean; disabled?: boolean; recent?: boolean } | 'sep';

export const LAYER_LABELS: Record<LayerId, string> = {
  underlay: 'Plantegning (underlag)',
  grid: 'Gitter',
  rooms: 'Rum',
  zones: 'Områder i baderum (0, 1, 2)',
  walls: 'Vægge, døre og vinduer',
  furniture: 'Inventar (skabe, bordplader)',
  roof: 'Tag og spær',
  cables: 'Kabler',
  devices: 'Symboler',
  texts: 'Egne tekster',
  dimensions: 'Mål',
};

export function folderOf(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts.length > 1 ? parts[parts.length - 2] : '';
}

export function buildMenus(): Record<string, MenuItem[]> {
  const ed = useEditor.getState();
  const ps = useProject.getState();
  const canUndo = ps.past.length > 0 && historyWorksOn(ed.section);
  const canRedo = ps.future.length > 0 && historyWorksOn(ed.section);
  // Klip, slet, drej … virker på tegningen – ikke på noget, man ikke kan se fra en anden side (v0.36)
  const onDrawing = ed.section === 'tegning';
  const hasSel = onDrawing && ed.selection.length > 0;
  const sh = ps.project.sheets.find((x) => x.id === ed.activeSheetId);
  const roofState = !sh || !sh.walls.length ? 'ingen-vægge' : sh.roof ? 'har' : 'mangler';
  return {
    Fil: [
      { label: 'Nyt projekt…', shortcut: 'Ctrl+N', action: newProjectCmd },
      { label: 'Åbn…', shortcut: 'Ctrl+O', action: openProjectCmd },
      ...recentFiles()
        .slice(0, 6)
        .map((r) => ({ label: `   ${r.name}`, shortcut: folderOf(r.path), action: () => void openProjectPath(r.path), recent: true })),
      'sep',
      { label: 'Gem', shortcut: 'Ctrl+S', action: () => saveProject(false) },
      { label: 'Gem som…', shortcut: 'Ctrl+Shift+S', action: () => saveProject(true) },
      'sep',
      { label: 'Indlæs plantegning (PDF/billede)…', action: importUnderlayCmd },
      { label: 'Nyt ark…', action: addSheetCmd },
      {
        label: roofState === 'har' ? 'Saddeltag: vis mål' : 'Opret saddeltag (gitterspær)',
        action: () => {
          const id = useEditor.getState().activeSheetId;
          if (id) createRoof(id);
        },
        disabled: roofState === 'ingen-vægge',
      },
      'sep',
      // Ctrl+P udskriver den side, man står på (v0.36)
      { label: 'Udskriv / gem som PDF…', shortcut: 'Ctrl+P', action: printPage, disabled: !canPrintPage() },
      ...(onDrawing ? [] : [{ label: 'Udskriv tegningen…', action: () => useEditor.getState().set({ showPrint: true }) }]),
      'sep',
      { label: 'Tabelværdier (dimensionering)…', action: () => ed.set({ section: 'tabeller' }) },
      { label: 'Mine data (priser, katalog, backup)…', action: () => ed.set({ section: 'data' }) },
    ],
    Rediger: [
      { label: 'Fortryd', shortcut: 'Ctrl+Z', action: undo, disabled: !canUndo },
      { label: 'Gentag', shortcut: 'Ctrl+Y', action: redo, disabled: !canRedo },
      'sep',
      { label: 'Klip', shortcut: 'Ctrl+X', action: cutSelection, disabled: !hasSel },
      { label: 'Kopiér', shortcut: 'Ctrl+C', action: () => void copySelection(), disabled: !hasSel },
      { label: 'Sæt ind', shortcut: 'Ctrl+V', action: paste, disabled: !onDrawing },
      { label: 'Dupliker', shortcut: 'Ctrl+D', action: duplicateSelection, disabled: !hasSel },
      { label: 'Slet', shortcut: 'Delete', action: deleteSelection, disabled: !hasSel },
      'sep',
      { label: 'Drej 90°', shortcut: 'R', action: () => rotateSelection(90), disabled: !hasSel },
      { label: 'Drej -90°', shortcut: 'Shift+R', action: () => rotateSelection(-90), disabled: !hasSel },
      'sep',
      { label: 'Vælg alt', shortcut: 'Ctrl+A', action: selectAll, disabled: !onDrawing },
    ],
    Vis: [
      { label: 'Kun 2D-tegning', action: () => ed.set({ viewMode: '2d' }), checked: ed.viewMode === '2d' },
      { label: '2D og 3D side om side', action: () => ed.set({ viewMode: 'split' }), checked: ed.viewMode === 'split' },
      { label: 'Kun 3D', action: () => ed.set({ viewMode: '3d' }), checked: ed.viewMode === '3d' },
      'sep',
      { label: 'Zoom til alt', shortcut: 'Home', action: () => zoomToFit() },
      { label: 'Zoom til valgte', shortcut: 'Z', action: zoomToSelection },
      { label: 'Zoom ind', shortcut: '+', action: () => zoomBy(1.25) },
      { label: 'Zoom ud', shortcut: '−', action: () => zoomBy(0.8) },
      'sep',
      // Det markerede vises svagt eller slet ikke (v0.40)
      { label: selectionDimmed(ed) ? 'Vis markerede normalt' : 'Dæmp markerede', shortcut: 'Shift+D', action: dimSelection, disabled: !hasSel },
      { label: 'Skjul markerede', shortcut: 'Shift+S', action: hideSelection, disabled: !hasSel },
      { label: 'Vis alt igen', shortcut: 'Shift+V', action: showAllAgain, disabled: !onDrawing || !anyFaded() },
      'sep',
      { label: 'Farv efter gruppe', action: () => ed.set({ colorByGroup: !ed.colorByGroup }), checked: ed.colorByGroup },
      { label: 'Tekst på tegningen', shortcut: 'Shift+T', action: toggleDrawText, checked: anyText(ed.text) },
      {
        label: 'Vælg tekster på tegningen…',
        action: () => ed.set({ section: 'tegning', viewMode: ed.viewMode === '3d' ? 'split' : ed.viewMode, textMenu: true }),
      },
      { label: 'Fejl og advarsler på tegningen', action: () => setProblemView({ on: !useEditor.getState().problems.on }), checked: ed.problems.on },
      { label: 'Vis højre panel (egenskaber)', shortcut: 'F4', action: () => setRightHidden(!ed.rightHidden), checked: !ed.rightHidden },
      'sep',
      // Tekst og knapper i hele programmet (v0.37)
      ...THEMES.map((t) => ({ label: `Tema: ${t.label}`, action: () => setTheme({ theme: t.id }), checked: ed.theme === t.id })),
      { label: 'Hold tegningen hvid i mørkt tema', action: () => setTheme({ whitePaper: !useEditor.getState().whitePaper }), checked: ed.whitePaper, disabled: !ed.dark },
      'sep' as const,
      ...UI_SIZES.map((z) => ({ label: `Størrelse: ${z.label.toLowerCase()}`, action: () => setUiSize(z.id), checked: ed.uiSize === z.id })),
      'sep' as const,
      ...(Object.keys(LAYER_LABELS) as LayerId[]).map((id) => ({
        label: LAYER_LABELS[id],
        // Egne tekster hører til "Tekst på tegningen" (v0.36)
        action: () => (id === 'texts' ? setDrawText({ notes: !useEditor.getState().text.notes }) : ed.toggleLayer(id)),
        checked: id === 'texts' ? ed.text.notes : ed.layers[id],
      })),
    ],
    Hjælp: [
      { label: 'Søg …', shortcut: 'Ctrl+K', action: () => ed.set({ showSearch: true }) },
      { label: 'Tastaturgenveje og hjælp', shortcut: 'F1', action: () => ed.set({ showHelp: true }) },
      { label: 'Hvad er nyt', action: openWhatsNew },
      // Fejllog (v0.35.1): Fejllog.txt i Mine data – kun i Windows-programmet.
      ...(window.stromlinje ? [{ label: 'Vis fejlloggen', action: () => void window.stromlinje?.openErrorLog() }] : []),
    ],
  };
}
