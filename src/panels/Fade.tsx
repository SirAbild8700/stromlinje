/**
 * Dæmp og skjul (v0.40): knapperne ved det markerede i Egenskaber og linjen over tegningen, der viser, hvor meget der er
 * dæmpet eller skjult, så intet bliver glemt.
 */
import { useMemo } from 'react';
import { dimSelection, fadedOn, hiddenToDim, hideSelection, selectionDimmed, showAllAgain } from '../app/fade';
import { AutoHelp } from '../help/HelpTip';
import { itemsText } from '../model/itemLabels';
import { useEditor } from '../store/editorStore';
import { findSheet, useProject } from '../store/projectStore';

/** Dæmp og Skjul ved overskriften i Egenskaber. */
export function FadeButtons() {
  const dimmed = useEditor(selectionDimmed);
  return (
    <>
      <button className="small" onClick={dimSelection} title={dimmed ? 'Fjern dæmpningen (Shift+D)' : 'Vis det markerede svagt på tegningen (Shift+D)'} data-testid="fade-dim">
        {dimmed ? 'Vis normalt' : 'Dæmp'}
      </button>
      <button className="small" onClick={hideSelection} title="Skjul det markerede på tegningen (Shift+S)" data-testid="fade-hide">
        Skjul
      </button>
      <AutoHelp k="knap:Dæmp og skjul" />
    </>
  );
}

/** Linje over tegningen, så længe noget på arket er dæmpet eller skjult. */
export function FadeBanner() {
  const sheetId = useEditor((s) => s.activeSheetId);
  const fade = useEditor((s) => (s.activeSheetId ? s.fade.sheets[s.activeSheetId] : undefined));
  const sheet = useProject((s) => findSheet(s.project, sheetId));
  const f = useMemo(() => (sheet && fade ? fadedOn(sheet, fade) : null), [sheet, fade]);
  if (!f || f.dim.length + f.hide.length === 0) return null;
  return (
    <div className="filter-banner fade-banner" data-testid="fade-banner">
      <span className="filter-dot" />
      <span className="filter-text">
        {f.dim.length > 0 && (
          <>
            Dæmpet: <b>{itemsText(f.dim)}</b>
          </>
        )}
        {f.dim.length > 0 && f.hide.length > 0 && ' · '}
        {f.hide.length > 0 && (
          <>
            Skjult: <b>{itemsText(f.hide)}</b>
          </>
        )}
      </span>
      {f.hide.length > 0 && (
        <button className="small" onClick={hiddenToDim} title="Så kan du markere noget af det og vælge &quot;Vis normalt&quot;" data-testid="fade-hidden-to-dim">
          Vis det skjulte svagt
        </button>
      )}
      <button className="small" onClick={showAllAgain} title="Vis alt på arket normalt igen (Shift+V)" data-testid="fade-clear">
        Vis alt igen
      </button>
    </div>
  );
}
