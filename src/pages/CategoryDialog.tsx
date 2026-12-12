/**
 * Varer → Mine varer (v0.31): dialog til en kategori (navn, placering, varetype, automatiske regler og egne felter) og
 * dialogen "Ny vare" (tom med kategoriens skabelon, fra symboler i projektet eller fra prisbogen).
 */
import { useMemo, useState } from 'react';
import { KIND_SHORT, KINDS } from '../catalog/catalog';
import {
  categoryById,
  categoryPath,
  countIn,
  FIELD_TYPE_LABEL,
  newCategoryId,
  newFieldId,
  templateFor,
  type CatalogCategory,
  type CatalogField,
  type FieldType,
} from '../catalog/categories';
import { deleteCategory, itemFromDevices, saveCategory, uncataloguedDevices } from '../catalog/categoryActions';
import { useCatalog } from '../catalog/store';
import { findReady, READY_ITEMS } from '../catalog/ready';
import { addReadyItem } from '../catalog/actions';
import type { CatalogKind } from '../model/types';
import { formatEl, kr, searchItems, supplierShort, visibleSuppliers, type PriceItem } from '../prices/pricebook';
import { usePrices } from '../prices/store';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { getSymbol, SYMBOLS } from '../symbols/library';
import { SymbolIcon } from '../canvas/render/SymbolGlyph';
import { confirmDialog } from '../ui/dialogs';

const PROT_LABEL: Record<string, string> = {
  MCB: 'Automatsikringer',
  RCBO: 'Kombiafbrydere',
  RCD: 'Fejlstrømsafbrydere',
  smeltesikring: 'Smeltesikringer',
  motorværn: 'Motorværn',
};

/** Tekst for en automatisk regel. */
export function autoLabel(a: string): string {
  const [k, ...rest] = a.split(':');
  const v = rest.join(':');
  if (k === 'kind') return `Type: ${KIND_SHORT[v as CatalogKind] ?? v}`;
  if (k === 'symcat') return `Symbolgruppe: ${v}`;
  if (k === 'sym') return `Symbol: ${getSymbol(v).name}`;
  if (k === 'prot') return `Tavle: ${PROT_LABEL[v] ?? v}`;
  return a;
}

const SYMBOL_GROUPS = [...new Set(SYMBOLS.map((s) => s.category))].sort((a, b) => a.localeCompare(b, 'da'));

function Modal({ title, onClose, children, wide, testid }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; testid: string }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-label={title} data-testid={testid} onKeyDown={(e) => (e.stopPropagation(), e.key === 'Escape' && onClose())}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

/** Ret eller opret en kategori. `cat` = null → ny (under `parentId`, hvis den er givet). */
export function CategoryDialog({ cat, parentId, onClose }: { cat: CatalogCategory | null; parentId?: string; onClose: (id?: string) => void }) {
  const catalog = useCatalog((s) => s.catalog);
  const cats = catalog.categories;
  const [c, setC] = useState<CatalogCategory>(() =>
    cat ? JSON.parse(JSON.stringify(cat)) : { id: '', name: '', ...(parentId ? { parentId } : { kind: 'andet' as CatalogKind }) },
  );
  const set = (p: Partial<CatalogCategory>) => setC((x) => ({ ...x, ...p }));
  const isNew = !cat;
  const hasChildren = !!cat && cats.some((k) => k.parentId === cat.id);
  const tops = cats.filter((k) => !k.parentId && k.id !== c.id);
  const parent = categoryById(cats, c.parentId);
  const inherited = parent?.fields ?? [];
  const fields = c.fields ?? [];
  const setField = (i: number, p: Partial<CatalogField>) => set({ fields: fields.map((f, j) => (j === i ? { ...f, ...p } : f)) });
  const n = cat ? countIn(catalog.items, cats, cat.id) : 0;
  const save = () => {
    const name = c.name.trim();
    if (!name) return;
    const id = c.id || newCategoryId(cats, name);
    const out: CatalogCategory = { ...c, id, name };
    out.fields = (out.fields ?? [])
      .filter((f) => f.name.trim())
      .map((f) => ({
        ...f,
        id: f.id || newFieldId([...cats, out], f.name),
        name: f.name.trim(),
        ...(f.type === 'valg' ? { options: (f.options ?? []).map((o) => o.trim()).filter(Boolean) } : { options: undefined }),
        ...(f.type === 'tal' ? {} : { unit: undefined }),
      }));
    if (!out.fields.length) delete out.fields;
    if (out.parentId) delete out.kind;
    if (!out.auto?.length) delete out.auto;
    saveCategory(JSON.parse(JSON.stringify(out)));
    onClose(id);
  };
  const remove = async () => {
    if (!cat) return;
    const subs = cats.filter((k) => k.parentId === cat.id).length;
    const where = cat.parentId ? `flyttes til ${parent?.name ?? 'hovedkategorien'}` : 'får automatisk kategori igen';
    const text = `Slet "${cat.name}"${subs ? ` og ${subs} underkategorier` : ''}? ${n ? `${n} varer ${where}.` : 'Der er ingen varer i den.'}`;
    if (await confirmDialog('Slet kategori', text, 'Slet')) {
      deleteCategory(cat.id);
      onClose();
    }
  };
  const addAuto = (a: string) => a && !(c.auto ?? []).includes(a) && set({ auto: [...(c.auto ?? []), a] });
  return (
    <Modal title={isNew ? 'Ny kategori' : `Kategori: ${cat!.name}`} onClose={() => onClose()} wide testid="category-dialog">
      <div className="row2">
        <label className="field">
          <span className="field-label">Navn</span>
          <input autoFocus value={c.name} onChange={(e) => set({ name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save()} data-testid="category-name" />
        </label>
        <label className="field">
          <span className="field-label">Placering</span>
          <select
            value={c.parentId ?? ''}
            onChange={(e) => set({ parentId: e.target.value || undefined, ...(e.target.value ? {} : { kind: c.kind ?? parent?.kind ?? 'andet' }) })}
            disabled={hasChildren}
            title={hasChildren ? 'En kategori med underkategorier kan ikke selv blive underkategori (der er to niveauer)' : ''}
            data-testid="category-parent"
          >
            <option value="">Hovedkategori</option>
            {tops.map((t) => (
              <option key={t.id} value={t.id}>
                Under {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!c.parentId && (
        <label className="field">
          <span className="field-label">Varetype for nye varer</span>
          <select value={c.kind ?? 'andet'} onChange={(e) => set({ kind: e.target.value as CatalogKind })}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_SHORT[k]}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="catalog-sub">
        <h4>Varer lægges her automatisk, når de passer til</h4>
        <div className="chip-row">
          {(c.auto ?? []).map((a) => (
            <span key={a} className="chip">
              {autoLabel(a)}
              <button className="link small" onClick={() => set({ auto: (c.auto ?? []).filter((x) => x !== a) })} title="Fjern">
                ×
              </button>
            </span>
          ))}
          {!(c.auto ?? []).length && <span className="muted small">Ingen – kun varer, du selv lægger her.</span>}
        </div>
        <select value="" onChange={(e) => addAuto(e.target.value)} data-testid="category-auto">
          <option value="">+ Tilføj …</option>
          <optgroup label="Symbol">
            {[...SYMBOLS]
              .sort((a, b) => a.name.localeCompare(b.name, 'da'))
              .map((s) => (
                <option key={s.id} value={`sym:${s.id}`}>
                  {s.name}
                </option>
              ))}
          </optgroup>
          <optgroup label="Symbolgruppe">
            {SYMBOL_GROUPS.map((g) => (
              <option key={g} value={`symcat:${g}`}>
                {g}
              </option>
            ))}
          </optgroup>
          <optgroup label="Tavle">
            {Object.entries(PROT_LABEL).map(([k, v]) => (
              <option key={k} value={`prot:${k}`}>
                {v}
              </option>
            ))}
          </optgroup>
          <optgroup label="Type">
            {KINDS.map((k) => (
              <option key={k} value={`kind:${k}`}>
                {KIND_SHORT[k]}
              </option>
            ))}
          </optgroup>
        </select>
        <p className="muted small">Et symbol vejer mest, så symbolgruppe/tavle, så typen. En vare, du selv har lagt i en kategori, bliver der.</p>
      </div>
      <div className="catalog-sub">
        <h4>Egne felter</h4>
        {inherited.length > 0 && <p className="muted small">Arver fra {parent!.name}: {inherited.map((f) => f.name).join(', ')}</p>}
        {fields.length > 0 && (
          <table className="grid-table compact" data-testid="category-fields">
            <thead>
              <tr>
                <th>Felt</th>
                <th>Slags</th>
                <th>Enhed / valgmuligheder (adskilt med komma)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {fields.map((f, i) => (
                <tr key={i}>
                  <td>
                    <input value={f.name} onChange={(e) => setField(i, { name: e.target.value })} placeholder="fx Farve" data-testid={`category-field-name-${i}`} />
                  </td>
                  <td>
                    <select value={f.type} onChange={(e) => setField(i, { type: e.target.value as FieldType })} data-testid={`category-field-type-${i}`}>
                      {(Object.keys(FIELD_TYPE_LABEL) as FieldType[]).map((t) => (
                        <option key={t} value={t}>
                          {FIELD_TYPE_LABEL[t]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {f.type === 'tal' ? (
                      <input value={f.unit ?? ''} onChange={(e) => setField(i, { unit: e.target.value || undefined })} placeholder="fx K, lm, mm" style={{ width: 90 }} />
                    ) : f.type === 'valg' ? (
                      <input
                        value={(f.options ?? []).join(', ')}
                        onChange={(e) => setField(i, { options: e.target.value.split(',').map((o) => o.trimStart()) })}
                        placeholder="Hvid, Sort, Grå"
                        data-testid={`category-field-options-${i}`}
                      />
                    ) : (
                      <span className="muted small">fri tekst</span>
                    )}
                  </td>
                  <td className="nowrap">
                    <button className="small" disabled={i === 0} onClick={() => set({ fields: fields.map((x, j) => (j === i - 1 ? fields[i] : j === i ? fields[i - 1] : x)) })} title="Flyt op">
                      ↑
                    </button>
                    <button className="small" onClick={() => set({ fields: fields.filter((_, j) => j !== i) })} title="Fjern feltet (værdierne på varerne bliver liggende)">
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button className="small" onClick={() => set({ fields: [...fields, { id: '', name: '', type: 'tekst' }] })} data-testid="category-field-add">
          + Felt
        </button>
        <p className="muted small">Felterne vises på varerne i kategorien (og dens underkategorier) og som kolonner i tabellen, hvor de kan sorteres og filtreres.</p>
      </div>
      <div className="modal-buttons">
        {!isNew && (
          <button className="danger" onClick={remove} style={{ marginRight: 'auto' }} data-testid="category-delete">
            Slet kategori
          </button>
        )}
        <button onClick={() => onClose()}>Annuller</button>
        <button className="primary" onClick={save} disabled={!c.name.trim()} data-testid="category-save">
          {isNew ? 'Opret' : 'Gem'}
        </button>
      </div>
    </Modal>
  );
}

type NewSource = 'tom' | 'symbol' | 'pris' | 'faerdig';

/** "Ny vare": tom med kategoriens skabelon, fra symboler i projektet eller fra prisbogen. */
export function NewItemDialog({ categoryId, onClose }: { categoryId: string; onClose: (id?: string) => void }) {
  const catalog = useCatalog((s) => s.catalog);
  const cats = catalog.categories;
  const project = useProject((s) => s.project);
  const book = usePrices((s) => s.book);
  const [src, setSrc] = useState<NewSource>('tom');
  const [cat, setCat] = useState(categoryId || 'k-andet');
  const [name, setName] = useState('');
  const [q, setQ] = useState('');
  const groups = useMemo(() => uncataloguedDevices(project, (id) => getSymbol(id).name), [project]);
  const results = useMemo(() => (src === 'pris' ? searchItems(book, q, 60) : []), [book, q, src]);
  const catSelect = (
    <label className="field">
      <span className="field-label">Kategori</span>
      <select value={cat} onChange={(e) => setCat(e.target.value)} data-testid="new-item-category">
        {src !== 'tom' && <option value="">Automatisk (ud fra symbolet)</option>}
        {cats.map((c) => (
          <option key={c.id} value={c.id}>
            {categoryPath(cats, c.id)}
          </option>
        ))}
      </select>
    </label>
  );
  const createEmpty = () => {
    const t = templateFor(cats, cat || undefined);
    onClose(useCatalog.getState().add({ ...t, ...(name.trim() ? { name: name.trim() } : {}) }));
  };
  const fromPrice = (p: PriceItem) => {
    const t = templateFor(cats, cat || undefined);
    const base = t.kind === 'materiel' || t.kind === 'tavle' ? { kind: t.kind, ...(t.symbolId ? { symbolId: t.symbolId } : {}), ...(t.protection ? { protection: t.protection } : {}) } : { kind: t.kind };
    onClose(
      useCatalog.getState().add({
        ...base,
        ...(cat ? { categoryId: cat } : {}),
        name: p.name || formatEl(p.el),
        unit: p.unit?.toLowerCase() === 'm' ? 'm' : t.unit,
        elNumber: formatEl(p.el),
        ...(p.ean ? { ean: p.ean } : {}),
        ...(p.links && Object.keys(p.links).length ? { links: { ...p.links } } : {}),
      }),
    );
  };
  const shown = visibleSuppliers(book);
  return (
    <Modal title="Ny vare" onClose={() => onClose()} wide testid="new-item-dialog">
      <div className="seg small" role="tablist">
        {(
          [
            ['tom', 'Tom vare'],
            ['symbol', `Fra symbol på tegningen${groups.length ? ` (${groups.length})` : ''}`],
            ['pris', 'Fra prisbogen'],
            ['faerdig', 'Færdige varer'],
          ] as [NewSource, string][]
        ).map(([k, l]) => (
          <button key={k} className={src === k ? 'on' : ''} onClick={() => (setSrc(k), k !== 'tom' && !categoryId && setCat(''), k === 'tom' && !cat && setCat('k-andet'))} data-testid={`new-item-${k}`}>
            {l}
          </button>
        ))}
      </div>
      {src === 'tom' && (
        <>
          <p className="modal-hint">Varen får kategoriens skabelon: varetype, symbol/tavledata og felter. Du retter resten bagefter.</p>
          <div className="row2">
            {catSelect}
            <label className="field">
              <span className="field-label">Navn</span>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && createEmpty()} placeholder="fx Stikkontakt 1-fag m/jord, hvid" data-testid="new-item-name" />
            </label>
          </div>
          <div className="modal-buttons">
            <button onClick={() => onClose()}>Annuller</button>
            <button className="primary" onClick={createEmpty} data-testid="new-item-create">
              Opret
            </button>
          </div>
        </>
      )}
      {src === 'symbol' && (
        <>
          <p className="modal-hint">Symboler i projektet, der ikke har en vare. Varen får symbolets data og dele, og symbolerne kobles til den.</p>
          {catSelect}
          {groups.length === 0 ? (
            <p className="muted">Alle symboler i projektet har en vare (eller projektet er tomt).</p>
          ) : (
            <div className="find-results">
              <table className="grid-table compact">
                <tbody>
                  {groups.map((g) => (
                    <tr key={g.key} className="clickable" onClick={() => onClose(itemFromDevices(g, cat || undefined))} data-testid={`new-from-symbol-${g.symbolId}`}>
                      <td style={{ width: 28 }}>
                        <SymbolIcon symbolId={g.symbolId} size={20} />
                      </td>
                      <td>{g.name}</td>
                      <td className="muted small">{g.elNumber ? formatEl(g.elNumber) : ''}</td>
                      <td className="num">{g.count} stk.</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="modal-buttons">
            <button onClick={() => onClose()}>Luk</button>
          </div>
        </>
      )}
      {src === 'faerdig' && (
        <>
          <p className="modal-hint">
            Tavlekomponenter, programmet kender fra databladene – med mål, data og klemmeplan. Varen lægges i Mine varer, hvor du kan rette den (fx pris og EL-nr.).
          </p>
          <div className="find-results">
            <table className="grid-table compact ready-table">
              <tbody>
                {READY_ITEMS.map((r) => {
                  const have = findReady(catalog.items, r);
                  return (
                    <tr key={r.id} data-testid={`ready-${r.id}`}>
                      <td>
                        <b>{r.item.name}</b>
                        <div className="muted small">{r.summary}</div>
                        <div className="muted small">Fra: {r.source}</div>
                        {r.check.length > 0 && (
                          <ul className="ready-check small">
                            {r.check.map((c, i) => (
                              <li key={i}>{c}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="nowrap" style={{ verticalAlign: 'top' }}>
                        {have ? (
                          <button className="small" onClick={() => onClose(have.id)} data-testid={`ready-open-${r.id}`}>
                            I Mine varer – vis
                          </button>
                        ) : (
                          <button className="small primary" onClick={() => onClose(addReadyItem(r.id)?.id)} data-testid={`ready-add-${r.id}`}>
                            Læg i Mine varer
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="modal-buttons">
            <button onClick={() => onClose()}>Luk</button>
          </div>
        </>
      )}
      {src === 'pris' && (
        <>
          <p className="modal-hint">Find varen i prisbogen. Varen får EL-nr., betegnelse, EAN og links – priserne bliver i prisbogen.</p>
          <div className="row2">
            {catSelect}
            <label className="field">
              <span className="field-label">Søg</span>
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="EL-nr. eller betegnelse" data-testid="new-item-search" />
            </label>
          </div>
          {Object.keys(book.items).length === 0 ? (
            <p className="muted">Prisbogen er tom. Importér en prisfil først.</p>
          ) : (
            <div className="find-results">
              <table className="grid-table compact">
                <tbody>
                  {results.map((p) => {
                    const best = shown.filter((s) => p.quotes[s.id]).sort((a, b) => p.quotes[a.id]!.price - p.quotes[b.id]!.price)[0];
                    return (
                      <tr key={p.el} className="clickable" onClick={() => fromPrice(p)} data-testid={`new-from-price-${p.el}`}>
                        <td className="nowrap">{formatEl(p.el)}</td>
                        <td>{p.name}</td>
                        <td className="num nowrap">{best ? `${kr(p.quotes[best.id]!.price)} kr. (${supplierShort(book, best.id)})` : '–'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="modal-buttons">
            <button onClick={() => onClose()}>Luk</button>
          </div>
        </>
      )}
    </Modal>
  );
}

/** Åbn en ny vare i editoren. */
export const openNewItem = (id: string | undefined) => id && useEditor.getState().set({ catalogItemId: id });
