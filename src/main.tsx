import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { initWhatsNew, useWhatsNew } from './help/whatsNew';

// Før noget andet skriver i localStorage: var programmet brugt før, og er det opdateret siden sidst?
initWhatsNew();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Adgang til tilstanden fra udviklerværktøjer (F12) og automatiske tests.
import { useProject } from './store/projectStore';
import { useEditor } from './store/editorStore';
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
