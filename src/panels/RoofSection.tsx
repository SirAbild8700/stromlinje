import type { Draft } from 'immer';
import { formatNumber } from '../model/geometry';
import type { Device, Roof, Sheet } from '../model/types';
import { getSymbol } from '../symbols/library';
import { atticHeadroomAt, COVERING_LABEL, nearestTruss, recessSpaceAt, ROOF_DEFAULTS, roofGeom, SOFFIT_LABEL, toLocal, trussSummary, zoneAt } from '../roof/geometry';
import { draftSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { Check, Field, NumberInput, Section, Select } from './fields';

function upRoof(sheetId: string, fn: (r: Draft<Roof>) => void) {
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, sheetId);
    if (s?.roof) fn(s.roof);
  });
}

/** Opret saddeltag på arket ud fra ydervæggene. */
export function createRoof(sheetId: string) {
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, sheetId);
    if (s && !s.roof) s.roof = { ...ROOF_DEFAULTS };
  });
  const ed = useEditor.getState();
  ed.set({ layers: { ...ed.layers, roof: true }, rightTab: 'egenskaber' });
  ed.clearSelection();
}

const m = (mm: number) => `${formatNumber(mm / 1000, 2)} m`;

/** Saddeltag med gitterspær: mål og overblik (under Ark i egenskaber). */
export function RoofSection({ sheet }: { sheet: Sheet }) {
  const settings = useProject((s) => s.project.settings);
  const roof = sheet.roof;
  if (!roof) {
    const hasWalls = sheet.walls.length > 0;
    return (
      <Section title="Tag">
        <p className="muted small">
          Saddeltag med gitterspær lægges automatisk over ydervæggene. Så kan du sætte dåser på spærene i loftrummet og spots, lamper og sensorer i
          udhænget.
        </p>
        <button className="primary" disabled={!hasWalls} onClick={() => createRoof(sheet.id)} data-testid="roof-create">
          Opret saddeltag
        </button>
        {!hasWalls && <p className="muted small">Tegn ydervæggene først.</p>}
      </Section>
    );
  }
  const g = roofGeom(sheet, settings);
  const up = (fn: (r: Draft<Roof>) => void) => upRoof(sheet.id, fn);
  const num = (k: keyof Roof, label: string, unit: string, min: number, max: number, hint?: string) => (
    <Field label={label} hint={hint}>
      <NumberInput value={roof[k] as number} unit={unit} min={min} max={max} onChange={(v) => v !== undefined && up((r) => void ((r as any)[k] = v))} />
    </Field>
  );
  const sum = g ? trussSummary(g) : null;
  const onTruss = sheet.devices.filter((d) => d.roofMount === 'underflange' || d.roofMount === 'overflange').length;
  const inSoffit = sheet.devices.filter((d) => d.roofMount === 'udhæng').length;
  return (
    <Section
      title="Tag"
      actions={
        <button
          className="small danger"
          onClick={() =>
            useProject.getState().mutate((d) => {
              const s = draftSheet(d, sheet.id);
              if (s) delete s.roof;
            })
          }
          title="Fjern taget (dåser på spær og ting i udhænget beholder deres højde)"
        >
          Fjern
        </button>
      }
    >
      {g && sum ? (
        <table className="kv" data-testid="roof-summary">
          <tbody>
            <tr>
              <td>Saddeltag</td>
              <td>
                {m(g.L)} × {m(g.W)} (udvendigt)
              </td>
            </tr>
            <tr>
              <td>Gitterspær</td>
              <td>
                {sum.count} stk. c/c {Math.round(sum.spacing)} mm
              </td>
            </tr>
            <tr>
              <td>Kip over gulv</td>
              <td>{m(sum.ridgeHeight)}</td>
            </tr>
            <tr>
              <td>Fri højde under kip</td>
              <td>{m(g.W / 2 * g.tan)}</td>
            </tr>
            <tr>
              <td>Udhæng (underside)</td>
              <td>{m(roof.soffit === 'vandret' ? g.zSoffit : g.Hb)} over gulv</td>
            </tr>
            <tr>
              <td>På spær / i udhæng</td>
              <td>
                {onTruss} / {inSoffit}
              </td>
            </tr>
          </tbody>
        </table>
      ) : (
        <p className="note">Taget kan ikke beregnes – tegn ydervæggene (væggtype "Ydervæg").</p>
      )}
      {g?.notRectangular && <p className="note">Bygningen er ikke rektangulær. Taget dækker hele omridset for nu – vinkelhuse kommer senere.</p>}
      <div className="row2">
        <Field label="Kip">
          <Select
            value={roof.ridge}
            options={[
              { value: 'auto', label: 'Langs lange side' },
              { value: 'x', label: 'Vandret på tegningen' },
              { value: 'y', label: 'Lodret på tegningen' },
            ]}
            onChange={(v) => up((r) => void (r.ridge = v))}
          />
        </Field>
        {num('pitchDeg', 'Hældning', '°', 5, 60)}
      </div>
      <div className="row2">
        {num('eaveOverhangMm', 'Udhæng, tagfod', 'mm', 0, 1500, 'Vandret fra murens yderside')}
        {num('gableOverhangMm', 'Udhæng, gavl', 'mm', 0, 1500)}
      </div>
      <div className="row2">
        {num('trussSpacingMm', 'Spærafstand max', 'mm', 300, 2000, 'Fordeles jævnt')}
        {num('ceilingBuildUpMm', 'Loft under spær', 'mm', 0, 400, 'Forskalling + beklædning')}
      </div>
      <div className="row2">
        {num('topChordMm', 'Overflange 45 ×', 'mm', 45, 300)}
        {num('bottomChordMm', 'Underflange 45 ×', 'mm', 45, 300)}
      </div>
      <Field label="Udhængsbeklædning">
        <Select value={roof.soffit} options={(Object.keys(SOFFIT_LABEL) as Roof['soffit'][]).map((k) => ({ value: k, label: SOFFIT_LABEL[k] }))} onChange={(v) => up((r) => void (r.soffit = v))} />
      </Field>
      <Field label="Tagdækning">
        <Select value={roof.covering} options={(Object.keys(COVERING_LABEL) as Roof['covering'][]).map((k) => ({ value: k, label: COVERING_LABEL[k] }))} onChange={(v) => up((r) => void (r.covering = v))} />
      </Field>
      <p className="muted small">
        Dåser på spær: vælg symbolet og "Underflange" eller "Skråspær" i værktøjslinjen – dåsen sætter sig på siden af nærmeste spær. Alt, der placeres
        under udhænget, sidder i beklædningen. Mål er vejledende; tjek spærtegningen.
      </p>
    </Section>
  );
}

/** Standard indbygningsdybde, hvis ikke angivet (spots), mm. */
export const DEFAULT_RECESS_MM = 80;

/** Symbolets placering under taget: i rummet, på spær eller i udhænget. */
export function DeviceRoofSection({ items, sheet }: { items: Device[]; sheet: Sheet }) {
  const settings = useProject((s) => s.project.settings);
  const g = roofGeom(sheet, settings);
  if (!g || items.some((d) => getSymbol(d.symbolId).wallMounted)) return null;
  const ids = new Set(items.map((d) => d.id));
  const up = (fn: (d: Draft<Device>) => void) =>
    useProject.getState().mutate((dr) => {
      const s = draftSheet(dr, sheet.id);
      for (const d of s?.devices ?? []) if (ids.has(d.id)) fn(d);
    });
  const zones = items.map((d) => zoneAt(g, d));
  const allOverhang = zones.every((z) => z === 'tagfod' || z === 'gavl');
  const allInside = zones.every((z) => z === 'inde');
  const one = items.length === 1 ? items[0] : null;
  if (allOverhang) {
    const follow = items.every((d) => d.roofMount === 'udhæng');
    const space = one ? recessSpaceAt(g, one) : null;
    return (
      <Section title="Tag">
        <Check
          checked={follow}
          onChange={(v) =>
            up((d) => {
              if (v) delete d.roofMount;
              else d.roofMount = 'ingen';
            })
          }
          label="Sidder i udhænget (højden følger beklædningen)"
        />
        {one && follow && space !== null && (
          <>
            <p className="muted small" data-testid="soffit-space">
              {space > 0 ? `Plads over beklædningen her: ${Math.round(space)} mm.` : 'Ingen beklædning her (åbent udhæng).'} Afstand til muren:{' '}
              {Math.round(Math.max(0, -Math.min(toLocal(g, one).c - g.c0, g.c1 - toLocal(g, one).c)))} mm.
            </p>
            <Field label="Indbygningsdybde" hint="Fra databladet (fx spot). Tom = ikke indbygget.">
              <NumberInput
                value={one.props.recessDepthMm}
                unit="mm"
                allowEmpty
                min={0}
                placeholder={one.symbolId === 'spot' ? String(DEFAULT_RECESS_MM) : ''}
                onChange={(v) =>
                  up((d) => {
                    if (v === undefined) delete d.props.recessDepthMm;
                    else d.props.recessDepthMm = v;
                  })
                }
              />
            </Field>
          </>
        )}
      </Section>
    );
  }
  if (!allInside) return null;
  const mounts = new Set(items.map((d) => (d.roofMount === 'underflange' || d.roofMount === 'overflange' ? d.roofMount : 'rum')));
  const value = mounts.size === 1 ? [...mounts][0] : undefined;
  return (
    <Section title="Tag">
      <Field label="Montering" hint="På spær: dåsen sætter sig på siden af nærmeste spær, og højden følger taget.">
        <Select
          value={value}
          options={[
            { value: 'rum', label: 'I rummet (fri højde)' },
            { value: 'underflange', label: 'På spær – underflange' },
            { value: 'overflange', label: 'På spær – skråspær (overflange)' },
          ]}
          onChange={(v) =>
            up((d) => {
              if (v === 'rum') {
                if (d.roofMount === 'underflange' || d.roofMount === 'overflange') {
                  delete d.roofMount;
                  const def = getSymbol(d.symbolId).defaults?.mountingHeightMm;
                  if (def !== undefined) d.props.mountingHeightMm = def;
                  else delete d.props.mountingHeightMm;
                }
              } else d.roofMount = v;
            })
          }
        />
      </Field>
      {one && (one.roofMount === 'underflange' || one.roofMount === 'overflange') && (
        <p className="muted small" data-testid="truss-info">
          Spær {nearestTruss(g, toLocal(g, one).a) + 1} af {g.trusses.length} · {one.props.mountingHeightMm} mm over gulv · fri højde i loftrummet her{' '}
          {formatNumber(atticHeadroomAt(g, one) / 1000, 2)} m
        </p>
      )}
    </Section>
  );
}
