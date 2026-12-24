/**
 * Varer → Mine varer (v0.18, samlet under Varer i v0.23, som tabel i v0.31): dine egne varer i et kategoritræ med
 * kolonner, der kan vælges og sorteres (navn, kategori, mærke, EL-nr., egne felter, pris pr. forhandler), filter,
 * "ret flere på én gang" og "Ny vare" (tom, fra symbol eller fra prisbogen). Den valgte vare rettes i panelet til højre.
 * Kataloget gemmes i Mine data.
 */
import { useEffect, useMemo, useState } from 'react';
import { SERIES } from '../assembly/catalog';
import { allItems, KIND_SHORT, type Catalog } from '../catalog/catalog';
import { deleteCatalogItem } from '../catalog/actions';
import { brandsOf, categoryById, categoryOf, categoryPath, childrenOf, fieldsFor, inCategory, topCategories, type CatalogCategory, type CatalogField } from '../catalog/categories';
import { moveCategory, patchItems, setItemsCategory } from '../catalog/categoryActions';
import { useCatalog } from '../catalog/store';
import {
  cheapestAt,
  COL_LABEL,
  DEFAULT_COLS,
  fieldCell,
  fieldValues,
  FIXED_COLS,
  matchesQuery,
  priceAt,
  sortItems,
  usedPrice,
  type FixedCol,
  type SortCol,
} from '../catalog/table';
import type { CatalogItem, SeriesId } from '../model/types';
import { NumberInput } from '../panels/fields';
import { setItemQuote } from '../prices/actions';
import { formatEl, kr, normEl, supplierShort, visibleSuppliers, type PriceBook, type Supplier } from '../prices/pricebook';
import { usePrices } from '../prices/store';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { getSymbol } from '../symbols/library';
import { SymbolIcon } from '../canvas/render/SymbolGlyph';
import { confirmDialog } from '../ui/dialogs';
import { itemSummary, ItemEditor, withField } from './CatalogEditor';
import { CategoryDialog, NewItemDialog, openNewItem } from './CategoryDialog';
import { SupplierDot } from './SuppliersCard';
import { EmptyState } from '../ui/EmptyState';

const select = (id: string | null) => useEditor.getState().set({ catalogItemId: id });

// --- Valg, der huskes (kolonner, sortering, kategori) ------------------------------------------------

const PREFS_KEY = 'stromlinje.varer.v1';
interface Prefs {
  cols: Record<string, boolean>;
  sort: SortCol;
  dir: 1 | -1;
  cat: string;
}
function loadPrefs(): Prefs {
  const def: Prefs = { cols: {}, sort: 'navn', dir: 1, cat: '' };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? { ...def, ...JSON.parse(raw) } : def;
  } catch {
    return def;
  }
}
function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // Ingen lagring – valgene glemmes bare
  }
}

const colOn = (cols: Record<string, boolean>, id: string) => cols[id] ?? DEFAULT_COLS[id] ?? true;

export function CatalogView() {
  const catalog = useCatalog((s) => s.catalog);
  const book = usePrices((s) => s.book);
  const project = useProject((s) => s.project);
  const selId = useEditor((s) => s.catalogItemId);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const setPrefs = (p: Partial<Prefs>) =>
    setPrefsState((x) => {
      const n = { ...x, ...p };
      savePrefs(n);
      return n;
    });
  const [query, setQuery] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [brand, setBrand] = useState('');
  const [fieldFilter, setFieldFilter] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [colsOpen, setColsOpen] = useState(false);
  const [catDialog, setCatDialog] = useState<{ cat: CatalogCategory | null; parentId?: string } | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const cats = catalog.categories;
  const catId = categoryById(cats, prefs.cat) ? prefs.cat : '';
  const missing = (project.catalogCopy ?? []).filter((x) => !catalog.items.some((i) => i.id === x.id));
  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of project.sheets) for (const d of s.devices) if (d.catalogId) m.set(d.catalogId, (m.get(d.catalogId) ?? 0) + 1);
    return m;
  }, [project]);
  // Antal varer pr. kategori (hovedkategorien tæller underkategoriernes med)
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of catalog.items) {
      const c = categoryOf(it, cats);
      if (!c) continue;
      m.set(c.id, (m.get(c.id) ?? 0) + 1);
      if (c.parentId) m.set(c.parentId, (m.get(c.parentId) ?? 0) + 1);
    }
    return m;
  }, [catalog.items, cats]);
  const fields = useMemo(() => fieldsFor(cats, catId), [cats, catId]);
  const brands = useMemo(() => brandsOf(catalog.items), [catalog.items]);
  const shown = visibleSuppliers(book);
  const ctx = useMemo(() => ({ book, cats, fields }), [book, cats, fields]);
  const list = useMemo(() => {
    const l = catalog.items.filter(
      (it) =>
        (!catId || inCategory(it, cats, catId)) &&
        (!favOnly || it.favorite) &&
        (!brand || (brand === '-' ? !it.brand?.trim() : it.brand?.trim() === brand)) &&
        fields.every((f) => !fieldFilter[f.id] || String(it.fields?.[f.id] ?? '') === fieldFilter[f.id]) &&
        matchesQuery(it, query),
    );
    return sortItems(l, prefs.sort, prefs.dir, ctx);
  }, [catalog.items, catId, cats, favOnly, brand, fields, fieldFilter, query, prefs.sort, prefs.dir, ctx]);
  // Fjern afkrydsninger for varer, der ikke længere findes
  useEffect(() => {
    if ([...checked].some((id) => !catalog.items.some((x) => x.id === id))) setChecked(new Set([...checked].filter((id) => catalog.items.some((x) => x.id === id))));
  }, [catalog.items, checked]);
  const sel = catalog.items.find((x) => x.id === selId) ?? null;

  // En underkategori (eller en kategori uden underkategorier) er valgt: kategorien står allerede til venstre
  const leaf = !!catId && !childrenOf(cats, catId).length;
  const fixed = FIXED_COLS.filter((c) => colOn(prefs.cols, c) && !(c === 'kategori' && leaf));
  const fieldCols = fields.filter((f) => colOn(prefs.cols, `felt:${f.id}`));
  const supCols = shown.filter((s) => colOn(prefs.cols, `sup:${s.id}`));
  const sortBy = (col: SortCol) => setPrefs(prefs.sort === col ? { dir: prefs.dir === 1 ? -1 : 1 } : { sort: col, dir: 1 });
  const th = (col: SortCol, label: React.ReactNode, cls = '', title?: string) => (
    <th className={cls + ' sortable' + (prefs.sort === col ? ' sorted' : '')} onClick={() => sortBy(col)} title={title ?? 'Klik for at sortere'} data-testid={`catalog-sort-${col}`}>
      {label}
      {prefs.sort === col ? (prefs.dir === 1 ? ' ▲' : ' ▼') : ''}
    </th>
  );
  const allChecked = list.length > 0 && list.every((it) => checked.has(it.id));
  const toggle = (id: string) => setChecked((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  const dragIds = (id: string) => (checked.has(id) ? [...checked] : [id]);

  return (
    <div className="catalog-page" data-testid="catalog-page">
      {catalog.items.length > 0 && (
      <div className="row-gap items-intro">
        <p className="muted small grow">
          Dine faste varer – de bruges i alle projekter. Vælg en kategori til venstre, klik på en overskrift for at sortere, og sæt flueben for at rette flere
          på én gang (eller træk dem over på en kategori). Priserne kan skrives direkte i forhandlernes kolonner; den billigste er fremhævet.
        </p>
        <button className="primary" onClick={() => setNewOpen(true)} data-testid="catalog-new">
          + Ny vare
        </button>
      </div>
      )}
      {missing.length > 0 && (
        <div className="note" data-testid="catalog-missing">
          Projektet bruger {missing.length} {missing.length === 1 ? 'vare' : 'varer'}, som ikke er i dit katalog (fx fra en anden computer).{' '}
          <button className="small" onClick={() => useCatalog.getState().update((c) => void c.items.push(...JSON.parse(JSON.stringify(missing))))}>
            Hent dem ind i kataloget
          </button>
        </div>
      )}
      <div className={'catalog-layout' + (sel ? ' with-editor' : '')}>
        <CategoryTree
          cats={cats}
          counts={counts}
          total={catalog.items.length}
          selected={catId}
          onSelect={(id) => (setPrefs({ cat: id }), setFieldFilter({}))}
          onEdit={(c) => setCatDialog({ cat: c })}
          onNew={(parentId) => setCatDialog({ cat: null, parentId })}
          onDropItems={(ids, id) => setItemsCategory(ids, id)}
        />
        <section className="card catalog-list">
          {catalog.items.length > 0 && (
          <div className="row-gap catalog-filters">
            <input className="grow" placeholder="Søg på navn, EL-nr., mærke, felter …" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="catalog-search" />
            <select value={brand} onChange={(e) => setBrand(e.target.value)} aria-label="Mærke" data-testid="catalog-brand-filter">
              <option value="">Alle mærker</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
              <option value="-">(uden mærke)</option>
            </select>
            {fields
              .filter((f) => f.type !== 'tal')
              .map((f) => (
                <select
                  key={f.id}
                  value={fieldFilter[f.id] ?? ''}
                  onChange={(e) => setFieldFilter((x) => ({ ...x, [f.id]: e.target.value }))}
                  aria-label={f.name}
                  data-testid={`catalog-filter-${f.id}`}
                >
                  <option value="">{f.name}: alle</option>
                  {fieldValues(catalog.items, f).map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              ))}
            <label className="check">
              <input type="checkbox" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)} />
              <span>Kun ★</span>
            </label>
            <div className="cols-menu">
              <button className={colsOpen ? 'on' : ''} onClick={() => setColsOpen(!colsOpen)} data-testid="catalog-cols">
                Kolonner …
              </button>
              {colsOpen && (
                <ColumnsMenu cols={prefs.cols} fields={fields} suppliers={shown} onChange={(cols) => setPrefs({ cols })} onClose={() => setColsOpen(false)} />
              )}
            </div>
          </div>
          )}
          {checked.size > 0 && <BulkBar ids={[...checked]} cats={cats} fields={fields} brands={brands} book={book} onDone={() => setChecked(new Set())} />}
          {catalog.items.length === 0 ? (
            <EmptyState action={{ label: '+ Ny vare', onClick: () => setNewOpen(true), testId: 'catalog-new' }} testId="catalog-empty">
              Læg de varer ind, du plejer at bruge – fra et symbol på tegningen, fra prisbogen eller fra en linje i materialelisten (☆).
            </EmptyState>
          ) : (
            <div className="catalog-table-wrap">
              <table className="grid-table catalog-table" data-testid="catalog-table">
                <thead>
                  <tr>
                    <th className="cb">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={() => setChecked(allChecked ? new Set() : new Set(list.map((x) => x.id)))}
                        title="Vælg alle viste"
                        data-testid="catalog-check-all"
                      />
                    </th>
                    <th className="cb" />
                    {th('navn', 'Navn')}
                    {fixed.filter((c) => c !== 'pris').map((c) => th(c, COL_LABEL[c]))}
                    {fieldCols.map((f) => th(`felt:${f.id}`, f.name + (f.unit ? ` (${f.unit})` : ''), f.type === 'tal' ? 'num' : ''))}
                    {supCols.map((s) =>
                      th(
                        `sup:${s.id}`,
                        <>
                          <SupplierDot s={s} /> {s.short}
                        </>,
                        'num',
                        `Pris hos ${s.name} (ekskl. moms) – klik for at sortere`,
                      ),
                    )}
                    {fixed.includes('pris') && th('pris', 'Pris', 'num', 'Prisen materialelisten bruger: den låste forhandler, ellers den billigste blandt de viste')}
                  </tr>
                </thead>
                <tbody>
                  {list.map((it) => (
                    <ItemRow
                      key={it.id}
                      it={it}
                      sel={it.id === selId}
                      checked={checked.has(it.id)}
                      onCheck={() => toggle(it.id)}
                      dragIds={() => dragIds(it.id)}
                      std={!!it.symbolId && catalog.standard[it.symbolId] === it.id}
                      used={usage.get(it.id) ?? 0}
                      fixed={fixed}
                      fieldCols={fieldCols}
                      supCols={supCols}
                      cats={cats}
                      book={book}
                    />
                  ))}
                </tbody>
              </table>
              {list.length === 0 && <p className="muted small">Ingen varer passer til filteret.</p>}
            </div>
          )}
          {catalog.items.length > 0 && (
            <div className="muted small">
              {list.length} af {catalog.items.length} varer{checked.size ? ` · ${checked.size} valgt` : ''}
            </div>
          )}
        </section>
        {sel && (
          <section className="card catalog-edit">
            <ItemEditor key={sel.id} it={sel} catalog={catalog} book={book} used={usage.get(sel.id) ?? 0} onClose={() => select(null)} />
          </section>
        )}
      </div>
      {catDialog && (
        <CategoryDialog
          cat={catDialog.cat}
          parentId={catDialog.parentId}
          onClose={(id) => {
            setCatDialog(null);
            if (id && !catDialog.cat) setPrefs({ cat: id });
          }}
        />
      )}
      {newOpen && (
        <NewItemDialog
          categoryId={catId}
          onClose={(id) => {
            setNewOpen(false);
            openNewItem(id);
          }}
        />
      )}
    </div>
  );
}

// --- Kategoritræet -------------------------------------------------------------------------------------

function CategoryTree({
  cats,
  counts,
  total,
  selected,
  onSelect,
  onEdit,
  onNew,
  onDropItems,
}: {
  cats: CatalogCategory[];
  counts: Map<string, number>;
  total: number;
  selected: string;
  onSelect: (id: string) => void;
  onEdit: (c: CatalogCategory) => void;
  onNew: (parentId?: string) => void;
  onDropItems: (ids: string[], catId: string) => void;
}) {
  const [over, setOver] = useState('');
  const drop = (id: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes('application/x-strl-items')) return;
      e.preventDefault();
      setOver(id);
    },
    onDragLeave: () => setOver(''),
    onDrop: (e: React.DragEvent) => {
      const raw = e.dataTransfer.getData('application/x-strl-items');
      setOver('');
      if (raw) onDropItems(JSON.parse(raw), id);
    },
  });
  const node = (c: CatalogCategory, sub: boolean) => (
    <div key={c.id} className={'cat-node' + (sub ? ' sub' : ' top') + (selected === c.id ? ' sel' : '') + (over === c.id ? ' over' : '')} {...drop(c.id)}>
      <button className="cat-name" onClick={() => onSelect(c.id)} data-testid={`cat-${c.id}`}>
        {c.name}
        <span className="cat-count">{counts.get(c.id) ?? 0}</span>
      </button>
      <span className="cat-tools">
        <button className="link small" onClick={() => moveCategory(c.id, -1)} title="Flyt op">
          ↑
        </button>
        <button className="link small" onClick={() => onEdit(c)} title="Ret kategorien: navn, placering, felter …" data-testid={`cat-edit-${c.id}`}>
          ⚙
        </button>
      </span>
    </div>
  );
  const top = topOfSelected(cats, selected);
  return (
    <nav className="card cat-tree" data-testid="cat-tree" aria-label="Kategorier">
      <div className={'cat-node top' + (selected === '' ? ' sel' : '')}>
        <button className="cat-name" onClick={() => onSelect('')} data-testid="cat-all">
          Alle varer
          <span className="cat-count">{total}</span>
        </button>
      </div>
      {topCategories(cats).map((t) => (
        <div key={t.id} className="cat-group">
          {node(t, false)}
          {childrenOf(cats, t.id).map((c) => node(c, true))}
        </div>
      ))}
      <div className="cat-new">
        <button className="small" onClick={() => onNew()} data-testid="cat-new">
          + Kategori
        </button>
        {top && (
          <button className="small" onClick={() => onNew(top.id)} title={`Ny underkategori under ${top.name}`} data-testid="cat-new-sub">
            + Under {top.name}
          </button>
        )}
      </div>
    </nav>
  );
}

const topOfSelected = (cats: CatalogCategory[], id: string) => {
  const c = categoryById(cats, id);
  return c?.parentId ? categoryById(cats, c.parentId) : c;
};

// --- Rækken i tabellen -------------------------------------------------------------------------------

function ItemRow({
  it,
  sel,
  checked,
  onCheck,
  dragIds,
  std,
  used,
  fixed,
  fieldCols,
  supCols,
  cats,
  book,
}: {
  it: CatalogItem;
  sel: boolean;
  checked: boolean;
  onCheck: () => void;
  dragIds: () => string[];
  std: boolean;
  used: number;
  fixed: FixedCol[];
  fieldCols: CatalogField[];
  supCols: Supplier[];
  cats: CatalogCategory[];
  book: PriceBook;
}) {
  const cheapest = cheapestAt(it, book);
  const priced = supCols.filter((s) => priceAt(it, book, s.id).price !== null).length;
  const up = usedPrice(it, book);
  const el = normEl(it.elNumber);
  const cell = (c: FixedCol) => {
    switch (c) {
      case 'kategori':
        return <td key={c} className="small">{categoryPath(cats, categoryOf(it, cats)?.id)}</td>;
      case 'maerke':
        return <td key={c}>{it.brand ?? ''}</td>;
      case 'elnr':
        return <td key={c} className="nowrap">{it.parts?.length ? <span className="muted small">sæt ({it.parts.length} dele)</span> : it.elNumber ? formatEl(normEl(it.elNumber) || it.elNumber) : ''}</td>;
      case 'type':
        return <td key={c} className="small">{KIND_SHORT[it.kind]}</td>;
      case 'symbol':
        return <td key={c} className="small">{it.symbolId ? getSymbol(it.symbolId).name : ''}</td>;
      case 'enhed':
        return <td key={c}>{it.unit ?? 'stk'}</td>;
      default:
        return null;
    }
  };
  return (
    <tr
      className={'catalog-row' + (sel ? ' sel' : '') + (checked ? ' checked' : '')}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('input, button, select, .num-input')) return;
        select(it.id);
      }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-strl-items', JSON.stringify(dragIds()));
        e.dataTransfer.effectAllowed = 'move';
      }}
      data-testid={`catalog-item-${it.id}`}
    >
      <td className="cb">
        <input type="checkbox" checked={checked} onChange={onCheck} data-testid={`catalog-check-${it.id}`} />
      </td>
      <td className="cb">
        <button
          className={'fav' + (it.favorite ? ' on' : '')}
          title={it.favorite ? 'Fjern fra "Mine varer" i symbolpaletten' : 'Vis under "Mine varer" i symbolpaletten'}
          onClick={() => useCatalog.getState().patch(it.id, { favorite: it.favorite ? undefined : true })}
        >
          {it.favorite ? '★' : '☆'}
        </button>
      </td>
      <td className="catalog-name-cell">
        <div className="catalog-name">
          {it.symbolId ? <SymbolIcon symbolId={it.symbolId} size={20} /> : <span className="catalog-ico" />}
          <span className="grow">{it.name}</span>
          {std && <span className="badge">standard</span>}
          {used ? <span className="badge muted">{used} i projektet</span> : null}
        </div>
        <div className="muted small">{itemSummary(it)}</div>
      </td>
      {fixed.filter((c) => c !== 'pris').map(cell)}
      {fieldCols.map((f) => (
        <td key={f.id} className={f.type === 'tal' ? 'num' : ''}>
          {fieldCell(it, f)}
        </td>
      ))}
      {supCols.map((s) => {
        const p = priceAt(it, book, s.id);
        const best = s.id === cheapest && priced > 1;
        if (it.parts?.length)
          return (
            <td key={s.id} className={'num' + (best ? ' cheapest-cell' : '')} data-testid={`catalog-price-${it.id}-${s.id}`}>
              {p.price === null ? <span className="muted">–</span> : kr(p.price)}
              {p.price !== null && p.missing > 0 && <div className="price-date old">{p.missing} dele mangler</div>}
            </td>
          );
        return (
          <td key={s.id} className={'num price-cell' + (best ? ' cheapest' : '') + (p.old ? ' old-price' : '')} data-testid={`catalog-price-${it.id}-${s.id}`}>
            <NumberInput
              value={p.price}
              allowEmpty
              decimals={2}
              min={0}
              width={84}
              onChange={(v) => {
                if ((v ?? null) === p.price) return;
                if (el) usePrices.getState().setQuote(el, s.id, v ?? null, it.name);
                else setItemQuote(it.id, s.id, v ?? null);
              }}
            />
          </td>
        );
      })}
      {fixed.includes('pris') && (
        <td className="num nowrap" data-testid={`catalog-used-${it.id}`}>
          {up.price === null ? (
            <span className="muted">ingen pris</span>
          ) : (
            <>
              {kr(up.price)}
              <div className="price-date">
                {up.supplier ? `${up.locked ? '🔒 ' : ''}${supplierShort(book, up.supplier)}` : it.parts?.length ? 'pr. del' : 'uden forhandler'}
              </div>
            </>
          )}
        </td>
      )}
    </tr>
  );
}

// --- Kolonner ----------------------------------------------------------------------------------------

function ColumnsMenu({
  cols,
  fields,
  suppliers,
  onChange,
  onClose,
}: {
  cols: Record<string, boolean>;
  fields: CatalogField[];
  suppliers: Supplier[];
  onChange: (c: Record<string, boolean>) => void;
  onClose: () => void;
}) {
  const box = (id: string, label: React.ReactNode) => (
    <label key={id} className="check">
      <input type="checkbox" checked={colOn(cols, id)} onChange={(e) => onChange({ ...cols, [id]: e.target.checked })} data-testid={`col-${id}`} />
      <span>{label}</span>
    </label>
  );
  return (
    <div className="cols-pop card" data-testid="catalog-cols-menu" onMouseLeave={onClose}>
      <div className="muted small">Kolonner</div>
      {FIXED_COLS.map((c) => box(c, COL_LABEL[c]))}
      {fields.length > 0 && <div className="muted small">Egne felter</div>}
      {fields.map((f) => box(`felt:${f.id}`, f.name))}
      <div className="muted small">Forhandlere (skjulte forhandlere vises aldrig)</div>
      {suppliers.map((s) =>
        box(
          `sup:${s.id}`,
          <>
            <SupplierDot s={s} /> {s.name}
          </>,
        ),
      )}
      <button className="small" onClick={() => onChange({})}>
        Nulstil
      </button>
    </div>
  );
}

// --- Ret flere på én gang ----------------------------------------------------------------------------

function BulkBar({
  ids,
  cats,
  fields,
  brands,
  book,
  onDone,
}: {
  ids: string[];
  cats: CatalogCategory[];
  fields: CatalogField[];
  brands: string[];
  book: PriceBook;
  onDone: () => void;
}) {
  const [brand, setBrand] = useState('');
  const [fieldId, setFieldId] = useState('');
  const [fieldVal, setFieldVal] = useState('');
  const all = useCatalog((s) => s.catalog.items);
  const sets = useMemo(() => all.filter((x) => ids.includes(x.id) && x.parts?.length).length, [all, ids]);
  const field = fields.find((f) => f.id === fieldId);
  const msg = (t: string) => useEditor.getState().set({ statusMessage: t });
  const n = ids.length;
  return (
    <div className="bulk-bar" data-testid="bulk-bar">
      <b>{n} valgt</b>
      <select
        value=""
        onChange={(e) => {
          const v = e.target.value;
          if (!v) return;
          setItemsCategory(ids, v === 'auto' ? null : v);
          msg(`${n} varer flyttet til ${v === 'auto' ? 'automatisk kategori' : categoryPath(cats, v)}.`);
        }}
        data-testid="bulk-category"
      >
        <option value="">Kategori …</option>
        <option value="auto">Automatisk (ud fra symbol/type)</option>
        {cats.map((c) => (
          <option key={c.id} value={c.id}>
            {categoryPath(cats, c.id)}
          </option>
        ))}
      </select>
      <span className="bulk-group">
        <input list="bulk-brands" placeholder="Mærke" value={brand} onChange={(e) => setBrand(e.target.value)} onKeyDown={(e) => e.stopPropagation()} style={{ width: 110 }} data-testid="bulk-brand" />
        <datalist id="bulk-brands">
          {brands.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
        <button
          className="small"
          onClick={() => {
            const b = brand.trim();
            patchItems(ids, (it) => {
              if (b) it.brand = b;
              else delete it.brand;
            });
            msg(b ? `Mærket "${b}" er sat på ${n} varer.` : `Mærket er fjernet fra ${n} varer.`);
          }}
          data-testid="bulk-brand-set"
        >
          Sæt mærke
        </button>
      </span>
      <select
        value=""
        onChange={(e) => {
          const v = e.target.value;
          if (!v) return;
          patchItems(ids, (it) => {
            if (v === 'billigste') delete it.supplier;
            else it.supplier = v;
          });
          msg(v === 'billigste' ? `${n} varer bruger nu den billigste forhandler.` : `${n} varer er låst til ${supplierShort(book, v)}.`);
        }}
        data-testid="bulk-supplier"
      >
        <option value="">Forhandler …</option>
        <option value="billigste">Billigste</option>
        {visibleSuppliers(book).map((s) => (
          <option key={s.id} value={s.id}>
            🔒 {s.name}
          </option>
        ))}
      </select>
      {sets > 0 && (
        <select
          value=""
          onChange={(e) => {
            const v = e.target.value as SeriesId;
            if (!v) return;
            patchItems(ids, (it) => {
              if (it.parts?.length) it.series = v;
            });
            msg(`Serien er sat på ${sets} sæt.`);
          }}
          title="Serien (3D) gælder kun sæt af dele"
          data-testid="bulk-series"
        >
          <option value="">Serie (3D) …</option>
          {SERIES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      )}
      {fields.length > 0 && (
        <span className="bulk-group">
          <select value={fieldId} onChange={(e) => (setFieldId(e.target.value), setFieldVal(''))} data-testid="bulk-field">
            <option value="">Felt …</option>
            {fields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          {field &&
            (field.type === 'valg' ? (
              <select value={fieldVal} onChange={(e) => setFieldVal(e.target.value)} data-testid="bulk-field-value">
                <option value="">—</option>
                {(field.options ?? []).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <input value={fieldVal} onChange={(e) => setFieldVal(e.target.value)} onKeyDown={(e) => e.stopPropagation()} style={{ width: 90 }} data-testid="bulk-field-value" />
            ))}
          {field && (
            <button
              className="small"
              onClick={() => {
                const raw = fieldVal.trim();
                const v = field.type === 'tal' && raw ? Number(raw.replace(',', '.')) : raw;
                if (field.type === 'tal' && raw && !Number.isFinite(v)) return;
                patchItems(ids, (it) => {
                  const f = withField(it.fields, field.id, v === '' ? undefined : v);
                  if (f) it.fields = f;
                  else delete it.fields;
                });
                msg(`${field.name} er sat på ${n} varer.`);
              }}
              data-testid="bulk-field-set"
            >
              Sæt
            </button>
          )}
        </span>
      )}
      <button className="small" onClick={() => patchItems(ids, (it) => void (it.favorite = true))} title='Vis under "Mine varer" i symbolpaletten'>
        ★
      </button>
      <button className="small" onClick={() => patchItems(ids, (it) => void delete it.favorite)} title='Fjern fra "Mine varer" i symbolpaletten'>
        ☆
      </button>
      <button
        className="small danger"
        onClick={async () => {
          if (await confirmDialog('Slet varer', `Slet ${n} varer fra kataloget? Symboler i projektet beholder deres data, men følger ikke længere varerne.`, 'Slet')) {
            for (const id of ids) deleteCatalogItem(id);
            onDone();
          }
        }}
        data-testid="bulk-delete"
      >
        Slet
      </button>
      <button className="small" onClick={onDone} data-testid="bulk-clear">
        Fravælg
      </button>
    </div>
  );
}

/** Kataloget som liste til "Mine varer" (inkl. varer fra projektets kopi). */
export const catalogMateriel = (cat: Catalog, project?: { catalogCopy?: CatalogItem[] }) => allItems(cat, project).filter((x) => x.kind === 'materiel' && x.symbolId);
