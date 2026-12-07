/**
 * Varer (v0.23): én fane med dit katalog ("Mine varer") og prisbogen ("Alle priser"). Import af prisfiler og
 * grossisternes opsætning er fælles. Visningen følger `editorStore.section` ('katalog' | 'priser').
 */
import { useState } from 'react';
import { useCatalog } from '../catalog/store';
import { usePrices } from '../prices/store';
import type { Table } from '../prices/importFile';
import { useEditor } from '../store/editorStore';
import { CatalogView } from './CatalogPage';
import { DataLink } from './DataPage';
import { PriceImportDialog } from './PriceImportDialog';
import { PriceListView, startPriceImport, SuppliersCard } from './PricesPage';
import { HelpScope } from '../help/HelpTip';

export function ItemsPage() {
  const section = useEditor((s) => s.section);
  const view = section === 'priser' ? 'priser' : 'katalog';
  const items = useCatalog((s) => s.catalog.items.length);
  const prices = usePrices((s) => Object.keys(s.book.items).length);
  const savingCat = useCatalog((s) => s.saving);
  const savingPrices = usePrices((s) => s.saving);
  const saving = savingCat || savingPrices;
  const [imp, setImp] = useState<{ name: string; table: Table } | null>(null);
  const [setup, setSetup] = useState(false);
  const n = (x: number) => x.toLocaleString('da-DK');
  return (
    <div className="page items-page" data-testid="items-page">
      <div className="page-head">
        <h2>Varer</h2>
        <div className="seg" role="tablist" aria-label="Visning">
          <button role="tab" aria-selected={view === 'katalog'} className={view === 'katalog' ? 'on' : ''} onClick={() => useEditor.getState().set({ section: 'katalog' })} data-testid="items-tab-mine">
            Mine varer <span className="muted">({n(items)})</span>
          </button>
          <button role="tab" aria-selected={view === 'priser'} className={view === 'priser' ? 'on' : ''} onClick={() => useEditor.getState().set({ section: 'priser' })} data-testid="items-tab-priser">
            Alle priser <span className="muted">({n(prices)})</span>
          </button>
        </div>
        <div className="btn-row">
          <span className="muted small">
            {saving ? 'Gemmer …' : 'Gemt i '}
            {!saving && <DataLink />}
          </span>
          <button className={setup ? 'on' : ''} onClick={() => setSetup(!setup)} title="Søgelinks pr. grossist, advarsel om gamle priser og moms" data-testid="items-setup">
            Grossister …
          </button>
          <button className="primary" onClick={() => startPriceImport(setImp)} data-testid="price-import">
            Importér prisfil…
          </button>
        </div>
      </div>
      {setup && <SuppliersCard />}
      {view === 'katalog' ? (
        <HelpScope place="katalog">
          <CatalogView />
        </HelpScope>
      ) : (
        <PriceListView />
      )}
      {imp && <PriceImportDialog fileName={imp.name} table={imp.table} onClose={() => setImp(null)} />}
    </div>
  );
}
