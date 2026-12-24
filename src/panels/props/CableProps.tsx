/** Egenskaber for kabler. */
import { cableTypeKey, cableTypeLabel } from '../../filter/filter';
import { cableChoices } from '../../catalog/catalog';
import { useCatalog } from '../../catalog/store';
import type { Draft } from 'immer';
import { showAllOfType } from '../../app/commands';
import { cableLength } from '../../model/cable';
import { CABLE_PRESETS, CABLE_ROUTINGS, CABLE_TYPES, CROSS_SECTIONS, FASTENING_METHODS, INSTALL_METHODS, ROUTING_DEFAULT_FASTENING, ROUTING_DEFAULT_METHOD, cableSpecLabel } from '../../model/catalog';
import { formatMeters, formatNumber } from '../../model/geometry';
import { cableIz, insulationOf } from '../../calc/dimension';
import { tablesFrom, useTables } from '../../calc/tables';
import { cableRouteHeight } from '../../model/heights';
import type { Cable, Sheet } from '../../model/types';
import { useProject } from '../../store/projectStore';
import { Check, Field, NumberInput, Section, Select, TextInput } from '../fields';
import { CableDiameterField, CableRouteSection, useDefaultSpacing } from '../CableRouteSection';
import { LowVoltageCableSection } from '../LowVoltageSection';
import { HelpScope } from '../../help/HelpTip';
import { updateItems, common, GroupSelect } from './shared';
import { ItemStageField } from '../StagesSection';
import { filledCableFields } from '../filledFields';
import { MoreFields } from '../MoreFields';

export function CableProps({ items, sheet }: { items: Cable[]; sheet: Sheet }) {
  const settings = useProject((s) => s.project.settings);
  const ids = items.map((i) => i.id);
  const up = (fn: (c: Draft<Cable>) => void) => updateItems<Cable>('cable', ids, fn);
  const spec = common(items, (c) => c.spec);
  const catalog = useCatalog((s) => s.catalog);
  const choices = cableChoices(catalog, CABLE_PRESETS);
  const presetId = spec ? choices.find((p) => JSON.stringify(p.spec) === JSON.stringify(spec))?.id : undefined;
  const lengths = items.map((c) => cableLength(c, settings, sheet));
  const total = lengths.reduce((s, l) => s + l.totalMm, 0);
  const one = items.length === 1 ? lengths[0] : null;
  const routing = common(items, (c) => c.routing);
  const fastening = common(items, (c) => c.fastening.method);
  const spacing = useDefaultSpacing();
  const lowVoltage = items.every((c) => c.dcSupplyId || c.bus || c.spec.kind === 'svagstrøm' || c.spec.kind === 'data');
  const typeKey = common(items, cableTypeKey);
  return (
    <>
      {!items.every((c) => c.dcSupplyId) && (
        <Field label="Gruppe">
          <GroupSelect value={common(items, (c) => c.groupId) ?? undefined} onChange={(g) => up((c) => void (c.groupId = g))} />
        </Field>
      )}
      <ItemStageField sheet={sheet} kind="cable" ids={items.map((c) => c.id)} />
      {lowVoltage && (
        <HelpScope place="lavvolt">
          <LowVoltageCableSection items={items} />
        </HelpScope>
      )}
      <Section
        title="Kabel"
        actions={
          typeKey ? (
            <button className="link small" onClick={() => showAllOfType('cable', typeKey)} title={`Markér alle ${cableTypeLabel(typeKey)} og nedton resten af tegningen`} data-testid="find-all-cables">
              Find alle {cableTypeLabel(typeKey)}
            </button>
          ) : undefined
        }
      >
        <Field label="Standardkabel">
          <select
            value={presetId ?? ''}
            onChange={(e) => {
              const p = choices.find((x) => x.id === e.target.value);
              if (p) up((c) => void (c.spec = JSON.parse(JSON.stringify(p.spec))));
            }}
            onKeyDown={(e) => e.stopPropagation()}
            data-testid="cable-spec-preset"
          >
            <option value="">{spec ? cableSpecLabel(spec) + ' (tilpasset)' : '(forskellige)'}</option>
            {choices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Føringsvej">
          <Select
            value={routing}
            options={CABLE_ROUTINGS.map((r) => ({ value: r, label: r }))}
            onChange={(v) =>
              up((c) => {
                c.routing = v;
                c.installMethod = ROUTING_DEFAULT_METHOD[v];
                c.fastening.method = ROUTING_DEFAULT_FASTENING[v];
              })
            }
          />
        </Field>
        <CableRouteSection items={items} sheet={sheet} />
        {routing === 'i jord' && (
          <div className="row2">
            <Field label="Dybde under terræn" hint="BEK 1082 § 41">
              <NumberInput value={common(items, (c) => c.burialDepthMm)} unit="mm" allowEmpty min={0} onChange={(v) => up((c) => void (c.burialDepthMm = v))} />
            </Field>
            <Field label="Beskyttelse">
              <Select
                value={common(items, (c) => c.groundProtection) ?? ''}
                options={[
                  { value: '', label: '—' },
                  { value: 'rør', label: 'Rør' },
                  { value: 'U-profil', label: 'U-profil' },
                  { value: 'dækplade', label: 'Dækplade' },
                  { value: 'markeringsbånd', label: 'Kun markeringsbånd' },
                  { value: 'ingen', label: 'Ingen' },
                ]}
                onChange={(v) => up((c) => void (c.groundProtection = (v || undefined) as Cable['groundProtection']))}
              />
            </Field>
          </div>
        )}
      </Section>
      <CableFacts items={items} sheet={sheet} totalMm={total} />
      <MoreFields id="kabel" filled={filledCableFields(items)}>
        <Section title="Kabeltype">
          <div className="row2">
            <Field label="Type">
              <input
                list="cable-types"
                value={common(items, (c) => c.spec.type) ?? ''}
                onChange={(e) => up((c) => void (c.spec.type = e.target.value))}
                onKeyDown={(e) => e.stopPropagation()}
              />
              <datalist id="cable-types">
                {CABLE_TYPES.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </Field>
            <Field label="Ledere">
              <NumberInput value={common(items, (c) => c.spec.cores)} min={1} max={61} onChange={(v) => up((c) => void (c.spec.cores = v ?? 3))} />
            </Field>
          </div>
          <div className="row2">
            <Field label="Tværsnit">
              <Select
                value={common(items, (c) => c.spec.crossSectionMm2)}
                options={CROSS_SECTIONS.map((x) => ({ value: x, label: `${x.toLocaleString('da-DK')} mm²` }))}
                onChange={(v) => up((c) => void (c.spec.crossSectionMm2 = v))}
              />
            </Field>
            <Field label="Leder">
              <Select
                value={common(items, (c) => c.spec.conductor)}
                options={[
                  { value: 'Cu', label: 'Kobber (Cu)' },
                  { value: 'Al', label: 'Aluminium (Al)' },
                ]}
                onChange={(v) => up((c) => void (c.spec.conductor = v))}
              />
            </Field>
          </div>
          <div className="row2">
            <Field label="Art">
              <Select
                value={common(items, (c) => c.spec.kind)}
                options={(['stærkstrøm', 'data', 'antenne', 'svagstrøm'] as const).map((k) => ({ value: k, label: k }))}
                onChange={(v) => up((c) => void (c.spec.kind = v))}
              />
            </Field>
            <Field label="Beskyttelsesleder">
              <Check checked={!!common(items, (c) => c.spec.hasEarth)} onChange={(v) => up((c) => void (c.spec.hasEarth = v))} label="Med PE (G)" />
            </Field>
          </div>
          <CableDiameterField items={items} sheet={sheet} />
        </Section>
        <Section title="Føring og fastgørelse">
          <Field label="Installationsmetode" hint="Referencemetode til strømværdi (DS/HD 60364-5-52)">
            <Select
              value={common(items, (c) => c.installMethod)}
              options={INSTALL_METHODS.map((m) => ({ value: m.id, label: m.label }))}
              onChange={(v) => up((c) => void (c.installMethod = v))}
            />
          </Field>
          <Field label="Fastgørelse">
            <Select
              value={fastening}
              options={FASTENING_METHODS.map((m) => ({ value: m, label: m }))}
              onChange={(v) => up((c) => void (c.fastening.method = v))}
            />
          </Field>
          {fastening !== 'ingen (i rør/kanal)' && (
            <div className="row2">
              <Field label="Afstand vandret">
                <NumberInput
                  value={common(items, (c) => c.fastening.horizontalSpacingMm)}
                  unit="mm"
                  allowEmpty
                  min={0}
                  placeholder={String(spacing.h)}
                  onChange={(v) => up((c) => void (c.fastening.horizontalSpacingMm = v))}
                />
              </Field>
              <Field label="Afstand lodret">
                <NumberInput
                  value={common(items, (c) => c.fastening.verticalSpacingMm)}
                  unit="mm"
                  allowEmpty
                  min={0}
                  placeholder={String(spacing.v)}
                  onChange={(v) => up((c) => void (c.fastening.verticalSpacingMm = v))}
                />
              </Field>
            </div>
          )}
          <Field label="Føringshøjde" hint="Højde over gulv for den vandrette føring. Kablet går lodret herfra til symbolerne.">
            <NumberInput
              value={common(items, (c) => c.routeHeightMm)}
              unit="mm"
              allowEmpty
              placeholder={routing ? String(Math.round(cableRouteHeight({ routing } as Cable, settings, sheet))) : 'standard'}
              onChange={(v) => up((c) => void (c.routeHeightMm = v))}
            />
          </Field>
          <Check
            checked={!!common(items, (c) => c.inThermalInsulation)}
            onChange={(v) => up((c) => void (c.inThermalInsulation = v || undefined))}
            label="Ført i/omgivet af varmeisolering"
          />
          <div className="row2">
            <Field label="Omgivelsestemp.">
              <NumberInput
                value={common(items, (c) => c.ambientTempC)}
                unit="°C"
                allowEmpty
                placeholder="30"
                onChange={(v) => up((c) => void (c.ambientTempC = v))}
              />
            </Field>
            <Field label="Samlet førte kredse">
              <NumberInput
                value={common(items, (c) => c.groupedCircuits)}
                allowEmpty
                min={1}
                placeholder="1"
                onChange={(v) => up((c) => void (c.groupedCircuits = v))}
              />
            </Field>
          </div>
        </Section>
        {items.length === 1 && items[0].spec.kind === 'stærkstrøm' && <CableIzInfo cable={items[0]} sheet={sheet} />}
        <Section title="Længde">
          {one ? (
            <table className="kv">
              <tbody>
                <tr>
                  <td>Målt på tegning</td>
                  <td>{formatMeters(one.planMm)}</td>
                </tr>
                {!one.overridden && (
                  <>
                    <tr>
                      <td>{one.verticalFromHeights ? 'Lodret op/ned til symboler' : 'Lodret tillæg'}</td>
                      <td>{formatMeters(one.verticalMm)}</td>
                    </tr>
                    <tr>
                      <td>Spild ({settings.wastePercent} %)</td>
                      <td>{formatMeters(one.wasteMm)}</td>
                    </tr>
                  </>
                )}
                <tr className="total">
                  <td>I alt</td>
                  <td>{formatMeters(one.totalMm)}</td>
                </tr>
              </tbody>
            </table>
          ) : (
            <p>
              I alt: <b>{formatMeters(total)}</b>
            </p>
          )}
          <div className="row2">
            <Field label="Fast lodret tillæg">
              <NumberInput
                value={common(items, (c) => c.verticalAllowanceMm)}
                unit="mm"
                allowEmpty
                min={0}
                placeholder="beregnet"
                onChange={(v) => up((c) => void (c.verticalAllowanceMm = v))}
              />
            </Field>
            <Field label="Fast længde">
              <NumberInput
                value={common(items, (c) => c.lengthOverrideM)}
                unit="m"
                allowEmpty
                min={0}
                placeholder="beregnet"
                onChange={(v) => up((c) => void (c.lengthOverrideM = v))}
              />
            </Field>
          </div>
        </Section>
        <Field label="Betegnelse">
          <TextInput value={common(items, (c) => c.label) ?? ''} onChange={(v) => up((c) => void (c.label = v))} placeholder={spec ? cableSpecLabel(spec) : ''} />
        </Field>
        <Field label="Noter">
          <TextInput value={common(items, (c) => c.notes) ?? ''} onChange={(v) => up((c) => void (c.notes = v || undefined))} multiline />
        </Field>
      </MoreFields>
      {items.length === 1 && <p className="muted small">Dobbeltklik på kablet for at indsætte et knækpunkt. Alt+klik på et knækpunkt fjerner det.</p>}
    </>
  );
}

/** Det, man oftest vil vide: længden og om sikringen passer til kablet. Udregningen står under "Flere felter". */
function CableFacts({ items, sheet, totalMm }: { items: Cable[]; sheet: Sheet; totalMm: number }) {
  const groups = useProject((s) => s.project.groups);
  const tables = useTables();
  const cable = items.length === 1 && items[0].spec.kind === 'stærkstrøm' ? items[0] : null;
  const g = cable ? groups.find((x) => x.id === cable.groupId) : undefined;
  const iz = cable ? cableIz(cable, sheet.id, g, tablesFrom(tables)).iz : null;
  const fuse = g && g.protection.type !== 'ingen' ? g.protection.ratingA : null;
  const over = iz !== null && fuse !== null && fuse > iz;
  return (
    <table className="kv" data-testid="cable-facts">
      <tbody>
        <tr>
          <td>{items.length === 1 ? 'Længde med spild' : `Længde i alt (${items.length} kabler)`}</td>
          <td>{formatMeters(totalMm)}</td>
        </tr>
        {iz !== null && (
          <tr>
            <td>{fuse !== null ? 'Kablet tåler / gruppens sikring' : 'Kablet tåler'}</td>
            <td className={over ? 'warn' : undefined}>
              {formatNumber(iz, 1)} A{fuse !== null ? ` / ${fuse} A` : ''}
              {over ? ' – for stor!' : ''}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

export function CableIzInfo({ cable, sheet }: { cable: Cable; sheet: Sheet }) {
  const groups = useProject((s) => s.project.groups);
  const tables = useTables();
  const g = groups.find((x) => x.id === cable.groupId);
  const r = cableIz(cable, sheet.id, g, tablesFrom(tables));
  const fmt = (n: number | null, d = 1) => (n === null ? '–' : n.toLocaleString('da-DK', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const over = g && r.iz !== null && g.protection.type !== 'ingen' && g.protection.ratingA > r.iz;
  return (
    <Section title="Strømværdi">
      <table className="kv">
        <tbody>
          <tr>
            <td>
              Iz₀ ({r.insulation}, {r.loaded} belastede, metode {r.method})
            </td>
            <td>{fmt(r.iz0)} A</td>
          </tr>
          <tr>
            <td>Korrektion temp. × samlet × isolering</td>
            <td>
              {fmt(r.kTemp, 2)} × {fmt(r.kGroup, 2)} × {fmt(r.kInsulation, 2)}
            </td>
          </tr>
          <tr className="total">
            <td>Iz</td>
            <td className={over ? 'warn' : undefined}>{fmt(r.iz)} A</td>
          </tr>
          {g && (
            <tr>
              <td>Gruppens sikring</td>
              <td className={over ? 'warn' : undefined}>
                {g.protection.ratingA} A{over ? ' – for stor!' : ''}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {r.notes.length > 0 && <p className="muted small">{r.notes.join(' ')}</p>}
      <Field label="Isolation">
        <Select
          value={cable.spec.insulation ?? ''}
          options={[
            { value: '', label: `(automatisk: ${insulationOf({ ...cable, spec: { ...cable.spec, insulation: undefined } })})` },
            { value: 'PVC', label: 'PVC (70 °C)' },
            { value: 'XLPE', label: 'PEX/XLPE (90 °C)' },
          ]}
          onChange={(v) =>
            updateItems<Cable>('cable', [cable.id], (c) => {
              if (v) c.spec.insulation = v as 'PVC' | 'XLPE';
              else delete c.spec.insulation;
            })
          }
        />
      </Field>
      <p className="muted small">Tabelværdier fra DS/HD 60364-5-52 – se Fil → Tabelværdier for status.</p>
    </Section>
  );
}
