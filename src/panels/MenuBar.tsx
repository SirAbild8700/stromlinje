import { useEffect, useRef, useState } from 'react';
import {
  copySelection,
  cutSelection,
  deleteSelection,
  duplicateSelection,
  importUnderlayCmd,
  newProjectCmd,
  openProjectCmd,
  openProjectPath,
  paste,
  recentFiles,
  redo,
  rotateSelection,
  saveProject,
  selectAll,
  undo,
  addSheetCmd,
  zoomToSelection,
} from '../app/commands';
import { zoomBy, zoomToFit } from '../canvas/DrawingCanvas';
import { useProject } from '../store/projectStore';
import { useShallow } from 'zustand/react/shallow';
import { createRoof } from './RoofSection';
import { setRightHidden, useEditor, type LayerId, type Section } from '../store/editorStore';
import { AREAS, areaOf, goToArea, pageMatches, type AreaId } from '../app/navigation';
import { useBadges } from '../app/badges';

type Item = { label: string; shortcut?: string; action: () => void; checked?: boolean; disabled?: boolean } | 'sep';

const LAYER_LABELS: Record<LayerId, string> = {
  underlay: 'Plantegning (underlag)',
  grid: 'Gitter',
  rooms: 'Rum',
  zones: 'Områder i baderum (0, 1, 2)',
  walls: 'Vægge, døre og vinduer',
  furniture: 'Inventar (skabe, bordplader)',
  roof: 'Tag og spær',
  cables: 'Kabler',
  devices: 'Symboler',
  texts: 'Tekster',
  dimensions: 'Mål',
};

export function MenuBar() {
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const ed = useEditor(
    useShallow((s) => ({
      selection: s.selection,
      colorByGroup: s.colorByGroup,
      showCableLabels: s.showCableLabels,
      showWallLengths: s.showWallLengths,
      rightHidden: s.rightHidden,
      layers: s.layers,
      viewMode: s.viewMode,
      set: s.set,
      toggleLayer: s.toggleLayer,
    })),
  );
  const canUndo = useProject((s) => s.past.length > 0);
  const canRedo = useProject((s) => s.future.length > 0);
  const hasSel = ed.selection.length > 0;
  const name = useProject((s) => s.project.name);
  const dirty = useProject((s) => s.dirty);
  const roofState = useProject((s) => {
    const sh = s.project.sheets.find((x) => x.id === useEditor.getState().activeSheetId);
    return !sh || !sh.walls.length ? 'ingen-vægge' : sh.roof ? 'har' : 'mangler';
  });

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, []);

  const menus: Record<string, Item[]> = {
    Fil: [
      { label: 'Nyt projekt…', shortcut: 'Ctrl+N', action: newProjectCmd },
      { label: 'Åbn…', shortcut: 'Ctrl+O', action: openProjectCmd },
      ...recentFiles()
        .slice(0, 6)
        .map((r) => ({ label: `   ${r.name}`, shortcut: folderOf(r.path), action: () => void openProjectPath(r.path) })),
      'sep',
      { label: 'Gem', shortcut: 'Ctrl+S', action: () => saveProject(false) },
      { label: 'Gem som…', shortcut: 'Ctrl+Shift+S', action: () => saveProject(true) },
      'sep',
      { label: 'Indlæs plantegning (PDF/billede)…', action: importUnderlayCmd },
      { label: 'Nyt ark…', action: addSheetCmd },
      {
        label: roofState === 'har' ? 'Saddeltag: vis mål' : 'Opret saddeltag (gitterspær)',
        action: () => {
          const id = useEditor.getState().activeSheetId;
          if (id) createRoof(id);
        },
        disabled: roofState === 'ingen-vægge',
      },
      'sep',
      { label: 'Udskriv / gem som PDF…', shortcut: 'Ctrl+P', action: () => ed.set({ showPrint: true }) },
      'sep',
      { label: 'Tabelværdier (dimensionering)…', action: () => ed.set({ section: 'tabeller' }) },
      { label: 'Mine data (priser, katalog, backup)…', action: () => ed.set({ section: 'data' }) },
    ],
    Rediger: [
      { label: 'Fortryd', shortcut: 'Ctrl+Z', action: undo, disabled: !canUndo },
      { label: 'Annuller fortryd', shortcut: 'Ctrl+Y', action: redo, disabled: !canRedo },
      'sep',
      { label: 'Klip', shortcut: 'Ctrl+X', action: cutSelection, disabled: !hasSel },
      { label: 'Kopiér', shortcut: 'Ctrl+C', action: () => void copySelection(), disabled: !hasSel },
      { label: 'Sæt ind', shortcut: 'Ctrl+V', action: paste },
      { label: 'Dupliker', shortcut: 'Ctrl+D', action: duplicateSelection, disabled: !hasSel },
      { label: 'Slet', shortcut: 'Delete', action: deleteSelection, disabled: !hasSel },
      'sep',
      { label: 'Drej 90°', shortcut: 'R', action: () => rotateSelection(90), disabled: !hasSel },
      { label: 'Drej -90°', shortcut: 'Shift+R', action: () => rotateSelection(-90), disabled: !hasSel },
      'sep',
      { label: 'Vælg alt', shortcut: 'Ctrl+A', action: selectAll },
    ],
    Vis: [
      { label: 'Kun 2D-tegning', action: () => ed.set({ viewMode: '2d' }), checked: ed.viewMode === '2d' },
      { label: '2D og 3D side om side', action: () => ed.set({ viewMode: 'split' }), checked: ed.viewMode === 'split' },
      { label: 'Kun 3D', action: () => ed.set({ viewMode: '3d' }), checked: ed.viewMode === '3d' },
      'sep',
      { label: 'Zoom til alt', shortcut: 'Home', action: () => zoomToFit() },
      { label: 'Zoom til valgte', shortcut: 'Z', action: zoomToSelection },
      { label: 'Zoom ind', shortcut: '+', action: () => zoomBy(1.25) },
      { label: 'Zoom ud', shortcut: '−', action: () => zoomBy(0.8) },
      'sep',
      { label: 'Farv efter gruppe', action: () => ed.set({ colorByGroup: !ed.colorByGroup }), checked: ed.colorByGroup },
      { label: 'Vis kabelbetegnelser', action: () => ed.set({ showCableLabels: !ed.showCableLabels }), checked: ed.showCableLabels },
      { label: 'Vis væglængder', action: () => ed.set({ showWallLengths: !ed.showWallLengths }), checked: ed.showWallLengths },
      { label: 'Vis højre panel (egenskaber)', shortcut: 'F4', action: () => setRightHidden(!ed.rightHidden), checked: !ed.rightHidden },
      'sep',
      ...(Object.keys(LAYER_LABELS) as LayerId[]).map((id) => ({
        label: LAYER_LABELS[id],
        action: () => ed.toggleLayer(id),
        checked: ed.layers[id],
      })),
    ],
    Hjælp: [
      { label: 'Tastaturgenveje og hjælp', shortcut: 'F1', action: () => ed.set({ showHelp: true }) },
    ],
  };

  return (
    <header className="menubar" ref={ref}>
      <div className="brand" title="Strømlinje">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
          <path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="#f5b400" stroke="#1b1d21" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
        Strømlinje
      </div>
      {Object.entries(menus).map(([title, items]) => (
        <div key={title} className="menu">
          <button
            className={'menu-title' + (open === title ? ' open' : '')}
            onMouseDown={() => setOpen(open === title ? null : title)}
            onMouseEnter={() => open && setOpen(title)}
          >
            {title}
          </button>
          {open === title && (
            <div className="menu-items" role="menu">
              {items.map((it, i) =>
                it === 'sep' ? (
                  <div key={i} className="menu-sep" />
                ) : (
                  <button
                    key={i}
                    role="menuitem"
                    disabled={it.disabled}
                    onClick={() => {
                      setOpen(null);
                      it.action();
                    }}
                  >
                    <span className="check-mark">{it.checked === undefined ? '' : it.checked ? '✓' : ''}</span>
                    <span className="menu-label">{it.label}</span>
                    {it.shortcut && <span className="shortcut">{it.shortcut}</span>}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
      <AreaSwitch />
      <div className="doc-title">
        {name}
        {dirty ? ' •' : ''}
      </div>
    </header>
  );
}

function Badge({ n, kind, title }: { n: number; kind: 'fejl' | 'advarsel' | 'info'; title: string }) {
  if (!n) return null;
  return (
    <span className={'nav-badge ' + kind} title={title}>
      {n > 99 ? '99+' : n}
    </span>
  );
}

/** Tal ved en fane/underfane. */
function NavBadge({ id }: { id: AreaId | Section }) {
  const b = useBadges();
  if (id === 'kontrol' || id === 'regler')
    return b.ruleErrors ? (
      <Badge n={b.ruleErrors} kind="fejl" title={`${b.ruleErrors} fejl i regeltjekket${b.ruleWarnings ? ` og ${b.ruleWarnings} advarsler` : ''}`} />
    ) : (
      <Badge n={b.ruleWarnings} kind="advarsel" title={`${b.ruleWarnings} advarsler i regeltjekket`} />
    );
  if (id === 'indkoeb' || id === 'materialer')
    return <Badge n={b.missingPrices} kind="info" title={`${b.missingPrices} af ${b.materialLines} linjer i materialelisten mangler pris`} />;
  return null;
}

/** Hovedfanerne: Tegning, Tavle, Kontrol og Indkøb (efter arbejdsgangen). */
function AreaSwitch() {
  const section = useEditor((s) => s.section);
  const cur = areaOf(section).id;
  return (
    <nav className="section-switch" aria-label="Områder">
      {AREAS.filter((a) => !a.hidden).map((a) => (
        <button
          key={a.id}
          className={cur === a.id ? 'on' : ''}
          aria-current={cur === a.id ? 'page' : undefined}
          onClick={() => goToArea(a.id)}
          title={a.title}
          data-area={a.id}
        >
          {a.label}
          <NavBadge id={a.id} />
        </button>
      ))}
    </nav>
  );
}

/** Underfanerne i det aktuelle område (vises kun, når området har flere sider). */
export function SubNav() {
  const section = useEditor((s) => s.section);
  const area = areaOf(section);
  if (area.pages.length < 2) return null;
  return (
    <nav className="sub-nav" aria-label={area.label} data-testid="sub-nav">
      <span className="sub-nav-title">{area.label}</span>
      {area.pages.map((p) => {
        const on = pageMatches(p, section);
        return (
          <button
            key={p.id}
            className={on ? 'on' : ''}
            aria-current={on ? 'page' : undefined}
            onClick={() => !on && useEditor.getState().set({ section: p.id })}
            title={p.title}
            data-section={p.id}
          >
            {p.label}
            <NavBadge id={p.id} />
          </button>
        );
      })}
      {area.hidden && (
        <button className="sub-nav-back" onClick={() => useEditor.getState().set({ section: 'tegning' })}>
          ← Tilbage til tegningen
        </button>
      )}
    </nav>
  );
}

function folderOf(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts.length > 1 ? parts[parts.length - 2] : '';
}
