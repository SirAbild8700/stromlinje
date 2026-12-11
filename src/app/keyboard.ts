import { getController, zoomBy, zoomToFit } from '../canvas/DrawingCanvas';
import { TOOL_KEYS } from '../panels/Toolbar';
import { useProject } from '../store/projectStore';
import { setRightHidden, useEditor } from '../store/editorStore';
import { isDialogOpen } from '../ui/dialogs';
import { isPlanDialogOpen } from '../plan/actions';
import { isBuilderOpen } from '../canvas/tools/builder';
import { useAutoPrices } from '../prices/autoRun';
import {
  copySelection,
  cutSelection,
  deleteSelection,
  duplicateSelection,
  newProjectCmd,
  nudgeSelection,
  openProjectCmd,
  paste,
  redo,
  rotateSelection,
  saveProject,
  selectAll,
  undo,
  zoomToSelection,
} from './commands';

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  const tag = t.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
}

export function installKeyboard(): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    const ed = useEditor.getState();
    if (isDialogOpen() || isPlanDialogOpen() || isBuilderOpen() || useAutoPrices.getState().dialog || ed.showPrint || ed.showSearch) return;
    if (ed.showHelp) {
      if (e.key === 'Escape' || e.key === 'F1') ed.set({ showHelp: false });
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        ed.set({ showHelp: false, showSearch: true });
      }
      return;
    }
    if (ed.showWhatsNew) {
      if (e.key === 'Escape') ed.set({ showWhatsNew: false });
      return;
    }
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();

    // Globale genveje der også virker i felter.
    if (ctrl && k === 's') {
      e.preventDefault();
      void saveProject(e.shiftKey);
      return;
    }
    if (ctrl && k === 'o') {
      e.preventDefault();
      void openProjectCmd();
      return;
    }
    if (ctrl && k === 'n') {
      e.preventDefault();
      void newProjectCmd();
      return;
    }
    // Ctrl+K: søg efter alt (også når markøren står i et felt).
    if (ctrl && k === 'k') {
      e.preventDefault();
      ed.set({ showSearch: true, showHelp: false });
      return;
    }
    if (ctrl && k === 'p') {
      e.preventDefault();
      ed.set({ showPrint: true });
      return;
    }
    if (e.key === 'F1') {
      e.preventDefault();
      ed.set({ showHelp: true });
      return;
    }
    // F4: skjul/vis højre panel (også når markøren står i et felt). Alt+F4 lukker vinduet og røres ikke.
    if (e.key === 'F4' && !ctrl && !e.altKey && ed.section === 'tegning') {
      e.preventDefault();
      setRightHidden(!ed.rightHidden);
      return;
    }
    if (isTyping(e)) return;
    // Tegnegenveje virker kun på tegnesiden.
    if (ed.section !== 'tegning') return;

    const ctl = getController();
    if (ctl && ctl.keyDown(e)) {
      e.preventDefault();
      return;
    }

    if (ctrl) {
      switch (k) {
        case 'z':
          e.preventDefault();
          if (e.shiftKey) redo();
          else undo();
          return;
        case 'y':
          e.preventDefault();
          redo();
          return;
        case 'c':
          e.preventDefault();
          copySelection();
          return;
        case 'x':
          e.preventDefault();
          cutSelection();
          return;
        case 'v':
          e.preventDefault();
          paste();
          return;
        case 'd':
          e.preventDefault();
          duplicateSelection();
          return;
        case 'a':
          e.preventDefault();
          selectAll();
          return;
        case '0':
          e.preventDefault();
          zoomToFit();
          return;
      }
      return;
    }

    switch (e.key) {
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        deleteSelection();
        return;
      case 'Escape':
        ed.clearSelection();
        return;
      case 'Home':
        e.preventDefault();
        zoomToFit();
        return;
      case '+':
        zoomBy(1.25);
        return;
      case '-':
        zoomBy(0.8);
        return;
      case 'F3':
        e.preventDefault();
        ed.set({ snapObjects: !ed.snapObjects });
        return;
      case 'F8':
        e.preventDefault();
        ed.set({ ortho: !ed.ortho });
        return;
      case 'F9':
        e.preventDefault();
        ed.set({ snapGrid: !ed.snapGrid });
        return;
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown': {
        if (ed.selection.length === 0) return;
        e.preventDefault();
        const step = (useProject.getState().project.settings.gridMm || 100) * (e.shiftKey ? 10 : 1);
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        nudgeSelection(dx, dy);
        return;
      }
    }
    if (e.altKey) return;
    if (k === 'r' && ed.tool === 'select') {
      rotateSelection(e.shiftKey ? -90 : 90);
      return;
    }
    if (k === 'z' && !e.shiftKey) {
      zoomToSelection();
      return;
    }
    const tool = TOOL_KEYS[k];
    if (tool && !e.shiftKey) ed.setTool(tool);
  };
  const onKeyUp = (e: KeyboardEvent) => getController()?.keyUp(e);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}
