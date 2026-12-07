/** Egenskaber → Vare fra kataloget (v0.18): vælg varen, se rettelser i hånden, gem symbolet som ny vare. */
import { openCatalogItem, resetDevicesToItem, saveDeviceToCatalog, setDevicesItem } from '../catalog/actions';
import { allItems, itemFromDevice, PROP_LABEL } from '../catalog/catalog';
import { useCatalog } from '../catalog/store';
import type { CatalogPropKey, Device } from '../model/types';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { getSymbol } from '../symbols/library';
import { promptText } from '../ui/dialogs';
import { Section } from './fields';

const LOCAL_LABEL = (k: string) => (k === 'product' ? 'EL-nr./dele' : PROP_LABEL[k as CatalogPropKey] ?? k);

export function CatalogSection({ items }: { items: Device[] }) {
  const catalog = useCatalog((s) => s.catalog);
  const project = useProject((s) => s.project);
  const symbolId = items.every((d) => d.symbolId === items[0].symbolId) ? items[0].symbolId : null;
  if (!symbolId) return null;
  const options = allItems(catalog, project).filter((it) => it.kind === 'materiel' && it.symbolId === symbolId);
  const ids = items.map((d) => d.id);
  const cur = items.every((d) => d.catalogId === items[0].catalogId) ? items[0].catalogId : undefined;
  const mixed = !items.every((d) => d.catalogId === items[0].catalogId);
  const item = cur ? options.find((x) => x.id === cur) : undefined;
  const local = [...new Set(items.flatMap((d) => d.catalogLocal ?? []))];
  const std = catalog.standard[symbolId];
  const one = items.length === 1 ? items[0] : null;
  const onlyCopy = item && !catalog.items.some((x) => x.id === item.id);
  return (
    <Section
      title="Vare fra kataloget"
      actions={
        item && !onlyCopy ? (
          <button className="link small" onClick={() => openCatalogItem(item.id)} title="Åbn varen under Varer → Mine varer">
            Åbn varen
          </button>
        ) : undefined
      }
    >
      <select
        value={mixed ? '__mixed' : (cur ?? '')}
        onChange={(e) => e.target.value !== '__mixed' && setDevicesItem(ids, e.target.value || null)}
        onKeyDown={(e) => e.stopPropagation()}
        data-testid="device-catalog-item"
      >
        {mixed && <option value="__mixed">(forskellige)</option>}
        <option value="">— ingen vare (generisk {getSymbol(symbolId).name.toLowerCase()}) —</option>
        {options.map((it) => (
          <option key={it.id} value={it.id}>
            ★ {it.name}
            {it.id === std ? ' (standard)' : ''}
          </option>
        ))}
      </select>
      {item && (
        <p className="muted small">
          Data og {item.parts?.length ? 'dele' : 'EL-nr.'} følger varen{onlyCopy ? ' (kopi gemt i projektet – varen findes ikke i dit katalog)' : ''}.
        </p>
      )}
      {cur && local.length > 0 && (
        <div className="note small" data-testid="device-catalog-local">
          Rettet her: {local.map(LOCAL_LABEL).join(', ')} – følger ikke varen.{' '}
          <button className="small" onClick={() => resetDevicesToItem(ids)}>
            Brug varens værdier
          </button>
          {one && item && !onlyCopy && (
            <button
              className="small"
              onClick={() => {
                const data = itemFromDevice(one, item.name);
                useCatalog.getState().patch(item.id, { props: data.props, parts: data.parts, series: data.series, elNumber: data.elNumber ?? item.elNumber });
                resetDevicesToItem(ids);
              }}
              title="Gem dette symbols værdier i varen – så får alle symboler med varen dem"
            >
              Gem i varen
            </button>
          )}
        </div>
      )}
      {one && (
        <button
          className="small"
          onClick={async () => {
            const name = await promptText('Gem som vare i kataloget', one.props.productName || one.label || getSymbol(one.symbolId).name, 'Varens navn (fx "LK FUGA afbryder 1-polet, hvid")');
            if (!name?.trim()) return;
            saveDeviceToCatalog(one, name.trim(), !std);
            useEditor.getState().set({ statusMessage: `"${name.trim()}" er gemt i kataloget${!std ? ' som standard for symbolet' : ''}.` });
          }}
          data-testid="device-save-catalog"
        >
          ☆ Gem som ny vare …
        </button>
      )}
    </Section>
  );
}
