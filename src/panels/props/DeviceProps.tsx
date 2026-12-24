/** Egenskaber for symboler (faner Generelt | Komponenter | Ledere | Smarthome | Vare). */
import { CatalogSection } from '../CatalogSection';
import type { Draft } from 'immer';
import { showAllOfType } from '../../app/commands';
import { IP_RATINGS } from '../../model/catalog';
import { typicalPct, typicalPowerW } from '../../calc/dimension';
import { tablesFrom, useTables } from '../../calc/tables';
import { syncCablesToDevice } from '../../model/ops';
import type { Device, Sheet } from '../../model/types';
import { DeviceFurnitureSection } from '../FurnitureSection';
import { useEditor, type PropsTab } from '../../store/editorStore';
import { SYMBOL_CATEGORIES, SYMBOLS, getSymbol } from '../../symbols/library';
import { SymbolIcon } from '../../canvas/render/SymbolGlyph';
import { Check, Field, NumberInput, Section, Select, TextInput } from '../fields';
import { SmartSection } from '../SmartSection';
import { productsForHost } from '../../smart/catalog';
import { controllersOf } from '../../smart/links';
import { isPowerCable, profileOf } from '../../wiring/terminals';
import { useSimulation } from '../../wiring/useWiring';
import { SwitchControlsSection, WiringSection } from '../WiringDialog';
import { AssemblySection } from '../AssemblySection';
import { DeviceRoofSection } from '../RoofSection';
import { hasAssembly, standardKit } from '../../assembly/catalog';
import { assemblyIssues, combine, comboMembers, repairCombos } from '../../assembly/check';
import { LowVoltageDeviceSection } from '../LowVoltageSection';
import { AutoHelp, HelpScope } from '../../help/HelpTip';
import { updateItems, common, GroupSelect, worstLevel } from './shared';
import { ItemStageField } from '../StagesSection';
import { filledDeviceFields } from '../filledFields';
import { MoreFields } from '../MoreFields';

export function DeviceProps({ items, sheet }: { items: Device[]; sheet: Sheet }) {
  const ids = items.map((i) => i.id);
  const up = (fn: (d: Draft<Device>, s: Draft<Sheet>) => void) => updateItems<Device>('device', ids, fn);
  const upProp = <K extends keyof Device['props']>(k: K, v: Device['props'][K]) =>
    up((d) => {
      if (v === undefined || v === '') delete d.props[k];
      else d.props[k] = v as any;
    });
  const symbolId = common(items, (d) => d.symbolId);
  const sym = symbolId ? getSymbol(symbolId) : null;
  const connected = sheet.cables.filter((c) => items.some((d) => d.id === c.fromDeviceId || d.id === c.toDeviceId));
  const lowVoltage = items.every((d) => getSymbol(d.symbolId).lowVoltage || d.dcSupplyId);
  const one = items.length === 1 ? items[0] : null;
  // Faner (v0.24): kun dem, der giver mening for symbolet. Den valgte huskes fra symbol til symbol.
  const remembered = useEditor((s) => s.propsTab);
  const { plan, sim } = useSimulation(sheet.id, true);
  const hasParts = items.some((d) => hasAssembly(d.symbolId));
  const hasWiring = !!one && profileOf(one) !== null;
  const hasSmart = !!one && (productsForHost(one.symbolId).length > 0 || controllersOf(sheet, one.id).length > 0 || !!one.smart?.length);
  const partsLevel = worstLevel(items.flatMap((d) => assemblyIssues(d, sheet).map((x) => x.level)));
  const wiringLevel = one ? worstLevel((sim?.issues ?? []).filter((x) => x.deviceIds?.includes(one.id)).map((x) => x.level)) : null;
  const tabs: { id: PropsTab; label: string; level?: string | null; title?: string }[] = [
    { id: 'generelt', label: 'Generelt', title: 'Symbol, gruppe, højde, effekt og placering' },
    ...(hasParts ? [{ id: 'komponenter' as const, label: 'Komponenter', level: partsLevel, title: 'Indsats, tangent, ramme og underlag' }] : []),
    ...(hasWiring ? [{ id: 'ledere' as const, label: 'Ledere', level: wiringLevel, title: 'Ledere, forbindelser og hvad afbryderen styrer' }] : []),
    ...(hasSmart ? [{ id: 'smart' as const, label: 'Smarthome', title: 'Shelly, Zigbee og andre moduler' }] : []),
    { id: 'vare', label: 'Vare', title: 'Vare fra kataloget, EL-nummer og produkt til materialelisten' },
  ];
  const tab: PropsTab = tabs.some((t) => t.id === remembered) ? remembered : 'generelt';
  const powerCables = one && plan ? [...sheet.cables, ...plan.links].filter((c) => isPowerCable(c) && (c.fromDeviceId === one.id || c.toDeviceId === one.id)).length : 0;
  return (
    <>
      {sym && (
        <div className="symbol-head">
          <SymbolIcon symbolId={sym.id} size={40} />
          <span>{sym.name}</span>
          <button className="link small find-all" onClick={() => showAllOfType('device', sym.id)} title={`Markér alle "${sym.name}" og nedton resten af tegningen`} data-testid="find-all-symbols">
            Find alle
          </button>
          <AutoHelp k="knap:Find alle" />
        </div>
      )}
      <div className="tabs fill props-tabs" role="tablist" data-testid="props-tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'on' : ''}
            title={t.title}
            data-testid={`props-tab-${t.id}`}
            onClick={() => useEditor.getState().set({ propsTab: t.id })}
          >
            {t.label}
            {t.level && t.level !== 'info' && <span className={`tab-dot ${t.level}`} aria-label={t.level} />}
          </button>
        ))}
      </div>
      {tab === 'generelt' && (
        <>
          <Field label="Symbol">
            <select
              value={symbolId ?? ''}
              onChange={(e) => {
                const def = getSymbol(e.target.value);
                up((d, s) => {
                  const changed = d.symbolId !== def.id;
                  d.symbolId = def.id;
                  if (def.defaults?.quantity !== undefined) d.props.quantity = def.defaults.quantity;
                  // Nyt symbol: nye dele (standardsættet) – en fælles ramme rettes til bagefter.
                  if (changed && (d.assembly || hasAssembly(def.id))) {
                    const kit = hasAssembly(def.id) ? standardKit(def.id) : undefined;
                    if (kit && d.assembly) kit.series = d.assembly.series;
                    const old = d.assembly;
                    const combo = old?.combo;
                    if (kit && combo) {
                      // Rammen/underlaget i den fælles ramme beholdes og tilpasses.
                      kit.parts = [...kit.parts.filter((p) => p.role !== 'ramme' && p.role !== 'underlag'), ...old!.parts.filter((p) => p.role === 'ramme' || p.role === 'underlag')];
                      kit.combo = { ...combo };
                    }
                    d.assembly = kit;
                    if (combo) {
                      if (kit) combine(s as Sheet, comboMembers(s as Sheet, combo.id).map((m) => m.id));
                      else repairCombos(s as Sheet);
                    }
                  }
                });
              }}
              onKeyDown={(e) => e.stopPropagation()}
            >
              {symbolId === undefined && <option value="">(forskellige)</option>}
              {SYMBOL_CATEGORIES.map((cat) => (
                <optgroup key={cat} label={cat}>
                  {SYMBOLS.filter((s) => s.category === cat).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          {!lowVoltage && (
            <Field label="Gruppe">
              <GroupSelect value={common(items, (d) => d.groupId) ?? undefined} onChange={(g) => up((d) => void (d.groupId = g))} />
            </Field>
          )}
          <ItemStageField sheet={sheet} kind="device" ids={items.map((d) => d.id)} />
          <Field label="Betegnelse" hint="Vises ved symbolet, fx 'S1' eller 'Køkken'">
            <TextInput value={common(items, (d) => d.label) ?? ''} onChange={(v) => up((d) => void (d.label = v))} />
          </Field>
          <div className="row2">
            <Field label="Montagehøjde">
              <NumberInput
                value={common(items, (d) => d.props.mountingHeightMm)}
                unit="mm"
                allowEmpty
                min={0}
                disabled={items.some((d) => (d.roofMount && d.roofMount !== 'ingen') || (d.furniturePlace && d.furniturePlace !== 'fri'))}
                onChange={(v) => upProp('mountingHeightMm', v)}
              />
            </Field>
            <Field label="Effekt, maks.">
              <NumberInput value={common(items, (d) => d.props.powerW)} unit="W" allowEmpty min={0} onChange={(v) => upProp('powerW', v)} />
            </Field>
          </div>
          <DeviceRoofSection items={items} sheet={sheet} />
          <DeviceFurnitureSection items={items} sheet={sheet} />
          {lowVoltage && (
            <HelpScope place="lavvolt">
              <LowVoltageDeviceSection items={items} sheet={sheet} />
            </HelpScope>
          )}
          <MoreFields id="symbol" filled={filledDeviceFields(items)}>
            <div className="row2">
              <Field label="Kapslingsklasse">
                <select
                  value={common(items, (d) => d.props.ipRating) ?? ''}
                  onChange={(e) => upProp('ipRating', e.target.value || undefined)}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <option value="">—</option>
                  {IP_RATINGS.map((ip) => (
                    <option key={ip}>{ip}</option>
                  ))}
                </select>
              </Field>
              <Field label="Antal">
                <NumberInput value={common(items, (d) => d.props.quantity)} allowEmpty min={0} onChange={(v) => upProp('quantity', v)} />
              </Field>
            </div>
            {!lowVoltage && <TypicalPowerField items={items} upProp={upProp} />}
            <div className="row2">
              <Field label="Rotation">
                <NumberInput
                  value={common(items, (d) => d.rotationDeg)}
                  unit="°"
                  onChange={(v) =>
                    up((d, s) => {
                      d.rotationDeg = (((v ?? 0) % 360) + 360) % 360;
                      syncCablesToDevice(s, d);
                    })
                  }
                />
              </Field>
              <Field label="Spejlet">
                <Check checked={!!common(items, (d) => d.mirrored)} onChange={(v) => up((d) => void (d.mirrored = v))} label="Spejlvend" />
              </Field>
            </div>
            {(symbolId?.startsWith('stik-') || !symbolId) && (
              <div className="row2">
                <Field label="Mærkestrøm (stikkontakt)" hint="BEK 1082 § 45 – tom: 13 A antages">
                  <Select
                    value={common(items, (d) => d.props.ratedCurrentA) ?? 0}
                    options={[
                      { value: 0, label: '(13 A antaget)' },
                      { value: 10, label: '10 A' },
                      { value: 13, label: '13 A' },
                      { value: 16, label: '16 A' },
                      { value: 32, label: '32 A' },
                    ]}
                    onChange={(v) => upProp('ratedCurrentA', v || undefined)}
                  />
                </Field>
                <Field label="Forsyning">
                  <Check checked={!!common(items, (d) => d.props.selv)} onChange={(v) => upProp('selv', v || undefined)} label="SELV/PELV" />
                </Field>
              </div>
            )}
            {symbolId && !symbolId.startsWith('stik-') && !lowVoltage && (
              <Check checked={!!common(items, (d) => d.props.selv)} onChange={(v) => upProp('selv', v || undefined)} label="Forsynet ved SELV/PELV (ekstra lav spænding)" />
            )}
            <Field label="Noter">
              <TextInput value={common(items, (d) => d.props.notes) ?? ''} onChange={(v) => upProp('notes', v || undefined)} multiline />
            </Field>
          </MoreFields>
          {items.length === 1 && (
            <p className="muted small">
              {connected.length === 0 ? 'Ingen kabler tilsluttet.' : `${connected.length} kabel${connected.length > 1 ? 'er' : ''} tilsluttet.`}
            </p>
          )}
        </>
      )}
      {tab === 'komponenter' && <AssemblySection items={items} sheet={sheet} />}
      {tab === 'ledere' && one && (
        <>
          <SwitchControlsSection device={one} sheet={sheet} />
          <WiringSection device={one} sheet={sheet} />
          {powerCables === 0 && (
            <p className="muted small" data-testid="wiring-empty">
              Ingen 230 V-kabler tilsluttet endnu. Tegn kabler til symbolet, så forbindes lederne automatisk – og kan rettes her bagefter.
            </p>
          )}
        </>
      )}
      {tab === 'smart' && one && (
        <HelpScope place="smart">
          <SmartSection device={one} sheet={sheet} />
        </HelpScope>
      )}
      {tab === 'vare' && (
        <>
          <CatalogSection items={items} />
          <Section title="Produkt (til materialeliste)">
            {items.every((d) => d.assembly) && <p className="muted small">Materialelisten bruger delene under Komponenter.</p>}
            <Field label="EL-nummer">
              <TextInput value={common(items, (d) => d.props.elNumber) ?? ''} onChange={(v) => upProp('elNumber', v.trim() || undefined)} placeholder="fx 1234567" />
            </Field>
            <Field label="Produkt">
              <TextInput
                value={common(items, (d) => d.props.productName) ?? ''}
                onChange={(v) => upProp('productName', v || undefined)}
                placeholder={sym?.materialName}
              />
            </Field>
          </Section>
        </>
      )}
    </>
  );
}

/** Typisk effekt: tom = maks. × procent fra Tabelværdier → "Typisk effekt". */
export function TypicalPowerField({
  items,
  upProp,
}: {
  items: Device[];
  upProp: (k: 'typicalPowerW', v: number | undefined) => void;
}) {
  const values = useTables((s) => s.values);
  const T = tablesFrom({ values, verified: {} });
  const symbolId = common(items, (d) => d.symbolId);
  const pct = symbolId ? typicalPct(symbolId, T) : null;
  const auto = items.length === 1 && items[0].props.typicalPowerW === undefined && items[0].props.powerW ? Math.round(typicalPowerW(items[0], T)) : null;
  return (
    <Field
      label="Typisk effekt"
      hint={`Gruppens belastning regnes af den typiske effekt (samtidighed).${pct !== null && pct < 100 ? ` Tom: ${pct} % af maks.` : ' Tom: som maks.'} Procenten rettes under Fil → Tabelværdier.`}
    >
      <NumberInput
        value={common(items, (d) => d.props.typicalPowerW)}
        unit="W"
        allowEmpty
        min={0}
        placeholder={auto !== null ? String(auto) : ''}
        onChange={(v) => upProp('typicalPowerW', v)}
      />
    </Field>
  );
}
