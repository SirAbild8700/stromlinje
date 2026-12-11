/**
 * Varer → Mine varer: redigering af én vare (v0.18, v0.31 med kategori, mærke, egne felter og priser pr. forhandler).
 */
import { useMemo } from 'react';
import { DEFAULT_KITS, FACE_LABEL, MOUNT_LABEL, ROLE_LABEL, SERIES, standardKit } from '../assembly/catalog';
import { buildMaterials } from '../calc/materials';
import { itemKeys, KIND_SHORT, KINDS, PROP_KEYS, PROP_LABEL, protectionLabelOf, type Catalog } from '../catalog/catalog';
import { deleteCatalogItem, placeCatalogItem } from '../catalog/actions';
import { autoCategory, brandsOf, categoryById, categoryPath, itemFields, type CatalogField } from '../catalog/categories';
import { useCatalog } from '../catalog/store';
import { usedPrice } from '../catalog/table';
import { CABLE_PRESETS, cableSpecLabel } from '../model/catalog';
import type {
  AssemblyPart,
  AssemblyRole,
  BoardItemKind,
  BoardTerminalDef,
  BoardTermRole,
  BoardWireKind,
  CatalogBoardSpec,
  CatalogItem,
  CatalogProtection,
  InsertFace,
  InsertFn,
  MountKind,
  SeriesId,
  SupplierKey,
} from '../model/types';
import { KIND_LABEL as BOARD_KIND_LABEL, MANUAL_KINDS } from '../board/catalog';
import { ItemPreview } from '../board/BoardSvg';
import { defaultTerminals, FN_LABEL as TERM_FN_LABEL, planProblems, ROLE_LABEL as TERM_ROLE_LABEL } from '../board/terminals';
import { TerminalPlan } from '../panels/BoardParts';
import { faceFromFn, FN_LABEL, FNS, newUid } from '../assembly/units';
import { Field, NumberInput, Select, TextInput } from '../panels/fields';
import { setItemQuote } from '../prices/actions';
import { kr, normEl, supplierShort, visibleSuppliers, type PriceBook } from '../prices/pricebook';
import { usePrices } from '../prices/store';
import { SMART_PRODUCTS } from '../smart/catalog';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { getSymbol, SYMBOLS } from '../symbols/library';
import { confirmDialog } from '../ui/dialogs';
import { SupplierDot } from './SuppliersCard';

const select = (id: string | null) => useEditor.getState().set({ catalogItemId: id });
const patch = (id: string, p: Partial<CatalogItem>) => useCatalog.getState().patch(id, p);
const dateDa = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('da-DK');

/** Kort beskrivelse af varen (symbol, kabel, tavledata …). */
export function itemSummary(it: CatalogItem): string {
  if (it.kind === 'materiel') {
    const bits = [it.symbolId ? getSymbol(it.symbolId).name : 'intet symbol'];
    if (it.props?.ipRating) bits.push(it.props.ipRating);
    if (it.props?.powerW) bits.push(`${it.props.powerW} W`);
    bits.push(it.parts?.length ? `sæt med ${it.parts.length} dele` : 'én vare');
    return bits.join(' · ');
  }
  if (it.kind === 'kabel' && it.cable) return `${cableSpecLabel(it.cable)}${it.cable.outerDiameterMm ? ` · Ø ${String(it.cable.outerDiameterMm).replace('.', ',')} mm` : ''}`;
  if (it.kind === 'tavle' && it.protection) return protectionLabelOf(it.protection) + (it.board?.terminals?.length ? ' · klemmeplan' : '');
  if (it.kind === 'tavle' && it.board) return `${BOARD_KIND_LABEL[it.board.kind]}${it.board.width ? ` · ${it.board.width} mod.` : ''}${it.board.terminals?.length ? ' · klemmeplan' : ''}`;
  if (it.kind === 'smart' && it.smartProductId) return SMART_PRODUCTS.find((p) => p.id === it.smartProductId)?.name ?? it.smartProductId;
  return it.matchLabel ? `bruges til: ${it.matchLabel}` : itemKeys(it).length ? `${itemKeys(it).length} materialelinjer` : 'ikke koblet til en materialelinje';
}

export function ItemEditor({ it, catalog, book, used, onClose }: { it: CatalogItem; catalog: Catalog; book: PriceBook; used: number; onClose?: () => void }) {
  const up = (p: Partial<CatalogItem>) => patch(it.id, p);
  const el = normEl(it.elNumber);
  const shown = visibleSuppliers(book);
  // Delenes priser skrives ind hos den låste forhandler, ellers den første viste
  const priceSupplier: SupplierKey = it.supplier ?? shown[0]?.id ?? book.suppliers[0].id;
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
  const p = usedPrice(it, book);
  const cats = catalog.categories;
  const auto = autoCategory(it, cats);
  const chosen = categoryById(cats, it.categoryId);
  const fields = itemFields(it, cats);
  const brands = useMemo(() => brandsOf(catalog.items), [catalog.items]);
  // Forhandlere i prisfelterne: de viste – og en skjult, der har en pris eller er låst
  const quoteOf = (sid: string) => (el ? book.items[el]?.quotes[sid] : it.quotes?.[sid]);
  const priceSups = book.suppliers.filter((s) => !s.hidden || quoteOf(s.id) || it.supplier === s.id);
  return (
    <div className="catalog-editor" data-testid="catalog-editor">
      <div className="row-gap">
        <h3 className="grow">{it.name || 'Uden navn'}</h3>
        {onClose && (
          <button className="small" onClick={onClose} title="Luk (giver tabellen hele bredden)" data-testid="catalog-editor-close">
            ×
          </button>
        )}
      </div>
      <div className="btn-row catalog-editor-actions">
        {it.kind === 'materiel' && it.symbolId && (
          <button onClick={() => placeCatalogItem(it)} title="Gå til tegningen og sæt varen ind">
            Sæt ind på tegningen
          </button>
        )}
        <button onClick={() => select(useCatalog.getState().add({ ...JSON.parse(JSON.stringify(it)), name: `${it.name} (kopi)` }))} title="Ny vare med de samme data (fx en anden farve)" data-testid="catalog-copy">
          Kopiér
        </button>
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
      <Field label="Navn">
        <TextInput value={it.name} onChange={(v) => up({ name: v })} />
      </Field>
      <Field label="Kategori">
        <select value={it.categoryId && chosen ? it.categoryId : ''} onChange={(e) => up({ categoryId: e.target.value || undefined })} data-testid="catalog-category">
          <option value="">Automatisk{auto ? ` (${categoryPath(cats, auto.id)})` : ''}</option>
          {cats
            .filter((c) => !c.parentId)
            .map((top) => (
              <optgroup key={top.id} label={top.name}>
                <option value={top.id}>{top.name}</option>
                {cats
                  .filter((c) => c.parentId === top.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {top.name} › {c.name}
                    </option>
                  ))}
              </optgroup>
            ))}
        </select>
      </Field>
      <Field label="Mærke">
        <input list="catalog-brands" value={it.brand ?? ''} onChange={(e) => up({ brand: e.target.value || undefined })} onKeyDown={(e) => e.stopPropagation()} placeholder="fx LK, ELKO, Shelly" data-testid="catalog-brand" />
        <datalist id="catalog-brands">
          {brands.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
      </Field>
      <div className="row2">
        <Field label="Varetype">
          <Select value={it.kind} options={KINDS.map((k) => ({ value: k, label: KIND_SHORT[k] }))} onChange={(v) => up({ kind: v })} />
        </Field>
        <Field label="Enhed">
          <Select value={it.unit ?? 'stk'} options={['stk', 'm', 'pk', 'rl'].map((u) => ({ value: u, label: u }))} onChange={(v) => up({ unit: v })} />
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

      {fields.length > 0 && (
        <div className="catalog-sub">
          <h4>Egne felter</h4>
          <div className="catalog-props">
            {fields.map((f) => (
              <FieldEditor key={f.id} f={f} value={it.fields?.[f.id]} onChange={(v) => up({ fields: withField(it.fields, f.id, v) })} />
            ))}
          </div>
        </div>
      )}

      {/* Priser */}
      <div className="catalog-sub">
        <h4>
          Pris{' '}
          {p.price !== null && (
            <span className="muted small">
              – {kr(p.price)} kr. ekskl. moms{p.supplier ? ` (${supplierShort(book, p.supplier)}${p.locked ? ', låst' : ''})` : ''}
              {isSet && p.missing ? ` (${p.missing} dele uden pris)` : ''}
            </span>
          )}
        </h4>
        <Field label="Foretrukken forhandler">
          <Select
            value={it.supplier ?? ''}
            options={[
              { value: '', label: 'Billigste blandt de viste' },
              ...book.suppliers.filter((s) => !s.hidden || s.id === it.supplier).map((s) => ({ value: s.id, label: `🔒 ${s.name}${s.hidden ? ' (skjult)' : ''}` })),
            ]}
            onChange={(v) => up({ supplier: (v || undefined) as SupplierKey | undefined })}
          />
        </Field>
        {isSet ? (
          <p className="muted small">Sættets pris er delenes priser lagt sammen. Skriv priserne ud for delene nedenfor (de gemmes i prisbogen pr. EL-nr.).</p>
        ) : (
          <>
            <div className="catalog-quotes" data-testid="catalog-quotes">
              {priceSups.map((s) => {
                const q = quoteOf(s.id);
                return (
                  <Field key={s.id} label={`${s.name}${s.hidden ? ' (skjult)' : ''}${q ? ` (${dateDa(q.date)})` : ''}`}>
                    <span className="quote-field" data-testid={`catalog-quote-${s.id}`}>
                      <SupplierDot s={s} />
                      <NumberInput
                        value={q?.price}
                        allowEmpty
                        decimals={2}
                        unit="kr."
                        onChange={(v) => (el ? usePrices.getState().setQuote(el, s.id, v ?? null, it.name) : setItemQuote(it.id, s.id, v ?? null))}
                      />
                    </span>
                  </Field>
                );
              })}
            </div>
            {el ? (
              <p className="muted small">Med EL-nr. ligger priserne i prisbogen (Alle priser) og gælder alle varer og linjer med samme EL-nr.</p>
            ) : (
              <>
                <Field label="Pris uden forhandler (bruges, når ingen forhandler har en pris)">
                  <NumberInput value={it.price} allowEmpty decimals={2} unit="kr." onChange={(v) => up({ price: v })} />
                </Field>
                <p className="muted small">Uden EL-nr. ligger priserne på varen. Skriv et EL-nr., hvis varen har et – så bruges prisbogen.</p>
              </>
            )}
          </>
        )}
      </div>

      {it.kind === 'materiel' && <MaterielEditor it={it} up={up} std={std} setStd={setStd} book={book} priceSupplier={priceSupplier} used={used} />}
      {it.kind === 'kabel' && <CableEditor it={it} up={up} />}
      {it.kind === 'tavle' && <TavleEditor it={it} up={up} />}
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

/** Varens felter med én værdi rettet (tom værdi fjernes; ingen felter → undefined). */
export function withField(cur: CatalogItem['fields'], id: string, v: string | number | undefined): CatalogItem['fields'] {
  const out = { ...(cur ?? {}) };
  if (v === undefined || v === '') delete out[id];
  else out[id] = v;
  return Object.keys(out).length ? out : undefined;
}

/** Et eget felt (tekst, tal eller valg på liste). */
function FieldEditor({ f, value, onChange }: { f: CatalogField; value: string | number | undefined; onChange: (v: string | number | undefined) => void }) {
  return (
    <Field label={f.name} help={false}>
      {f.type === 'tal' ? (
        <NumberInput value={typeof value === 'number' ? value : undefined} allowEmpty decimals={2} unit={f.unit} onChange={(v) => onChange(v)} />
      ) : f.type === 'valg' ? (
        <select value={value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value || undefined)} data-testid={`catalog-field-${f.id}`}>
          <option value="">—</option>
          {[...new Set([...(f.options ?? []), ...(value !== undefined && value !== '' ? [String(value)] : [])])].map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <TextInput value={value === undefined ? '' : String(value)} onChange={(v) => onChange(v.trim() || undefined)} />
      )}
    </Field>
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
                <button className="small" onClick={() => setParts(JSON.parse(JSON.stringify(DEFAULT_KITS[it.symbolId!].parts)))} title="Erstat delene med programmets standardsæt for symbolet">
                  Hent programmets sæt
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
      {p.type !== 'RCD' && (
        <Field label="Karakteristik">
          <Select value={p.curve ?? 'B'} options={['B', 'C', 'D', 'gG', 'aM'].map((c) => ({ value: c, label: c }))} onChange={(v) => set({ curve: v })} />
        </Field>
      )}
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

const PROT_TYPES: { value: CatalogProtection['type']; label: string }[] = [
  { value: 'MCB', label: 'Automatsikring (MCB)' },
  { value: 'RCBO', label: 'Kombiafbryder (RCBO)' },
  { value: 'RCD', label: 'Fejlstrømsafbryder (RCD)' },
  { value: 'smeltesikring', label: 'Smeltesikring' },
  { value: 'motorværn', label: 'Motorværn' },
];
/** Tavlekomponenter uden værn (v0.32). */
const BOARD_ONLY: BoardItemKind[] = ['overspænding', 'måler', 'omskifter', 'hovedafbryder', 'psu', 'stik', 'klemme', 'n-skinne', 'pe-skinne', 'andet'];
/** Komponenten i tavlen for et værn. */
const protKind = (t: CatalogProtection['type']): BoardItemKind => (t === 'MCB' ? 'mcb' : t === 'RCBO' ? 'rcbo' : t === 'RCD' ? 'rcd' : 'andet');
const protPoles = (p: CatalogProtection) => (p.type === 'RCBO' ? (p.poles ?? 1) + 1 : (p.poles ?? (p.type === 'RCD' ? 2 : 1)));
const DEFAULT_SPEC: Partial<Record<BoardItemKind, Partial<CatalogBoardSpec>>> = {
  overspænding: { width: 4, poles: 4, spdType: '2' },
  måler: { width: 2, poles: 2, ratingA: 45, aux: ['S0'] },
  omskifter: { width: 2, poles: 2, ratingA: 40 },
};

/** Tavlevarer: værn eller anden tavlekomponent, data og klemmeplan fra databladet (v0.32). */
function TavleEditor({ it, up }: { it: CatalogItem; up: (p: Partial<CatalogItem>) => void }) {
  const value = it.protection ? it.protection.type : it.board?.kind ? `b:${it.board.kind}` : 'MCB';
  const change = (v: string) => {
    if (v.startsWith('b:')) {
      const kind = v.slice(2) as BoardItemKind;
      const m = MANUAL_KINDS.find((k) => k.kind === kind);
      up({ protection: undefined, board: { kind, width: m?.width ?? 2, poles: m?.poles ?? 2, ...DEFAULT_SPEC[kind] } });
    } else {
      const t = v as CatalogProtection['type'];
      const prot: CatalogProtection = { ...(it.protection ?? { type: t, curve: 'B', ratingA: 13, poles: 1 }), type: t, ...(t === 'RCD' ? { curve: undefined } : {}) };
      up({ protection: clean(prot), board: it.board?.terminals?.length ? { ...it.board, kind: protKind(t) } : undefined });
    }
  };
  return (
    <>
      <div className="catalog-sub">
        <Field label="Komponent" helpKey="katalog:Komponent">
          <select value={value} onChange={(e) => change(e.target.value)} data-testid="catalog-board-kind">
            <optgroup label="Værn til grupper">
              {PROT_TYPES.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Andre tavlekomponenter">
              {BOARD_ONLY.map((k) => (
                <option key={k} value={`b:${k}`}>
                  {BOARD_KIND_LABEL[k]}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>
      </div>
      {it.protection || !it.board ? <ProtectionEditor it={it} up={up} /> : null}
      <BoardSpecEditor it={it} up={up} />
    </>
  );
}

/** Varens komponent i tavlen: bredde, data og klemmeplanen fra databladet. */
function BoardSpecEditor({ it, up }: { it: CatalogItem; up: (p: Partial<CatalogItem>) => void }) {
  const prot = it.protection ?? (it.board ? undefined : ({ type: 'MCB', curve: 'B', ratingA: 13, poles: 1 } as CatalogProtection));
  const kind: BoardItemKind = prot ? protKind(prot.type) : it.board!.kind;
  const spec: CatalogBoardSpec = { ...(it.board ?? {}), kind };
  const set = (x: Partial<CatalogBoardSpec>) => up({ board: clean({ ...spec, ...x }) });
  const poles = prot ? protPoles(prot) : (spec.poles ?? 2);
  const typical = defaultTerminals({ kind, poles, aux: spec.aux });
  const defs = spec.terminals ?? [];
  const problems = planProblems(defs);
  const aux = new Set(spec.aux ?? []);
  const toggleAux = (a: 'meld' | 'S0' | 'Modbus', on: boolean) => {
    const next = new Set(aux);
    if (on) next.add(a);
    else next.delete(a);
    set({ aux: next.size ? [...next] : undefined });
  };
  const width = spec.width ?? (prot ? (prot.type === 'RCBO' && (prot.poles ?? 1) === 1 ? 1 : Math.max(1, poles)) : 2);
  const setDefs = (next: BoardTerminalDef[]) => set({ terminals: next.length ? next : undefined });
  const upDef = (i: number, x: Partial<BoardTerminalDef>) => setDefs(defs.map((d, j) => (j === i ? (clean({ ...d, ...x }) as BoardTerminalDef) : d)));
  const move = (i: number, dir: -1 | 1) => {
    // Flyt inden for samme side
    const side = defs[i].side;
    const idx = defs.map((d, j) => ({ d, j })).filter((x) => x.d.side === side).map((x) => x.j);
    const k = idx.indexOf(i) + dir;
    if (k < 0 || k >= idx.length) return;
    const next = [...defs];
    [next[i], next[idx[k]]] = [next[idx[k]], next[i]];
    setDefs(next);
  };
  const preview = { id: 'preview', kind, row: 0, pos: 0, width, poles, label: '', ...(defs.length ? { terminals: defs } : {}), ...(spec.aux ? { aux: spec.aux } : {}) };
  const FNS_T: (BoardWireKind | '')[] = ['', 'L', 'L1', 'L2', 'L3', 'N', 'PE', 'DC+', 'DC-', 'styring'];
  const ROLES: (BoardTermRole | '')[] = ['', 'ind', 'ud', 'kilde1', 'kilde2', 'fælles', 'signal', 'jord', 'skinne'];
  return (
    <div className="catalog-sub" data-testid="catalog-board">
      <h4>I tavlen – {BOARD_KIND_LABEL[kind].toLowerCase()}</h4>
      <div className="row2">
        <Field label="Bredde" helpKey="tavledesign:Bredde" hint="Moduler á 17,5 mm">
          <NumberInput value={spec.width} placeholder={String(width)} allowEmpty unit="mod." min={1} max={24} onChange={(v) => set({ width: v ? Math.round(v) : undefined })} />
        </Field>
        {!prot && (
          <Field label="Poler" helpKey="Poler (tavlekomponent)" hint="Til den typiske klemmeplan">
            <NumberInput value={spec.poles} placeholder={String(poles)} allowEmpty min={1} max={24} onChange={(v) => set({ poles: v ? Math.round(v) : undefined })} />
          </Field>
        )}
      </div>
      {kind === 'overspænding' && (
        <div className="row2">
          <Field label="SPD-type">
            <Select value={spec.spdType ?? '2'} options={(['1', '1+2', '2'] as const).map((v) => ({ value: v, label: `Type ${v}` }))} onChange={(v) => set({ spdType: v })} />
          </Field>
          <Field label="Meldekontakt" helpKey="Meldekontakt (11-12-14)">
            <Select value={aux.has('meld') ? 'ja' : 'nej'} options={[{ value: 'nej', label: 'Nej' }, { value: 'ja', label: 'Ja (11-12-14)' }]} onChange={(v) => toggleAux('meld', v === 'ja')} />
          </Field>
        </div>
      )}
      {kind === 'måler' && (
        <div className="row2">
          <Field label="Største strøm (Imax)">
            <NumberInput value={spec.ratingA} allowEmpty unit="A" onChange={(v) => set({ ratingA: v })} />
          </Field>
          <Field label="Udgang til aflæsning">
            <Select
              value={aux.has('Modbus') ? 'Modbus' : aux.has('S0') ? 'S0' : 'ingen'}
              options={[
                { value: 'S0', label: 'S0-impulser' },
                { value: 'Modbus', label: 'Modbus (RS485)' },
                { value: 'ingen', label: 'Ingen' },
              ]}
              onChange={(v) => set({ aux: v === 'ingen' ? undefined : [v as 'S0' | 'Modbus'] })}
            />
          </Field>
        </div>
      )}
      {kind === 'omskifter' && (
        <Field label="Mærkestrøm (In)">
          <NumberInput value={spec.ratingA} allowEmpty unit="A" onChange={(v) => set({ ratingA: v })} />
        </Field>
      )}
      <Field label="Effekttab ved mærkestrøm" hint="Fra databladet – tom = tabelværdi">
        <NumberInput value={spec.lossW} allowEmpty unit="W" decimals={2} onChange={(v) => set({ lossW: v })} />
      </Field>
      <h4>Klemmeplan {defs.length ? 'fra databladet' : '(typisk)'}</h4>
      {defs.length === 0 ? (
        <>
          <TerminalPlan defs={typical} testId="catalog-typical-terminals" />
          <button className="small" onClick={() => setDefs(typical.map((d) => ({ ...d })))} data-testid="terminals-from-typical">
            Tast klemmerne fra databladet …
          </button>
          <p className="muted small">Knappen kopierer den typiske plan, så du kan rette numre og rækkefølge til, som det står på komponenten.</p>
        </>
      ) : (
        <>
          <div className="term-editor-wrap">
            <table className="term-editor" data-testid="terminal-editor">
              <thead>
                <tr>
                  <th title="Klemmens nummer eller navn på komponenten">Nr.</th>
                  <th>Leder</th>
                  <th>Rolle</th>
                  <th title="Klemmer med samme forbindelse hænger sammen gennem komponenten">Forb.</th>
                  <th title="Største tværsnit, klemmen tager">mm²</th>
                  <th />
                </tr>
              </thead>
              {(['top', 'bottom'] as const).map((side) => (
                <tbody key={side}>
                  <tr className="term-side-row">
                    <td colSpan={6}>{side === 'top' ? 'Foroven (venstre mod højre)' : 'Forneden (venstre mod højre)'}</td>
                  </tr>
                  {defs.map((d, i) =>
                    d.side !== side ? null : (
                      <tr key={i} data-testid={`term-def-${i}`}>
                        <td>
                          <input value={d.label} onChange={(e) => upDef(i, { label: e.target.value })} onKeyDown={(e) => e.stopPropagation()} aria-label="Klemmens nummer eller navn" />
                        </td>
                        <td>
                          <select value={d.fn ?? ''} onChange={(e) => upDef(i, { fn: (e.target.value || undefined) as BoardWireKind | undefined })} aria-label="Leder">
                            {FNS_T.map((f) => (
                              <option key={f} value={f}>
                                {f ? TERM_FN_LABEL[f] : 'fri'}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <select value={d.role ?? ''} onChange={(e) => upDef(i, { role: (e.target.value || undefined) as BoardTermRole | undefined })} aria-label="Rolle">
                            {ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r ? TERM_ROLE_LABEL[r] : '–'}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input value={d.link ?? ''} onChange={(e) => upDef(i, { link: e.target.value || undefined })} onKeyDown={(e) => e.stopPropagation()} aria-label="Forbindelse" />
                        </td>
                        <td>
                          <input
                            value={d.maxMm2 ?? ''}
                            inputMode="decimal"
                            aria-label="Maks. tværsnit"
                            onChange={(e) => {
                              const n = parseFloat(e.target.value.replace(',', '.'));
                              upDef(i, { maxMm2: Number.isFinite(n) && n > 0 ? n : undefined });
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                          />
                        </td>
                        <td className="term-btns">
                          <button onClick={() => move(i, -1)} title="Flyt til venstre">
                            ←
                          </button>
                          <button onClick={() => move(i, 1)} title="Flyt til højre">
                            →
                          </button>
                          <button onClick={() => upDef(i, { side: side === 'top' ? 'bottom' : 'top' })} title={side === 'top' ? 'Flyt ned forneden' : 'Flyt op foroven'} data-testid={`term-flip-${i}`}>
                            {side === 'top' ? '↓' : '↑'}
                          </button>
                          <button className="danger" onClick={() => setDefs(defs.filter((_, j) => j !== i))} title="Slet klemmen">
                            ✕
                          </button>
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              ))}
            </table>
          </div>
          <div className="btn-row">
            <button className="small" onClick={() => setDefs([...defs, { label: String(defs.filter((d) => d.side === 'top').length * 2 + 1), side: 'top' }])} data-testid="term-add-top">
              + Klemme foroven
            </button>
            <button className="small" onClick={() => setDefs([...defs, { label: String(defs.filter((d) => d.side === 'bottom').length * 2 + 2), side: 'bottom' }])} data-testid="term-add-bottom">
              + Klemme forneden
            </button>
            <button className="small" onClick={() => setDefs([])}>
              Brug den typiske plan
            </button>
          </div>
          {problems.map((m) => (
            <p key={m} className="bd-warn">
              {m}
            </p>
          ))}
        </>
      )}
      <ItemPreview item={preview} label={it.name.slice(0, 14)} />
      <p className="muted small">
        Klemmerne står fra venstre mod højre set forfra. Komponenter i tavlen, der bruger varen, får klemmeplanen med det samme
        {prot ? ' – også grupper med samme værn' : ''}. Leder = hvilken leder der skal sidde på klemmen (regeltjekket melder fejl, hvis en anden leder sidder der).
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

