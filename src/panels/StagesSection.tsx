/** Etaper (v0.28): afsnittet under Projekt og felterne "Etape" i Egenskaber for rum, symboler og kabler. */
import { useState } from 'react';
import { stageIdx } from '../calc/cache';
import type { Sheet } from '../model/types';
import { addStage, deleteStage, moveStage, renameStage, setItemsStage, setRoomsStage, setStageColor, showStage } from '../stages/actions';
import { autoCableStageOf, autoDeviceStageOf, cableStageOf, deviceStageOf, FAELLES, FAELLES_LABEL, roomStages, stageColor, stageName, stageRooms } from '../stages/stages';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { confirmDialog } from '../ui/dialogs';
import { Field, Section, Select, TextInput } from './fields';

function useStageCounts() {
  const project = useProject((s) => s.project);
  const idx = stageIdx(project);
  const n = new Map<string, { devices: number; cables: number }>();
  for (const s of project.sheets) {
    for (const d of s.devices) {
      const st = deviceStageOf(idx, s, d.id);
      const x = n.get(st) ?? n.set(st, { devices: 0, cables: 0 }).get(st)!;
      x.devices++;
    }
    for (const c of s.cables) {
      const st = cableStageOf(idx, s, c.id);
      const x = n.get(st) ?? n.set(st, { devices: 0, cables: 0 }).get(st)!;
      x.cables++;
    }
  }
  return n;
}

const countText = (x?: { devices: number; cables: number }) =>
  x ? `${x.devices} ${x.devices === 1 ? 'symbol' : 'symboler'}, ${x.cables} ${x.cables === 1 ? 'kabel' : 'kabler'}` : 'intet endnu';

/** Afsnittet "Etaper" under Projekt. */
export function StagesSection() {
  const project = useProject((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const stages = project.stages ?? [];
  const counts = useStageCounts();
  const [open, setOpen] = useState<string | null>(null);
  const selectedRooms = selection.filter((r) => r.kind === 'room').map((r) => r.id);
  return (
    <Section
      title="Etaper"
      actions={
        <button
          className="small"
          data-testid="stage-add"
          onClick={() => setOpen(addStage(undefined, selectedRooms))}
          title={selectedRooms.length ? 'Ny etape med de markerede rum' : 'Ny etape – vælg derefter rummene'}
        >
          + Ny etape
        </button>
      }
    >
      <p className="muted small">
        Del projektet op i omgange, fx "1: Køkken" og "2: Bad". Vælg rummene; symbolerne i rummene følger med, og et kabel følger symbolet i den ende, der er længst fra tavlen. Materialelisten og budgettet kan vises pr. etape. Tavlen og det, der ikke ligger i en etapes rum, er fælles.
      </p>
      {stages.map((st, i) => (
        <div key={st.id} className="stage-row" data-testid={`stage-${st.id}`}>
          <div className="stage-head">
            <input type="color" value={stageColor(project, st.id)} onChange={(e) => setStageColor(st.id, e.target.value)} title="Etapens farve" />
            <TextInput value={st.name} onChange={(v) => renameStage(st.id, v)} />
            <button className="small" onClick={() => moveStage(st.id, -1)} disabled={i === 0} title="Flyt op">
              ▲
            </button>
            <button className="small" onClick={() => moveStage(st.id, 1)} disabled={i === stages.length - 1} title="Flyt ned">
              ▼
            </button>
            <button className="small" onClick={() => showStage(st.id)} title="Vis etapen på tegningen (resten nedtones)" data-testid={`stage-show-${st.id}`}>
              ⌖ Vis
            </button>
            <button
              className="small danger"
              title="Slet etapen (rummene bliver fælles)"
              onClick={async () => {
                if (await confirmDialog('Slet etape', `Slet "${st.name}"? Rummene og det, der hørte til, bliver fælles.`, 'Slet')) deleteStage(st.id);
              }}
            >
              ✕
            </button>
          </div>
          <div className="stage-info">
            <button className="link small" onClick={() => setOpen(open === st.id ? null : st.id)} data-testid={`stage-rooms-${st.id}`}>
              {open === st.id ? '▾' : '▸'} {st.roomIds.length} {st.roomIds.length === 1 ? 'rum' : 'rum'}
            </button>
            <span className="muted small"> · {countText(counts.get(st.id))}</span>
          </div>
          {open === st.id && <StageRooms stageId={st.id} />}
        </div>
      ))}
      {stages.length > 0 && (
        <div className="stage-row">
          <div className="stage-head">
            <span className="swatch" style={{ background: stageColor(project, FAELLES) }} />
            <span className="stage-name">{FAELLES_LABEL}</span>
            <button className="small" onClick={() => showStage(FAELLES)} title="Vis det fælles på tegningen">
              ⌖ Vis
            </button>
          </div>
          <div className="stage-info muted small">Tavle og resten · {countText(counts.get(FAELLES))}</div>
        </div>
      )}
    </Section>
  );
}

/** Rummene med afkrydsning (pr. ark), og hvilken etape de ellers er i. */
function StageRooms({ stageId }: { stageId: string }) {
  const project = useProject((s) => s.project);
  const rs = roomStages(project);
  const groups = stageRooms(project);
  if (!groups.length) return <p className="muted small">Der er ingen rum på tegningen endnu. Tegn rummene med Hus.</p>;
  return (
    <div className="stage-rooms">
      {groups.map(({ sheet, rooms }) => (
        <div key={sheet.id}>
          {project.sheets.length > 1 && <div className="filter-cat">{sheet.name}</div>}
          {rooms.map((r) => {
            const cur = rs.get(r.id);
            return (
              <label key={r.id} className="check">
                <input type="checkbox" checked={cur === stageId} onChange={(e) => setRoomsStage([r.id], e.target.checked ? stageId : null)} data-testid={`stage-room-${r.id}`} />
                <span>{r.name || 'Rum uden navn'}</span>
                {cur && cur !== stageId && <span className="muted small"> (i {stageName(project, cur)})</span>}
              </label>
            );
          })}
        </div>
      ))}
    </div>
  );
}

const stageOptions = (project: ReturnType<typeof useProject.getState>['project']) => [
  ...(project.stages ?? []).map((s) => ({ value: s.id, label: s.name })),
  { value: FAELLES, label: FAELLES_LABEL },
];

/** "Etape" for rum (kun når projektet har etaper). */
export function RoomStageField({ ids }: { ids: string[] }) {
  const project = useProject((s) => s.project);
  if (!project.stages?.length) return null;
  const rs = roomStages(project);
  const vals = new Set(ids.map((id) => rs.get(id) ?? FAELLES));
  return (
    <Field label="Etape" helpKey="Etape">
      <Select<string>
        value={vals.size === 1 ? [...vals][0] : undefined}
        options={stageOptions(project)}
        onChange={(v) => setRoomsStage(ids, v === FAELLES ? null : v)}
      />
    </Field>
  );
}

/** "Etape" for symboler og kabler: automatisk (rummets / kablets ende) eller valgt i hånden. */
export function ItemStageField({ sheet, kind, ids }: { sheet: Sheet; kind: 'device' | 'cable'; ids: string[] }) {
  const project = useProject((s) => s.project);
  if (!project.stages?.length) return null;
  const idx = stageIdx(project);
  const items = kind === 'device' ? sheet.devices.filter((d) => ids.includes(d.id)) : sheet.cables.filter((c) => ids.includes(c.id));
  const manual = new Set(items.map((x) => x.stageId ?? 'auto'));
  const autos = new Set(items.map((x) => (kind === 'device' ? autoDeviceStageOf(idx, sheet, x.id) : autoCableStageOf(idx, sheet, x.id))));
  const autoLabel = autos.size === 1 ? `Automatisk – ${stageName(project, [...autos][0])}` : 'Automatisk';
  return (
    <Field label="Etape" helpKey={kind === 'device' ? 'symbol:Etape' : 'kabel:Etape'}>
      <Select<string>
        value={manual.size === 1 ? [...manual][0] : undefined}
        options={[{ value: 'auto', label: autoLabel }, ...stageOptions(project)]}
        onChange={(v) => setItemsStage(sheet.id, kind, ids, v === 'auto' ? undefined : v)}
      />
    </Field>
  );
}
