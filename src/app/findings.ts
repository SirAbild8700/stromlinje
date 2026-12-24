/** Hop fra et fund i regeltjekket til det sted, det handler om (fra Regeltjek og fra listen på tegningen). */
import type { Finding } from '../calc/rules';
import { selectionBounds } from '../model/ops';
import { findSheet, useProject } from '../store/projectStore';
import { setRightHidden, useEditor } from '../store/editorStore';
import { switchSheet, zoomToSelection } from './commands';

/**
 * Markér det, fundet handler om. På siden Regeltjek åbnes tegningen og der zoomes; står man allerede på tegningen
 * (`gentle`), flyttes visningen kun, hvis noget af det ikke kan ses.
 */
export function showFinding(f: Finding, ruleId?: string, gentle = false) {
  const onSheet = f.items.find((i) => i.sheetId === useEditor.getState().activeSheetId);
  const sheetId = (gentle && onSheet ? onSheet : f.items[0])?.sheetId;
  if (!sheetId) return;
  const select = () => {
    const ed = useEditor.getState();
    const refs = f.items.filter((i) => i.sheetId === sheetId).map((i) => i.ref);
    ed.setSelection(refs);
    // Åbn den fane i Egenskaber, som fundet handler om.
    const propsTab = ruleId === 'assembly' ? 'komponenter' : ruleId === 'wiring' ? 'ledere' : ruleId?.startsWith('smart-') ? 'smart' : undefined;
    ed.set({ rightTab: 'egenskaber', ...(propsTab ? { propsTab } : {}) });
    setRightHidden(false);
    if (!gentle || !onSheet || !inView(sheetId)) zoomToSelection();
  };
  if (gentle && onSheet) return select();
  useEditor.getState().set({ section: 'tegning' });
  if (useEditor.getState().activeSheetId !== sheetId) switchSheet(sheetId);
  // Vent til tegnefladen er vist og har fået sin størrelse.
  setTimeout(select, 60);
}

/** Kan hele markeringen ses på tegningen lige nu? */
function inView(sheetId: string): boolean {
  const { selection, viewport: v, canvasSize: c } = useEditor.getState();
  const p = useProject.getState().project;
  const sheet = findSheet(p, sheetId);
  const b = sheet && selectionBounds(sheet, selection, p.settings.symbolSizeMm);
  if (!b) return true;
  const m = 20 / v.zoom;
  return b.x >= v.x + m && b.y >= v.y + m && b.x + b.w <= v.x + c.w / v.zoom - m && b.y + b.h <= v.y + c.h / v.zoom - m;
}

/** Hop til tavledesigneren og markér komponenten eller lederen (v0.32). */
export function showBoardFinding(f: Finding) {
  if (!f.board) return;
  useEditor.setState({ boardFocus: f.board });
  useEditor.getState().set({ section: 'tavledesign' });
}
