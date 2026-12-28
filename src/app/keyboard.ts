import { getController, zoomBy, zoomToFit } from '../canvas/DrawingCanvas';
import { TOOL_KEYS } from '../panels/Toolbar';
import { useProject } from '../store/projectStore';
import { setRightHidden, toggleDrawText, useEditor } from '../store/editorStore';
import { isWriting, layerHasKey } from '../ui/layers';
import { dimSelection, hideSelection, showAllAgain } from './fade';
import { printPage } from './pagePrint';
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

/**
 * Genveje, der virker på alle sider – også mens markøren står i et felt (Gem, Åbn, Søg …). De fanges, før feltet får
 * tasten. Returnerer true, når tasten blev brugt.
 */
function globalKey(e: KeyboardEvent): boolean {
  const ed = useEditor.getState();
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (ctrl && !e.altKey) {
    switch (k) {
      case 's':
        commitField();
        void saveProject(e.shiftKey);
        return true;
      case 'o':
        commitField();
        void openProjectCmd();
        return true;
      case 'n':
        commitField();
        void newProjectCmd();
        return true;
      case 'k':
        ed.set({ showSearch: true, showHelp: false });
        return true;
      case 'p':
        commitField();
        printPage();
        return true;
    }
  }
  if (e.key === 'F1') {
    ed.set({ showHelp: true });
    return true;
  }
  // F4: skjul/vis højre panel. Alt+F4 lukker vinduet og røres ikke.
  if (e.key === 'F4' && !ctrl && !e.altKey && ed.section === 'tegning') {
    setRightHidden(!ed.rightHidden);
    return true;
  }
  return false;
}

/** Felterne gemmer deres tekst, når markøren forlader dem – så det, der lige er tastet, kommer med. */
function commitField() {
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
  el.blur();
  el.focus({ preventScroll: true });
  // Skifter linjen plads i en liste, når teksten gemmes, mister feltet markøren – så gives den tilbage
  requestAnimationFrame(() => {
    if (el.isConnected && document.activeElement === document.body) el.focus({ preventScroll: true });
  });
}

export function installKeyboard(): () => void {
  const onCapture = (e: KeyboardEvent) => {
    // Et vindue eller en menu ejer tastaturet; hjælpen kan dog lukkes med F1 og skiftes til søgning med Ctrl+K
    if (layerHasKey(e)) {
      const ed = useEditor.getState();
      const toSearch = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      if (ed.showHelp && (e.key === 'F1' || toSearch)) {
        e.preventDefault();
        ed.set({ showHelp: false, showSearch: toSearch });
      }
      return;
    }
    if (!globalKey(e)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (layerHasKey(e)) return;
    const ed = useEditor.getState();
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    // Fortryd og gentag virker på alle sider (v0.36). I et tekstfelt fortryder de det, der skrives.
    if (ctrl && (k === 'z' || k === 'y') && !isWriting(e.target)) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) redo();
      else undo();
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
    // Shift+T: vis/skjul teksterne på tegningen
    if (k === 't' && e.shiftKey) {
      toggleDrawText();
      return;
    }
    // Dæmp eller skjul det markerede, og vis alt igen (v0.40)
    if (e.shiftKey && (k === 'd' || k === 's' || k === 'v')) {
      if (k === 'd') dimSelection();
      else if (k === 's') hideSelection();
      else showAllAgain();
      return;
    }
    const tool = TOOL_KEYS[k];
    if (tool && !e.shiftKey) ed.setTool(tool);
  };
  const onKeyUp = (e: KeyboardEvent) => getController()?.keyUp(e);
  window.addEventListener('keydown', onCapture, true);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  return () => {
    window.removeEventListener('keydown', onCapture, true);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}
