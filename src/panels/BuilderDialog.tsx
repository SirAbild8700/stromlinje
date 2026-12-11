/**
 * Dialogen "Byg stikkontakt/afbryder" (v0.33): komponenter fag for fag, montage (dåse/underlag, teknikramme) og serie.
 * Programmet finder delene (Mine varer eller navn, der kan få et EL-nr.) og viser forsiden. Enter sætter ind.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILDER_COMPS,
  BUILDER_MOUNTS,
  builderComp,
  buildComponent,
  configSummary,
  type BuilderCompId,
  type BuilderConfig,
  type BuiltPartInfo,
} from '../assembly/builder';
import { fmtMod, MOUNT_LABEL, ROLE_LABEL, SERIES, useKits } from '../assembly/catalog';
import { frontLayout } from '../assembly/front';
import { useCatalog } from '../catalog/store';
import { getController } from '../canvas/DrawingCanvas';
import { builderContext, insertBuilt, saveBuilderPartEl, useBuilder } from '../canvas/tools/builder';
import type { Device, SeriesId } from '../model/types';
import { useProject } from '../store/projectStore';
import { getSymbol } from '../symbols/library';
import { AutoHelp } from '../help/HelpTip';
import { FrontPreview } from './AssemblySection';

const GROUPS: { title: string; kind: 'stik' | 'afbryder' | 'andet' }[] = [
  { title: 'Stikkontakter', kind: 'stik' },
  { title: 'Afbrydere', kind: 'afbryder' },
  { title: 'Andet', kind: 'andet' },
];

const SOURCE_TEXT: Record<'kit' | 'key' | 'set', string> = {
  kit: 'standardsæt',
  key: 'Mine varer',
  set: 'sæt i Mine varer',
};

export function BuilderDialog() {
  const req = useBuilder((s) => s.req);
  if (!req) return null;
  return <Body key={`${req.at.x},${req.at.y}`} />;
}

function Body() {
  const req = useBuilder((s) => s.req)!;
  const close = useBuilder((s) => s.close);
  const recent = useBuilder((s) => s.recent);
  const [cfg, setCfg] = useState<BuilderConfig>(() => structuredClone(useBuilder.getState().last));
  const [active, setActive] = useState(0);
  // Opslaget følger Mine varer (et EL-nr. tastet her findes med det samme)
  const catalog = useCatalog((s) => s.catalog);
  const kits = useKits((s) => s.kits);
  const project = useProject((s) => s.project);
  const result = useMemo(() => buildComponent(cfg, builderContext(), () => 'preview'), [cfg, catalog, kits, project.catalogCopy]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const fagIdx = Math.min(active, cfg.fag.length - 1);

  const update = (fn: (c: BuilderConfig) => void) =>
    setCfg((cur) => {
      const c = structuredClone(cur);
      fn(c);
      return c;
    });
  const addComp = (id: BuilderCompId) => update((c) => c.fag[fagIdx].push({ comp: id, modules: builderComp(id).modules[0] }));
  const removeItem = (k: number, i: number) => update((c) => c.fag[k].splice(i, 1));
  // ↑/↓ flytter i faget – og videre til fagets nabo, når den er øverst/nederst
  const moveItem = (k: number, i: number, dir: -1 | 1) =>
    update((c) => {
      const [it] = c.fag[k].splice(i, 1);
      const j = i + dir;
      if (j >= 0 && j <= c.fag[k].length) c.fag[k].splice(j, 0, it);
      else if (dir < 0 && k > 0) c.fag[k - 1].push(it);
      else if (dir > 0 && k < c.fag.length - 1) c.fag[k + 1].unshift(it);
      else c.fag[k].splice(i, 0, it);
    });
  const addFag = () => {
    update((c) => void c.fag.push([]));
    setActive(cfg.fag.length);
  };
  const removeFag = (k: number) => {
    update((c) => void c.fag.splice(k, 1));
    setActive((a) => Math.max(0, a > k ? a - 1 : Math.min(a, cfg.fag.length - 2)));
  };

  const submit = () => {
    if (result.error) return;
    const tc = getController();
    if (!tc) return;
    const id = insertBuilt(tc, req.at, req.rotation, cfg);
    if (id) close();
  };
  // Esc og Enter lyttes på vinduet, så de virker, uanset hvor fokus er (fx efter at en knap er fjernet)
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      // Tekstfelter og rullelister bruger selv Enter; afkrydsning og montagevalg gør ikke
      const typing = t?.tagName === 'SELECT' || t?.tagName === 'TEXTAREA' || (t instanceof HTMLInputElement && t.type !== 'checkbox' && t.type !== 'radio');
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'Enter' && !typing) {
        // Enter sætter ind – også når en knap har fokus (ellers ville den sidst klikkede komponent komme med igen)
        e.preventDefault();
        submitRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  const dev: Device = { id: 'bygger', symbolId: result.symbolId || 'stik-1j', x: 0, y: 0, rotationDeg: 0, mirrored: false, label: '', props: {}, assembly: result.assembly };
  const front = result.error ? null : frontLayout([dev], 'vandret', cfg.series);
  const content = (k: number) => cfg.fag[k].reduce((s, it) => s + it.modules, 0);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal wide builder-dialog" role="dialog" aria-label="Byg stikkontakt/afbryder" data-testid="builder-dialog" tabIndex={-1} ref={ref}>
        <h3>Byg stikkontakt/afbryder</h3>
        {recent.length > 0 && (
          <div className="bld-recent">
            <span className="muted small">Seneste:</span>
            {recent.map((r, i) => (
              <button key={i} className="bld-chip" onClick={() => setCfg(structuredClone(r))} title={`${MOUNT_LABEL[r.mount]}${r.technic ? ' + teknikramme' : ''}`} data-testid={`bld-recent-${i}`}>
                {configSummary(r)}
              </button>
            ))}
          </div>
        )}
        <div className="bld-cols">
          <div className="bld-left">
            <h4>
              1. Komponenter <span className="muted small">– klik for at lægge i fag {fagIdx + 1}</span>
            </h4>
            {GROUPS.map((g) => (
              <div key={g.kind} className="bld-comps">
                <span className="bld-group">{g.title}</span>
                {BUILDER_COMPS.filter((c) => c.kind === g.kind).map((c) => (
                  <button key={c.id} onClick={() => addComp(c.id)} data-testid={`bld-add-${c.id}`}>
                    {c.label}
                  </button>
                ))}
              </div>
            ))}

            <h4>
              2. Fag <AutoHelp k="Fag" place="bygger" />
            </h4>
            <div className={'bld-fags ' + cfg.arrange}>
              {cfg.fag.map((f, k) => (
                <div key={k} className={'bld-fag' + (k === fagIdx ? ' active' : '')} onClick={() => setActive(k)} data-testid={`bld-fag-${k}`}>
                  <div className="bld-fag-head">
                    <b>Fag {k + 1}</b>
                    <span className="muted small">{content(k) ? `${fmtMod(content(k))} modul` : 'tomt'}</span>
                    {cfg.fag.length > 1 && (
                      <button
                        className="link-btn"
                        title="Fjern faget"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeFag(k);
                        }}
                        data-testid={`bld-fag-del-${k}`}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  {f.map((it, i) => {
                    const c = builderComp(it.comp);
                    return (
                      <div key={i} className="bld-item" data-testid={`bld-item-${k}-${i}`}>
                        <span className="bld-item-name">{c.label}</span>
                        {c.modules.length > 1 ? (
                          <select
                            value={it.modules}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => update((x) => void (x.fag[k][i].modules = +e.target.value))}
                            data-testid={`bld-mod-${k}-${i}`}
                          >
                            {c.modules.map((m) => (
                              <option key={m} value={m}>
                                {fmtMod(m)} modul
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="muted small">{fmtMod(it.modules)} modul</span>
                        )}
                        <span className="bld-item-btns" onClick={(e) => e.stopPropagation()}>
                          <button className="link-btn" title="Op" onClick={() => moveItem(k, i, -1)}>
                            ↑
                          </button>
                          <button className="link-btn" title="Ned" onClick={() => moveItem(k, i, 1)}>
                            ↓
                          </button>
                          <button className="link-btn" title="Fjern" onClick={() => removeItem(k, i)} data-testid={`bld-del-${k}-${i}`}>
                            ✕
                          </button>
                        </span>
                      </div>
                    );
                  })}
                  {!f.length && <span className="muted small">Klik på en komponent ovenfor</span>}
                </div>
              ))}
            </div>
            <div className="bld-row">
              <button onClick={addFag} data-testid="bld-add-fag">
                + Fag
              </button>
              {cfg.fag.length > 1 && (
                <span className="seg" role="group" aria-label="Fagene">
                  <button className={cfg.arrange === 'vandret' ? 'on' : ''} onClick={() => update((c) => void (c.arrange = 'vandret'))} data-testid="bld-arrange-vandret">
                    Ved siden af hinanden
                  </button>
                  <button className={cfg.arrange === 'lodret' ? 'on' : ''} onClick={() => update((c) => void (c.arrange = 'lodret'))} data-testid="bld-arrange-lodret">
                    Under hinanden
                  </button>
                </span>
              )}
            </div>

            <h4>
              3. Montage <AutoHelp k="Montage" place="bygger" />
            </h4>
            <div className="bld-mounts" role="radiogroup" aria-label="Dåse eller underlag">
              {BUILDER_MOUNTS.map((m) => (
                <label key={m} className="check">
                  <input type="radio" name="bld-mount" checked={cfg.mount === m} onChange={() => update((c) => void (c.mount = m))} data-testid={`bld-mount-${m}`} />
                  <span>{MOUNT_LABEL[m]}</span>
                </label>
              ))}
            </div>
            <div className="bld-row">
              <label className="check">
                <input type="checkbox" checked={cfg.technic} onChange={(e) => update((c) => void (c.technic = e.target.checked))} data-testid="bld-technic" />
                <span>Med teknikramme</span>
              </label>
              <AutoHelp k="Teknikramme" place="bygger" />
              <label className="bld-series">
                Serie{' '}
                <select value={cfg.series} onChange={(e) => update((c) => void (c.series = e.target.value as SeriesId))} data-testid="bld-series">
                  {SERIES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="bld-right">
            {front && <FrontPreview f={front} problem={false} mount={cfg.mount} />}
            {!result.error && (
              <p className="small bld-units" data-testid="bld-units">
                Bliver ét symbol: <b>{getSymbol(result.symbolId).name}</b>
                {result.units.length > 1 ? ` med ${result.units.slice(1).join(', ')}` : ''}
              </p>
            )}
            {!result.error && (
              <table className="bld-parts" data-testid="bld-parts">
                <thead>
                  <tr>
                    <th>Del</th>
                    <th>Antal</th>
                    <th>Vare</th>
                  </tr>
                </thead>
                <tbody>
                  {result.parts.map((p, i) => (
                    <PartRow key={`${p.key}-${i}`} p={p} i={i} />
                  ))}
                </tbody>
              </table>
            )}
            {result.parts.some((p) => !p.source) && (
              <p className="muted small">Dele uden vare kan få et EL-nr. her (eller i materialelisten) – så huskes de næste gang.</p>
            )}
            {result.warnings.map((w, i) => (
              <p key={i} className="note small">
                {w}
              </p>
            ))}
            {result.error && <p className="modal-error">{result.error}</p>}
          </div>
        </div>
        <div className="modal-buttons">
          <span className="muted small" style={{ marginRight: 'auto' }}>
            Enter sætter ind · næste gang starter dialogen med denne kombination
          </span>
          <button onClick={close}>Annuller</button>
          <button className="primary" onClick={submit} disabled={!!result.error} data-testid="bld-ok">
            Sæt ind
          </button>
        </div>
      </div>
    </div>
  );
}

function PartRow({ p, i }: { p: BuiltPartInfo; i: number }) {
  const [el, setEl] = useState('');
  const save = () => {
    if (el.trim()) saveBuilderPartEl(p, el);
  };
  return (
    <tr data-testid={`bld-part-${i}`} className={p.source ? '' : 'missing'}>
      <td>
        <span className="muted small">{ROLE_LABEL[p.role]}</span>
        <br />
        {p.name}
      </td>
      <td className="num">{p.qty}</td>
      <td>
        {p.source ? (
          <span className="small" title={p.itemName ? `Varen: ${p.itemName}` : undefined}>
            {p.elNumber ? <b>{p.elNumber}</b> : 'uden EL-nr.'}
            <br />
            <span className="muted">fra {SOURCE_TEXT[p.source]}</span>
          </span>
        ) : (
          <input
            className="bld-el"
            value={el}
            placeholder="EL-nr."
            onChange={(e) => setEl(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                save();
              }
            }}
            data-testid={`bld-el-${i}`}
          />
        )}
      </td>
    </tr>
  );
}
