import type { Draft } from 'immer';
import { formatNumber } from '../model/geometry';
import type { Cable, Sheet } from '../model/types';
import { cableOuterDiameter, clipCount, CONDUIT_SIZES, conduitFor, conduitInner, DEFAULT_CONDUIT_MM, DUCT_SIZES, ductPlan, RF, trayPlan } from '../calc/routes';
import { RP, tablesFrom, useTables } from '../calc/tables';
import { draftSheet, useProject } from '../store/projectStore';
import { Check, Field, NumberInput, Select } from './fields';

const m = (mm: number) => `${formatNumber(mm / 1000, 1)} m`;
const common = <T, V>(items: T[], f: (x: T) => V): V | undefined => {
  const v = items.map(f);
  return v.every((x) => JSON.stringify(x) === JSON.stringify(v[0])) ? v[0] : undefined;
};

function useT() {
  const values = useTables((s) => s.values);
  return tablesFrom({ values, verified: {} });
}

function upCables(sheetId: string, ids: string[], fn: (c: Draft<Cable>) => void) {
  const set = new Set(ids);
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, sheetId);
    for (const c of s?.cables ?? []) if (set.has(c.id)) fn(c);
  });
}

/** Standardafstande som pladsholder i afstandsfelterne. */
export function useDefaultSpacing() {
  const T = useT();
  return { h: T.rule(RP.fixMaxHorizontal), v: T.rule(RP.fixMaxVertical) };
}

/** Kablets ydre diameter (til kanal- og rørfyldning). */
export function CableDiameterField({ items, sheet }: { items: Cable[]; sheet: Sheet }) {
  const est = items.length ? cableOuterDiameter({ ...items[0].spec, outerDiameterMm: undefined }) : 0;
  return (
    <Field label="Ydre diameter" hint="Til fyldning af kanal og rør. Tom: skøn ud fra ledere og tværsnit – ret til databladet.">
      <NumberInput
        value={common(items, (c) => c.spec.outerDiameterMm)}
        unit="mm"
        allowEmpty
        min={1}
        decimals={undefined}
        placeholder={formatNumber(est, 1)}
        onChange={(v) =>
          upCables(
            sheet.id,
            items.map((c) => c.id),
            (c) => {
              if (v === undefined) delete c.spec.outerDiameterMm;
              else c.spec.outerDiameterMm = v;
            },
          )
        }
      />
    </Field>
  );
}

/** Antal clips og kanal/rør/bakke for de valgte kabler. */
export function CableRouteSection({ items, sheet }: { items: Cable[]; sheet: Sheet }) {
  const settings = useProject((s) => s.project.settings);
  const T = useT();
  const ids = items.map((c) => c.id);
  const up = (fn: (c: Draft<Cable>) => void) => upCables(sheet.id, ids, fn);
  const routing = common(items, (c) => c.routing);
  const F = (i: number) => T.get('foeringsveje').values[i][0];
  // Kabelclips m.m.
  const clips = items.map((c) => clipCount(c, settings, sheet, T)).filter((x): x is NonNullable<typeof x> => !!x);
  const method = common(items, (c) => c.fastening.method);
  const clipLine =
    clips.length > 0 ? (
      <p className="route-count" data-testid="clip-count">
        Ca. <b>{clips.reduce((s, x) => s + x.count, 0)} stk.</b> {method ?? 'fastgørelser'}
        {clips.length === 1 && (
          <span className="muted">
            {' '}
            (vandret hver {clips[0].horizontalMm} mm{clips[0].defaultH ? ' – standard' : ''}, lodret hver {clips[0].verticalMm} mm{clips[0].defaultV ? ' – standard' : ''})
          </span>
        )}
      </p>
    ) : null;

  let extra = null;
  if (routing === 'i kabelkanal') {
    const plan = ductPlan(sheet, settings, T);
    const per = items.map((c) => plan.perCable.get(c.id)).filter((x): x is NonNullable<typeof x> => !!x);
    const size = per[0]?.size;
    const tot = plan.networks.reduce(
      (a, n) => ({ len: a.len + n.lengthMm, corners: a.corners + n.corners, tees: a.tees + n.tees + n.crosses, ends: a.ends + n.ends, screws: a.screws + n.screws }),
      { len: 0, corners: 0, tees: 0, ends: 0, screws: 0 },
    );
    const fill = Math.max(0, ...per.map((x) => x.fillPct));
    const circuits = Math.max(0, ...per.map((x) => x.circuits));
    extra = (
      <>
        <Field label="Kanalstørrelse" hint="Automatisk: den mindste kanal, der kan rumme kablerne, der ligger sammen.">
          <Select
            value={common(items, (c) => c.containment?.ductSize ?? '') ?? ''}
            options={[{ value: '', label: 'Automatisk' }, ...DUCT_SIZES.map((d) => ({ value: d.id, label: `${d.id} mm` }))]}
            onChange={(v) =>
              up((c) => {
                c.containment = { ...(c.containment ?? {}) };
                if (v) c.containment.ductSize = v;
                else delete c.containment.ductSize;
              })
            }
          />
        </Field>
        {size && (
          <p className={'route-count' + (fill > F(RF.ductFillPct) ? ' warn' : '')} data-testid="duct-info">
            Kanal <b>{size}</b>
            {per[0]?.auto ? ' (automatisk)' : ''} · fyldning op til <b>{formatNumber(fill, 0)} %</b> (højst {F(RF.ductFillPct)} %)
            {circuits > 1 ? ` · ${circuits} kredse samme sted` : ''}
            <span className="muted">
              {' '}
              · Al kanal på arket: {m(tot.len)}
              {plan.networks.length > 1 ? ` (${plan.networks.map((n) => `${n.size}: ${m(n.lengthMm)}`).join(', ')})` : ''}, {tot.corners} hjørner, {tot.tees} T-stykker,{' '}
              {tot.ends} endestykker, {tot.screws} skruer + rawlplugs
            </span>
          </p>
        )}
      </>
    );
  } else if (routing === 'i installationsrør') {
    const conds = items.map((c) => conduitFor(c, settings, sheet, T)).filter((x): x is NonNullable<typeof x> => !!x);
    const len = conds.reduce((s, x) => s + x.lengthMm, 0);
    const cl = conds.reduce((s, x) => s + x.clips, 0);
    const ratio = Math.max(0, ...conds.map((x) => x.ratioPct));
    extra = (
      <>
        <div className="row2">
          <Field label="Rør (udv. Ø)">
            <Select
              value={common(items, (c) => c.containment?.conduitMm ?? DEFAULT_CONDUIT_MM)}
              options={CONDUIT_SIZES.map((x) => ({ value: x.d, label: `Ø${x.d} mm (indv. ${formatNumber(conduitInner(x.d), 1)})` }))}
              onChange={(v) => up((c) => void (c.containment = { ...(c.containment ?? {}), conduitMm: v }))}
            />
          </Field>
          <Field label="Synligt">
            <Check
              checked={!!common(items, (c) => c.containment?.conduitSurface)}
              onChange={(v) => up((c) => void (c.containment = { ...(c.containment ?? {}), conduitSurface: v || undefined }))}
              label="På overfladen (rørclips)"
            />
          </Field>
        </div>
        <p className={'route-count' + (ratio > F(RF.conduitRatioPct) ? ' warn' : '')} data-testid="conduit-info">
          <b>{m(len)}</b> rør{cl ? (
            <>
              {' '}
              · <b>{cl} rørclips</b> <span className="muted">(hver {F(RF.conduitClipMm)} mm)</span>
            </>
          ) : null}{' '}
          · kablet fylder {formatNumber(ratio, 0)} % af rørets indvendige Ø (højst {F(RF.conduitRatioPct)} %)
        </p>
      </>
    );
  } else if (routing === 'på kabelbakke') {
    const tray = trayPlan(sheet, T);
    const per = items.map((c) => tray.perCable.get(c.id)).filter((x): x is NonNullable<typeof x> => !!x);
    extra = (
      <p className="route-count" data-testid="tray-info">
        Kabelbakke på arket: <b>{m(tray.lengthMm)}</b> og <b>{tray.hangers} ophæng</b> <span className="muted">(hver {F(RF.trayHangerMm)} mm)</span>
        {per.length ? ` · op til ${Math.max(...per.map((x) => x.cables))} kabler sammen` : ''}
      </p>
    );
  }
  return (
    <>
      {clipLine}
      {extra}
    </>
  );
}
