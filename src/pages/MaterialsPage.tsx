import { useMemo, useState } from 'react';
import { MATERIAL_CATEGORIES, buildMaterials, materialsCsv, type MaterialLine } from '../calc/materials';
import { newId } from '../model/ids';
import type { MaterialLineOverride, Project } from '../model/types';
import { NumberInput, TextInput } from '../panels/fields';
import { platform } from '../platform/platform';
import { printDocument } from '../print/PrintDialog';
import { useProject } from '../store/projectStore';

function setOverride(key: string, patch: Partial<MaterialLineOverride>) {
  useProject.getState().mutate((d) => {
    d.materials = d.materials ?? { overrides: {}, extra: [] };
    const cur = { ...(d.materials.overrides[key] ?? {}), ...patch };
    for (const k of Object.keys(cur) as (keyof MaterialLineOverride)[]) if (cur[k] === undefined || cur[k] === '') delete cur[k];
    if (Object.keys(cur).length === 0) delete d.materials.overrides[key];
    else d.materials.overrides[key] = cur;
  });
}

function updateExtra(id: string, patch: Partial<{ elNumber: string; name: string; quantity: number; unit: string }>) {
  useProject.getState().mutate((d) => {
    const e = d.materials?.extra.find((x) => x.id === id);
    if (e) Object.assign(e, patch);
  });
}

export function MaterialsPage() {
  const project = useProject((s) => s.project);
  const [scope, setScope] = useState<string>('');
  const [showHidden, setShowHidden] = useState(false);
  const lines = useMemo(() => buildMaterials(project, scope || null), [project, scope]);
  const visible = lines.filter((l) => showHidden || !l.hidden);
  const hiddenCount = lines.filter((l) => l.hidden).length;

  const addLine = () =>
    useProject.getState().mutate((d) => {
      d.materials = d.materials ?? { overrides: {}, extra: [] };
      d.materials.extra.push({ id: newId('mat'), elNumber: '', name: 'Ny vare', quantity: 1, unit: 'stk' });
    });

  const exportCsv = async () => {
    const csv = materialsCsv(lines);
    await platform.saveText(csv, `${project.name} – materialeliste`, 'csv');
  };

  const print = () =>
    printDocument({
      name: `${project.name} – materialeliste`,
      paper: 'A4',
      landscape: false,
      render: () => <MaterialsPrint project={project} lines={lines.filter((l) => !l.hidden)} scopeName={scopeName(project, scope)} />,
    });

  return (
    <div className="page">
      <div className="page-head">
        <h2>Materialeliste</h2>
        <div className="btn-row">
          <select value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Omfang">
            <option value="">Hele projektet</option>
            {project.sheets.map((s) => (
              <option key={s.id} value={s.id}>
                Kun {s.name}
              </option>
            ))}
          </select>
          <button onClick={addLine} disabled={!!scope}>
            + Tilføj linje
          </button>
          <button onClick={exportCsv}>Eksportér CSV…</button>
          <button onClick={print}>Udskriv / PDF…</button>
        </div>
      </div>
      <p className="muted small">
        Listen laves automatisk ud fra tegningen og tavlen. Skriv EL-nummer og ret betegnelsen direkte i listen – rettelserne huskes i projektet.
        {scope ? ' Tavlemateriel og egne linjer vises kun for hele projektet.' : ''} Priser og links til grossisterne kommer i fase 4.
      </p>
      {MATERIAL_CATEGORIES.map((cat) => {
        const rows = visible.filter((l) => l.category === cat);
        if (rows.length === 0) return null;
        return (
          <section className="card" key={cat}>
            <h3>{cat}</h3>
            <table className="grid-table materials-table">
              <thead>
                <tr>
                  <th>EL-nr.</th>
                  <th>Betegnelse</th>
                  <th className="num">Antal</th>
                  <th>Enhed</th>
                  <th>Grundlag</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((l) => (
                  <MaterialRow key={l.key} line={l} />
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
      {visible.length === 0 && <p className="muted">Der er intet materiale endnu. Placér symboler, tegn kabler og opret grupper.</p>}
      {hiddenCount > 0 && (
        <label className="check">
          <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
          <span>Vis {hiddenCount} skjulte linjer</span>
        </label>
      )}
    </div>
  );
}

function MaterialRow({ line: l }: { line: MaterialLine }) {
  const isExtra = !!l.extraId;
  return (
    <tr className={l.hidden ? 'hidden-row' : ''}>
      <td>
        <TextInput
          value={l.elNumber}
          placeholder="EL-nr."
          onChange={(v) => (isExtra ? updateExtra(l.extraId!, { elNumber: v.trim() }) : setOverride(l.key, { elNumber: v.trim() || undefined }))}
        />
      </td>
      <td>
        <TextInput value={l.name} onChange={(v) => (isExtra ? updateExtra(l.extraId!, { name: v }) : setOverride(l.key, { name: v || undefined }))} />
      </td>
      <td className="num">
        {isExtra ? (
          <NumberInput value={l.quantity} min={0} onChange={(v) => updateExtra(l.extraId!, { quantity: v ?? 0 })} />
        ) : (
          l.quantity.toLocaleString('da-DK')
        )}
      </td>
      <td>{isExtra ? <TextInput value={l.unit} onChange={(v) => updateExtra(l.extraId!, { unit: v })} /> : l.unit}</td>
      <td className="muted small" title={l.basis}>
        {l.basis}
      </td>
      <td>
        {isExtra ? (
          <button
            className="danger small"
            onClick={() =>
              useProject.getState().mutate((d) => {
                if (d.materials) d.materials.extra = d.materials.extra.filter((x) => x.id !== l.extraId);
              })
            }
          >
            Slet
          </button>
        ) : (
          <button className="small" onClick={() => setOverride(l.key, { hidden: l.hidden ? undefined : true })} title="Skjul linjen fra listen og udskriften">
            {l.hidden ? 'Vis' : 'Skjul'}
          </button>
        )}
      </td>
    </tr>
  );
}

function scopeName(p: Project, scope: string) {
  return scope ? p.sheets.find((s) => s.id === scope)?.name ?? '' : 'hele projektet';
}

function MaterialsPrint({ project, lines, scopeName }: { project: Project; lines: MaterialLine[]; scopeName: string }) {
  return (
    <div>
      <h1 className="doc-title">Materialeliste – {project.name}</h1>
      <p className="doc-sub">
        Omfang: {scopeName} · {new Date().toLocaleDateString('da-DK')}
      </p>
      {MATERIAL_CATEGORIES.map((cat) => {
        const rows = lines.filter((l) => l.category === cat);
        if (rows.length === 0) return null;
        return (
          <div key={cat} className="doc-section">
            <h2>{cat}</h2>
            <table className="doc-table">
              <thead>
                <tr>
                  <th style={{ width: '18%' }}>EL-nr.</th>
                  <th>Betegnelse</th>
                  <th style={{ width: '12%', textAlign: 'right' }}>Antal</th>
                  <th style={{ width: '10%' }}>Enhed</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.key}>
                    <td>{l.elNumber}</td>
                    <td>{l.name}</td>
                    <td style={{ textAlign: 'right' }}>{l.quantity.toLocaleString('da-DK')}</td>
                    <td>{l.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
