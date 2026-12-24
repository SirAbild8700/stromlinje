import type { Draft } from 'immer';
import { Fragment, useState } from 'react';
import { deleteGroupCmd, selectGroupItems, switchSheet } from '../app/commands';
import type { GroupCalc } from '../calc/dimension';
import { newGroup } from '../model/defaults';
import { formatMeters } from '../model/geometry';
import { newId } from '../model/ids';
import type { Group, Project, RcdUnit, SupplySettings } from '../model/types';
import { Field, NumberInput, Select, TextInput } from '../panels/fields';
import { GroupEditor, protectionLabel } from '../panels/GroupsPanel';
import { printDocument, type DocSpec } from '../print/PrintDialog';
import { usePagePrint } from '../app/pagePrint';
import { groupCalcs } from '../calc/cache';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { confirmDialog } from '../ui/dialogs';
import { StatusBadge, UnverifiedBanner, fmt } from './common';
import { SingleLine } from './SingleLine';
import { useDcCalcs, useGroupCalcs } from './useCalc';
import { DcSupplyEditor } from '../panels/DcSupplies';
import { newDcSupply } from '../model/defaults';
import { LV, currentTables, tablesFrom, useTables } from '../calc/tables';
import type { CheckLevel } from '../calc/dimension';
import { getSymbol } from '../symbols/library';
import { maxOf, PHASES, supplyLoad, type Phase } from '../calc/supply';
import { inGroup } from '../assembly/units';
import { openCableChoice } from './CableChoicePage';
import { BoardPartsCard } from '../panels/BoardParts';
import { EmptyState } from '../ui/EmptyState';

function upSupply(fn: (s: Draft<SupplySettings>) => void) {
  useProject.getState().mutate((d) => fn(d.settings.supply));
}

export function BoardPage() {
  const project = useProject((s) => s.project);
  const { calcs, unverified } = useGroupCalcs();
  const [open, setOpen] = useState<string | null>(null);
  const s = project.settings.supply;
  const counts = { fejl: 0, advarsel: 0 };
  for (const c of calcs.values()) {
    for (const ch of c.checks) if (ch.level === 'fejl' || ch.level === 'advarsel') counts[ch.level]++;
  }

  const addGroup = () => {
    const g = newGroup(project.groups);
    useProject.getState().mutate((d) => void d.groups.push(g));
    setOpen(g.id);
  };

  const print = () => printDocument(groupsDoc(project, calcs));
  usePagePrint(print);

  return (
    <div className="page">
      <div className="page-head">
        <h2>Tavle og grupper</h2>
        <div className="btn-row">
          {project.groups.length > 0 && (
            <button className="primary" onClick={addGroup}>
              + Ny gruppe
            </button>
          )}
          <button onClick={print}>Udskriv / PDF…</button>
        </div>
      </div>
      <UnverifiedBanner count={unverified} />

      {/* Grupperne først (v0.36); det, der sættes op én gang, ligger nedenunder */}
      <section className="card" data-testid="groups-card">
        <h3>Grupper</h3>
        {project.groups.length > 0 && (
          <p className="status-line">
            {project.groups.length} {project.groups.length === 1 ? 'gruppe' : 'grupper'} ·{' '}
            {counts.fejl > 0 ? <StatusBadge level="fejl" text={`${counts.fejl} fejl`} /> : <StatusBadge level="ok" text="ingen fejl" />}{' '}
            {counts.advarsel > 0 && <StatusBadge level="advarsel" text={`${counts.advarsel} ${counts.advarsel === 1 ? 'advarsel' : 'advarsler'}`} />}
            <span className="muted small">Klik på en gruppe for at se beregningen og rette den.</span>
          </p>
        )}
        {project.groups.length === 0 ? (
          <EmptyState action={{ label: '+ Ny gruppe', onClick: addGroup }} testId="groups-empty">
            Opret den første gruppe, og giv symboler og kabler gruppen på tegningen – så regner programmet sikring, kabel og spændingsfald efter.
          </EmptyState>
        ) : (
          <table className="grid-table groups-table">
            <thead>
              <tr>
                <th>Nr.</th>
                <th>Navn</th>
                <th>Art</th>
                <th>Beskyttelse</th>
                <th>Fase</th>
                <th className="num">Ib</th>
                <th>Svageste kabel</th>
                <th className="num">Iz</th>
                <th className="num">Længde</th>
                <th className="num">ΔU</th>
                <th className="num">Ik,min / Ia</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {project.groups.map((g) => {
                const c = calcs.get(g.id)!;
                const isOpen = open === g.id;
                return (
                  <Fragment key={g.id}>
                    <tr className={'clickable' + (isOpen ? ' open' : '')} onClick={() => setOpen(isOpen ? null : g.id)}>
                      <td>
                        <span className="swatch inline" style={{ background: g.color }} /> <b>{g.number}</b>
                      </td>
                      <td>{g.name}</td>
                      <td className="muted">{c.kind}</td>
                      <td>{protectionLabel(g)}</td>
                      <td>{g.phase}</td>
                      <td className="num">
                        {c.ib === null ? '–' : `${fmt(c.ib)} A`}
                        {c.ib !== null && c.ibMax !== null && c.ibMax > c.ib + 0.05 && (
                          <span className="muted small ib-max" title="Hvis alle apparater kører med maks. effekt på én gang">
                            {' '}
                            (maks. {fmt(c.ibMax)})
                          </span>
                        )}
                      </td>
                      <td>{c.weakest?.label ?? '–'}</td>
                      <td className="num">{c.weakest ? `${fmt(c.weakest.iz)} A` : '–'}</td>
                      <td className="num">{c.path ? `${fmt(c.path.lengthM)} m${c.path.connected ? '' : '*'}` : '–'}</td>
                      <td className="num">{c.vdropPct === null ? '–' : `${fmt(c.vdropPct)} %`}</td>
                      <td className="num">{c.ikMinA === null ? '–' : `${c.ikMinA} / ${c.iaA === null ? '?' : Math.round(c.iaA)} A`}</td>
                      <td>
                        <StatusBadge level={c.status} />
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="detail-row">
                        <td colSpan={12}>
                          <GroupDetail group={g} calc={c} onClose={() => setOpen(null)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
        {project.groups.length > 0 && (
          <p className="muted small">
            Længde = længste vej gennem gruppens kabler fra tavlen til et symbol (uden spild). * = gruppen er ikke forbundet til en tavle med kabler, så
            den samlede kabellængde bruges.
          </p>
        )}
      </section>

      <section className="card">
        <h3>Forsyning</h3>
        <div className="row4">
          <Field label="System">
            <Select value={s.system} options={(['TN-C-S', 'TN-S', 'TT', 'IT'] as const).map((v) => ({ value: v, label: v }))} onChange={(v) => upSupply((x) => void (x.system = v))} />
          </Field>
          <Field label="U₀ (fase-nul)">
            <NumberInput value={s.voltageV} unit="V" min={100} onChange={(v) => upSupply((x) => void (x.voltageV = v ?? 230))} />
          </Field>
          <Field label="Ze" hint="Fra netselskabet eller målt">
            <NumberInput value={s.zeOhm} unit="Ω" allowEmpty min={0} onChange={(v) => upSupply((x) => void (x.zeOhm = v))} />
          </Field>
          <Field label="Stikledningssikring">
            <NumberInput value={s.mainFuseA} unit="A" allowEmpty min={0} onChange={(v) => upSupply((x) => void (x.mainFuseA = v))} />
          </Field>
        </div>
      </section>

      {project.groups.length > 0 && <SupplyLoadCard project={project} calcs={calcs} />}

      <RcdUnits project={project} />

      <BoardPartsCard project={project} />

      <DcSuppliesCard project={project} />

      {project.groups.length > 0 && (
        <section className="card">
          <h3>Enstregsskema</h3>
          <SingleLine project={project} />
        </section>
      )}
    </div>
  );
}

function GroupDetail({ group, calc, onClose }: { group: Group; calc: GroupCalc; onClose: () => void }) {
  const project = useProject((s) => s.project);
  const showOnDrawing = () => {
    const sheet = project.sheets.find((s) => s.devices.some((d) => inGroup(d, group.id)) || s.cables.some((c) => c.groupId === group.id));
    useEditor.getState().set({ section: 'tegning' });
    if (sheet) switchSheet(sheet.id);
    requestAnimationFrame(() => selectGroupItems(group.id));
  };
  return (
    <div className="group-detail">
      <div className="group-detail-calc">
        <h4>Kontrol</h4>
        <ul className="checks">
          {calc.checks.map((ch) => (
            <li key={ch.id} className={'check-' + ch.level}>
              <StatusBadge level={ch.level} text={ch.title} />
              <div className="check-detail">{ch.detail}</div>
              {ch.ref && <div className="check-ref">{ch.ref} · ikke verificeret</div>}
            </li>
          ))}
        </ul>
        <h4>Kabler i gruppen</h4>
        {calc.cables.length === 0 ? (
          <p className="muted small">Ingen stærkstrømskabler med denne gruppe.</p>
        ) : (
          <table className="grid-table compact">
            <thead>
              <tr>
                <th>Kabel</th>
                <th>Metode</th>
                <th className="num">Iz₀</th>
                <th className="num">k temp.</th>
                <th className="num">k samlet</th>
                <th className="num">k isol.</th>
                <th className="num">Iz</th>
              </tr>
            </thead>
            <tbody>
              {calc.cables.map((c) => (
                <tr key={c.cableId} className={calc.weakest?.cableId === c.cableId ? 'weakest' : ''}>
                  <td>
                    {c.label} <span className="muted">({c.insulation}, {c.loaded} bel.)</span>
                  </td>
                  <td>{c.method}</td>
                  <td className="num">{fmt(c.iz0)}</td>
                  <td className="num">{fmt(c.kTemp, 2)}</td>
                  <td className="num">{fmt(c.kGroup, 2)}</td>
                  <td className="num">{fmt(c.kInsulation, 2)}</td>
                  <td className="num">
                    <b>{fmt(c.iz)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted small">
          {calc.devices} symboler
          {calc.powerW > 0
            ? ` · ${fmt(calc.typicalW / 1000, 2)} kW typisk${calc.powerW > calc.typicalW + 1 ? ` / ${fmt(calc.powerW / 1000, 2)} kW maks.` : ''} angivet på ${calc.devicesWithPower}`
            : ''}
          {calc.path ? ` · længste vej ${formatMeters(calc.path.lengthM * 1000, 1)}` : ''}
          {calc.zsOhm !== null ? ` · Zs ${fmt(calc.zsOhm, 2)} Ω` : ''}
        </p>
        <div className="btn-row">
          <button onClick={showOnDrawing}>Vis på tegningen</button>
          <button onClick={() => openCableChoice(group.id)} title="Prøv andre tværsnit: spændingsfald, tab i kablerne og om det betaler sig" data-testid="open-cablechoice">
            Kabelvalg…
          </button>
          <button onClick={onClose}>Luk</button>
        </div>
      </div>
      <div className="group-detail-edit">
        <h4>Rediger gruppe</h4>
        <GroupEditor group={group} onDelete={() => deleteGroupCmd(group.id)} />
      </div>
    </div>
  );
}

function RcdUnits({ project }: { project: Project }) {
  const units = project.rcdUnits ?? [];
  const up = (id: string, fn: (r: Draft<RcdUnit>) => void) =>
    useProject.getState().mutate((d) => {
      const r = d.rcdUnits?.find((x) => x.id === id);
      if (r) fn(r);
    });
  const add = () =>
    useProject.getState().mutate((d) => {
      d.rcdUnits = d.rcdUnits ?? [];
      d.rcdUnits.push({ id: newId('rcd'), name: `RCD${d.rcdUnits.length + 1}`, ratingA: 40, ratingMa: 30, type: 'A', poles: 4 });
    });
  const remove = async (r: RcdUnit) => {
    if (!(await confirmDialog('Slet fejlstrømsafbryder', `Slet ${r.name}? Grupperne under den mister tilknytningen.`, 'Slet'))) return;
    useProject.getState().mutate((d) => {
      d.rcdUnits = (d.rcdUnits ?? []).filter((x) => x.id !== r.id);
      for (const g of d.groups) if (g.rcdUnitId === r.id) g.rcdUnitId = undefined;
    });
  };
  return (
    <section className="card">
      <div className="section-head">
        <h3>Fejlstrømsafbrydere (RCD)</h3>
        <button className="small" onClick={add}>
          + Tilføj
        </button>
      </div>
      {units.length === 0 ? (
        <p className="muted small">
          Ingen fælles fejlstrømsafbrydere. Tilføj dem her, og vælg for hver gruppe, hvilken den sidder under. Grupper kan også have egen RCD eller RCBO.
        </p>
      ) : (
        <table className="grid-table compact rcd-table">
          <thead>
            <tr>
              <th>Betegnelse</th>
              <th>In</th>
              <th>IΔn</th>
              <th>Type</th>
              <th>Poler</th>
              <th>Grupper</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {units.map((r) => (
              <tr key={r.id}>
                <td>
                  <TextInput value={r.name} onChange={(v) => up(r.id, (x) => void (x.name = v || x.name))} />
                </td>
                <td>
                  <Select value={r.ratingA} options={[25, 40, 63, 80, 100].map((a) => ({ value: a, label: `${a} A` }))} onChange={(v) => up(r.id, (x) => void (x.ratingA = v))} />
                </td>
                <td>
                  <Select value={r.ratingMa} options={[10, 30, 100, 300].map((a) => ({ value: a, label: `${a} mA` }))} onChange={(v) => up(r.id, (x) => void (x.ratingMa = v))} />
                </td>
                <td>
                  <Select value={r.type} options={(['AC', 'A', 'F', 'B'] as const).map((a) => ({ value: a, label: `Type ${a}` }))} onChange={(v) => up(r.id, (x) => void (x.type = v))} />
                </td>
                <td>
                  <Select value={r.poles} options={[2, 4].map((a) => ({ value: a, label: `${a}-polet` }))} onChange={(v) => up(r.id, (x) => void (x.poles = v))} />
                </td>
                <td>
                  {project.groups
                    .filter((g) => g.rcdUnitId === r.id)
                    .map((g) => g.number)
                    .join(', ') || <span className="muted">ingen</span>}
                </td>
                <td>
                  <button className="danger small" onClick={() => remove(r)}>
                    Slet
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Gruppeskemaet med dimensionering til udskrift (også i PDF-mappen). */
export function groupsDoc(project: Project, calcs = groupCalcs(project, currentTables())): DocSpec {
  return { name: `${project.name} – gruppeskema`, paper: 'A4', landscape: true, render: () => <BoardPrint project={project} calcs={calcs} /> };
}

/** Udskriftsversion af gruppeskemaet. */
function BoardPrint({ project, calcs }: { project: Project; calcs: Map<string, GroupCalc> }) {
  const s = project.settings.supply;
  return (
    <div>
      <h1 className="doc-title">Gruppeskema og dimensionering – {project.name}</h1>
      <p className="doc-sub">
        Forsyning {s.system}, U₀ {s.voltageV} V{s.zeOhm !== undefined ? `, Ze ${fmt(s.zeOhm, 2)} Ω` : ''}
        {s.mainFuseA ? `, stikledning ${s.mainFuseA} A` : ''} · {new Date().toLocaleDateString('da-DK')}
      </p>
      <table className="doc-table">
        <thead>
          <tr>
            <th>Nr.</th>
            <th>Navn</th>
            <th>Beskyttelse</th>
            <th>Fase</th>
            <th>Kabel</th>
            <th>Ib</th>
            <th>Iz</th>
            <th>Længde</th>
            <th>ΔU</th>
            <th>Ik,min/Ia</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {project.groups.map((g) => {
            const c = calcs.get(g.id)!;
            return (
              <tr key={g.id}>
                <td>
                  <b>{g.number}</b>
                </td>
                <td>{g.name}</td>
                <td>{protectionLabel(g)}</td>
                <td>{g.phase}</td>
                <td>{c.weakest?.label ?? '–'}</td>
                <td>{c.ib === null ? '–' : `${fmt(c.ib)} A`}</td>
                <td>{c.weakest ? `${fmt(c.weakest.iz)} A` : '–'}</td>
                <td>{c.path ? `${fmt(c.path.lengthM)} m` : '–'}</td>
                <td>{c.vdropPct === null ? '–' : `${fmt(c.vdropPct)} %`}</td>
                <td>{c.ikMinA === null ? '–' : `${c.ikMinA}/${c.iaA === null ? '?' : Math.round(c.iaA)} A`}</td>
                <td>{c.status === 'ok' ? 'OK' : c.status === 'fejl' ? 'FEJL' : c.status === 'advarsel' ? 'Advarsel' : '–'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="doc-diagram">
        <SingleLine project={project} color={false} />
      </div>
      <p className="doc-note">Beregnet med Strømlinje efter DS/HD 60364. Tabelværdier og resultater skal vurderes af en fagperson.</p>
    </div>
  );
}

/** Lavvolt-forsyninger i tavlen (fx 24 V DC på DIN-skinne). */
function DcSuppliesCard({ project }: { project: Project }) {
  const calcs = useDcCalcs();
  const tv = useTables((s) => s.values);
  const [open, setOpen] = useState<string | null>(null);
  const supplies = project.dcSupplies ?? [];
  const T = tablesFrom({ values: tv, verified: {} });
  const warnPct = T.get('lavvolt').values[LV.loadWarnPct][0];
  const maxDrop = T.get('lavvolt').values[LV.maxDropPct][0];
  const devName = (id: string) => {
    for (const s of project.sheets) {
      const d = s.devices.find((x) => x.id === id);
      if (d) return d.label || getSymbol(d.symbolId).name;
    }
    return '?';
  };
  const add = () => {
    const x = newDcSupply(supplies);
    useProject.getState().mutate((d) => void (d.dcSupplies ??= []).push(x));
    setOpen(x.id);
  };
  return (
    <section className="card" data-testid="dc-card">
      <div className="section-head">
        <h3>Lavvolt-forsyninger</h3>
        <button className="small" onClick={add}>
          + Ny forsyning
        </button>
      </div>
      {supplies.length === 0 ? (
        <p className="muted">Ingen lavvolt-forsyninger. Tilføj fx en 24 V DC-strømforsyning, der sidder på DIN-skinne i tavlen.</p>
      ) : (
        <table className="grid-table groups-table">
          <thead>
            <tr>
              <th>Navn</th>
              <th>Forsyning</th>
              <th>Fødes fra</th>
              <th className="num">Last</th>
              <th className="num">Enheder</th>
              <th>Laveste spænding</th>
              <th className="num">230 V-side</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {supplies.map((x) => {
              const c = calcs.get(x.id)!;
              const g = project.groups.find((y) => y.id === x.groupId);
              const lowDrop = c.lowest ? ((x.outputV - c.lowest.voltageV!) / x.outputV) * 100 : 0;
              const under = c.devices.some((d) => d.voltageV !== null && d.minV !== null && d.voltageV < d.minV);
              const overCable = c.cables.some((r) => r.capacityA !== null && r.currentA > r.capacityA);
              const unconnected = c.devices.filter((d) => d.voltageV === null).length;
              let level: CheckLevel = 'ok';
              if (c.loadPct > 100 || under || overCable) level = 'fejl';
              else if (c.loadPct > warnPct || unconnected || !g || lowDrop > maxDrop) level = 'advarsel';
              const isOpen = open === x.id;
              return (
                <Fragment key={x.id}>
                  <tr className={'clickable' + (isOpen ? ' open' : '')} onClick={() => setOpen(isOpen ? null : x.id)}>
                    <td>
                      <span className="swatch inline" style={{ background: x.color }} /> <b>{x.name}</b>
                    </td>
                    <td>
                      {fmt(x.outputV, 0)} V DC · {fmt(x.ratedA, 2)} A · {x.system}
                      {x.fuseA ? ` · DC-sikring ${fmt(x.fuseA)} A` : ''}
                    </td>
                    <td>{g ? `${g.number} – ${g.name}` : <span className="muted">(ikke angivet)</span>}</td>
                    <td className="num">
                      {fmt(c.loadA, 2)} A ({fmt(c.loadPct, 0)} %)
                    </td>
                    <td className="num">
                      {c.devices.length}
                      {unconnected ? ` (${unconnected} ikke forbundet)` : ''}
                    </td>
                    <td>{c.lowest ? `${fmt(c.lowest.voltageV!, 2)} V ved ${devName(c.lowest.deviceId)} (${fmt(lowDrop, 1)} %)` : '–'}</td>
                    <td className="num">{fmt(c.inputW, 0)} W</td>
                    <td>
                      <StatusBadge level={level} />
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="detail-row">
                      <td colSpan={8}>
                        <DcSupplyEditor supply={x} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="muted small">
        Spændingen regnes fra tavlen ud gennem forsyningens kabler (frem- og returleder). 230 V-side = største optagne effekt, som lægges til den
        gruppe, der føder forsyningen. Detaljer står under Kontrol → Lavvolt.
      </p>
    </section>
  );
}

/** Samlet belastning pr. fase mod stikledningen og forslag til bedre fasefordeling. */
function SupplyLoadCard({ project, calcs }: { project: Project; calcs: Map<string, GroupCalc> }) {
  const L = supplyLoad(project, calcs);
  const main = L.mainFuseA;
  const used: Phase[] = L.phases === 1 ? ['L1'] : PHASES;
  const scale = Math.max(main ?? 0, ...used.map((p) => L.max[p]), 1) * 1.08;
  const pct = (a: number) => `${Math.min(100, (a / scale) * 100)}%`;
  const groupName = (id: string) => {
    const g = project.groups.find((x) => x.id === id);
    return g ? `gruppe ${g.number}${g.name ? ` (${g.name})` : ''}` : '?';
  };
  const apply = () =>
    useProject.getState().mutate((d) => {
      for (const mv of L.suggestion?.moves ?? []) {
        const g = d.groups.find((x) => x.id === mv.groupId);
        if (g) g.phase = mv.to;
      }
    });
  return (
    <section className="card" data-testid="supply-load">
      <h3>Belastning og fasefordeling</h3>
      <div className="phase-bars">
        {used.map((p) => {
          const t = L.typical[p];
          const m = L.max[p];
          const over = main !== undefined && t > main;
          return (
            <div className="phase-row" key={p}>
              <span className="phase-name">{L.phases === 1 ? 'Samlet' : p}</span>
              <div className="phase-track">
                <div className="phase-max" style={{ width: pct(m) }} title={`Hvis alt kører maks.: ${fmt(m)} A`} />
                <div className={'phase-typ' + (over ? ' over' : '')} style={{ width: pct(t) }} />
                {main !== undefined && <div className="phase-fuse" style={{ left: pct(main) }} title={`Stikledning ${main} A`} />}
              </div>
              <span className="phase-val">
                <b>{fmt(t)} A</b>
                {m > t + 0.05 && <span className="muted"> · maks. {fmt(m)} A</span>}
              </span>
            </div>
          );
        })}
      </div>
      <p className="muted small">
        Mørk = typisk belastning (samtidighed), lys = hvis alt kører maks.{main !== undefined ? ` Stregen er stikledningens sikring (${main} A).` : ' Angiv stikledningssikringen under Forsyning for at sammenligne.'}
        {L.twoPhase ? ` Tofasede grupper er regnet på L1 og L2.` : ''}
      </p>
      {L.unknown.length > 0 && (
        <p className="muted small">
          Ikke med (ukendt belastning): {L.unknown.map((g) => g.number).join(', ')} – angiv effekt på symbolerne eller Ib på gruppen.
        </p>
      )}
      {L.suggestion && (
        <div className="note phase-suggest" data-testid="phase-suggest">
          <b>Bedre fasefordeling:</b> flyt {L.suggestion.moves.map((mv) => `${groupName(mv.groupId)} ${mv.from} → ${mv.to}`).join(', ')}. Største fase bliver{' '}
          {fmt(maxOf(L.suggestion.after))} A i stedet for {fmt(maxOf(L.typical))} A.{' '}
          <button className="small" onClick={apply}>
            Flyt grupperne
          </button>
        </div>
      )}
    </section>
  );
}
