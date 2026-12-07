/**
 * Filter på tegningen (v0.17): banner over tegningen, når et filter er aktivt, og et panel til at vælge
 * kabeltyper, symboltyper, grupper og materialelinjer.
 */
import { useMemo, useState } from 'react';
import { clearFilter, selectFiltered } from '../app/commands';
import { filterMatch, filterOptions, filterSummary, isFilterActive, type DrawingFilter, type FilterOption } from '../filter/filter';
import { findSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type ListKey = 'cableTypes' | 'symbolIds' | 'groupIds' | 'materialKeys' | 'stageIds';

const setFilter = (patch: Partial<DrawingFilter>) => useEditor.getState().set({ filter: { ...useEditor.getState().filter, ...patch } });

function toggleValue(key: ListKey, value: string, on: boolean) {
  const cur = useEditor.getState().filter[key] ?? [];
  setFilter({ [key]: on ? [...cur.filter((v) => v !== value), value] : cur.filter((v) => v !== value) });
}

/** Linje over tegningen: hvad filteret viser, og knapper til at markere, skifte visning og rydde. */
export function FilterBanner() {
  const filter = useEditor((s) => s.filter);
  const sheetId = useEditor((s) => s.activeSheetId);
  const project = useProject((s) => s.project);
  const sheet = findSheet(project, sheetId);
  const m = useMemo(() => (sheet ? filterMatch(project, sheet, filter) : null), [project, sheet, filter]);
  if (!isFilterActive(filter)) return null;
  const n = (m?.cables.size ?? 0) + (m?.devices.size ?? 0);
  return (
    <div className="filter-banner" data-testid="filter-banner">
      <span className="filter-dot" />
      <span className="filter-text" title={filterSummary(project, filter)}>
        Viser: <b>{filterSummary(project, filter)}</b>
        <span className="muted">
          {' '}
          · {plural(m?.cables.size ?? 0, 'kabel', 'kabler')}, {plural(m?.devices.size ?? 0, 'symbol', 'symboler')} på arket
        </span>
      </span>
      <button className="small" onClick={selectFiltered} disabled={!n} title="Markér alt, der vises, så det kan rettes samlet under Egenskaber" data-testid="filter-select">
        Markér alle
      </button>
      <div className="seg small">
        <button className={filter.mode === 'dim' ? 'on' : ''} onClick={() => setFilter({ mode: 'dim' })} title="Resten vises svagt">
          Nedtonet
        </button>
        <button className={filter.mode === 'hide' ? 'on' : ''} onClick={() => setFilter({ mode: 'hide' })} title="Resten skjules (væggene bliver)" data-testid="filter-hide">
          Skjult
        </button>
      </div>
      <button className="small" onClick={() => useEditor.getState().set({ showFilter: true })}>
        Ret filter
      </button>
      <button className="small" onClick={clearFilter} title="Vis alt igen" data-testid="filter-clear">
        ✕ Ryd
      </button>
    </div>
  );
}

function OptionList({ title, list, options, search, empty }: { title: string; list: ListKey; options: FilterOption[]; search: string; empty: string }) {
  const sel = useEditor((s) => s.filter[list]) ?? [];
  const q = search.trim().toLowerCase();
  // Valgte værdier vises altid (også hvis de ikke findes på arket)
  const shown = options.filter((o) => !q || o.label.toLowerCase().includes(q) || (o.category ?? '').toLowerCase().includes(q));
  const missing = sel.filter((v) => !options.some((o) => o.value === v));
  let lastCat: string | undefined;
  return (
    <div className="filter-list">
      <div className="filter-list-head">
        <h5>{title}</h5>
        {sel.length > 0 && (
          <button className="link small" onClick={() => setFilter({ [list]: [] })}>
            fravælg
          </button>
        )}
      </div>
      {shown.length === 0 && missing.length === 0 && <p className="muted small">{q ? 'Intet passer på søgningen.' : empty}</p>}
      {shown.map((o) => {
        const cat = o.category && o.category !== lastCat ? o.category : null;
        lastCat = o.category;
        return (
          <div key={o.value || '∅'}>
            {cat && list !== 'cableTypes' && <div className="filter-cat">{cat}</div>}
            <label className="check filter-opt">
              <input type="checkbox" checked={sel.includes(o.value)} onChange={(e) => toggleValue(list, o.value, e.target.checked)} data-testid={`filter-${list}-${o.value}`} />
              {o.color && <span className="swatch" style={{ background: o.color }} />}
              <span className="filter-opt-label">{o.label}</span>
              <span className="muted small">{o.count}</span>
            </label>
          </div>
        );
      })}
      {missing.map((v) => (
        <label key={v} className="check filter-opt">
          <input type="checkbox" checked onChange={() => toggleValue(list, v, false)} />
          <span className="filter-opt-label muted">{v.split('|')[0] || 'Uden gruppe'} (ikke på arket)</span>
        </label>
      ))}
    </div>
  );
}

/** Panelet med alle valg (åbnes med "Filter" i statuslinjen). */
export function FilterPanel() {
  const show = useEditor((s) => s.showFilter);
  const filter = useEditor((s) => s.filter);
  const sheetId = useEditor((s) => s.activeSheetId);
  const project = useProject((s) => s.project);
  const sheet = findSheet(project, sheetId);
  const [search, setSearch] = useState('');
  const [showMaterials, setShowMaterials] = useState(false);
  const opts = useMemo(() => (show ? filterOptions(project, sheet) : null), [show, project, sheet]);
  if (!show || !opts) return null;
  const close = () => useEditor.getState().set({ showFilter: false });
  return (
    <div className="filter-panel" data-testid="filter-panel" onKeyDown={(e) => (e.key === 'Escape' ? close() : e.stopPropagation())}>
      <div className="filter-panel-head">
        <h4>Filter på tegningen</h4>
        <button className="small" onClick={close} title="Luk (filteret bliver ved)">
          ✕
        </button>
      </div>
      <p className="muted small">
        Vælg, hvad du vil se. Kabeltype, symboltype og materialelinje lægges sammen (det ene eller det andet); gruppe og etape begrænser til de valgte.
      </p>
      <input className="filter-search" placeholder="Søg, fx 3G2,5 eller stikkontakt …" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus data-testid="filter-search" />
      <div className="filter-cols">
        <OptionList title="Kabeltype" list="cableTypes" options={opts.cableTypes} search={search} empty="Ingen kabler på arket." />
        <OptionList title="Gruppe" list="groupIds" options={opts.groups} search={search} empty="Ingen grupper." />
        {opts.stages.length > 0 && <OptionList title="Etape" list="stageIds" options={opts.stages} search={search} empty="Ingen etaper." />}
        <OptionList title="Symboltype" list="symbolIds" options={opts.symbolTypes} search={search} empty="Ingen symboler på arket." />
        <div>
          <button className="link small" onClick={() => setShowMaterials(!showMaterials)} data-testid="filter-show-materials">
            {showMaterials || search ? '▾' : '▸'} Materialelinjer ({opts.materials.length}) – også rammer, clips, kanal, rør og moduler
          </button>
          {(showMaterials || search || filter.materialKeys.length > 0) && <OptionList title="Materialelinje" list="materialKeys" options={opts.materials} search={search} empty="Ingen materialer fra tegningen." />}
        </div>
      </div>
      <div className="filter-options">
        <div className="seg small">
          <button className={filter.mode === 'dim' ? 'on' : ''} onClick={() => setFilter({ mode: 'dim' })}>
            Resten nedtonet
          </button>
          <button className={filter.mode === 'hide' ? 'on' : ''} onClick={() => setFilter({ mode: 'hide' })}>
            Resten skjult
          </button>
        </div>
        <label className="check small">
          <input type="checkbox" checked={filter.in3d} onChange={(e) => setFilter({ in3d: e.target.checked })} data-testid="filter-in3d" /> Også i 3D
        </label>
        <label className="check small">
          <input type="checkbox" checked={filter.inPrint} onChange={(e) => setFilter({ inPrint: e.target.checked })} data-testid="filter-inprint" /> Også ved udskrift
        </label>
      </div>
      <div className="filter-panel-foot">
        <button onClick={selectFiltered} disabled={!isFilterActive(filter)}>
          Markér alle viste
        </button>
        <button onClick={clearFilter} disabled={!isFilterActive(filter)}>
          Ryd filter
        </button>
        <button className="primary" onClick={close}>
          Luk
        </button>
      </div>
    </div>
  );
}

/** Knappen i statuslinjen. */
export function FilterButton() {
  const active = useEditor((s) => isFilterActive(s.filter));
  const show = useEditor((s) => s.showFilter);
  return (
    <button
      className={'toggle' + (active || show ? ' on' : '') + (active ? ' filter-on' : '')}
      onClick={() => useEditor.getState().set({ showFilter: !show })}
      title="Filtrér tegningen: vis kun bestemte kabeltyper, symboler, grupper eller materialelinjer"
      data-testid="filter-toggle"
    >
      {active ? 'Filter ●' : 'Filter'}
    </button>
  );
}
