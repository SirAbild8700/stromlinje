import { useEffect, useRef, useState } from 'react';
import { AutoPricesNotice } from './AutoPricesDialog';
import { useProject } from '../store/projectStore';
import { useShallow } from 'zustand/react/shallow';
import { useEditor, type Section } from '../store/editorStore';
import { AREAS, areaOf, goToArea, pageMatches, type AreaId } from '../app/navigation';
import { useBadges } from '../app/badges';
import { buildMenus } from '../app/menus';

export function MenuBar() {
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // Menuerne bygges ud fra tilstanden – disse abonnementer sørger for, at de bygges igen, når den ændrer sig.
  useEditor(
    useShallow((s) => [s.selection, s.colorByGroup, s.showCableLabels, s.showWallLengths, s.rightHidden, s.layers, s.viewMode, s.activeSheetId]),
  );
  useProject(useShallow((s) => [s.past.length, s.future.length, s.project.sheets]));
  const name = useProject((s) => s.project.name);
  const dirty = useProject((s) => s.dirty);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, []);

  const menus = buildMenus();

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
      <button className="search-field" onClick={() => useEditor.getState().set({ showSearch: true })} title="Søg efter kommandoer, symboler, varer, rum, grupper, regler og hjælp (Ctrl+K)" data-testid="search-field">
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden>
          <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M15.5 15.5L21 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span>Søg …</span>
        <kbd>Ctrl+K</kbd>
      </button>
      {/* Automatiske priser (v0.34): hentes i baggrunden på alle sider, så beskeden står i menulinjen. */}
      <AutoPricesNotice />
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
