import type { Draft } from 'immer';
import { useState } from 'react';
import { RI, tablesFrom, useTables } from '../calc/tables';
import { CONTENT_LABEL, FURNITURE_KINDS, PLACE_LABEL } from '../furniture/catalog';
import { furnitureHeight, placeOptions, runLength, runsAtDevice } from '../furniture/geometry';
import { suggestForRun, type Suggestion } from '../furniture/suggest';
import { formatNumber } from '../model/geometry';
import { newId } from '../model/ids';
import type { Device, FurnitureContent, FurniturePlace, FurnitureRun, Sheet } from '../model/types';
import { draftSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { getSymbol } from '../symbols/library';
import { Check, Field, NumberInput, Section, Select, TextInput } from './fields';
import { AutoHelp } from '../help/HelpTip';

function upRuns(sheetId: string, ids: string[], fn: (r: Draft<FurnitureRun>) => void) {
  const set = new Set(ids);
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, sheetId);
    for (const r of s?.furniture ?? []) if (set.has(r.id)) fn(r);
  });
}

const common = <T, V>(items: T[], f: (x: T) => V): V | undefined => {
  const v = items.map(f);
  return v.every((x) => JSON.stringify(x) === JSON.stringify(v[0])) ? v[0] : undefined;
};

function useInventarParams() {
  const values = useTables((s) => s.values);
  const T = tablesFrom({ values, verified: {} });
  const v = (i: number) => T.get('inventar').values[i][0];
  return { overWorktopMm: v(RI.overWorktop), socketEveryMm: v(RI.socketEvery), keepAwayMm: v(RI.keepAway) };
}

/** Egenskaber for inventar: mål, moduler og forslag til el. */
export function FurnitureProps({ items, sheet }: { items: FurnitureRun[]; sheet: Sheet }) {
  const ids = items.map((r) => r.id);
  const up = (fn: (r: Draft<FurnitureRun>) => void) => upRuns(sheet.id, ids, fn);
  const one = items.length === 1 ? items[0] : null;
  const kind = common(items, (r) => r.kind);
  const def = kind ? FURNITURE_KINDS[kind] : null;
  const num = (label: string, get: (r: FurnitureRun) => number | undefined, set: (r: Draft<FurnitureRun>, v: number) => void, hint?: string, min = 0) => (
    <Field label={label} hint={hint}>
      <NumberInput value={common(items, get)} unit="mm" min={min} onChange={(v) => v !== undefined && up((r) => set(r, v))} />
    </Field>
  );
  return (
    <>
      <Field label="Type">
        <Select
          value={kind}
          options={(Object.keys(FURNITURE_KINDS) as FurnitureRun['kind'][]).map((k) => ({ value: k, label: FURNITURE_KINDS[k].label }))}
          onChange={(v) =>
            up((r) => {
              const k = FURNITURE_KINDS[v];
              r.kind = v;
              r.depthMm = k.depthMm;
              r.bottomMm = k.bottomMm;
              r.topMm = k.topMm;
              r.worktopMm = k.worktopMm;
              for (const m of r.modules) if (!k.contents.includes(m.content) && m.content !== 'pasliste') m.content = k.contents[0];
            })
          }
        />
      </Field>
      <Field label="Navn" hint="Vises på tegningen, fx 'Garderobe' eller 'Bryggers'">
        <TextInput value={common(items, (r) => r.name ?? '') ?? ''} onChange={(v) => up((r) => void (r.name = v || undefined))} />
      </Field>
      <div className="row2">
        {num('Dybde', (r) => r.depthMm, (r, v) => void (r.depthMm = v), undefined, 50)}
        {def?.worktopMm !== undefined && num('Bordplade', (r) => r.worktopMm, (r, v) => void (r.worktopMm = v), 'Tykkelse')}
      </div>
      <div className="row2">
        {num('Underkant', (r) => r.bottomMm, (r, v) => void (r.bottomMm = v), 'Over gulv (sokkel)')}
        {num('Overkant', (r) => r.topMm, (r, v) => void (r.topMm = v), def?.worktopMm !== undefined ? 'Korpus, uden bordplade' : 'Over gulv', 50)}
      </div>
      {one && hasWorktopKind(one) && (
        <p className="muted small">Bordpladen: {one.topMm + (one.worktopMm ?? 0)} mm over gulv.</p>
      )}
      <div className="btn-row">
        <button onClick={() => up((r) => void (r.side = r.side === 1 ? -1 : 1))} title="Lad dybden gå til den anden side af bagkanten">
          Vend
        </button>
      </div>
      {one && <ModulesEditor run={one} sheet={sheet} />}
      {one && <SuggestPanel run={one} sheet={sheet} />}
    </>
  );
}

const hasWorktopKind = (r: FurnitureRun) => (r.worktopMm ?? 0) > 0 && (r.kind === 'underskab' || r.kind === 'oe' || r.kind === 'vaskeskab');

function ModulesEditor({ run, sheet }: { run: FurnitureRun; sheet: Sheet }) {
  const def = FURNITURE_KINDS[run.kind];
  const up = (fn: (r: Draft<FurnitureRun>) => void) => upRuns(sheet.id, [run.id], fn);
  const contents: FurnitureContent[] = [...def.contents, ...(def.contents.includes('pasliste') ? [] : (['pasliste'] as FurnitureContent[]))];
  return (
    <Section title={`Moduler (${formatNumber(runLength(run) / 1000, 2)} m)`}>
      <table className="furn-modules" data-testid="furn-modules">
        <tbody>
          {run.modules.map((m, i) => (
            <tr key={i}>
              <td className="muted small">{i + 1}</td>
              <td>
                <NumberInput value={m.widthMm} unit="mm" min={10} width={92} onChange={(v) => v && up((r) => void (r.modules[i].widthMm = Math.round(v)))} />
              </td>
              <td>
                <Select value={m.content} options={contents.map((c) => ({ value: c, label: CONTENT_LABEL[c] }))} onChange={(v) => up((r) => void (r.modules[i].content = v))} />
              </td>
              <td className="nowrap">
                <button className="small" title="Flyt til venstre" disabled={i === 0} onClick={() => up((r) => void r.modules.splice(i - 1, 0, ...r.modules.splice(i, 1)))}>
                  ↑
                </button>
                <button className="small" title="Fjern modulet" disabled={run.modules.length === 1} onClick={() => up((r) => void r.modules.splice(i, 1))}>
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="btn-row">
        <button onClick={() => up((r) => void r.modules.push({ widthMm: def.moduleMm, content: def.contents[0] }))}>+ Modul</button>
        <button
          onClick={() =>
            up((r) => {
              // Del i standardmoduler med samme samlede længde
              const L = r.modules.reduce((s, m) => s + m.widthMm, 0);
              const n = Math.max(1, Math.round(L / def.moduleMm));
              const w = Math.round(L / n);
              r.modules = Array.from({ length: n }, (_, k) => ({ widthMm: k === n - 1 ? L - w * (n - 1) : w, content: r.modules[Math.min(k, r.modules.length - 1)].content }));
            })
          }
          title="Fordel længden på lige brede moduler"
        >
          Fordel ligeligt
        </button>
      </div>
    </Section>
  );
}

function SuggestPanel({ run, sheet }: { run: FurnitureRun; sheet: Sheet }) {
  const settings = useProject((s) => s.project.settings);
  const groups = useProject((s) => s.project.groups);
  const activeGroupId = useEditor((s) => s.activeGroupId);
  const params = useInventarParams();
  const [list, setList] = useState<Suggestion[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const make = () => {
    const l = suggestForRun(sheet, run, settings, { ...params, groups, activeGroupId });
    setList(l);
    setChosen(new Set(l.map((x) => x.key)));
  };
  const apply = () => {
    if (!list) return;
    const picked = list.filter((x) => chosen.has(x.key));
    const newIds: string[] = [];
    useProject.getState().mutate((d) => {
      const s = draftSheet(d, sheet.id);
      if (!s) return;
      for (const x of picked) {
        const sym = getSymbol(x.symbolId);
        const id = newId('dev');
        newIds.push(id);
        const dev: Device = {
          id,
          symbolId: x.symbolId,
          x: Math.round(x.x),
          y: Math.round(x.y),
          rotationDeg: Math.round(x.rotationDeg),
          mirrored: false,
          label: '',
          groupId: x.groupId,
          props: { ...(sym.defaults?.powerW ? { powerW: sym.defaults.powerW } : {}), ...(x.heightMm !== undefined ? { mountingHeightMm: x.heightMm } : sym.defaults?.mountingHeightMm !== undefined ? { mountingHeightMm: sym.defaults.mountingHeightMm } : {}) },
        };
        if (x.place) dev.furniturePlace = x.place;
        s.devices.push(dev);
      }
    });
    useEditor.getState().setSelection(newIds.map((id) => ({ kind: 'device' as const, id })));
    setList(null);
  };
  return (
    <Section title="El ved inventaret">
      {!list ? (
        <>
          <p className="muted small">
            Forslag til stikkontakter over bordpladen, stik/udtag til hvidevarerne (i nabo-skabet, så de kan nås), lys under overskabe og stik i
            overskabet. Du vælger selv, hvad der skal med.
          </p>
          <button className="primary" onClick={make} data-testid="furn-suggest">
            Foreslå el
          </button>
          <AutoHelp k="knap:Foreslå el" />
        </>
      ) : list.length === 0 ? (
        <>
          <p className="note">Intet at foreslå – der står allerede symboler, eller rækken har ingen hvidevarer/bordplade.</p>
          <button onClick={() => setList(null)}>OK</button>
        </>
      ) : (
        <>
          <ul className="suggest-list" data-testid="furn-suggest-list">
            {list.map((x) => (
              <li key={x.key}>
                <Check
                  checked={chosen.has(x.key)}
                  onChange={(v) => {
                    const n = new Set(chosen);
                    if (v) n.add(x.key);
                    else n.delete(x.key);
                    setChosen(n);
                  }}
                  label={`${x.label}${x.heightMm !== undefined ? ` · ${x.heightMm} mm` : ''}`}
                />
                <span className="muted small">{x.reason}</span>
              </li>
            ))}
          </ul>
          <div className="btn-row">
            <button className="primary" onClick={apply} disabled={!chosen.size} data-testid="furn-suggest-apply">
              Tilføj {chosen.size} symbol{chosen.size === 1 ? '' : 'er'}
            </button>
            <button onClick={() => setList(null)}>Annullér</button>
          </div>
        </>
      )}
    </Section>
  );
}

/** For et symbol ved inventaret: hvor det sidder (højden følger inventaret). */
export function DeviceFurnitureSection({ items, sheet }: { items: Device[]; sheet: Sheet }) {
  const settings = useProject((s) => s.project.settings);
  const params = useInventarParams();
  if (!sheet.furniture?.length) return null;
  const d = items.length === 1 ? items[0] : null;
  if (!d || !runsAtDevice(sheet, d, settings).length) return null;
  const { options } = placeOptions(sheet, d, settings);
  if (!options.length) return null;
  const cur = d.furniturePlace;
  return (
    <Section title="Inventar">
      <Field label="Sidder" hint="Højden følger inventaret (fx bordpladen), indtil du vælger 'Fri højde'.">
        <Select
          value={cur ?? 'fri'}
          options={options.map((o) => ({ value: o, label: PLACE_LABEL[o] }))}
          onChange={(v: FurniturePlace) =>
            useProject.getState().mutate((dr) => {
              const s = draftSheet(dr, sheet.id);
              const x = s?.devices.find((y) => y.id === d.id);
              if (!x || !s) return;
              if (v === 'fri') {
                x.furniturePlace = 'fri';
                return;
              }
              x.furniturePlace = v;
              const h = furnitureHeight(s as Sheet, x as Device, v, settings, params.overWorktopMm);
              if (h !== null) x.props.mountingHeightMm = h;
            })
          }
        />
      </Field>
    </Section>
  );
}
