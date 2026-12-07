/**
 * Siden Katalog (v0.18): dine egne varer med EL-nr., priser og data. Materiel hører til et symbol (og kan være et sæt
 * af dele); tavle, kabler, smarthome og føringsveje bruges via materialelisten. Kataloget gemmes i Mine data.
 */
import { useMemo, useState } from 'react';
import { DataLink } from './DataPage';
import { DEFAULT_KITS, FACE_LABEL, MOUNT_LABEL, ROLE_LABEL, SERIES, standardKit } from '../assembly/catalog';
import { buildMaterials } from '../calc/materials';
import { allItems, itemKeys, KIND_LABEL, KIND_SHORT, KINDS, PROP_KEYS, PROP_LABEL, protectionLabelOf, type Catalog } from '../catalog/catalog';
import { deleteCatalogItem, placeCatalogItem } from '../catalog/actions';
import { useCatalog } from '../catalog/store';
import { CABLE_PRESETS, cableSpecLabel } from '../model/catalog';
import type { AssemblyPart, AssemblyRole, CatalogItem, CatalogKind, CatalogProtection, InsertFace, InsertFn, MountKind, SeriesId, SupplierKey } from '../model/types';
import { faceFromFn, FN_LABEL, FNS, newUid } from '../assembly/units';
import { Field, NumberInput, Select, TextInput } from '../panels/fields';
import { formatEl, kr, normEl, priceFor, type PriceBook } from '../prices/pricebook';
import { usePrices } from '../prices/store';
import { SMART_PRODUCTS } from '../smart/catalog';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { getSymbol, SYMBOLS } from '../symbols/library';
import { SymbolIcon } from '../canvas/render/SymbolGlyph';
import { confirmDialog } from '../ui/dialogs';

const select = (id: string | null) => useEditor.getState().set({ catalogItemId: id });
const patch = (id: string, p: Partial<CatalogItem>) => useCatalog.getState().patch(id, p);

/** Varens pris (kr. ekskl. moms): sættets dele lagt sammen, ellers EL-nr. i prisbogen, ellers prisen skrevet på varen. */
export function itemPrice(it: CatalogItem, book: PriceBook): { price: number | null; missing: number } {
  if (it.parts?.length) {
    let sum = 0;
    let missing = 0;
    for (const p of it.parts) {
      const q = p.elNumber ? priceFor(book, p.elNumber, it.supplier).quote : null;
      if (q) sum += q.price * (p.qty ?? 1);
      else missing++;
    }
    return { price: missing === it.parts.length ? null : Math.round(sum * 100) / 100, missing };
  }
  const q = it.elNumber ? priceFor(book, it.elNumber, it.supplier).quote : null;
  const price = q?.price ?? it.price ?? null;
  return { price, missing: price === null ? 1 : 0 };
}

/** Kort beskrivelse af varen (symbol, kabel, tavledata …). */
function itemSummary(it: CatalogItem): string {
  if (it.kind === 'materiel') {
    const bits = [it.symbolId ? getSymbol(it.symbolId).name : 'intet symbol'];
    if (it.props?.ipRating) bits.push(it.props.ipRating);
    if (it.props?.powerW) bits.push(`${it.props.powerW} W`);
    bits.push(it.parts?.length ? `sæt med ${it.parts.length} dele` : 'én vare');
    return bits.join(' · ');
  }
  if (it.kind === 'kabel' && it.cable) return `${cableSpecLabel(it.cable)}${it.cable.outerDiameterMm ? ` · Ø ${String(it.cable.outerDiameterMm).replace('.', ',')} mm` : ''}`;
  if (it.kind === 'tavle' && it.protection) return protectionLabelOf(it.protection);
  if (it.kind === 'smart' && it.smartProductId) return SMART_PRODUCTS.find((p) => p.id === it.smartProductId)?.name ?? it.smartProductId;
  return it.matchLabel ? `bruges til: ${it.matchLabel}` : itemKeys(it).length ? `${itemKeys(it).length} materialelinjer` : 'ikke koblet til en materialelinje';
}

function newItem(kind: CatalogKind): Omit<CatalogItem, 'id'> {
  const base = { kind, name: 'Ny vare', unit: kind === 'kabel' ? 'm' : 'stk' };
  if (kind === 'materiel') return { ...base, name: 'Ny afbryder', symbolId: 'afb-1', favorite: true };
  if (kind === 'kabel') return { ...base, name: 'PVIK 3G1,5', cable: { ...CABLE_PRESETS[0].spec } };
  if (kind === 'tavle') return { ...base, name: 'Automatsikring B13 1-polet', protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 } };
  if (kind === 'smart') return { ...base, name: SMART_PRODUCTS[0].name, smartProductId: SMART_PRODUCTS[0].id };
  return base;
}

export function CatalogPage() {
  const catalog = useCatalog((s) => s.catalog);
  const saving = useCatalog((s) => s.saving);
  const book = usePrices((s) => s.book);
  const project = useProject((s) => s.project);
  const selId = useEditor((s) => s.catalogItemId);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<CatalogKind | ''>('');
  const missing = (project.catalogCopy ?? []).filter((x) => !catalog.items.some((i) => i.id === x.id));
  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of project.sheets) for (const d of s.devices) if (d.catalogId) m.set(d.catalogId, (m.get(d.catalogId) ?? 0) + 1);
    return m;
  }, [project]);
  const q = query.trim().toLowerCase();
  const list = catalog.items.filter(
    (it) =>
      (!kind || it.kind === kind) &&
      (!q || [it.name, it.elNumber ?? '', itemSummary(it), ...(it.parts ?? []).map((p) => `${p.name} ${p.elNumber ?? ''}`)].join(' ').toLowerCase().includes(q)),
  );
  const sel = catalog.items.find((x) => x.id === selId) ?? null;
  const add = (k: CatalogKind) => select(useCatalog.getState().add(newItem(k)));

  return (
    <div className="page catalog-page" data-testid="catalog-page">
      <div className="page-head">
        <h2>Katalog – mine varer</h2>
        <div className="row-gap">
          <span className="muted small">
            {saving ? 'Gemmer …' : `${catalog.items.length} varer · gemt i `}
            {!saving && <DataLink />}
          </span>
          <select value="" onChange={(e) => e.target.value && add(e.target.value as CatalogKind)} data-testid="catalog-new">
            <option value="">+ Ny vare …</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="muted small">
        Dine faste varer med EL-nr., priser og data. Materiel hører til et symbol: når du sætter symbolet ind, får det varens data, og
        retter du varen her, følger symbolerne med. Tavle, kabler, smarthome og føringsveje bruges automatisk i materialelisten. Tip: tryk ☆
        ud for en linje i materialelisten for at gemme den her.
      </p>
      {missing.length > 0 && (
        <div className="note" data-testid="catalog-missing">
          Projektet bruger {missing.length} {missing.length === 1 ? 'vare' : 'varer'}, som ikke er i dit katalog (fx fra en anden computer).{' '}
          <button className="small" onClick={() => useCatalog.getState().update((c) => void c.items.push(...JSON.parse(JSON.stringify(missing))))}>
            Hent dem ind i kataloget
          </button>
        </div>
      )}
      <div className="catalog-layout">
        <section className="card catalog-list">
          <div className="row-gap">
            <input className="grow" placeholder="Søg på navn, EL-nr. eller symbol …" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="catalog-search" />
            <select value={kind} onChange={(e) => setKind(e.target.value as CatalogKind | '')}>
              <option value="">Alle typer</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_SHORT[k]}
                </option>
              ))}
            </select>
          </div>
          {catalog.items.length === 0 && (
            <div className="muted small catalog-empty">
              Kataloget er tomt. Opret en vare med "+ Ny vare", eller gem en linje fra materialelisten (☆) eller et symbol fra Egenskaber.
            </div>
          )}
          {KINDS.filter((k) => list.some((it) => it.kind === k)).map((k) => (
            <div key={k} className="catalog-group">
              <h4>{KIND_SHORT[k]}</h4>
              {list
                .filter((it) => it.kind === k)
                .sort((a, b) => a.name.localeCompare(b.name, 'da'))
                .map((it) => {
                  const p = itemPrice(it, book);
                  const std = it.symbolId && catalog.standard[it.symbolId] === it.id;
                  return (
                    <div key={it.id} className={'catalog-row' + (it.id === selId ? ' sel' : '')} onClick={() => select(it.id)} data-testid={`catalog-item-${it.id}`}>
                      <button
                        className={'fav' + (it.favorite ? ' on' : '')}
                        title={it.favorite ? 'Fjern fra "Mine varer"' : 'Vis under "Mine varer" i symbolpaletten'}
                        onClick={(e) => (e.stopPropagation(), patch(it.id, { favorite: it.favorite ? undefined : true }))}
                      >
                        {it.favorite ? '★' : '☆'}
                      </button>
                      {it.symbolId ? <SymbolIcon symbolId={it.symbolId} size={22} /> : <span className="catalog-ico" />}
                      <div className="grow">
                        <div className="catalog-name">
                          {it.name}
                          {std && <span className="badge">standard</span>}
                          {usage.get(it.id) ? <span className="badge muted">{usage.get(it.id)} i projektet</span> : null}
                        </div>
                        <div className="muted small">
                          {it.elNumber ? `${formatEl(it.elNumber)} · ` : ''}
                          {itemSummary(it)}
                        </div>
                      </div>
                      <div className="num small">{p.price === null ? <span className="muted">ingen pris</span> : `${kr(p.price)} kr.`}</div>
                    </div>
                  );
                })}
            </div>
          ))}
        </section>
        <section className="card catalog-edit">
          {sel ? <ItemEditor key={sel.id} it={sel} catalog={catalog} book={book} used={usage.get(sel.id) ?? 0} /> : <p className="muted">Vælg en vare i listen – eller opret en ny.</p>}
        </section>
      </div>
    </div>
  );
}

function ItemEditor({ it, catalog, book, used }: { it: CatalogItem; catalog: Catalog; book: PriceBook; used: number }) {
  const up = (p: Partial<CatalogItem>) => patch(it.id, p);
  const el = normEl(it.elNumber);
  const priceSupplier: SupplierKey = it.supplier ?? 'lm';
  const project = useProject((s) => s.project);
  const lines = useMemo(() => buildMaterials(project, null, undefined, catalog), [project, catalog]);
  const std = it.symbolId ? catalog.standard[it.symbolId] === it.id : false;
  const setStd = (on: boolean) =>
    useCatalog.getState().update((c) => {
      if (!it.symbolId) return;
      if (on) c.standard[it.symbolId] = it.id;
      else if (c.standard[it.symbolId] === it.id) delete c.standard[it.symbolId];
    });
  const isSet = !!it.parts?.length;
  const p = itemPrice(it, book);
  return (
    <div className="catalog-editor" data-testid="catalog-editor">
      <div className="row-gap">
        <h3 className="grow">{it.name || 'Uden navn'}</h3>
        {it.kind === 'materiel' && it.symbolId && (
          <button onClick={() => placeCatalogItem(it)} title="Gå til tegningen og sæt varen ind">
            Sæt ind på tegningen
          </button>
        )}
        <button onClick={() => select(useCatalog.getState().add({ ...JSON.parse(JSON.stringify(it)), name: `${it.name} (kopi)` }))}>Kopiér</button>
        <button
          className="danger"
          onClick={async () => {
            if (await confirmDialog('Slet vare', `Slet "${it.name}" fra kataloget?${used ? ` ${used} symboler i projektet beholder deres data, men følger ikke længere varen.` : ''}`)) {
              deleteCatalogItem(it.id);
              select(null);
            }
          }}
        >
          Slet
        </button>
      </div>
      <div className="row2">
        <Field label="Navn">
          <TextInput value={it.name} onChange={(v) => up({ name: v })} />
        </Field>
        <Field label="Type">
          <Select value={it.kind} options={KINDS.map((k) => ({ value: k, label: KIND_SHORT[k] }))} onChange={(v) => up({ kind: v })} />
        </Field>
      </div>
      {!isSet && (
        <div className="row2">
          <Field label="EL-nr.">
            <TextInput value={it.elNumber ?? ''} onChange={(v) => up({ elNumber: v.trim() || undefined })} placeholder="fx 13 400 03" />
          </Field>
          <Field label="EAN">
            <TextInput value={it.ean ?? ''} onChange={(v) => up({ ean: v.trim() || undefined })} />
          </Field>
        </div>
      )}
      <div className="row2">
        <Field label="Enhed">
          <Select value={it.unit ?? 'stk'} options={['stk', 'm', 'pk', 'rl'].map((u) => ({ value: u, label: u }))} onChange={(v) => up({ unit: v })} />
        </Field>
        <Field label="Foretrukken grossist">
          <Select
            value={it.supplier ?? ''}
            options={[{ value: '', label: 'Billigste' }, ...book.suppliers.map((s) => ({ value: s.id, label: s.name }))]}
            onChange={(v) => up({ supplier: (v || undefined) as SupplierKey | undefined })}
          />
        </Field>
      </div>

      {/* Priser */}
      <div className="catalog-sub">
        <h4>Pris {p.price !== null && <span className="muted small">– {kr(p.price)} kr. ekskl. moms{isSet && p.missing ? ` (${p.missing} dele uden pris)` : ''}</span>}</h4>
        {isSet ? (
          <p className="muted small">Sættets pris er delenes priser lagt sammen. Skriv priserne ud for delene nedenfor (de gemmes i prisbogen pr. EL-nr.).</p>
        ) : el ? (
          <div className="catalog-quotes">
            {book.suppliers.map((s) => {
              const q = book.items[el]?.quotes[s.id];
              return (
                <Field key={s.id} label={`${s.name}${q ? ` (${new Date(q.date + 'T00:00:00').toLocaleDateString('da-DK')})` : ''}`}>
                  <NumberInput value={q?.price} allowEmpty decimals={2} unit="kr." onChange={(v) => usePrices.getState().setQuote(el, s.id, v ?? null, it.name)} />
                </Field>
              );
            })}
          </div>
        ) : (
          <Field label="Pris (kr. ekskl. moms) – varen har intet EL-nr.">
            <NumberInput value={it.price} allowEmpty decimals={2} unit="kr." onChange={(v) => up({ price: v })} />
          </Field>
        )}
      </div>

      {it.kind === 'materiel' && <MaterielEditor it={it} up={up} std={std} setStd={setStd} book={book} priceSupplier={priceSupplier} used={used} />}
      {it.kind === 'kabel' && <CableEditor it={it} up={up} />}
      {it.kind === 'tavle' && <ProtectionEditor it={it} up={up} />}
      {it.kind === 'smart' && (
        <div className="catalog-sub">
          <h4>Smarthome-produkt</h4>
          <Select value={it.smartProductId ?? ''} options={SMART_PRODUCTS.map((x) => ({ value: x.id, label: x.name }))} onChange={(v) => up({ smartProductId: v })} />
        </div>
      )}
      <div className="catalog-sub">
        <h4>Bruges i materialelisten til</h4>
        {itemKeys(it).length === 0 ? (
          <p className="muted small">{it.kind === 'materiel' ? 'Materiel kobles via symbolet – ikke via materialelisten.' : 'Ingen linjer endnu.'}</p>
        ) : (
          <ul className="catalog-keys">
            {itemKeys(it).map((k) => {
              const own = it.matchKeys?.includes(k);
              const l = lines.find((x) => x.key === k);
              return (
                <li key={k}>
                  {l?.name ?? (k === it.matchKeys?.[0] && it.matchLabel) ?? k}
                  {l ? <span className="muted small"> · {l.quantity.toLocaleString('da-DK')} {l.unit} i projektet</span> : <span className="muted small"> · ikke i projektet</span>}
                  {own && (
                    <button className="link small" onClick={() => up({ matchKeys: it.matchKeys!.filter((x) => x !== k) })}>
                      fjern
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {it.kind !== 'materiel' && (
          <select
            value=""
            onChange={(e) => e.target.value && up({ matchKeys: [...new Set([...(it.matchKeys ?? []), e.target.value])], matchLabel: it.matchLabel ?? lines.find((l) => l.key === e.target.value)?.name })}
            data-testid="catalog-add-key"
          >
            <option value="">+ Brug varen til en linje fra projektets materialeliste …</option>
            {lines
              .filter((l) => !l.extraId && !itemKeys(it).includes(l.key))
              .map((l) => (
                <option key={l.key} value={l.key}>
                  {l.category}: {l.name}
                </option>
              ))}
          </select>
        )}
      </div>
      <Field label="Noter">
        <TextInput value={it.notes ?? ''} onChange={(v) => up({ notes: v || undefined })} multiline />
      </Field>
    </div>
  );
}

function MaterielEditor({
  it,
  up,
  std,
  setStd,
  book,
  priceSupplier,
  used,
}: {
  it: CatalogItem;
  up: (p: Partial<CatalogItem>) => void;
  std: boolean;
  setStd: (on: boolean) => void;
  book: PriceBook;
  priceSupplier: SupplierKey;
  used: number;
}) {
  const symbols = useMemo(() => [...SYMBOLS].sort((a, b) => a.category.localeCompare(b.category, 'da') || a.name.localeCompare(b.name, 'da')), []);
  const parts = it.parts ?? [];
  const setParts = (ps: AssemblyPart[]) => up({ parts: ps.length ? ps : undefined });
  const setPart = (i: number, p: Partial<AssemblyPart>) => setParts(parts.map((x, j) => (j === i ? clean({ ...x, ...p }) : x)));
  const supName = book.suppliers.find((s) => s.id === priceSupplier)?.short ?? priceSupplier;
  return (
    <>
      <div className="catalog-sub">
        <h4>Symbol og data</h4>
        <div className="row2">
          <Field label="Symbol">
            <select value={it.symbolId ?? ''} onChange={(e) => up({ symbolId: e.target.value || undefined })} data-testid="catalog-symbol">
              <option value="">— vælg —</option>
              {symbols.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.category}: {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Montagehøjde (når den sættes ind)">
            <NumberInput value={it.mountingHeightMm} allowEmpty unit="mm" onChange={(v) => up({ mountingHeightMm: v })} />
          </Field>
        </div>
        <label className="check">
          <input type="checkbox" checked={std} onChange={(e) => setStd(e.target.checked)} disabled={!it.symbolId} data-testid="catalog-standard" />
          <span>Standardvare for {it.symbolId ? getSymbol(it.symbolId).name.toLowerCase() : 'symbolet'} (bruges, når symbolet sættes ind)</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={!!it.favorite} onChange={(e) => up({ favorite: e.target.checked || undefined })} />
          <span>Vis under "Mine varer" i symbolpaletten</span>
        </label>
        <div className="catalog-props">
          {PROP_KEYS.map((k) =>
            k === 'ipRating' || k === 'controllerType' ? (
              <Field key={k} label={PROP_LABEL[k]}>
                <TextInput value={(it.props?.[k] as string | undefined) ?? ''} onChange={(v) => up({ props: clean({ ...(it.props ?? {}), [k]: v.trim() || undefined }) })} placeholder={k === 'ipRating' ? 'fx IP44' : ''} />
              </Field>
            ) : (
              <Field key={k} label={PROP_LABEL[k]}>
                <NumberInput value={it.props?.[k] as number | undefined} allowEmpty onChange={(v) => up({ props: clean({ ...(it.props ?? {}), [k]: v }) })} />
              </Field>
            ),
          )}
        </div>
        <p className="muted small">Tomme felter følger ikke med – så bruger symbolet sine egne værdier.{used ? ` Ændringer slår igennem på ${used} symboler i projektet.` : ''}</p>
      </div>
      <div className="catalog-sub">
        <h4>Varen er</h4>
        <div className="seg small">
          <button className={!parts.length ? 'on' : ''} onClick={() => setParts([])}>
            Én vare (ét EL-nr.)
          </button>
          <button
            className={parts.length ? 'on' : ''}
            onClick={() => !parts.length && setParts(standardKit(it.symbolId ?? '')?.parts ?? [{ role: 'indsats', name: it.name, ...(it.elNumber ? { elNumber: it.elNumber } : {}), qty: 1 }])}
            data-testid="catalog-make-set"
          >
            Sæt af dele
          </button>
        </div>
        {!parts.length && it.symbolId && DEFAULT_KITS[it.symbolId] && (
          <p className="muted small">Én vare på en stikkontakt/afbryder er en komplet vare med ramme og dåse (fx påvægs-stikkontakt).</p>
        )}
        {parts.length > 0 && (
          <>
            <div className="row2">
              <Field label="Serie (3D)">
                <Select value={it.series ?? 'fuga'} options={SERIES.map((s) => ({ value: s.id, label: s.label }))} onChange={(v: SeriesId) => up({ series: v })} />
              </Field>
              <div />
            </div>
            <table className="catalog-parts" data-testid="catalog-parts">
              <thead>
                <tr>
                  <th>Del</th>
                  <th>Betegnelse</th>
                  <th>EL-nr.</th>
                  <th className="num">Antal</th>
                  <th className="num">Modul</th>
                  <th>Udseende/montage</th>
                  <th className="num">Pris ({supName})</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {parts.map((x, i) => {
                  const pel = normEl(x.elNumber);
                  const q = pel ? book.items[pel]?.quotes[priceSupplier] : undefined;
                  return (
                    <tr key={i}>
                      <td>
                        <select value={x.role} onChange={(e) => setPart(i, { role: e.target.value as AssemblyRole })}>
                          {(Object.keys(ROLE_LABEL) as AssemblyRole[]).map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABEL[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <TextInput value={x.name} onChange={(v) => setPart(i, { name: v })} />
                      </td>
                      <td>
                        <TextInput value={x.elNumber ?? ''} onChange={(v) => setPart(i, { elNumber: v.trim() || undefined })} />
                      </td>
                      <td className="num">
                        <NumberInput value={x.qty ?? 1} min={1} onChange={(v) => setPart(i, { qty: v && v > 1 ? v : undefined })} width={64} />
                      </td>
                      <td className="num">
                        <NumberInput value={x.modules} allowEmpty decimals={1} onChange={(v) => setPart(i, { modules: v })} width={64} />
                      </td>
                      <td>
                        {x.role === 'indsats' ? (
                          <>
                            <select value={x.face ?? ''} onChange={(e) => setPart(i, { face: (e.target.value || undefined) as InsertFace | undefined })}>
                              <option value="">—</option>
                              {(Object.keys(FACE_LABEL) as InsertFace[]).map((f) => (
                                <option key={f} value={f}>
                                  {FACE_LABEL[f]}
                                </option>
                              ))}
                            </select>
                            {parts.findIndex((q) => q.role === 'indsats' && !q.fn) !== i || x.fn ? (
                              <select
                                value={x.fn ?? ''}
                                title="Funktion: indsatsen får egne klemmer i symbolet (fx afbryderen i en stikkontakt-komponent)"
                                onChange={(e) => {
                                  const fn = (e.target.value || undefined) as InsertFn | undefined;
                                  setPart(i, fn ? { fn, uid: x.uid ?? newUid(), face: faceFromFn(fn) } : { fn: undefined, uid: undefined });
                                }}
                                data-testid={`catalog-fn-${i}`}
                              >
                                <option value="">Kun materiel</option>
                                {FNS.map((f) => (
                                  <option key={f} value={f}>
                                    ⚡ {FN_LABEL[f]}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <div className="muted small">⚡ symbolets funktion</div>
                            )}
                          </>
                        ) : x.role === 'underlag' ? (
                          <select value={x.mount ?? ''} onChange={(e) => setPart(i, { mount: (e.target.value || undefined) as MountKind | undefined })}>
                            <option value="">—</option>
                            {(Object.keys(MOUNT_LABEL) as MountKind[]).map((m) => (
                              <option key={m} value={m}>
                                {MOUNT_LABEL[m]}
                              </option>
                            ))}
                          </select>
                        ) : null}
                      </td>
                      <td className="num">
                        {pel ? (
                          <NumberInput value={q?.price} allowEmpty decimals={2} width={80} onChange={(v) => usePrices.getState().setQuote(pel, priceSupplier, v ?? null, x.name)} />
                        ) : (
                          <span className="muted small" title="Skriv et EL-nr. for at kunne give delen en pris">kræver EL-nr.</span>
                        )}
                      </td>
                      <td>
                        <button className="small" onClick={() => setParts(parts.filter((_, j) => j !== i))} title="Fjern delen">
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="row-gap">
              <button className="small" onClick={() => setParts([...parts, { role: 'indsats', name: 'Ny del', qty: 1 }])}>
                + Del
              </button>
              {it.symbolId && DEFAULT_KITS[it.symbolId] && (
                <button className="small" onClick={() => setParts(standardKit(it.symbolId!)?.parts ?? [])} title="Erstat delene med symbolets standardsæt">
                  Hent standardsæt
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}

function CableEditor({ it, up }: { it: CatalogItem; up: (p: Partial<CatalogItem>) => void }) {
  const c = it.cable ?? { ...CABLE_PRESETS[0].spec };
  const set = (p: Partial<NonNullable<CatalogItem['cable']>>) => up({ cable: clean({ ...c, ...p }) });
  return (
    <div className="catalog-sub">
      <h4>Kabel – {cableSpecLabel(c)}</h4>
      <div className="row2">
        <Field label="Type">
          <TextInput value={c.type} onChange={(v) => set({ type: v })} />
        </Field>
        <Field label="Ledere (inkl. PE)">
          <NumberInput value={c.cores} min={1} onChange={(v) => set({ cores: v ?? 3 })} />
        </Field>
      </div>
      <div className="row2">
        <Field label="Tværsnit">
          <NumberInput value={c.crossSectionMm2} decimals={2} unit="mm²" onChange={(v) => set({ crossSectionMm2: v ?? 1.5 })} />
        </Field>
        <Field label="Ydre diameter">
          <NumberInput value={c.outerDiameterMm} allowEmpty decimals={1} unit="mm" onChange={(v) => set({ outerDiameterMm: v })} />
        </Field>
      </div>
      <div className="row2">
        <Field label="Leder">
          <Select value={c.conductor} options={[{ value: 'Cu', label: 'Kobber (Cu)' }, { value: 'Al', label: 'Aluminium (Al)' }]} onChange={(v: 'Cu' | 'Al') => set({ conductor: v })} />
        </Field>
        <Field label="Art">
          <Select value={c.kind} options={(['stærkstrøm', 'svagstrøm', 'data', 'antenne'] as const).map((k) => ({ value: k, label: k }))} onChange={(v) => set({ kind: v })} />
        </Field>
      </div>
      <label className="check">
        <input type="checkbox" checked={c.hasEarth} onChange={(e) => set({ hasEarth: e.target.checked })} />
        <span>Med beskyttelsesleder (G)</span>
      </label>
      <p className="muted small">Kablet kan vælges med ★, når du tegner et kabel og under kablets egenskaber. Materialelistens linje for {cableSpecLabel(c)} får varens navn, EL-nr. og pris.</p>
    </div>
  );
}

function ProtectionEditor({ it, up }: { it: CatalogItem; up: (p: Partial<CatalogItem>) => void }) {
  const p: CatalogProtection = it.protection ?? { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 };
  const set = (x: Partial<CatalogProtection>) => up({ protection: clean({ ...p, ...x }) });
  const rcd = p.type === 'RCD' || p.type === 'RCBO';
  return (
    <div className="catalog-sub">
      <h4>Tavledata – {protectionLabelOf(p)}</h4>
      <div className="row2">
        <Field label="Komponent">
          <Select
            value={p.type}
            options={[
              { value: 'MCB', label: 'Automatsikring (MCB)' },
              { value: 'RCBO', label: 'Kombiafbryder (RCBO)' },
              { value: 'RCD', label: 'Fejlstrømsafbryder (RCD)' },
              { value: 'smeltesikring', label: 'Smeltesikring' },
              { value: 'motorværn', label: 'Motorværn' },
            ]}
            onChange={(v) => set({ type: v, ...(v === 'RCD' ? { curve: undefined } : {}) })}
          />
        </Field>
        {p.type !== 'RCD' ? (
          <Field label="Karakteristik">
            <Select value={p.curve ?? 'B'} options={['B', 'C', 'D', 'gG', 'aM'].map((c) => ({ value: c, label: c }))} onChange={(v) => set({ curve: v })} />
          </Field>
        ) : (
          <div />
        )}
      </div>
      <div className="row2">
        <Field label="Mærkestrøm">
          <NumberInput value={p.ratingA} allowEmpty unit="A" onChange={(v) => set({ ratingA: v })} />
        </Field>
        <Field label="Poler">
          <Select value={p.poles ?? (p.type === 'RCD' ? 2 : 1)} options={[1, 2, 3, 4].map((n) => ({ value: n, label: `${n}-polet` }))} onChange={(v) => set({ poles: v })} />
        </Field>
      </div>
      {rcd && (
        <div className="row2">
          <Field label="Udløsestrøm">
            <Select value={p.ratingMa ?? 30} options={[10, 30, 100, 300].map((n) => ({ value: n, label: `${n} mA` }))} onChange={(v) => set({ ratingMa: v })} />
          </Field>
          <Field label="RCD-type">
            <Select value={p.rcdType ?? 'A'} options={(['AC', 'A', 'F', 'B'] as const).map((t) => ({ value: t, label: `Type ${t}` }))} onChange={(v) => set({ rcdType: v })} />
          </Field>
        </div>
      )}
      <p className="muted small">
        Varen kan vælges under Grupper ("Vare fra kataloget"), og alle grupper med {protectionLabelOf(p)} får varens navn, EL-nr. og pris i materialelisten.
      </p>
    </div>
  );
}

/** Fjern felter uden værdi. */
function clean<T extends object>(o: T): T {
  const out = { ...o } as Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === '') delete out[k];
  return out as T;
}

/** Kataloget som liste til "Mine varer" (inkl. varer fra projektets kopi). */
export const catalogMateriel = (cat: Catalog, project?: { catalogCopy?: CatalogItem[] }) => allItems(cat, project).filter((x) => x.kind === 'materiel' && x.symbolId);
