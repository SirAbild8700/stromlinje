import { unitDevice } from '../assembly/units';
import type { Draft } from 'immer';
import { BUS_TYPES, CONTROLLER_TYPES } from '../model/catalog';
import type { BusType, Cable, Device, Sheet } from '../model/types';
import { deviceCurrentA, isControllerSymbol } from '../calc/dc';
import { useDcCalcs } from '../pages/useCalc';
import { draftSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { getSymbol } from '../symbols/library';
import { getProduct } from '../smart/catalog';
import { Field, NumberInput, Section, Select, TextInput } from './fields';

const fmt = (n: number, d = 2) => n.toLocaleString('da-DK', { maximumFractionDigits: d });

function updateSheetItems<T extends { id: string }>(coll: 'devices' | 'cables', ids: string[], fn: (x: Draft<T>, s: Draft<Sheet>) => void) {
  const sheetId = useEditor.getState().activeSheetId;
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, sheetId);
    if (!s) return;
    for (const x of s[coll] as unknown as Draft<T>[]) if (ids.includes((x as { id: string }).id)) fn(x, s);
  });
}

function common<T, V>(items: T[], get: (t: T) => V): V | undefined {
  if (!items.length) return undefined;
  const v = get(items[0]);
  return items.every((i) => get(i) === v) ? v : undefined;
}

const devName = (d: Device) => d.label || getSymbol(d.symbolId).name;

function SupplySelect({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const supplies = useProject((s) => s.project.dcSupplies) ?? [];
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} onKeyDown={(e) => e.stopPropagation()} data-testid="dc-supply-select">
      <option value="">(ingen forsyning)</option>
      {supplies.map((x) => (
        <option key={x.id} value={x.id}>
          {x.name} – {fmt(x.outputV)} V DC
        </option>
      ))}
    </select>
  );
}

/** Lavvolt-oplysninger for sensorer og styringer. */
export function LowVoltageDeviceSection({ items, sheet }: { items: Device[]; sheet: Sheet }) {
  const calcs = useDcCalcs();
  const supplies = useProject((s) => s.project.dcSupplies) ?? [];
  const ids = items.map((d) => d.id);
  const up = (fn: (d: Draft<Device>, s: Draft<Sheet>) => void) => updateSheetItems<Device>('devices', ids, fn);
  const one = items.length === 1 ? items[0] : null;
  const sym = one ? getSymbol(one.symbolId) : null;
  const isCtl = !!one && isControllerSymbol(one.symbolId);
  const res = one?.dcSupplyId ? calcs.get(one.dcSupplyId)?.devices.find((x) => x.deviceId === one.id) : undefined;
  const psu = one?.dcSupplyId ? supplies.find((x) => x.id === one.dcSupplyId) : undefined;
  const controllers = sheet.devices.filter((d) => isControllerSymbol(d.symbolId) && !ids.includes(d.id));
  const sensors = one ? sheet.devices.filter((d) => d.controllerId === one.id) : [];
  // Shelly-moduler, der bruger symbolet som indgang
  const shellyInputs = one
    ? sheet.devices.flatMap((h) =>
        (h.smart ?? []).flatMap((m) =>
          m.inputs.map((inp, i) => (inp.switchDeviceId && unitDevice(inp.switchDeviceId) === one.id ? `${getProduct(m.productId).name} i ${devName(h)}, indgang ${i + 1}` : null)).filter((x): x is string => !!x),
        ),
      )
    : [];
  return (
    <Section title="Lavvolt">
      <Field label="Forsyning">
        <SupplySelect
          value={common(items, (d) => d.dcSupplyId)}
          onChange={(v) =>
            up((d) => {
              d.dcSupplyId = v;
              if (v) d.groupId = undefined;
            })
          }
        />
      </Field>
      <div className="row2">
        <Field label="Strømforbrug" hint={sym?.defaults?.currentMa !== undefined ? `Standard ${sym.defaults.currentMa} mA` : undefined}>
          <NumberInput
            value={common(items, (d) => d.props.currentMa)}
            unit="mA"
            allowEmpty
            min={0}
            onChange={(v) =>
              up((d) => {
                if (v === undefined) delete d.props.currentMa;
                else d.props.currentMa = v;
              })
            }
          />
        </Field>
        <Field label="Mindste spænding" hint="Fra databladet">
          <NumberInput
            value={common(items, (d) => d.props.minVoltageV)}
            unit="V"
            allowEmpty
            min={0}
            onChange={(v) =>
              up((d) => {
                if (v === undefined) delete d.props.minVoltageV;
                else d.props.minVoltageV = v;
              })
            }
          />
        </Field>
      </div>
      {one && psu && (
        <p className={'lv-result' + (res?.voltageV !== null && res?.minV !== null && res && res.voltageV! < res.minV! ? ' bad' : '')} data-testid="lv-result">
          {res && res.voltageV !== null ? (
            <>
              Spænding her: <b>{fmt(res.voltageV)} V</b> (fald {fmt(((psu.outputV - res.voltageV) / psu.outputV) * 100, 1)} %, {fmt(res.pathLengthM, 1)} m kabel fra tavlen) ·{' '}
              {fmt(deviceCurrentA(one) * 1000, 0)} mA
            </>
          ) : (
            <>Ikke forbundet til tavlen med et kabel fra {psu.name} – tegn kablet fra tavlen (eller fra en anden enhed på samme forsyning).</>
          )}
        </p>
      )}
      {one && !isCtl && (
        <>
          <div className="row2">
            <Field label="Tilsluttet styring">
              <Select
                value={one.controllerId ?? ''}
                options={[{ value: '', label: '(ingen)' }, ...controllers.map((c) => ({ value: c.id, label: devName(c) + (c.props.controllerType ? ` (${c.props.controllerType})` : '') }))]}
                onChange={(v) => up((d) => void (d.controllerId = v || undefined))}
              />
            </Field>
            <Field label="Port/indgang" hint="Fx GPIO4, DI3 eller 1-Wire">
              <TextInput value={one.props.port ?? ''} onChange={(v) => up((d) => void (d.props.port = v.trim() || undefined))} />
            </Field>
          </div>
          <button className="small" onClick={() => useEditor.getState().set({ smartPick: { hostId: one.id, moduleId: '', target: 'styring', index: 0 }, statusMessage: 'Klik på styringen på tegningen (Esc annullerer).' })}>
            Vælg styring på tegningen
          </button>
          {shellyInputs.map((t) => (
            <p key={t} className="muted small">
              Indgang på {t}.
            </p>
          ))}
        </>
      )}
      {one && isCtl && (
        <>
          <Field label="Type">
            <input
              list="controller-types"
              value={one.props.controllerType ?? ''}
              placeholder="fx ESP32"
              onChange={(e) => up((d) => void (d.props.controllerType = e.target.value || undefined))}
              onKeyDown={(e) => e.stopPropagation()}
            />
            <datalist id="controller-types">
              {CONTROLLER_TYPES.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </Field>
          <div className="lv-sensors">
            <div className="field-label">Tilsluttede sensorer ({sensors.length})</div>
            <ul>
              {sensors.map((s) => (
                <li key={s.id}>
                  <span>
                    {devName(s)}
                    {s.props.port ? <span className="muted"> · {s.props.port}</span> : null}
                  </span>
                  <button
                    className="small"
                    title="Fjern forbindelsen"
                    onClick={() => updateSheetItems<Device>('devices', [s.id], (d) => void (d.controllerId = undefined))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            <button className="small" onClick={() => useEditor.getState().set({ smartPick: { hostId: one.id, moduleId: '', target: 'sensor', index: 0 }, statusMessage: 'Klik på en sensor på tegningen (Esc annullerer).' })}>
              + Tilslut sensor på tegningen
            </button>
          </div>
        </>
      )}
    </Section>
  );
}

/** Lavvolt-/signalkabler: forsyning, bus og beregning. */
export function LowVoltageCableSection({ items }: { items: Cable[] }) {
  const calcs = useDcCalcs();
  const ids = items.map((c) => c.id);
  const up = (fn: (c: Draft<Cable>) => void) => updateSheetItems<Cable>('cables', ids, fn);
  const one = items.length === 1 ? items[0] : null;
  const res = one?.dcSupplyId ? calcs.get(one.dcSupplyId)?.cables.find((x) => x.cableId === one.id) : undefined;
  return (
    <Section title="Lavvolt og signal">
      <div className="row2">
        <Field label="Fører strøm fra">
          <SupplySelect
            value={common(items, (c) => c.dcSupplyId)}
            onChange={(v) =>
              up((c) => {
                c.dcSupplyId = v;
                if (v) c.groupId = undefined;
              })
            }
          />
        </Field>
        <Field label="Bus/signal">
          <Select
            value={common(items, (c) => c.bus) ?? ''}
            options={[{ value: '', label: '(intet)' }, ...BUS_TYPES.map((b) => ({ value: b, label: b }))]}
            onChange={(v) => up((c) => void (c.bus = (v || undefined) as BusType | undefined))}
          />
        </Field>
      </div>
      {res && (
        <p className={'lv-result' + (res.capacityA !== null && res.currentA > res.capacityA ? ' bad' : '')} data-testid="lv-cable-result">
          {res.inTree ? (
            <>
              Strøm <b>{fmt(res.currentA)} A</b> · fald {fmt(res.dropV)} V over {fmt(res.lengthM, 1)} m
              {res.capacityA !== null ? ` · lederen tåler ca. ${fmt(res.capacityA, 1)} A` : ''}
            </>
          ) : (
            <>Kablet ligger ikke på vejen fra tavlen til en enhed – tjek at det er forbundet i begge ender.</>
          )}
        </p>
      )}
    </Section>
  );
}
