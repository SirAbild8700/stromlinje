import { cableTypeKey, cableTypeLabel } from '../filter/filter';
import { cableChoices } from '../catalog/catalog';
import { CatalogSection } from './CatalogSection';
import { useCatalog } from '../catalog/store';
import type { Draft } from 'immer';
import { formatM, planWallLock, setPlanWall, usePlanDialog } from '../plan/actions';
import {
  assignGroupToSelection,
  deleteSelection,
  importUnderlayCmd,
  removeUnderlayCmd,
  showAllOfType,
} from '../app/commands';
import { cableLength } from '../model/cable';
import {
  CABLE_PRESETS,
  CABLE_ROUTINGS,
  CABLE_TYPES,
  CROSS_SECTIONS,
  FASTENING_METHODS,
  INSTALL_METHODS,
  IP_RATINGS,
  ROOM_TYPES,
  ROOM_TYPE_LABEL,
  ROUTING_DEFAULT_FASTENING,
  ROUTING_DEFAULT_METHOD,
  WALL_KINDS,
  cableSpecLabel,
} from '../model/catalog';
import { dist, formatMeters, formatNumber, polygonArea, polylineLength } from '../model/geometry';
import { cableIz, insulationOf, typicalPct, typicalPowerW } from '../calc/dimension';
import { tablesFrom, useTables } from '../calc/tables';
import { OPENING_DEFAULTS, cableRouteHeight, sheetElevation } from '../model/heights';
import { clampOpeningsOnWall, syncCablesToDevice } from '../model/ops';
import type { Cable, Device, Dimension, FurnitureRun, ItemKind, Opening, Room, Sheet, TextNote, Wall } from '../model/types';
import { DeviceFurnitureSection, FurnitureProps } from './FurnitureSection';
import { clampOpeningOffset, wallFrame } from '../model/walls';
import { draftSheet, findSheet, useProject } from '../store/projectStore';
import { useEditor, type PropsTab } from '../store/editorStore';
import { SYMBOL_CATEGORIES, SYMBOLS, getSymbol } from '../symbols/library';
import { SymbolIcon } from '../canvas/render/SymbolGlyph';
import { Check, Field, NumberInput, Section, Select, TextInput } from './fields';
import { SmartSection } from './SmartSection';
import { productsForHost } from '../smart/catalog';
import { controllersOf } from '../smart/links';
import { isPowerCable, profileOf } from '../wiring/terminals';
import { useSimulation } from '../wiring/useWiring';
import { SwitchControlsSection, WiringSection } from './WiringDialog';
import { AssemblySection } from './AssemblySection';
import { DeviceRoofSection, RoofSection } from './RoofSection';
import { CableDiameterField, CableRouteSection, useDefaultSpacing } from './CableRouteSection';
import { hasAssembly, standardKit } from '../assembly/catalog';
import { assemblyIssues, combine, comboMembers, repairCombos } from '../assembly/check';
import { LowVoltageCableSection, LowVoltageDeviceSection } from './LowVoltageSection';
import { AutoHelp, HelpScope } from '../help/HelpTip';

type Coll = 'walls' | 'openings' | 'rooms' | 'devices' | 'cables' | 'texts' | 'dimensions' | 'furniture';
const COLL: Record<ItemKind, Coll> = {
  wall: 'walls',
  opening: 'openings',
  room: 'rooms',
  device: 'devices',
  cable: 'cables',
  text: 'texts',
  dimension: 'dimensions',
  furniture: 'furniture',
};
const KIND_LABEL: Record<ItemKind, [string, string]> = {
  wall: ['Væg', 'vægge'],
  opening: ['Åbning', 'åbninger'],
  room: ['Rum', 'rum'],
  device: ['Symbol', 'symboler'],
  cable: ['Kabel', 'kabler'],
  text: ['Tekst', 'tekster'],
  dimension: ['Mål', 'mål'],
  furniture: ['Inventar', 'inventar'],
};

function useSheet(): Sheet | undefined {
  const project = useProject((s) => s.project);
  const id = useEditor((s) => s.activeSheetId);
  return findSheet(project, id);
}

function updateSheet(fn: (s: Draft<Sheet>) => void) {
  const id = useEditor.getState().activeSheetId;
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, id);
    if (s) fn(s);
  });
}

function updateItems<T>(kind: ItemKind, ids: string[], fn: (item: Draft<T>, s: Draft<Sheet>) => void) {
  const set = new Set(ids);
  updateSheet((s) => {
    for (const it of (s as any)[COLL[kind]] as Draft<T & { id: string }>[]) if (set.has(it.id)) fn(it as Draft<T>, s);
  });
}

/** Fælles værdi for flere elementer – undefined hvis de er forskellige. */
function common<T, V>(items: T[], get: (t: T) => V): V | undefined {
  if (items.length === 0) return undefined;
  const v = get(items[0]);
  return items.every((i) => JSON.stringify(get(i)) === JSON.stringify(v)) ? v : undefined;
}

export function PropertiesPanel() {
  const sheet = useSheet();
  const selection = useEditor((s) => s.selection);
  if (!sheet) return null;
  if (selection.length === 0)
    return (
      <HelpScope place="ark">
        <SheetProperties sheet={sheet} />
      </HelpScope>
    );
  const kinds = new Set(selection.map((r) => r.kind));
  const ids = selection.map((r) => r.id);
  if (kinds.size > 1) return <MixedProperties sheet={sheet} />;
  const kind = [...kinds][0];
  const items = (((sheet as any)[COLL[kind]] ?? []) as { id: string }[]).filter((x) => ids.includes(x.id));
  if (items.length === 0) return null;
  const [one, many] = KIND_LABEL[kind];
  const title = items.length === 1 ? one : `${items.length} ${many}`;
  return (
    <div className="props">
      <div className="props-title">
        <h3>{title}</h3>
        <button className="danger small" onClick={deleteSelection} title="Slet (Delete)">
          Slet
        </button>
      </div>
      {kind === 'device' && (
        <HelpScope place="symbol">
          <DeviceProps items={items as Device[]} sheet={sheet} />
        </HelpScope>
      )}
      {kind === 'cable' && (
        <HelpScope place="kabel">
          <CableProps items={items as Cable[]} sheet={sheet} />
        </HelpScope>
      )}
      {kind === 'wall' && (
        <HelpScope place="væg">
          <WallProps items={items as Wall[]} sheet={sheet} />
        </HelpScope>
      )}
      {kind === 'opening' && (
        <HelpScope place="åbning">
          <OpeningProps items={items as Opening[]} sheet={sheet} />
        </HelpScope>
      )}
      {kind === 'room' && (
        <HelpScope place="rum">
          <RoomProps items={items as Room[]} sheet={sheet} />
        </HelpScope>
      )}
      {kind === 'text' && <TextProps items={items as TextNote[]} />}
      {kind === 'dimension' && <DimensionProps items={items as Dimension[]} />}
      {kind === 'furniture' && (
        <HelpScope place="inventar">
          <FurnitureProps items={items as FurnitureRun[]} sheet={sheet} />
        </HelpScope>
      )}
    </div>
  );
}

function GroupSelect({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const groups = useProject((s) => s.project.groups);
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} onKeyDown={(e) => e.stopPropagation()}>
      <option value="">(ingen gruppe)</option>
      {groups.map((g) => (
        <option key={g.id} value={g.id}>
          {g.number} – {g.name}
        </option>
      ))}
    </select>
  );
}

function MixedProperties({ sheet }: { sheet: Sheet }) {
  const selection = useEditor((s) => s.selection);
  const counts = new Map<ItemKind, number>();
  selection.forEach((r) => counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1));
  const hasGroupables = selection.some((r) => r.kind === 'device' || r.kind === 'cable');
  const groupIds = selection
    .map((r) =>
      r.kind === 'device'
        ? sheet.devices.find((d) => d.id === r.id)?.groupId
        : r.kind === 'cable'
          ? sheet.cables.find((c) => c.id === r.id)?.groupId
          : null,
    )
    .filter((x) => x !== null);
  const sameGroup = groupIds.every((g) => g === groupIds[0]) ? groupIds[0] : undefined;
  return (
    <div className="props">
      <div className="props-title">
        <h3>{selection.length} elementer</h3>
        <button className="danger small" onClick={deleteSelection}>
          Slet
        </button>
      </div>
      <p className="muted">
        {[...counts.entries()].map(([k, n]) => `${n} ${n === 1 ? KIND_LABEL[k][0].toLowerCase() : KIND_LABEL[k][1]}`).join(', ')}
      </p>
      {hasGroupables && (
        <Field label="Gruppe (symboler og kabler)">
          <GroupSelect value={sameGroup ?? undefined} onChange={assignGroupToSelection} />
        </Field>
      )}
    </div>
  );
}

// --- Symboler -------------------------------------------------------------------

function DeviceProps({ items, sheet }: { items: Device[]; sheet: Sheet }) {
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
      <div className="props-tabs" role="tablist" data-testid="props-tabs">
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
            <Field label="Antal">
              <NumberInput value={common(items, (d) => d.props.quantity)} allowEmpty min={0} onChange={(v) => upProp('quantity', v)} />
            </Field>
          </div>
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
            <Field label="Effekt, maks.">
              <NumberInput value={common(items, (d) => d.props.powerW)} unit="W" allowEmpty min={0} onChange={(v) => upProp('powerW', v)} />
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
          <DeviceRoofSection items={items} sheet={sheet} />
          <DeviceFurnitureSection items={items} sheet={sheet} />
          {lowVoltage && (
            <HelpScope place="lavvolt">
              <LowVoltageDeviceSection items={items} sheet={sheet} />
            </HelpScope>
          )}
          <Field label="Noter">
            <TextInput value={common(items, (d) => d.props.notes) ?? ''} onChange={(v) => upProp('notes', v || undefined)} multiline />
          </Field>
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

/** Det alvorligste niveau (til prikken på en fane). */
function worstLevel(levels: string[]): string | null {
  return levels.includes('fejl') ? 'fejl' : levels.includes('advarsel') ? 'advarsel' : levels.length ? 'info' : null;
}

/** Typisk effekt: tom = maks. × procent fra Tabelværdier → "Typisk effekt". */
function TypicalPowerField({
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

// --- Kabler ---------------------------------------------------------------------

function CableProps({ items, sheet }: { items: Cable[]; sheet: Sheet }) {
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
        <CableRouteSection items={items} sheet={sheet} />
        <Field label="Føringshøjde" hint="Højde over gulv for den vandrette føring. Kablet går lodret herfra til symbolerne.">
          <NumberInput
            value={common(items, (c) => c.routeHeightMm)}
            unit="mm"
            allowEmpty
            placeholder={routing ? String(Math.round(cableRouteHeight({ routing } as Cable, settings, sheet))) : 'standard'}
            onChange={(v) => up((c) => void (c.routeHeightMm = v))}
          />
        </Field>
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
      {items.length === 1 && <p className="muted small">Dobbeltklik på kablet for at indsætte et knækpunkt. Alt+klik på et knækpunkt fjerner det.</p>}
    </>
  );
}

function CableIzInfo({ cable, sheet }: { cable: Cable; sheet: Sheet }) {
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

// --- Vægge og åbninger ------------------------------------------------------------

function WallProps({ items, sheet }: { items: Wall[]; sheet: Sheet }) {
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

function OpeningProps({ items, sheet }: { items: Opening[]; sheet: Sheet }) {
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

// --- Rum, tekst, mål ---------------------------------------------------------------

function RoomProps({ items, sheet }: { items: Room[]; sheet: Sheet }) {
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

function TextProps({ items }: { items: TextNote[] }) {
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

function DimensionProps({ items }: { items: Dimension[] }) {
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

function SheetProperties({ sheet }: { sheet: Sheet }) {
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
