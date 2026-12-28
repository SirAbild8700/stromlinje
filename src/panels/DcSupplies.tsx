import type { Draft } from 'immer';
import { useMemo, useState } from 'react';
import { visibleRefs } from '../app/fade';
import { newDcSupply } from '../model/defaults';
import type { DcSupply, ItemRef } from '../model/types';
import { useDcCalcs } from '../pages/useCalc';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { confirmDialog } from '../ui/dialogs';
import { Field, NumberInput, Select, TextInput } from './fields';

const DC_COLORS = ['#7b3fb3', '#0f8b7d', '#b4531f', '#3355aa', '#a03070'];
const fmt = (n: number, d = 2) => n.toLocaleString('da-DK', { maximumFractionDigits: d });

function updateSupply(id: string, fn: (s: Draft<DcSupply>) => void) {
  useProject.getState().mutate((d) => {
    const s = d.dcSupplies?.find((x) => x.id === id);
    if (s) fn(s);
  });
}

export function selectDcItems(id: string) {
  const ed = useEditor.getState();
  const sheet = useProject.getState().project.sheets.find((s) => s.id === ed.activeSheetId);
  if (!sheet) return;
  const refs = [
    ...sheet.devices.filter((d) => d.dcSupplyId === id).map((d) => ({ kind: 'device' as const, id: d.id })),
    ...sheet.cables.filter((c) => c.dcSupplyId === id).map((c) => ({ kind: 'cable' as const, id: c.id })),
  ];
  ed.setSelection(visibleRefs(useProject.getState().project, sheet, refs));
}

export function assignDcToSelection(id: string) {
  const ed = useEditor.getState();
  const sel = new Set(ed.selection.map((r: ItemRef) => r.kind + ':' + r.id));
  useProject.getState().mutate((d) => {
    const s = d.sheets.find((x) => x.id === ed.activeSheetId);
    if (!s) return;
    for (const dv of s.devices)
      if (sel.has('device:' + dv.id) && !['tavle', 'tavle-under'].includes(dv.symbolId)) {
        dv.dcSupplyId = id;
        dv.groupId = undefined;
      }
    for (const c of s.cables)
      if (sel.has('cable:' + c.id)) {
        c.dcSupplyId = id;
        c.groupId = undefined;
      }
  });
}

async function deleteSupply(x: DcSupply) {
  if (!(await confirmDialog('Slet forsyning', `Slet ${x.name}? Symboler og kabler beholdes, men mister forsyningen.`, 'Slet'))) return;
  useProject.getState().mutate((d) => {
    d.dcSupplies = (d.dcSupplies ?? []).filter((s) => s.id !== x.id);
    for (const s of d.sheets) {
      for (const dv of s.devices) if (dv.dcSupplyId === x.id) dv.dcSupplyId = undefined;
      for (const c of s.cables) if (c.dcSupplyId === x.id) c.dcSupplyId = undefined;
    }
  });
  if (useEditor.getState().activeDcSupplyId === x.id) useEditor.getState().set({ activeDcSupplyId: null });
}

/** Lavvolt-forsyninger (fx 24 V DC i tavlen) – vises under fanen Grupper. */
export function DcSuppliesSection() {
  const supplies = useProject((s) => s.project.dcSupplies ?? []);
  const active = useEditor((s) => s.activeDcSupplyId);
  const selection = useEditor((s) => s.selection);
  const calcs = useDcCalcs();
  const [editing, setEditing] = useState<string | null>(null);
  const canAssign = selection.some((r) => r.kind === 'device' || r.kind === 'cable');
  const add = () => {
    const x = newDcSupply(supplies);
    useProject.getState().mutate((d) => {
      (d.dcSupplies ??= []).push(x);
    });
    useEditor.getState().set({ activeDcSupplyId: x.id });
    setEditing(x.id);
  };
  return (
    <div className="dc-section" data-testid="dc-supplies">
      <div className="props-title">
        <h3>Lavvolt-forsyninger</h3>
        <button className="primary small" onClick={add} data-testid="dc-add">
          + Ny forsyning
        </button>
      </div>
      {supplies.length === 0 ? (
        <p className="muted small">
          Fx en 24 V DC-strømforsyning på DIN-skinne i tavlen. Sensorer, styringer og 24 V-kabler tilknyttes forsyningen, så belastning og spænding
          kan regnes.
        </p>
      ) : (
        <p className="muted small">Nye lavvolt-symboler og 24 V-kabler får den aktive forsyning.</p>
      )}
      <ul className="group-list">
        {supplies.map((x) => {
          const c = calcs.get(x.id);
          const over = c && c.loadPct > 100;
          return (
            <li key={x.id} className={'group-item' + (active === x.id ? ' active' : '')}>
              <div className="group-row">
                <span className="swatch" style={{ background: x.color }} />
                <button className="group-name" onClick={() => setEditing(editing === x.id ? null : x.id)} title="Rediger forsyningen">
                  <b>{x.name}</b> {fmt(x.outputV)} V DC · {fmt(x.ratedA)} A · {x.system}
                  {c && (
                    <small className={over ? 'bad' : ''}>
                      Last {fmt(c.loadA)} A ({fmt(c.loadPct, 0)} %) · {c.devices.length} enheder
                      {c.lowest ? ` · laveste ${fmt(c.lowest.voltageV!)} V` : ''}
                    </small>
                  )}
                </button>
              </div>
              <div className="group-actions">
                <button className="small" onClick={() => selectDcItems(x.id)}>
                  Markér
                </button>
                {canAssign && (
                  <button className="small" onClick={() => assignDcToSelection(x.id)} title="Giv de valgte symboler og kabler denne forsyning">
                    Tildel valgte
                  </button>
                )}
                <button className="small" onClick={() => useEditor.getState().set({ activeDcSupplyId: active === x.id ? null : x.id })}>
                  {active === x.id ? 'Aktiv ✓' : 'Gør aktiv'}
                </button>
              </div>
              {editing === x.id && <DcSupplyEditor supply={x} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function DcSupplyEditor({ supply: x }: { supply: DcSupply }) {
  const groups = useProject((s) => s.project.groups);
  const sheets = useProject((s) => s.project.sheets);
  const boards = useMemo(
    () => sheets.flatMap((sh) => sh.devices.filter((d) => d.symbolId === 'tavle' || d.symbolId === 'tavle-under').map((d) => ({ d, sheet: sh.name }))),
    [sheets],
  );
  const up = (fn: (s: Draft<DcSupply>) => void) => updateSupply(x.id, fn);
  return (
    <div className="group-editor" data-testid="dc-editor">
      <div className="row2">
        <Field label="Navn">
          <TextInput value={x.name} onChange={(v) => up((s) => void (s.name = v || s.name))} />
        </Field>
        <Field label="Farve">
          <div className="colors">
            {DC_COLORS.map((c) => (
              <button key={c} className={'color-dot' + (c === x.color ? ' active' : '')} style={{ background: c }} onClick={() => up((s) => void (s.color = c))} aria-label={`Farve ${c}`} />
            ))}
          </div>
        </Field>
      </div>
      <div className="row2">
        <Field label="Udgangsspænding">
          <NumberInput value={x.outputV} unit="V DC" min={1} max={400} onChange={(v) => up((s) => void (s.outputV = v ?? 24))} />
        </Field>
        <Field label="Mærkestrøm">
          <NumberInput value={x.ratedA} unit="A" min={0.01} onChange={(v) => up((s) => void (s.ratedA = v ?? 1))} />
        </Field>
      </div>
      <div className="row2">
        <Field label="System" hint="SELV: ingen jordforbindelse. PELV: jordet.">
          <Select value={x.system} options={[{ value: 'SELV', label: 'SELV' }, { value: 'PELV', label: 'PELV' }]} onChange={(v) => up((s) => void (s.system = v))} />
        </Field>
        <Field label="Sikring på DC-siden" hint="Tom = ingen">
          <NumberInput value={x.fuseA} unit="A" allowEmpty min={0.05} onChange={(v) => up((s) => void (s.fuseA = v))} />
        </Field>
      </div>
      <Field label="Fødes fra 230 V-gruppe">
        <Select
          value={x.groupId ?? ''}
          options={[{ value: '', label: '(ikke angivet)' }, ...groups.map((g) => ({ value: g.id, label: `${g.number} – ${g.name}` }))]}
          onChange={(v) => up((s) => void (s.groupId = v || undefined))}
        />
      </Field>
      {boards.length > 1 && (
        <Field label="Sidder i tavlen">
          <Select
            value={x.boardDeviceId ?? ''}
            options={[{ value: '', label: '(alle tavler)' }, ...boards.map(({ d, sheet }) => ({ value: d.id, label: `${d.label || 'Tavle'} (${sheet})` }))]}
            onChange={(v) => up((s) => void (s.boardDeviceId = v || undefined))}
          />
        </Field>
      )}
      <div className="row2">
        <Field label="Virkningsgrad" hint="Til belastningen på 230 V-siden">
          <NumberInput value={Math.round((x.efficiency ?? 0.88) * 100)} unit="%" min={30} max={100} onChange={(v) => up((s) => void (s.efficiency = (v ?? 88) / 100))} />
        </Field>
        <Field label="EL-nr.">
          <TextInput value={x.elNumber ?? ''} onChange={(v) => up((s) => void (s.elNumber = v || undefined))} />
        </Field>
      </div>
      <Field label="Produkt">
        <TextInput value={x.productName ?? ''} placeholder={`Strømforsyning ${x.outputV} V DC ${x.ratedA} A, DIN-skinne`} onChange={(v) => up((s) => void (s.productName = v || undefined))} />
      </Field>
      <div className="row-end">
        <button className="danger small" onClick={() => deleteSupply(x)}>
          Slet forsyning
        </button>
      </div>
    </div>
  );
}
