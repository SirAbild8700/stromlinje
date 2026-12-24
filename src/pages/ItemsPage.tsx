/**
 * Varer (v0.23, v0.31): én fane med dit katalog ("Mine varer"), prisbogen ("Alle priser") og en sammenligning af
 * forhandlerne for projektet ("Sammenlign"). Import af prisfiler og forhandlerne er fælles. Visningen følger
 * `editorStore.section` ('katalog' | 'priser' | 'sammenlign').
 */
import { useState } from 'react';
import { useCatalog } from '../catalog/store';
import { usePrices } from '../prices/store';
import type { Table } from '../prices/importFile';
import { useEditor, type Section } from '../store/editorStore';
import { CatalogView } from './CatalogPage';
import { CompareView } from './CompareView';
import { DataLink } from './DataPage';
import { PriceImportDialog } from './PriceImportDialog';
import { PriceListView, startPriceImport } from './PricesPage';
import { SupplierChips, SuppliersCard } from './SuppliersCard';
import { AutoPricesCard } from './AutoPricesCard';
import { HelpScope } from '../help/HelpTip';

export function ItemsPage() {
  const section = useEditor((s) => s.section);
  const view: Section = section === 'priser' || section === 'sammenlign' ? section : 'katalog';
  const items = useCatalog((s) => s.catalog.items.length);
  const prices = usePrices((s) => Object.keys(s.book.items).length);
  const savingCat = useCatalog((s) => s.saving);
  const savingPrices = usePrices((s) => s.saving);
  const saving = savingCat || savingPrices;
  const [imp, setImp] = useState<{ name: string; table: Table } | null>(null);
  const setup = useEditor((s) => s.suppliersOpen);
  const importPrices = () => void startPriceImport(setImp);
  const n = (x: number) => x.toLocaleString('da-DK');
  const tab = (id: Section, label: string, count: number | null, testid: string) => (
    <button role="tab" aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => useEditor.getState().set({ section: id })} data-testid={testid}>
      {label} {count !== null && <span className="muted">({n(count)})</span>}
    </button>
  );
  return (
    <div className="page items-page" data-testid="items-page">
      <div className="page-head">
        <h2>Varer</h2>
        <div className="btn-row">
          <span className="muted small">
            {saving ? 'Gemmer …' : 'Gemt i '}
            {!saving && <DataLink />}
          </span>
          <button
            className={setup ? 'on' : ''}
            onClick={() => useEditor.getState().set({ suppliersOpen: !setup })}
            title="Grossister og egne forhandlere: navn, farve, søgelink, vis/skjul – og advarsel om gamle priser og moms"
            data-testid="items-setup"
          >
            Forhandlere …
          </button>
          {!(view === 'priser' && prices === 0) && (
            <button className={view === 'priser' ? 'primary' : ''} onClick={importPrices} data-testid="price-import">
              Importér prisfil…
            </button>
          )}
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="Visning">
        {tab('katalog', 'Mine varer', items, 'items-tab-mine')}
        {tab('priser', 'Alle priser', prices, 'items-tab-priser')}
        {tab('sammenlign', 'Sammenlign', null, 'items-tab-sammenlign')}
      </div>
      <SupplierChips />
      {setup && <SuppliersCard />}
      {setup && <AutoPricesCard />}
      <HelpScope place="katalog">
        {view === 'katalog' ? <CatalogView /> : view === 'priser' ? <PriceListView onImport={importPrices} /> : <CompareView />}
      </HelpScope>
      {imp && <PriceImportDialog fileName={imp.name} table={imp.table} onClose={() => setImp(null)} />}
    </div>
  );
}
