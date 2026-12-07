/** Egenskaber for tekster, mål og arket. */
import type { Draft } from 'immer';
import { importUnderlayCmd, removeUnderlayCmd } from '../../app/commands';
import { cableLength } from '../../model/cable';
import { dist, formatMeters, formatNumber } from '../../model/geometry';
import { sheetElevation } from '../../model/heights';
import type { Dimension, Sheet, TextNote } from '../../model/types';
import { draftSheet, useProject } from '../../store/projectStore';
import { useEditor } from '../../store/editorStore';
import { Check, Field, NumberInput, Section, TextInput } from '../fields';
import { RoofSection } from '../RoofSection';
import { HelpScope } from '../../help/HelpTip';
import { updateSheet, updateItems, common } from './shared';

export function TextProps({ items }: { items: TextNote[] }) {
  const ids = items.map((i) => i.id);
  const up = (fn: (t: Draft<TextNote>) => void) => updateItems<TextNote>('text', ids, fn);
  return (
    <>
      <Field label="Tekst">
        <TextInput value={common(items, (t) => t.text) ?? ''} onChange={(v) => up((t) => void (t.text = v))} multiline />
      </Field>
      <div className="row2">
        <Field label="Størrelse">
          <NumberInput value={common(items, (t) => t.sizeMm)} unit="mm" min={10} onChange={(v) => up((t) => void (t.sizeMm = v ?? 200))} />
        </Field>
        <Field label="Rotation">
          <NumberInput value={common(items, (t) => t.rotationDeg)} unit="°" onChange={(v) => up((t) => void (t.rotationDeg = (((v ?? 0) % 360) + 360) % 360))} />
        </Field>
      </div>
    </>
  );
}

export function DimensionProps({ items }: { items: Dimension[] }) {
  const ids = items.map((i) => i.id);
  const up = (fn: (d: Draft<Dimension>) => void) => updateItems<Dimension>('dimension', ids, fn);
  return (
    <>
      {items.length === 1 && (
        <p>
          Længde: <b>{formatNumber(Math.round(dist(items[0].a, items[0].b)))} mm</b>
        </p>
      )}
      <Field label="Afstand til målelinje">
        <NumberInput value={common(items, (d) => d.offsetMm)} unit="mm" onChange={(v) => up((d) => void (d.offsetMm = v ?? 0))} />
      </Field>
    </>
  );
}

// --- Ark (intet valgt) -------------------------------------------------------------

export function SheetProperties({ sheet }: { sheet: Sheet }) {
  const u = sheet.underlay;
  const upU = (fn: (u: NonNullable<Draft<Sheet>['underlay']>) => void) =>
    updateSheet((s) => {
      if (s.underlay) fn(s.underlay);
    });
  const settings = useProject((s) => s.project.settings);
  const cableTotal = sheet.cables.reduce((s, c) => s + cableLength(c, settings, sheet).totalMm, 0);
  const project = useProject((s) => s.project);
  const elevation = sheetElevation(project, sheet);
  return (
    <div className="props">
      <div className="props-title">
        <h3>Ark: {sheet.name}</h3>
      </div>
      <Field label="Navn på ark">
        <TextInput value={sheet.name} onChange={(v) => updateSheet((s) => void (s.name = v || s.name))} />
      </Field>
      <Field label="Gulvkote" hint="Gulvets højde over stueetagens gulv. Bruges til at stable etager i 3D.">
        <NumberInput
          value={sheet.elevationMm}
          unit="mm"
          allowEmpty
          placeholder={String(elevation)}
          onChange={(v) => updateSheet((s) => void (s.elevationMm = v))}
        />
      </Field>
      <HelpScope place="tag">
        <RoofSection sheet={sheet} />
      </HelpScope>
      <Section title="Plantegning (underlag)">
        {u ? (
          <>
            <p className="muted small">
              {u.sourceName} · {u.calibrated ? 'kalibreret' : <b className="warn">ikke kalibreret</b>}
            </p>
            <Field label={`Synlighed (${Math.round(u.opacity * 100)} %)`}>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={u.opacity}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  useProject.getState().mutateTransient((d) => {
                    const s = draftSheet(d, sheet.id);
                    if (s?.underlay) s.underlay.opacity = v;
                  });
                }}
                onPointerDown={() => useProject.getState().beginGesture()}
                onPointerUp={() => useProject.getState().endGesture()}
              />
            </Field>
            <Check checked={u.visible} onChange={(v) => upU((x) => void (x.visible = v))} label="Vis plantegning" />
            <Check checked={!u.locked} onChange={(v) => upU((x) => void (x.locked = !v))} label="Kan flyttes (træk i den med Vælg)" />
            <Field label="Rotation">
              <NumberInput value={u.rotationDeg} unit="°" onChange={(v) => upU((x) => void (x.rotationDeg = v ?? 0))} />
            </Field>
            <div className="btn-row">
              <button onClick={() => useEditor.getState().setTool('calibrate')}>Kalibrér…</button>
              <button onClick={importUnderlayCmd}>Erstat…</button>
              <button className="danger" onClick={removeUnderlayCmd}>
                Fjern
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="muted small">Indlæs en PDF eller et billede af plantegningen, og tegn ovenpå. Du kan også tegne væggene selv.</p>
            <button onClick={importUnderlayCmd}>Indlæs plantegning…</button>
          </>
        )}
      </Section>
      <Section title="Indhold">
        <table className="kv">
          <tbody>
            <tr>
              <td>Vægge</td>
              <td>{sheet.walls.length}</td>
            </tr>
            <tr>
              <td>Døre/vinduer</td>
              <td>{sheet.openings.length}</td>
            </tr>
            <tr>
              <td>Rum</td>
              <td>{sheet.rooms.length}</td>
            </tr>
            <tr>
              <td>Symboler</td>
              <td>{sheet.devices.length}</td>
            </tr>
            <tr>
              <td>Kabler</td>
              <td>
                {sheet.cables.length} ({formatMeters(cableTotal, 1)})
              </td>
            </tr>
          </tbody>
        </table>
      </Section>
      <p className="muted small">Vælg et element på tegningen for at se og rette dets egenskaber.</p>
    </div>
  );
}
