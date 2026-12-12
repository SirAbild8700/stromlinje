import type { Draft } from 'immer';
import { FACE_LABEL, fmtMod, hasAssembly, MOUNT_LABEL, ROLE_LABEL, SERIES, seriesLabel, useKits } from '../assembly/catalog';
import { applyStandard, openCatalogItem, saveDeviceAsStandard, standardFor, useProgramKit } from '../catalog/actions';
import { useCatalog } from '../catalog/store';
import { assemblyIssues, comboMembers } from '../assembly/check';
import { extraUnits, faceFromFn, FN_LABEL, FN_SHORT, FNS, isSwitchFn, newUid } from '../assembly/units';
import { combineToOne, mergeCombo, splitUnit } from '../assembly/merge';
import { deviceHeight } from '../model/heights';
import { pruneSheetRefs, removeAssemblyPart } from '../model/ops';
import { noteAction } from '../app/errorLog';
import { AutoHelp } from '../help/HelpTip';
import { frontLayout, type FrontLayout } from '../assembly/front';
import type { AssemblyPart, AssemblyRole, Device, DeviceAssembly, InsertFace, InsertFn, MountKind, SeriesId, Sheet } from '../model/types';
import { draftSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { getSymbol } from '../symbols/library';
import { NumberInput, Section, Select, TextInput } from './fields';

function upSheet(fn: (s: Draft<Sheet>) => void) {
  const id = useEditor.getState().activeSheetId;
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, id);
    if (s) fn(s);
  });
}

function upAssembly(deviceId: string, fn: (a: Draft<DeviceAssembly>) => void) {
  upSheet((s) => {
    const d = s.devices.find((x) => x.id === deviceId);
    if (!d?.assembly) return;
    fn(d.assembly);
    // En indsats med egne klemmer kan være fjernet eller have mistet sin funktion (v0.35.1).
    pruneSheetRefs(s);
  });
}

/** "Saml til ét symbol" for flere valgte symboler (v0.26). */
function combineSelected(ids: string[]) {
  let keep: string | null = null;
  upSheet((s) => void (keep = combineToOne(s as Sheet, ids)));
  if (keep) useEditor.getState().setSelection([{ kind: 'device', id: keep }]);
}

const NEW_PART: Record<AssemblyRole, AssemblyPart> = {
  indsats: { role: 'indsats', name: 'Indsats 1½ modul', modules: 1.5, face: 'stik-jord' },
  tangent: { role: 'tangent', name: 'Tangent 1 modul', modules: 1 },
  ramme: { role: 'ramme', name: 'Ramme 1½ modul', modules: 1.5, positions: 1 },
  underlag: { role: 'underlag', name: 'Indmuringsdåse', mount: 'indmuring', positions: 1 },
  blind: { role: 'blind', name: 'Blindafdækning ½ modul', modules: 0.5 },
  teknik: { role: 'teknik', name: 'Teknikramme 1½ modul', modules: 1.5 },
};

/** Forsidevisning: ramme og indsatser (mm-tegning skaleret ind i feltet). */
export function FrontPreview({ f, problem, mount }: { f: FrontLayout; problem: boolean; mount: MountKind | null }) {
  const pad = 6;
  return (
    <div className="asm-front" data-testid="asm-front">
      <svg viewBox={`${-pad} ${-pad} ${f.w + 2 * pad} ${f.h + 2 * pad}`} style={{ width: Math.min(260, (f.w + 2 * pad) * 1.6), maxWidth: '100%' }}>
        {mount === 'påvæg' || mount === 'panel' ? <rect x={-3} y={-3} width={f.w + 6} height={f.h + 6} rx={4} fill="#eceef1" stroke="#9ca3af" strokeWidth={0.6} /> : null}
        {f.hasFrame ? (
          <rect x={0} y={0} width={f.w} height={f.h} rx={4} fill="#fbfbf8" stroke="#6b7280" strokeWidth={0.8} />
        ) : (
          <rect x={0} y={0} width={f.w} height={f.h} rx={4} fill="none" stroke="#e11d1d" strokeWidth={1} strokeDasharray="4 3" />
        )}
        {f.slots.map((s, i) => {
          const cx = s.x + s.w / 2;
          const cy = s.y + s.h / 2;
          const m = Math.min(s.w, s.h);
          const sock = s.face === 'stik' || s.face === 'stik-jord' || s.face === 'stik-usb' || s.face === 'shaver' || s.face === 'stik-ip44';
          return (
            <g key={i}>
              <rect x={s.x + 0.6} y={s.y + 0.6} width={s.w - 1.2} height={s.h - 1.2} rx={1.5} fill={problem ? '#ffe4e1' : '#ffffff'} stroke="#9ca3af" strokeWidth={0.5} />
              {sock && <circle cx={cx} cy={cy} r={m * 0.38} fill="#eceef1" stroke="#b6bcc4" strokeWidth={0.5} />}
              {sock && (
                <>
                  <circle cx={cx - 9.5} cy={cy} r={2.3} fill="#1f2328" />
                  <circle cx={cx + 9.5} cy={cy} r={2.3} fill="#1f2328" />
                </>
              )}
              {(s.face === 'stik-jord' || s.face === 'stik-usb') && <circle cx={cx} cy={cy + 9} r={2} fill="#1f2328" />}
              {(s.face === 'afbryder' || s.face === 'tryk') &&
                (s.covered ? (
                  <rect x={s.x + 2.5} y={s.y + 2.5} width={s.w - 5} height={s.h - 5} rx={1.5} fill="#fdfdfb" stroke="#c9ced6" strokeWidth={0.6} />
                ) : (
                  <rect x={cx - 5} y={cy - 8} width={10} height={16} fill="#9aa1a9" />
                ))}
              {s.face === 'dæmper' && <circle cx={cx} cy={cy} r={s.covered ? m * 0.3 : 3} fill={s.covered ? '#fdfdfb' : '#9aa1a9'} stroke="#c9ced6" strokeWidth={0.6} />}
              {s.face === 'data' && <rect x={cx - 6} y={cy - 5} width={12} height={10} fill="#1f2328" />}
              {s.face === 'antenne' && (
                <>
                  <circle cx={cx - 8} cy={cy} r={4.5} fill="#9aa1a9" />
                  <circle cx={cx + 8} cy={cy} r={4.5} fill="#9aa1a9" />
                </>
              )}
            </g>
          );
        })}
      </svg>
      <span className="muted small">
        {f.hasFrame ? `Ramme ${Math.round(f.w)} × ${Math.round(f.h)} mm` : 'Ingen ramme'}
        {mount ? ` · ${MOUNT_LABEL[mount]}` : ' · intet underlag'}
      </span>
    </div>
  );
}

/** Komponentens dele: indsats, tangent, ramme og underlag – og indsatser med egen funktion (v0.26: altid ét symbol). */
export function AssemblySection({ items, sheet }: { items: Device[]; sheet: Sheet }) {
  useKits((s) => s.kits);
  useCatalog((s) => s.catalog.standard);
  const relevant = items.filter((d) => hasAssembly(d.symbolId));
  if (!relevant.length) return null;
  const without = sheet.devices.filter((d) => hasAssembly(d.symbolId) && !d.assembly).length;

  if (relevant.length > 1) {
    const combos = new Set(relevant.map((d) => d.assembly?.combo?.id).filter(Boolean));
    return (
      <Section title="Komponenter">
        <p className="muted small">{relevant.length} komponenter valgt.</p>
        {relevant.length <= 6 && combos.size === 0 && (
          <span className="btn-help">
            <button onClick={() => combineSelected(relevant.map((d) => d.id))} title="Læg de valgte i én ramme som ét symbol" data-testid="asm-combine">
              Saml til ét symbol
            </button>
            <AutoHelp k="knap:Saml til ét symbol" />
          </span>
        )}
        {relevant.some((d) => !d.assembly) && <button onClick={() => applyStandard(relevant.filter((d) => !d.assembly).map((d) => d.id))}>Brug standardsæt</button>}
      </Section>
    );
  }

  const d = relevant[0];
  const sym = getSymbol(d.symbolId);
  const a = d.assembly;
  if (!a)
    return (
      <Section title="Komponenter">
        <p className="note">Ingen dele angivet (indsats, ramme, underlag).</p>
        <button className="primary" onClick={() => applyStandard([d.id])} data-testid="asm-use-kit">
          Brug standardsæt
        </button>
        {without > 1 && (
          <button onClick={() => applyStandard(sheet.devices.filter((x) => hasAssembly(x.symbolId) && !x.assembly).map((x) => x.id))}>
            Brug standardsæt på alle {without} uden dele
          </button>
        )}
      </Section>
    );

  const combo = a.combo;
  const members = combo ? comboMembers(sheet, combo.id) : [d];
  const lead = members.find((m) => m.assembly?.combo?.leader) ?? d;
  const issues = members.flatMap((m) => assemblyIssues(m, sheet)).filter((x) => x.level !== 'info');
  const f = frontLayout(combo ? members : [d], combo?.orientation ?? 'vandret');
  const up = (fn: (x: Draft<DeviceAssembly>) => void) => upAssembly(d.id, fn);
  /** Den indsats, der er symbolets egen funktion (den første uden funktion). */
  const mainInsert = (d.assembly?.parts ?? []).findIndex((p) => p.role === 'indsats' && !p.fn);
  const setFn = (i: number, fn: InsertFn | undefined) =>
    up((x) => {
      const p = x.parts[i];
      if (!p) return;
      if (fn) {
        p.fn = fn;
        p.uid ??= newUid();
        p.face = faceFromFn(fn);
      } else (delete p.fn, delete p.uid);
    });
  /** Ny indsats med funktion (og tangent til afbrydere); rammen gøres større, hvis den er for lille. */
  const addFnInsert = (fn: InsertFn) =>
    up((x) => {
      const sock = !isSwitchFn(fn);
      x.parts.push({ role: 'indsats', name: `${FN_LABEL[fn]} ${sock ? '1½' : '1'} modul`, modules: sock ? 1.5 : 1, face: faceFromFn(fn), fn, uid: newUid() });
      if (!sock && fn !== 'dimmer' && fn !== 'pir') x.parts.push({ role: 'tangent', name: 'Tangent 1 modul', modules: 1 });
      const frame = x.parts.find((p) => p.role === 'ramme');
      const need = x.parts.filter((p) => p.role === 'indsats' || p.role === 'blind').reduce((s, p) => s + (p.modules ?? 1.5) * (p.qty ?? 1), 0);
      if (frame && !x.combo && (frame.modules ?? 0) < need - 0.01) {
        frame.modules = need;
        frame.name = `Ramme ${fmtMod(need)} modul`;
      }
      delete x.complete;
    });
  const setPart = (i: number, patch: Partial<AssemblyPart>) =>
    up((x) => {
      const p = x.parts[i];
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || v === '') delete (p as Record<string, unknown>)[k];
        else (p as Record<string, unknown>)[k] = v;
      }
    });
  const ownKit = !!useKits.getState().kits[d.symbolId];
  const stdItem = standardFor(d.symbolId).item;
  const positions = Math.max(1, lead.assembly?.parts.find((p) => p.role === 'ramme')?.positions ?? 1);
  const groups = useProject.getState().project.groups;
  const groupOptions = [{ value: '', label: 'Gruppe: som symbolet' }, ...groups.map((g) => ({ value: g.id, label: `Gr. ${g.number}${g.name ? ` – ${g.name}` : ''}` }))];
  /** Tag indsatsen ud som eget symbol ved siden af. */
  const split = (uid: string) => {
    let id: string | null = null;
    const st = useProject.getState().project.settings;
    upSheet((s) => void (id = splitUnit(s as Sheet, d.id, uid, { sizeMm: st.symbolSizeMm, heightMm: deviceHeight(d, st) })));
    if (id) useEditor.getState().setSelection([{ kind: 'device', id }]);
  };

  return (
    <Section title="Komponenter">
      <FrontPreview f={f} problem={issues.length > 0} mount={f.mount} />
      {issues.length > 0 && (
        <ul className="asm-issues" data-testid="asm-issues">
          {issues.map((x, i) => (
            <li key={i} className={x.level}>
              {x.message}
            </li>
          ))}
        </ul>
      )}
      {combo && (
        <p className="note">
          Fælles ramme ({combo.orientation}) med {members.filter((m) => m.id !== d.id).map((m) => m.label || getSymbol(m.symbolId).name.toLowerCase()).join(', ')}.
          {combo.leader ? ' Rammen og underlaget står på denne.' : ' Rammen og underlaget står på den første i rammen.'}
        </p>
      )}
      <label className="field">
        <span className="field-label">Serie</span>
        <Select value={a.series} options={SERIES.map((s) => ({ value: s.id, label: s.label }))} onChange={(v: SeriesId) => up((x) => void (x.series = v))} />
      </label>
      <div className="row2">
        <label className="field">
          <span className="field-label">Indsatserne</span>
          <Select
            value={lead.assembly?.insertDir ?? 'lodret'}
            options={[
              { value: 'lodret', label: 'Under hinanden (dansk)' },
              { value: 'vandret', label: 'Ved siden af hinanden' },
            ]}
            onChange={(v: 'lodret' | 'vandret') => upAssembly(lead.id, (x) => void (v === 'lodret' ? delete x.insertDir : (x.insertDir = v)))}
          />
        </label>
        {positions > 1 && (
          <label className="field">
            <span className="field-label">Pladserne (dåser)</span>
            <Select
              value={lead.assembly?.arrange ?? (combo?.orientation ?? 'vandret')}
              options={[
                { value: 'vandret', label: 'Ved siden af hinanden' },
                { value: 'lodret', label: 'Under hinanden' },
              ]}
              onChange={(v: 'lodret' | 'vandret') => upAssembly(lead.id, (x) => void (x.arrange = v))}
            />
          </label>
        )}
      </div>
      <table className="asm-parts" data-testid="asm-parts">
        <tbody>
          {a.parts.map((p, i) => (
            <tr key={i}>
              <td className="asm-role">{ROLE_LABEL[p.role]}</td>
              <td>
                <TextInput value={p.name} onChange={(v) => setPart(i, { name: v || p.name })} />
                <div className="asm-row2">
                  <TextInput value={p.elNumber ?? ''} placeholder="EL-nr." onChange={(v) => setPart(i, { elNumber: v.trim() || undefined })} />
                  {(p.role === 'indsats' || p.role === 'tangent' || p.role === 'blind') && (
                    <NumberInput value={p.qty ?? 1} unit="stk" min={1} max={6} width={70} onChange={(v) => setPart(i, { qty: v && v > 1 ? Math.round(v) : undefined })} />
                  )}
                  {p.role !== 'underlag' && (
                    <Select
                      value={p.modules ?? 1.5}
                      options={(p.role === 'ramme' ? [1, 1.5, 2, 2.5, 3, 4, 4.5, 6] : [0.5, 1, 1.5, 2]).map((m) => ({ value: m, label: `${fmtMod(m)} mod.` }))}
                      onChange={(v) => setPart(i, { modules: v })}
                    />
                  )}
                  {p.role === 'indsats' && (
                    <Select value={p.face ?? 'andet'} options={(Object.keys(FACE_LABEL) as InsertFace[]).map((k) => ({ value: k, label: FACE_LABEL[k] }))} onChange={(v) => setPart(i, { face: v })} />
                  )}
                  {p.role === 'indsats' && !a.complete && (i !== mainInsert || p.fn) && (
                    <select
                      value={p.fn ?? ''}
                      title="Funktion: en indsats med funktion får egne klemmer (kan forbindes, styre lamper og bruges i simuleringen)"
                      onChange={(e) => setFn(i, (e.target.value || undefined) as InsertFn | undefined)}
                      onKeyDown={(e) => e.stopPropagation()}
                      data-testid={`asm-fn-${i}`}
                    >
                      <option value="">Kun materiel</option>
                      {FNS.map((f) => (
                        <option key={f} value={f}>
                          ⚡ {FN_LABEL[f]}
                        </option>
                      ))}
                    </select>
                  )}
                  {p.role === 'indsats' && p.fn && p.uid && !combo && (
                    <select
                      value={p.groupId ?? ''}
                      title="Indsatsens gruppe – fx stikkontakten på stikgruppen og afbryderen på lysgruppen"
                      onChange={(e) => setPart(i, { groupId: e.target.value || undefined })}
                      onKeyDown={(e) => e.stopPropagation()}
                      data-testid={`asm-group-${i}`}
                    >
                      {groupOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  )}
                  {p.role === 'indsats' && p.fn && p.uid && !combo && (
                    <button className="link small" onClick={() => split(p.uid!)} title={`Tag ${FN_SHORT[p.fn].toLowerCase()}en ud af rammen som eget symbol ved siden af`} data-testid={`asm-split-${i}`}>
                      Gør til eget symbol
                    </button>
                  )}
                  {p.role === 'indsats' && i === mainInsert && !p.fn && extraUnits(d).length > 0 && <span className="muted small">⚡ {sym.name}</span>}
                  {(p.role === 'indsats' || p.role === 'blind') && positions > 1 && (
                    <Select
                      value={p.column ?? -1}
                      options={[{ value: -1, label: 'Plads: auto' }, ...Array.from({ length: positions }, (_, k) => ({ value: k, label: `Plads ${k + 1}` }))]}
                      onChange={(v: number) => setPart(i, { column: v < 0 ? undefined : v })}
                    />
                  )}
                  {p.role === 'underlag' && (
                    <Select
                      value={p.mount ?? 'indmuring'}
                      options={(Object.keys(MOUNT_LABEL) as MountKind[]).map((k) => ({ value: k, label: MOUNT_LABEL[k] }))}
                      onChange={(v) => {
                        // Står der standardnavnet, følger navnet med (fx "Indmuringsdåse 2-fag" → "Panelunderlag 2-fag").
                        const old = Object.values(MOUNT_LABEL).find((l) => p.name.startsWith(l));
                        setPart(i, { mount: v, name: old ? MOUNT_LABEL[v] + p.name.slice(old.length) : p.name });
                      }}
                    />
                  )}
                </div>
              </td>
              <td className="asm-row-btns">
                <button className="small" title="Fjern delen" onClick={() => {
                    noteAction(`Fjern delen: ${p.role} ${p.fn ?? ''} fra ${d.symbolId}`);
                    upSheet((s) => removeAssemblyPart(s, d.id, i));
                  }}>
                  ×
                </button>
                {(p.role === 'indsats' || p.role === 'blind') && i > 0 && (
                  <button className="small" title="Flyt op (ændrer rækkefølgen i rammen)" onClick={() => up((x) => void x.parts.splice(i - 1, 0, ...x.parts.splice(i, 1)))}>
                    ↑
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="asm-buttons">
        <select
          value=""
          onChange={(e) => {
            const r = e.target.value as AssemblyRole;
            if (r) up((x) => void x.parts.push({ ...NEW_PART[r] }));
          }}
          onKeyDown={(e) => e.stopPropagation()}
          data-testid="asm-add"
        >
          <option value="">+ Tilføj del …</option>
          {(Object.keys(ROLE_LABEL) as AssemblyRole[]).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
        <select value="" onChange={(e) => e.target.value && addFnInsert(e.target.value as InsertFn)} onKeyDown={(e) => e.stopPropagation()} data-testid="asm-add-fn" title="En indsats med egne klemmer i samme symbol – fx en afbryder i stikkontakten">
          <option value="">+ Indsats med funktion (afbryder, stik …)</option>
          {FNS.map((f) => (
            <option key={f} value={f}>
              {FN_LABEL[f]}
            </option>
          ))}
        </select>
        <AutoHelp k="knap:Indsats med funktion" />
        {combo && (
          <button
            onClick={() => {
              let keep: string | null = null;
              upSheet((s) => void (keep = mergeCombo(s as Sheet, combo.id)));
              if (keep) useEditor.getState().setSelection([{ kind: 'device', id: keep }]);
            }}
            title="Læg symbolerne i rammen sammen til ét symbol – indsatserne beholder deres funktion og klemmer"
            data-testid="asm-merge"
          >
            Saml til ét symbol
          </button>
        )}
      </div>
      <div className="asm-buttons">
        {!combo && (
          <button
            onClick={() => saveDeviceAsStandard(d)}
            title={`Gem delene som vare i kataloget og brug den, når du sætter ${sym.name.toLowerCase()} ind`}
            data-testid="asm-save-kit"
          >
            Gem som standardsæt
          </button>
        )}
        {!combo && <button onClick={() => applyStandard([d.id])}>Brug standardsæt</button>}
        {ownKit && stdItem && (
          <button className="small" onClick={() => useProgramKit(d.symbolId)} title="Brug programmets standardsæt igen (varen bliver i kataloget)">
            Brug programmets sæt
          </button>
        )}
      </div>
      {!combo && a.parts.some((p, i) => p.role === 'indsats' && !p.fn && i !== mainInsert) && (
        <p className="note small" data-testid="asm-extra-insert-hint">
          Indsatser med «Kun materiel» kommer kun med i materialelisten. Vælg en funktion (⚡), hvis indsatsen skal forbindes, styre lamper, bruges af en Shelly eller have sin egen gruppe.
        </p>
      )}
      <p className="muted small">
        {seriesLabel(a.series)}. Standardsættet bruges, når du sætter {sym.name.toLowerCase()} ind
        {stdItem ? (
          <>
            {' '}– det er varen{' '}
            <button className="link-btn" onClick={() => openCatalogItem(stdItem.id)} data-testid="asm-std-item">
              {stdItem.name}
            </button>{' '}
            i kataloget
          </>
        ) : (
          ' (programmets sæt)'
        )}
        . Navne og mål er vejledende – skriv EL-nr. fra grossisten.
      </p>
    </Section>
  );
}
