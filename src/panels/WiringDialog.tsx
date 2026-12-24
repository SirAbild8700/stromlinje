import type { Draft } from 'immer';
import { cableSpecLabel } from '../model/catalog';
import { newId } from '../model/ids';
import type { CableCore, CoreColor, Device, DeviceWiring, Sheet } from '../model/types';
import { getProduct } from '../smart/catalog';
import { draftSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { getSymbol } from '../symbols/library';
import { endKey, isBoxLink, signalLabel, type WiringPlan } from '../wiring/auto';
import { COLOR_HEX, COLOR_LABEL, deviceTerminals, effectiveColor, isPowerCable, isSwitchProfile, moduleTerminals, profileOf, unitsOf, type Unit } from '../wiring/terminals';
import { useSimulation } from '../wiring/useWiring';
import { AutoHelp } from '../help/HelpTip';
import { Modal } from '../ui/Modal';
import { isWriting } from '../ui/layers';
import { redo, undo } from '../app/commands';

const MARKS: (CoreColor | '')[] = ['', 'brun', 'sort', 'grå', 'blå'];

/** Gør symbolets forbindelser "rettet i hånden" (kopi af den automatiske plan), og ret dem. */
function editWiring(sheetId: string, deviceId: string, plan: WiringPlan, fn: (w: Draft<DeviceWiring>) => void) {
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, sheetId);
    const dev = s?.devices.find((x) => x.id === deviceId);
    if (!dev) return;
    if (!dev.wiring) {
      dev.wiring = {
        ends: [...(plan.ends.get(deviceId) ?? new Map())].map(([k, to]) => {
          const i = k.lastIndexOf(':');
          return { cableId: k.slice(0, i), core: +k.slice(i + 1), to };
        }),
        junctions: [...(plan.junctions.get(deviceId) ?? [])],
        bridges: [...(plan.bridges.get(deviceId) ?? [])],
      };
    }
    fn(dev.wiring);
  });
}

function editCores(sheetId: string, cableId: string, plan: WiringPlan, fn: (cores: Draft<CableCore>[]) => void) {
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, sheetId);
    const c = s?.cables.find((x) => x.id === cableId);
    if (!c) return;
    if (!c.cores) c.cores = (plan.cores.get(cableId) ?? []).map((k) => ({ color: k.color, ...(k.mark ? { mark: k.mark } : {}), ...(k.spare ? { spare: true } : {}) }));
    fn(c.cores);
  });
}

/** Vindue: ledernes forbindelser i en dåse/et udtag/en afbryder (som at kigge ind i dåsen). */
export function WiringDialog() {
  const deviceId = useEditor((s) => s.wiringDeviceId);
  // Simuleringen regnes kun, mens vinduet er åbent (før v0.35.1 blev den regnet ved hver ændring).
  return deviceId ? <WiringDialogBody deviceId={deviceId} /> : null;
}

function WiringDialogBody({ deviceId }: { deviceId: string }) {
  const simOn = useEditor((s) => s.sim.on);
  const project = useProject((s) => s.project);
  const { sheet, plan, sim } = useSimulation(undefined, true);
  if (!sheet || !plan) return null;
  const d = sheet.devices.find((x) => x.id === deviceId);
  if (!d) return null;
  const close = () => useEditor.getState().set({ wiringDeviceId: null });
  const devName = (id?: string) => {
    const x = id ? sheet.devices.find((y) => y.id === id) : undefined;
    return x ? x.label || getSymbol(x.symbolId).name : 'fri ende';
  };
  const cables = [...sheet.cables, ...plan.links].filter((c) => isPowerCable(c) && (c.fromDeviceId === d.id || c.toDeviceId === d.id));
  const ends = plan.ends.get(d.id) ?? new Map<string, string>();
  const junctions = plan.junctions.get(d.id) ?? [];
  const bridges = plan.bridges.get(d.id) ?? [];
  const terms = deviceTerminals(d, project);
  const modTerms = (d.smart ?? []).flatMap((m) => moduleTerminals(m).map((t) => ({ id: `M:${m.id}:${t.id}`, label: `${m.name || getProduct(m.productId).name}: ${t.label}` })));
  const targets: { value: string; label: string }[] = [
    ...terms.map((t) => ({ value: `T:${t.id}`, label: `Klemme ${t.label}` })),
    ...modTerms.map((t) => ({ value: t.id, label: t.label })),
    ...junctions.map((j) => ({ value: `J:${j.id}`, label: `Samleklemme ${j.label}` })),
    { value: 'X', label: 'Isoleret (reserve)' },
    { value: '', label: '— ikke forbundet —' },
  ];
  const targetLabel = (to: string) => targets.find((t) => t.value === to)?.label ?? to;
  const sid = sheet.id;
  const setEnd = (cableId: string, core: number, to: string) =>
    editWiring(sid, d.id, plan, (w) => {
      w.ends = w.ends.filter((e) => !(e.cableId === cableId && e.core === core));
      if (to) w.ends.push({ cableId, core, to });
    });
  const manual = !!d.wiring;
  const loose = cables.reduce((n, c) => n + (plan.cores.get(c.id) ?? []).filter((k, i) => !k.spare && !ends.get(endKey(c.id, i))).length, 0);
  const name = (id: string) => devName(id);
  const live = (to: string) => !!sim?.liveTargets.has(`${d.id}|${to}`);
  // Hvad sidder på hver klemme/samleklemme (til dåse-tegningen)
  const onTarget = new Map<string, { color: CoreColor; live: boolean; cable: string }[]>();
  for (const c of cables)
    (plan.cores.get(c.id) ?? []).forEach((k, i) => {
      const to = ends.get(endKey(c.id, i));
      if (!to || to === 'X') return;
      if (!onTarget.has(to)) onTarget.set(to, []);
      onTarget.get(to)!.push({ color: effectiveColor(k), live: sim?.conductors.get(endKey(c.id, i)) === 'L', cable: devName(c.fromDeviceId === d.id ? c.toDeviceId : c.fromDeviceId) });
    });
  const boxTargets = [...terms.map((t) => ({ id: `T:${t.id}`, label: t.label })), ...modTerms.map((t) => ({ id: t.id, label: t.label })), ...junctions.map((j) => ({ id: `J:${j.id}`, label: `⧉ ${j.label}` }))].filter(
    (t) => d.symbolId.startsWith('tavle') ? onTarget.has(t.id) : true,
  );
  return (
    <Modal
      label="Forbindelser"
      onClose={close}
      wide
      className="wiring-modal"
      testid="wiring-dialog"
      onKeyDown={(e) => {
        // Rettelserne her er ændringer i projektet, så Ctrl+Z/Y skal virke, mens vinduet er åbent
        const k = e.key.toLowerCase();
        if (!(e.ctrlKey || e.metaKey) || (k !== 'z' && k !== 'y') || isWriting(e.target)) return;
        e.preventDefault();
        if (k === 'y' || e.shiftKey) redo();
        else undo();
      }}
    >
      <div className="wiring-head">
        <h3>Forbindelser i {devName(d.id)}</h3>
        <span className={'muted small'}>
          {manual ? 'Rettet i hånden' : 'Forbundet automatisk'} · {loose ? <b className="warn">{loose} løse ledere</b> : 'ingen løse ledere'}
          {simOn ? ' · simulering: strøm på' : ''}
        </span>
      </div>
      <div className="wiring-body">
        <div className="wiring-cables">
          {cables.length === 0 && <p className="muted">Ingen 230 V-kabler ved symbolet.</p>}
          {cables.map((c) => {
            const cores = plan.cores.get(c.id) ?? [];
            const other = c.fromDeviceId === d.id ? c.toDeviceId : c.fromDeviceId;
            const inBox = isBoxLink(c);
            return (
              <div key={c.id} className={'wiring-cable' + (inBox ? ' in-box' : '')}>
                <div className="wiring-cable-head">
                  {inBox ? (
                    <>
                      Ledere i dåsen til <b>{devName(other)}</b> (samme ramme)
                    </>
                  ) : (
                    <>
                      Kabel til <b>{devName(other)}</b> · {cableSpecLabel(c.spec)}
                    </>
                  )}
                  {!inBox && c.cores && (
                    <button className="small" onClick={() => useProject.getState().mutate((dr) => void delete draftSheet(dr, sid)!.cables.find((x) => x.id === c.id)!.cores)} title="Standardfarver og automatisk ommærkning">
                      Nulstil farver
                    </button>
                  )}
                </div>
                <table className="wiring-cores">
                  <tbody>
                    {inBox && !cores.some((k) => !k.spare) && (
                      <tr>
                        <td className="muted small">Ingen ledere imellem.</td>
                      </tr>
                    )}
                    {cores.map((k, i) => {
                      const to = ends.get(endKey(c.id, i)) ?? '';
                      const state = sim?.conductors.get(endKey(c.id, i));
                      if (inBox && k.spare) return null;
                      return (
                        <tr key={i} className={k.spare ? 'spare' : ''}>
                          <td>
                            <span className={'core-swatch' + (k.color === 'gulgrøn' ? ' gg' : '') + (state === 'L' ? ' live' : '')} style={{ background: COLOR_HEX[k.color] }}>
                              {k.mark && <span className="core-mark" style={{ background: COLOR_HEX[k.mark] }} />}
                            </span>
                          </td>
                          <td className="core-name">
                            {COLOR_LABEL[k.color]}
                            {k.mark ? ` → ${COLOR_LABEL[k.mark]}` : ''}
                            <div className="muted small">{k.spare ? 'reserve' : k.signal ? signalLabel(k.signal.split('@')[0], name) : ''}</div>
                          </td>
                          <td>
                            <select
                              value={k.spare ? 'X' : to}
                              onChange={(e) => setEnd(c.id, i, e.target.value)}
                              disabled={k.spare}
                              data-testid={`end-${c.id}-${i}`}
                              className={!k.spare && !to ? 'loose' : ''}
                            >
                              {targets.map((t) => (
                                <option key={t.value} value={t.value}>
                                  {t.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          {!inBox && <td>
                            <select
                              value={k.mark ?? ''}
                              title="Ommærk lederen (tape)"
                              disabled={k.color === 'gulgrøn'}
                              onChange={(e) =>
                                editCores(sid, c.id, plan, (cs) => {
                                  const v = e.target.value as CoreColor | '';
                                  if (v && v !== cs[i].color) cs[i].mark = v;
                                  else delete cs[i].mark;
                                })
                              }
                            >
                              {MARKS.map((m) => (
                                <option key={m} value={m}>
                                  {m ? `ommærk ${COLOR_LABEL[m]}` : 'ingen ommærkning'}
                                </option>
                              ))}
                            </select>
                          </td>}
                          {!inBox && <td>
                            <label className="check small">
                              <input
                                type="checkbox"
                                checked={!!k.spare}
                                onChange={(e) =>
                                  editCores(sid, c.id, plan, (cs) => {
                                    if (e.target.checked) cs[i].spare = true;
                                    else delete cs[i].spare;
                                  })
                                }
                              />
                              reserve
                            </label>
                          </td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
        <div className="wiring-box" data-testid="wiring-box">
          <div className="wiring-box-title">I dåsen</div>
          {boxTargets.map((t) => {
            const on = onTarget.get(t.id) ?? [];
            return (
              <div key={t.id} className={'wiring-term' + (live(t.id) ? ' live' : '') + (t.id.startsWith('J:') ? ' junction' : '')}>
                <span className="term-label">{t.label}</span>
                <span className="term-wires">
                  {on.map((w, i) => (
                    <span key={i} className={'core-dot' + (w.color === 'gulgrøn' ? ' gg' : '') + (w.live ? ' live' : '')} style={{ background: COLOR_HEX[w.color] }} title={`${COLOR_LABEL[w.color]} – kabel til ${w.cable}`} />
                  ))}
                  {!on.length && <span className="muted small">–</span>}
                </span>
                {t.id.startsWith('J:') && (
                  <button
                    className="small"
                    title="Fjern samleklemmen (lederne bliver løse)"
                    onClick={() =>
                      editWiring(sid, d.id, plan, (w) => {
                        w.junctions = w.junctions.filter((j) => `J:${j.id}` !== t.id);
                        w.ends = w.ends.filter((e) => e.to !== t.id);
                      })
                    }
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
          {bridges.map(([a, b], i) => (
            <div key={`b${i}`} className="wiring-term bridge">
              <span className="term-label">Lus: {targetLabel(a)} ↔ {targetLabel(b)}</span>
              <button className="small" onClick={() => editWiring(sid, d.id, plan, (w) => void (w.bridges = (w.bridges ?? []).filter((_, j) => j !== i)))}>
                ×
              </button>
            </div>
          ))}
          <div className="btn-row">
            <button
              className="small"
              onClick={() =>
                editWiring(sid, d.id, plan, (w) => {
                  const n = w.junctions.length + 1;
                  w.junctions.push({ id: newId('j'), label: `${n}` });
                })
              }
              data-testid="add-junction"
            >
              + Samleklemme
            </button>
            <BridgeAdder targets={targets.filter((t) => t.value && t.value !== 'X')} onAdd={(a, b) => editWiring(sid, d.id, plan, (w) => void (w.bridges = [...(w.bridges ?? []), [a, b]]))} />
          </div>
        </div>
      </div>
      <div className="modal-buttons">
        {manual && (
          <button
            onClick={() =>
              useProject.getState().mutate((dr) => {
                const x = draftSheet(dr, sid)?.devices.find((y) => y.id === d.id);
                if (x) delete x.wiring;
              })
            }
            title="Glem rettelserne i dette symbol og forbind automatisk igen"
            data-testid="wiring-auto"
          >
            Forbind automatisk
          </button>
        )}
        <button className="primary" onClick={close}>
          Luk
        </button>
      </div>
    </Modal>
  );
}

function BridgeAdder({ targets, onAdd }: { targets: { value: string; label: string }[]; onAdd: (a: string, b: string) => void }) {
  return (
    <select
      value=""
      onChange={(e) => {
        const [a, b] = e.target.value.split('|');
        if (a && b) onAdd(a, b);
      }}
      title="Lav en lus (kort forbindelse) mellem to klemmer i dåsen"
    >
      <option value="">+ Lus mellem …</option>
      {targets.flatMap((a, i) =>
        targets.slice(i + 1).map((b) => (
          <option key={`${a.value}|${b.value}`} value={`${a.value}|${b.value}`}>
            {a.label} ↔ {b.label}
          </option>
        )),
      )}
    </select>
  );
}

/** Kort oversigt i egenskaberne + knap til vinduet; for afbrydere også hvilke lamper de styrer. */
export function WiringSection({ device, sheet }: { device: Device; sheet: Sheet }) {
  const { plan, sim } = useSimulation(sheet.id, true);
  const simOn = useEditor((s) => s.sim.on);
  if (!plan) return null;
  const cables = [...sheet.cables, ...plan.links].filter((c) => isPowerCable(c) && (c.fromDeviceId === device.id || c.toDeviceId === device.id));
  if (!cables.length) return null;
  const ends = plan.ends.get(device.id) ?? new Map();
  let total = 0;
  let loose = 0;
  for (const c of cables)
    (plan.cores.get(c.id) ?? []).forEach((k, i) => {
      if (k.spare) return;
      total++;
      if (!ends.get(endKey(c.id, i))) loose++;
    });
  const mine = sim?.issues.filter((x) => x.deviceIds?.includes(device.id) && x.level !== 'info') ?? [];
  return (
    <div className="section" data-testid="wiring-section">
      <div className="section-head">
        <h4>Ledere og forbindelser</h4>
      </div>
      <p className="muted small">
        {total} ledere · {loose ? <b className="warn">{loose} løse</b> : 'alle forbundet'} · {device.wiring ? 'rettet i hånden' : 'forbundet automatisk'}
        {simOn && sim?.lamps.has(device.id) ? ` · lampen er ${sim.lamps.get(device.id) ? 'tændt' : 'slukket'}` : ''}
      </p>
      {mine.length > 0 && (
        <ul className="asm-issues">
          {mine.map((x, i) => (
            <li key={i} className={x.level}>
              {x.message}
            </li>
          ))}
        </ul>
      )}
      <div className="btn-row">
        <button onClick={() => useEditor.getState().set({ wiringDeviceId: device.id })} data-testid="open-wiring">
          Forbind ledere…
        </button>
        <AutoHelp k="knap:Forbind ledere" />
      </div>
    </div>
  );
}

/** Afbryderens lamper (udgang 1 og for krone også udgang 2). Uden valg udleder programmet dem. */
export function SwitchControlsSection({ device, sheet }: { device: Device; sheet: Sheet }) {
  const { plan } = useSimulation(sheet.id, true);
  if (!plan) return null;
  const lamps = sheet.devices.filter((x) => profileOf(x) === 'lamp');
  if (!lamps.length) return null;
  // Hver afbryder i symbolet (også afbrydere i en samlet komponent)
  const sws = unitsOf(device).filter((u) => isSwitchProfile(u.profile) && u.profile !== 'kryds');
  return (
    <>
      {sws.map((u) => (
        <UnitControls key={u.id} u={u} sheet={sheet} plan={plan} lamps={lamps} many={sws.length > 1 || !!u.uid} />
      ))}
    </>
  );
}

function UnitControls({ u, sheet, plan, lamps, many }: { u: Unit; sheet: Sheet; plan: WiringPlan; lamps: Device[]; many: boolean }) {
  const device = u.device;
  const prof = u.profile;
  const eff = plan.controls.get(u.id) ?? { out1: [], out2: [] };
  const cur = u.uid ? device.unitControls?.[u.uid] : device;
  const explicit = !!(cur?.controls || cur?.controls2);
  const lampName = (x: Device) => x.label || getSymbol(x.symbolId).name;
  /** Lamperne for denne afbryder i kladden (symbolet selv eller indsatsen). */
  const slot = (x: Draft<Device>) => {
    if (!u.uid) return x as { controls?: string[]; controls2?: string[] };
    x.unitControls ??= {};
    return (x.unitControls[u.uid] ??= {});
  };
  const set = (out: 1 | 2, id: string, on: boolean) =>
    useProject.getState().mutate((dr) => {
      const x = draftSheet(dr, sheet.id)?.devices.find((y) => y.id === device.id);
      if (!x) return;
      const c = slot(x);
      if (!c.controls && !c.controls2) {
        c.controls = [...eff.out1];
        if (prof === 'krone') c.controls2 = [...eff.out2];
      }
      const key = out === 1 ? 'controls' : 'controls2';
      const list = new Set(c[key] ?? []);
      if (on) list.add(id);
      else list.delete(id);
      c[key] = [...list];
    });
  const outs: (1 | 2)[] = prof === 'krone' ? [1, 2] : [1];
  return (
    <div className="section" data-testid={u.uid ? `controls-section-${u.uid}` : 'controls-section'}>
      <div className="section-head">
        <h4>{many ? `${u.label || 'Afbryderen'} styrer` : 'Afbryderen styrer'}</h4>
        {explicit && (
          <button
            className="small"
            onClick={() =>
              useProject.getState().mutate((dr) => {
                const x = draftSheet(dr, sheet.id)?.devices.find((y) => y.id === device.id);
                if (!x) return;
                if (u.uid) {
                  if (x.unitControls) delete x.unitControls[u.uid];
                } else (delete x.controls, delete x.controls2);
              })
            }
            title="Lad programmet finde lamperne (samme rum eller nærmeste)"
          >
            Automatisk
          </button>
        )}
      </div>
      {prof === 'korr' && <p className="muted small">Trappeafbrydere: vælg den samme lampe på begge korrespondanceafbrydere.</p>}
      {outs.map((o) => (
        <div key={o}>
          {prof === 'krone' && <div className="muted small">Udgang {o}</div>}
          {lamps.map((l) => (
            <label key={l.id} className="check">
              <input type="checkbox" checked={(o === 1 ? eff.out1 : eff.out2).includes(l.id)} onChange={(e) => set(o, l.id, e.target.checked)} />
              <span>{lampName(l)}</span>
            </label>
          ))}
        </div>
      ))}
      {!explicit && (eff.out1.length > 0 ? <p className="muted small">Fundet automatisk (lamper i samme rum, ellers den nærmeste).</p> : u.uid ? <p className="muted small">Vælg lamperne, eller brug den som indgang på en Shelly.</p> : null)}
    </div>
  );
}
