import type { Draft } from 'immer';
import { useState } from 'react';
import { assignGroupToSelection, deleteGroupCmd, selectGroupItems } from '../app/commands';
import { cableLength } from '../model/cable';
import { GROUP_COLORS } from '../model/catalog';
import { newGroup } from '../model/defaults';
import { formatMeters } from '../model/geometry';
import type { Group } from '../model/types';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { Check, Field, NumberInput, Section, Select, TextInput } from './fields';
import { DcSuppliesSection } from './DcSupplies';
import { applyProtection, groupProtectionKey, itemKeys, protectionLabelOf } from '../catalog/catalog';
import { useCatalog } from '../catalog/store';
import { HelpScope } from '../help/HelpTip';
import { inGroup } from '../assembly/units';

/** Vælg gruppens sikring/RCD fra kataloget – sætter værnets data, og materialelisten bruger varen. */
function CatalogProtectionSelect({ g, up, kind }: { g: Group; up: (fn: (g: Draft<Group>) => void) => void; kind: 'værn' | 'rcd' }) {
  const items = useCatalog((s) => s.catalog.items).filter((it) => it.kind === 'tavle' && it.protection && (kind === 'rcd' ? it.protection.type === 'RCD' : it.protection.type !== 'RCD'));
  if (!items.length) return null;
  const key = kind === 'rcd' ? `rcd-egen:${g.rcd.ratingMa}:${g.rcd.type}` : groupProtectionKey(g);
  const cur = key ? items.find((it) => itemKeys(it).includes(key)) : undefined;
  return (
    <Field label={kind === 'rcd' ? 'Fejlstrømsafbryder fra kataloget' : 'Vare fra kataloget'}>
      <select
        value={cur?.id ?? ''}
        onChange={(e) => {
          const it = items.find((x) => x.id === e.target.value);
          if (it?.protection) up((x) => applyProtection(x, it.protection!));
        }}
        onKeyDown={(e) => e.stopPropagation()}
        data-testid={kind === 'rcd' ? 'group-rcd-item' : 'group-protection-item'}
      >
        <option value="">{cur ? '' : '— ingen vare valgt (vælg for at udfylde) —'}</option>
        {items.map((it) => (
          <option key={it.id} value={it.id}>
            ★ {it.name} ({protectionLabelOf(it.protection!)})
          </option>
        ))}
      </select>
    </Field>
  );
}

function updateGroup(id: string, fn: (g: Draft<Group>) => void) {
  useProject.getState().mutate((d) => {
    const g = d.groups.find((x) => x.id === id);
    if (g) fn(g);
  });
}

export function protectionLabel(g: Group): string {
  const p = g.protection;
  if (p.type === 'ingen') return 'ingen beskyttelse';
  const base = p.type === 'smeltesikring' ? `${p.ratingA} A ${p.curve || 'gG'}` : `${p.curve}${p.ratingA}`;
  const unit = g.rcdUnitId ? useProject.getState().project.rcdUnits?.find((r) => r.id === g.rcdUnitId) : undefined;
  const rcd = unit ? ` + ${unit.name}` : g.rcd.present ? ` + RCD ${g.rcd.ratingMa} mA type ${g.rcd.type}` : '';
  return `${p.type === 'RCBO' ? 'RCBO ' : p.type === 'smeltesikring' ? 'Sikring ' : ''}${base}${p.poles > 1 ? ` ${p.poles}-polet` : ''}${p.type === 'RCBO' ? '' : rcd}`;
}

export function GroupsPanel() {
  const project = useProject((s) => s.project);
  const activeGroupId = useEditor((s) => s.activeGroupId);
  const selection = useEditor((s) => s.selection);
  const colorByGroup = useEditor((s) => s.colorByGroup);
  const [editing, setEditing] = useState<string | null>(null);

  const addGroup = () => {
    const g = newGroup(project.groups);
    useProject.getState().mutate((d) => {
      d.groups.push(g);
    });
    useEditor.getState().set({ activeGroupId: g.id });
    setEditing(g.id);
  };

  const stats = (gid: string) => {
    let devices = 0;
    let cables = 0;
    let len = 0;
    for (const s of project.sheets) {
      devices += s.devices.filter((d) => inGroup(d, gid)).length;
      for (const c of s.cables)
        if (c.groupId === gid) {
          cables++;
          len += cableLength(c, project.settings, s).totalMm;
        }
    }
    return { devices, cables, len };
  };
  const canAssign = selection.some((r) => r.kind === 'device' || r.kind === 'cable');

  return (
    <div className="props">
      <div className="props-title">
        <h3>Grupper</h3>
        <button className="primary small" onClick={addGroup}>
          + Ny gruppe
        </button>
      </div>
      <Check
        checked={colorByGroup}
        onChange={(v) => useEditor.getState().set({ colorByGroup: v })}
        label="Farv symboler og kabler efter gruppe"
      />
      <div className="group-active">
        <span>Nye symboler/kabler får:</span>
        <select
          value={activeGroupId ?? ''}
          onChange={(e) => useEditor.getState().set({ activeGroupId: e.target.value || null })}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <option value="">(ingen gruppe)</option>
          {project.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.number} – {g.name}
            </option>
          ))}
        </select>
      </div>
      {project.groups.length === 0 && (
        <p className="muted small">
          Ingen grupper endnu. Opret grupperne fra tavlen (fx "1 – Stik stue"), og tildel symboler og kabler. Kabler, der tegnes fra et symbol, arver
          symbolets gruppe.
        </p>
      )}
      <ul className="group-list">
        {project.groups.map((g) => {
          const st = stats(g.id);
          const isEdit = editing === g.id;
          return (
            <li key={g.id} className={'group-item' + (activeGroupId === g.id ? ' active' : '')}>
              <div className="group-row">
                <span className="swatch" style={{ background: g.color }} />
                <button className="group-name" onClick={() => setEditing(isEdit ? null : g.id)} title="Rediger gruppen">
                  <b>{g.number}</b> {g.name}
                  <small>{protectionLabel(g)}</small>
                  <small>
                    {st.devices} symboler · {st.cables} kabler · {formatMeters(st.len, 1)}
                  </small>
                </button>
              </div>
              <div className="group-actions">
                <button className="small" onClick={() => selectGroupItems(g.id)} title="Markér gruppens elementer på arket">
                  Markér
                </button>
                {canAssign && (
                  <button className="small" onClick={() => assignGroupToSelection(g.id)} title="Giv de valgte elementer denne gruppe">
                    Tildel valgte
                  </button>
                )}
                <button
                  className="small"
                  onClick={() => useEditor.getState().set({ activeGroupId: activeGroupId === g.id ? null : g.id })}
                  title="Nye symboler og kabler får denne gruppe"
                >
                  {activeGroupId === g.id ? 'Aktiv ✓' : 'Gør aktiv'}
                </button>
              </div>
              {isEdit && <GroupEditor group={g} onDelete={() => deleteGroupCmd(g.id)} />}
            </li>
          );
        })}
      </ul>
      <HelpScope place="dc">
        <DcSuppliesSection />
      </HelpScope>
    </div>
  );
}

export function GroupEditor({ group: g, onDelete }: { group: Group; onDelete: () => void }) {
  const rcdUnits = useProject((s) => s.project.rcdUnits ?? []);
  const up = (fn: (g: Draft<Group>) => void) => updateGroup(g.id, fn);
  return (
    <div className="group-editor">
      <div className="row2">
        <Field label="Nummer">
          <TextInput value={g.number} onChange={(v) => up((x) => void (x.number = v))} />
        </Field>
        <Field label="Farve">
          <div className="colors">
            {GROUP_COLORS.map((c) => (
              <button
                key={c}
                className={'color-dot' + (c === g.color ? ' active' : '')}
                style={{ background: c }}
                onClick={() => up((x) => void (x.color = c))}
                aria-label={`Farve ${c}`}
              />
            ))}
          </div>
        </Field>
      </div>
      <Field label="Navn">
        <TextInput value={g.name} onChange={(v) => up((x) => void (x.name = v))} />
      </Field>
      <CatalogProtectionSelect g={g} up={up} kind="værn" />
      <div className="row2">
        <Field label="Beskyttelse">
          <Select
            value={g.protection.type}
            options={[
              { value: 'MCB', label: 'Automatsikring (MCB)' },
              { value: 'RCBO', label: 'Kombiafbryder (RCBO)' },
              { value: 'smeltesikring', label: 'Smeltesikring' },
              { value: 'motorværn', label: 'Motorværn' },
              { value: 'ingen', label: 'Ingen' },
            ]}
            onChange={(v) =>
              up((x) => {
                x.protection.type = v;
                if (v === 'smeltesikring') x.protection.curve = 'gG';
                else if (x.protection.curve === 'gG') x.protection.curve = 'B';
              })
            }
          />
        </Field>
        <Field label="Karakteristik">
          <Select
            value={g.protection.curve}
            options={['B', 'C', 'D', 'gG', 'aM'].map((c) => ({ value: c, label: c }))}
            onChange={(v) => up((x) => void (x.protection.curve = v))}
          />
        </Field>
      </div>
      <div className="row2">
        <Field label="Mærkestrøm">
          <Select
            value={g.protection.ratingA}
            options={[6, 10, 13, 16, 20, 25, 32, 35, 40, 50, 63, 80, 100, 125].map((a) => ({ value: a, label: `${a} A` }))}
            onChange={(v) => up((x) => void (x.protection.ratingA = v))}
          />
        </Field>
        <Field label="Poler">
          <Select value={g.protection.poles} options={[1, 2, 3, 4].map((n) => ({ value: n, label: `${n}-polet` }))} onChange={(v) => up((x) => void (x.protection.poles = v))} />
        </Field>
      </div>
      {g.protection.type !== 'RCBO' && rcdUnits.length > 0 && (
        <Field label="Fejlstrømsafbryder i tavlen">
          <select
            value={g.rcdUnitId ?? ''}
            onChange={(e) => up((x) => void (x.rcdUnitId = e.target.value || undefined))}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <option value="">(ingen fælles – se nedenfor)</option>
            {rcdUnits.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} – {r.ratingA} A {r.ratingMa} mA type {r.type}
              </option>
            ))}
          </select>
        </Field>
      )}
      {!g.rcdUnitId && (
        <>
          <Check
            checked={g.rcd.present || g.protection.type === 'RCBO'}
            onChange={(v) => up((x) => void (x.rcd.present = v))}
            label={g.protection.type === 'RCBO' ? 'Fejlstrømsbeskyttelse (indbygget i RCBO)' : 'Egen fejlstrømsbeskyttelse (RCD)'}
          />
          {g.rcd.present && g.protection.type !== 'RCBO' && <CatalogProtectionSelect g={g} up={up} kind="rcd" />}
          {(g.rcd.present || g.protection.type === 'RCBO') && (
            <div className="row2">
              <Field label="Udløsestrøm">
                <Select value={g.rcd.ratingMa} options={[10, 30, 100, 300].map((n) => ({ value: n, label: `${n} mA` }))} onChange={(v) => up((x) => void (x.rcd.ratingMa = v))} />
              </Field>
              <Field label="RCD-type">
                <Select value={g.rcd.type} options={(['AC', 'A', 'F', 'B'] as const).map((t) => ({ value: t, label: `Type ${t}` }))} onChange={(v) => up((x) => void (x.rcd.type = v))} />
              </Field>
            </div>
          )}
        </>
      )}
      <Field label="Fase">
        <Select
          value={g.phase}
          options={(['L1', 'L2', 'L3', '2-faset', '3-faset'] as const).map((p) => ({ value: p, label: p }))}
          onChange={(v) => up((x) => void (x.phase = v))}
        />
      </Field>
      <Section title="Belastning">
        <Field label="Kredsens art">
          <Select
            value={g.circuitKind ?? ''}
            options={[
              { value: '', label: '(automatisk ud fra symbolerne)' },
              ...(['belysning', 'stikkontakter', 'fast tilslutning', 'motor', 'varme', 'andet'] as const).map((k) => ({ value: k, label: k })),
            ]}
            onChange={(v) => up((x) => void (x.circuitKind = (v || undefined) as Group['circuitKind']))}
          />
        </Field>
        <div className="row2">
          <Field label="Belastning Ib" hint="Tom: beregnes af symbolernes effekt">
            <NumberInput value={g.designCurrentA} unit="A" allowEmpty min={0} onChange={(v) => up((x) => void (x.designCurrentA = v))} />
          </Field>
          <Field label="cos φ">
            <NumberInput value={g.cosPhi} allowEmpty min={0.1} max={1} placeholder="1" onChange={(v) => up((x) => void (x.cosPhi = v))} />
          </Field>
        </div>
      </Section>
      <Field label="Noter">
        <TextInput value={g.notes ?? ''} onChange={(v) => up((x) => void (x.notes = v || undefined))} multiline />
      </Field>
      <div className="btn-row">
        <button className="danger small" onClick={onDelete}>
          Slet gruppe
        </button>
      </div>
    </div>
  );
}

