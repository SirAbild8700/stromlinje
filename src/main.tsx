import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { initWhatsNew, useWhatsNew } from './help/whatsNew';
import { ErrorBoundary } from './app/ErrorBoundary';
import { installErrorLog } from './app/errorLog';
import { DialogHost } from './ui/dialogs';
import { applyUiSize, readUiSize } from './store/uiSize';
import { applyTheme, onSystemTheme, readTheme } from './store/theme';

// Før noget andet skriver i localStorage: var programmet brugt før, og er det opdateret siden sidst?
initWhatsNew();

// Fejllog (v0.35.1): fejl skrives i Fejllog.txt i Mine data.
installErrorLog();

// Vis → Størrelse (v0.37): sættes, før noget tegnes.
applyUiSize(readUiSize());

// Vis → Tema (v0.39): også før noget tegnes, så vinduet ikke blinker hvidt.
applyTheme(readTheme().theme);
onSystemTheme(() => setTheme());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary area="programmet">
      <App />
    </ErrorBoundary>
    {/* Uden for fejlskærmen, så "Gem ændringer?" ved lukning altid kan vises. */}
    <DialogHost />
  </StrictMode>,
);

// Adgang til tilstanden fra udviklerværktøjer (F12) og automatiske tests.
import { useProject } from './store/projectStore';
import { setTheme, useEditor } from './store/editorStore';
import { useTables } from './calc/tables';
import * as userdata from './userdata/actions';
import { useCatalog } from './catalog/store';
import { useKits } from './assembly/catalog';
import { loadProjectIntoEditor } from './app/commands';
import { cacheStats } from './calc/cache';
import { useSender } from './quote/sender';
import { usePrices } from './prices/store';
import * as autoPrices from './prices/autoRun';
(window as any).__strl = { useProject, useEditor, useTables, userdata, useCatalog, usePrices, useKits, useSender, loadProjectIntoEditor, useWhatsNew, initWhatsNew, cacheStats, autoPrices };

// Automatiske priser fra byggemarkeder (v0.34): hent de forfaldne i baggrunden, hvis det er slået til.
autoPrices.initAutoPrices();
