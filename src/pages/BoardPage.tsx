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
import { printDocument } from '../print/PrintDialog';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { confirmDialog } from '../ui/dialogs';
import { StatusBadge, UnverifiedBanner, fmt } from './common';
import { SingleLine } from './SingleLine';
import { useGroupCalcs } from './useCalc';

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

  const print = () =>
    printDocument({
      name: `${project.name} – gruppefortegnelse`,
      paper: 'A4',
      landscape: true,
      render: () => <BoardPrint project={project} calcs={calcs} />,
    });

  return (
    <div className="page">
      <div className="page-head">
        <h2>Tavle og grupper</h2>
        <div className="btn-row">
          <button className="primary" onClick={addGroup}>
            + Ny gruppe
          </button>
          <button onClick={print}>Udskriv / PDF…</button>
        </div>
      </div>
      <UnverifiedBanner count={unverified} />

      <div className="cards">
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
        <section className="card">
          <h3>Status</h3>
          <p className="status-line">
            {project.groups.length} grupper ·{' '}
            {counts.fejl > 0 ? <StatusBadge level="fejl" text={`${counts.fejl} fejl`} /> : <StatusBadge level="ok" text="ingen fejl" />}{' '}
            {counts.advarsel > 0 && <StatusBadge level="advarsel" text={`${counts.advarsel} advarsler`} />}
          </p>
          <p className="muted small">Klik på en gruppe for at se beregningen og rette den.</p>
        </section>
      </div>

      <RcdUnits project={project} />

      <section className="card">
        <h3>Gruppefortegnelse og dimensionering</h3>
        {project.groups.length === 0 ? (
          <p className="muted">Ingen grupper endnu. Klik på "+ Ny gruppe".</p>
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
                      <td className="num">{c.ib === null ? '–' : `${fmt(c.ib)} A`}</td>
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
        <p className="muted small">
          Længde = længste vej gennem gruppens kabler fra tavlen til et symbol (uden spild). * = gruppen er ikke forbundet til en tavle med kabler, så
          den samlede kabellængde bruges.
        </p>
      </section>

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
    const sheet = project.sheets.find((s) => s.devices.some((d) => d.groupId === group.id) || s.cables.some((c) => c.groupId === group.id));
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
          {calc.devices} symboler{calc.powerW > 0 ? ` · ${fmt(calc.powerW / 1000, 2)} kW angivet på ${calc.devicesWithPower}` : ''}
          {calc.path ? ` · længste vej ${formatMeters(calc.path.lengthM * 1000, 1)}` : ''}
          {calc.zsOhm !== null ? ` · Zs ${fmt(calc.zsOhm, 2)} Ω` : ''}
        </p>
        <div className="btn-row">
          <button onClick={showOnDrawing}>Vis på tegningen</button>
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

/** Udskriftsversion af gruppefortegnelsen. */
function BoardPrint({ project, calcs }: { project: Project; calcs: Map<string, GroupCalc> }) {
  const s = project.settings.supply;
  return (
    <div>
      <h1 className="doc-title">Gruppefortegnelse – {project.name}</h1>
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
