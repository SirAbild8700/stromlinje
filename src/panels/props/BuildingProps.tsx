/** Egenskaber for vægge, døre/vinduer og rum. */
import { RoomStageField } from '../StagesSection';
import type { Draft } from 'immer';
import { formatM, planWallLock, setPlanWall, usePlanDialog } from '../../plan/actions';
import { ROOM_TYPES, ROOM_TYPE_LABEL, WALL_KINDS } from '../../model/catalog';
import { dist, formatMeters, formatNumber, polygonArea, polylineLength } from '../../model/geometry';
import { OPENING_DEFAULTS } from '../../model/heights';
import { clampOpeningsOnWall } from '../../model/ops';
import type { Opening, Room, Sheet, Wall } from '../../model/types';
import { clampOpeningOffset, wallFrame } from '../../model/walls';
import { useProject } from '../../store/projectStore';
import { useEditor } from '../../store/editorStore';
import { Check, Field, NumberInput, Select, TextInput } from '../fields';
import { updateItems, common } from './shared';

export function WallProps({ items, sheet }: { items: Wall[]; sheet: Sheet }) {
  const ids = items.map((i) => i.id);
  const up = (fn: (w: Draft<Wall>, s: Draft<Sheet>) => void) => updateItems<Wall>('wall', ids, fn);
  const lengthMm = items.length === 1 ? dist(items[0].a, items[0].b) : undefined;
  const openings = sheet.openings.filter((o) => ids.includes(o.wallId)).length;
  const plan = sheet.plan;
  if (plan && items.every((w) => plan.wallIds.includes(w.id))) {
    const one = items.length === 1 ? items[0] : null;
    // Hvor væggene kommer fra i planen (side af et rum eller mellem to rum) – ændringer gemmes i planen
    const refs = [...new Set(items.flatMap((w) => plan.wallRefs?.[w.id] ?? []))];
    const lock = planWallLock(plan, refs);
    return (
      <>
        <p className="note">Væggen er lavet ud fra rumplanen. Tykkelse og placering beregnes ud fra rummenes indvendige mål – vægtype og kendt tykkelse kan rettes her.</p>
        {refs.length > 0 && (
          <>
            <Field label="Vægtype">
              <Select
                value={common(items, (w) => w.kind)}
                options={WALL_KINDS.map((k) => ({ value: k.id, label: k.label }))}
                onChange={(v) => setPlanWall(refs, { kind: v })}
              />
            </Field>
            <Field label="Kendt tykkelse (lås)" hint={`Tom: beregnes (nu ${formatNumber(Math.round(common(items, (w) => w.thicknessMm) ?? 0))} mm).`}>
              <NumberInput value={lock} unit="mm" allowEmpty min={10} placeholder="beregnes" onChange={(v) => setPlanWall(refs, { lockedMm: v ?? null })} />
            </Field>
          </>
        )}
        {one && (
          <table className="kv">
            <tbody>
              <tr>
                <td>Tykkelse</td>
                <td>{formatNumber(Math.round(one.thicknessMm))} mm</td>
              </tr>
              <tr>
                <td>Længde</td>
                <td>{formatNumber(Math.round(lengthMm ?? 0))} mm</td>
              </tr>
            </tbody>
          </table>
        )}
        <Field label="Højde">
          <NumberInput
            value={common(items, (w) => w.heightMm)}
            unit="mm"
            allowEmpty
            min={100}
            placeholder={String(useProject.getState().project.settings.ceilingHeightMm)}
            onChange={(v) => up((w) => void (w.heightMm = v))}
          />
        </Field>
        <button onClick={() => useEditor.getState().set({ rightTab: 'rumplan' })}>Åbn rumplanen</button>
      </>
    );
  }
  return (
    <>
      <Field label="Vægtype">
        <Select
          value={common(items, (w) => w.kind)}
          options={WALL_KINDS.map((k) => ({ value: k.id, label: k.label }))}
          onChange={(v) =>
            up((w, s) => {
              w.kind = v;
              w.thicknessMm = WALL_KINDS.find((k) => k.id === v)!.thicknessMm;
              clampOpeningsOnWall(s, w.id);
            })
          }
        />
      </Field>
      <div className="row2">
        <Field label="Tykkelse">
          <NumberInput value={common(items, (w) => w.thicknessMm)} unit="mm" min={10} onChange={(v) => up((w) => void (w.thicknessMm = v ?? 100))} />
        </Field>
        <Field label="Højde">
          <NumberInput
            value={common(items, (w) => w.heightMm)}
            unit="mm"
            allowEmpty
            min={100}
            placeholder={String(useProject.getState().project.settings.ceilingHeightMm)}
            onChange={(v) => up((w) => void (w.heightMm = v))}
          />
        </Field>
      </div>
      <div className="row2">
        {lengthMm !== undefined && (
          <Field label="Længde">
            <NumberInput
              value={Math.round(lengthMm)}
              unit="mm"
              min={10}
              onChange={(v) =>
                up((w, s) => {
                  const { dir } = wallFrame(w as Wall);
                  const l = v ?? lengthMm;
                  w.b = { x: w.a.x + dir.x * l, y: w.a.y + dir.y * l };
                  clampOpeningsOnWall(s, w.id);
                })
              }
            />
          </Field>
        )}
      </div>
      <p className="muted small">
        {openings > 0 ? `${openings} dør(e)/vindue(r) i væggen. ` : ''}Træk i endepunkterne for at ændre væggen; tilstødende vægge følger med.
      </p>
    </>
  );
}

export function OpeningProps({ items, sheet }: { items: Opening[]; sheet: Sheet }) {
  const ids = items.map((i) => i.id);
  const up = (fn: (o: Draft<Opening>, s: Draft<Sheet>) => void) => updateItems<Opening>('opening', ids, fn);
  const one = items.length === 1 ? items[0] : null;
  const wall = one ? sheet.walls.find((w) => w.id === one.wallId) : undefined;
  const wallLen = wall ? wallFrame(wall).length : 0;
  return (
    <>
      <Field label="Type">
        <Select
          value={common(items, (o) => o.kind)}
          options={[
            { value: 'dør', label: 'Dør' },
            { value: 'vindue', label: 'Vindue' },
            { value: 'åbning', label: 'Åbning (uden dør)' },
          ]}
          onChange={(v) => up((o) => void (o.kind = v))}
        />
      </Field>
      <Field label="Bredde">
        <NumberInput
          value={common(items, (o) => o.widthMm)}
          unit="mm"
          min={100}
          onChange={(v) =>
            up((o, s) => {
              o.widthMm = v ?? o.widthMm;
              const w = s.walls.find((x) => x.id === o.wallId);
              if (w) o.offsetMm = clampOpeningOffset(w as Wall, o.widthMm, o.offsetMm);
            })
          }
        />
      </Field>
      {one && wall && (
        <div className="row2">
          <Field label="Afstand fra vægstart">
            <NumberInput
              value={Math.round(one.offsetMm - one.widthMm / 2)}
              unit="mm"
              min={0}
              onChange={(v) => up((o) => void (o.offsetMm = clampOpeningOffset(wall, o.widthMm, (v ?? 0) + o.widthMm / 2)))}
            />
          </Field>
          <Field label="Afstand til vægslut">
            <NumberInput
              value={Math.round(wallLen - one.offsetMm - one.widthMm / 2)}
              unit="mm"
              min={0}
              onChange={(v) => up((o) => void (o.offsetMm = clampOpeningOffset(wall, o.widthMm, wallLen - (v ?? 0) - o.widthMm / 2)))}
            />
          </Field>
        </div>
      )}
      <div className="row2">
        <Field label="Højde">
          <NumberInput
            value={common(items, (o) => o.heightMm)}
            unit="mm"
            allowEmpty
            min={100}
            placeholder={String(OPENING_DEFAULTS[common(items, (o) => o.kind) ?? 'dør'].heightMm)}
            onChange={(v) => up((o) => void (o.heightMm = v))}
          />
        </Field>
        <Field label="Brystning">
          <NumberInput
            value={common(items, (o) => o.sillMm)}
            unit="mm"
            allowEmpty
            min={0}
            placeholder={String(OPENING_DEFAULTS[common(items, (o) => o.kind) ?? 'dør'].sillMm)}
            onChange={(v) => up((o) => void (o.sillMm = v))}
          />
        </Field>
      </div>
      {common(items, (o) => o.kind) === 'dør' && (
        <>
          <Check checked={!!common(items, (o) => o.hingeRight)} onChange={(v) => up((o) => void (o.hingeRight = v))} label="Hængsel i modsatte side" />
          <Check checked={!!common(items, (o) => o.swingRight)} onChange={(v) => up((o) => void (o.swingRight = v))} label="Åbner til den anden side" />
        </>
      )}
      <p className="muted small">Træk i åbningen for at flytte den langs væggen.</p>
    </>
  );
}

// --- Rum ---------------------------------------------------------------------------

export function RoomProps({ items, sheet }: { items: Room[]; sheet: Sheet }) {
  const ids = items.map((i) => i.id);
  const up = (fn: (r: Draft<Room>) => void) =>
    updateItems<Room>('room', ids, (r, s) => {
      fn(r);
      // Rum fra rumplanen: navn og type gemmes også i planen.
      const pr = s.plan?.rooms.find((p) => p.roomId === r.id);
      if (pr) {
        pr.name = r.name;
        pr.type = r.type;
      }
    });
  const planRoom = items.length === 1 ? sheet.plan?.rooms.find((p) => p.roomId === items[0].id) : undefined;
  const area = items.reduce((s, r) => s + polygonArea(r.points), 0) / 1e6;
  const perimeter = items.length === 1 ? polylineLength([...items[0].points, items[0].points[0]]) : null;
  return (
    <>
      <Field label="Navn">
        <TextInput value={common(items, (r) => r.name) ?? ''} onChange={(v) => up((r) => void (r.name = v))} />
      </Field>
      <Field label="Rumtype" hint="Bruges til regeltjek. Tegn badekar/brusebassin som rum af den type inde i baderummet.">
        <Select value={common(items, (r) => r.type)} options={ROOM_TYPES.map((t) => ({ value: t, label: ROOM_TYPE_LABEL[t] ?? t }))} onChange={(v) => up((r) => void (r.type = v))} />
      </Field>
      <RoomStageField ids={ids} />
      <Field label="Navnets plads">
        <div className="btn-row">
          <span className="muted">{items.some((r) => r.labelOffset) ? 'Flyttet med musen' : 'Automatisk'}</span>
          {items.some((r) => r.labelOffset) && (
            <button className="small" onClick={() => up((r) => void delete r.labelOffset)} data-testid="room-name-auto">
              Automatisk plads
            </button>
          )}
        </div>
      </Field>
      <Field label="Loftshøjde">
        <NumberInput
          value={common(items, (r) => r.ceilingHeightMm)}
          unit="mm"
          allowEmpty
          placeholder={String(useProject.getState().project.settings.ceilingHeightMm)}
          onChange={(v) => up((r) => void (r.ceilingHeightMm = v))}
        />
      </Field>
      <table className="kv">
        <tbody>
          <tr>
            <td>Areal</td>
            <td>{formatNumber(area, 2)} m²</td>
          </tr>
          {perimeter !== null && (
            <tr>
              <td>Omkreds</td>
              <td>{formatMeters(perimeter)}</td>
            </tr>
          )}
        </tbody>
      </table>
      {planRoom ? (
        <>
          <p className="note">
            Rummet er en del af rumplanen: indvendigt {formatM(planRoom.widthMm)} × {formatM(planRoom.depthMm)} m.
          </p>
          <button onClick={() => usePlanDialog.getState().open({ mode: 'edit', roomId: planRoom.id })}>Ret mål…</button>
        </>
      ) : (
        <p className="muted small">Træk i hjørnerne for at ændre rummet. Alt+klik på et hjørne fjerner det.</p>
      )}
    </>
  );
}
