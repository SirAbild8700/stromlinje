import { extraUnits, FN_SHORT, unitDevice, unitUid } from '../assembly/units';
import { isSwitchProfile, unitsOf } from '../wiring/terminals';
import type { Draft } from 'immer';
import { newId } from '../model/ids';
import type { Device, Sheet, SmartModule } from '../model/types';
import { draftSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { getSymbol } from '../symbols/library';
import { getProduct, newModuleFor, productsForHost, useSmartProducts } from '../smart/catalog';
import { channelLimitW, channelLoad } from '../smart/check';
import { controllersOf } from '../smart/links';
import { Check, Field, Section, TextInput } from './fields';

function upModule(sheetId: string, hostId: string, moduleId: string, fn: (m: Draft<SmartModule>, host: Draft<Device>) => void) {
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, sheetId);
    const host = s?.devices.find((x) => x.id === hostId);
    const m = host?.smart?.find((x) => x.id === moduleId);
    if (host && m) fn(m, host);
  });
}

export function SmartSection({ device, sheet }: { device: Device; sheet: Sheet }) {
  useSmartProducts((s) => s.overrides);
  const pick = useEditor((s) => s.smartPick);
  const groups = useProject((s) => s.project.groups);
  const candidates = productsForHost(device.symbolId);
  const controllers = controllersOf(sheet, device.id);
  const modules = device.smart ?? [];
  if (candidates.length === 0 && controllers.length === 0) return null;

  const addModule = (productId: string) => {
    if (!productId) return;
    useProject.getState().mutate((d) => {
      const s = draftSheet(d, sheet.id);
      const host = s?.devices.find((x) => x.id === device.id);
      if (!host) return;
      host.smart = host.smart ?? [];
      host.smart.push(newModuleFor(productId, newId('smart')));
    });
  };
  const removeModule = (id: string) =>
    useProject.getState().mutate((d) => {
      const host = draftSheet(d, sheet.id)?.devices.find((x) => x.id === device.id);
      if (host?.smart) host.smart = host.smart.filter((m) => m.id !== id);
    });
  const startPick = (moduleId: string, target: 'last' | 'indgang', index: number) => {
    useEditor.getState().set({
      smartPick: { hostId: device.id, moduleId, target, index },
      tool: 'select',
      statusMessage:
        target === 'last'
          ? `Klik på den lampe/det udtag, kanal ${index + 1} skal styre (klik igen på et valgt symbol for at fjerne det). Esc annullerer.`
          : `Klik på den afbryder/det tryk, der skal være indgang ${index + 1}. Esc annullerer.`,
    });
  };
  const nameOf = (id: string) => {
    const d = sheet.devices.find((x) => x.id === unitDevice(id));
    if (!d) return 'slettet symbol';
    const uid = unitUid(id);
    const part = uid ? extraUnits(d).find((u) => u.uid === uid) : undefined;
    return `${getSymbol(d.symbolId).name}${d.label ? ` (${d.label})` : ''}${part ? ` – ${FN_SHORT[part.fn].toLowerCase()}` : ''}`;
  };
  /** Afbryderne i et symbol (ved en samlet komponent kan indgangen vælge hvilken). */
  const switchUnits = (id: string) => {
    const d = sheet.devices.find((x) => x.id === unitDevice(id));
    return d ? unitsOf(d).filter((u) => isSwitchProfile(u.profile)) : [];
  };

  return (
    <Section title="Smarthome">
      {controllers.length > 0 && (
        <p className="small smart-controlled">
          Styres af{' '}
          {controllers
            .map((c) => `${getProduct(c.module.productId).name}${c.module.name ? ` "${c.module.name}"` : ''} i ${getSymbol(c.host.symbolId).name.toLowerCase()}, kanal ${c.channel + 1}`)
            .join('; ')}
          .
        </p>
      )}
      {modules.map((m) => {
        const p = getProduct(m.productId);
        return (
          <div key={m.id} className="smart-module">
            <div className="smart-head">
              <b>{p.name}</b>
              <button className="danger small" onClick={() => removeModule(m.id)}>
                Fjern
              </button>
            </div>
            <Field label="Navn (i appen)">
              <TextInput value={m.name ?? ''} placeholder="fx Stue loft" onChange={(v) => upModule(sheet.id, device.id, m.id, (x) => void (x.name = v || undefined))} />
            </Field>
            {p.needsNeutral && p.mount === 'indbygning' && (
              <Check
                checked={!!m.neutralAvailable}
                onChange={(v) => upModule(sheet.id, device.id, m.id, (x) => void (x.neutralAvailable = v || undefined))}
                label="Der er nul (N) i dåsen"
              />
            )}
            {m.channels.map((ch, i) => {
              const l = channelLoad(sheet, m, i);
              const lim = channelLimitW(p, l.lighting);
              const over = lim !== null && l.watts > lim;
              const active = pick?.moduleId === m.id && pick.target === 'last' && pick.index === i;
              return (
                <div key={i} className="smart-row">
                  <span className="smart-label">Kanal {i + 1}</span>
                  <div className="smart-chips">
                    {ch.loadDeviceIds.length === 0 && <span className="muted small">ingen last</span>}
                    {ch.loadDeviceIds.map((id) => (
                      <span key={id} className="chip">
                        {nameOf(id)}
                        <button
                          aria-label="Fjern"
                          onClick={() => upModule(sheet.id, device.id, m.id, (x) => void (x.channels[i].loadDeviceIds = x.channels[i].loadDeviceIds.filter((y) => y !== id)))}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    <button className={'small' + (active ? ' primary' : '')} onClick={() => startPick(m.id, 'last', i)}>
                      {active ? 'Klik på tegningen…' : '+ Vælg på tegningen'}
                    </button>
                  </div>
                  <span className={'smart-load small' + (over ? ' warn' : '')}>
                    {l.watts > 0 ? `${l.watts} W` : ''}
                    {l.unknown.length ? `${l.watts ? ' + ' : ''}${l.unknown.length} uden effekt` : ''}
                    {lim !== null ? ` / maks. ${Math.round(lim)} W${p.kind === 'dimmer' && l.lighting ? ' (LED)' : ''}` : ''}
                  </span>
                </div>
              );
            })}
            {m.inputs.map((inp, i) => {
              const active = pick?.moduleId === m.id && pick.target === 'indgang' && pick.index === i;
              return (
                <div key={'i' + i} className="smart-row">
                  <span className="smart-label">Indgang {i + 1}</span>
                  <div className="smart-chips">
                    {inp.switchDeviceId && switchUnits(inp.switchDeviceId).length > 1 && (
                      <select
                        value={inp.switchDeviceId}
                        onChange={(e) => upModule(sheet.id, device.id, m.id, (x) => void (x.inputs[i].switchDeviceId = e.target.value))}
                        title="Hvilken afbryder i komponenten"
                      >
                        {switchUnits(inp.switchDeviceId).map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.label || 'Afbryder'}
                          </option>
                        ))}
                      </select>
                    )}
                    {inp.switchDeviceId ? (
                      <span className="chip input">
                        {nameOf(inp.switchDeviceId)}
                        <button aria-label="Fjern" onClick={() => upModule(sheet.id, device.id, m.id, (x) => void (x.inputs[i].switchDeviceId = undefined))}>
                          ×
                        </button>
                      </span>
                    ) : (
                      <span className="muted small">ikke tilsluttet</span>
                    )}
                    <button className={'small' + (active ? ' primary' : '')} onClick={() => startPick(m.id, 'indgang', i)}>
                      {active ? 'Klik på tegningen…' : 'Vælg'}
                    </button>
                    <select
                      value={inp.mode ?? 'afbryder'}
                      onChange={(e) => upModule(sheet.id, device.id, m.id, (x) => void (x.inputs[i].mode = e.target.value as 'afbryder' | 'tryk'))}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <option value="afbryder">afbryder</option>
                      <option value="tryk">tryk</option>
                    </select>
                  </div>
                </div>
              );
            })}
            {p.kind === 'energimåler' && (
              <>
                <Check
                  checked={!!m.measuresSupply}
                  onChange={(v) => upModule(sheet.id, device.id, m.id, (x) => void (x.measuresSupply = v || undefined))}
                  label="Måler hovedforsyningen"
                />
                {groups.length > 0 && (
                  <Field label="Måler grupper">
                    <div className="smart-groups">
                      {groups.map((g) => (
                        <label key={g.id} className="check">
                          <input
                            type="checkbox"
                            checked={!!m.measuresGroupIds?.includes(g.id)}
                            onChange={(e) =>
                              upModule(sheet.id, device.id, m.id, (x) => {
                                const set = new Set(x.measuresGroupIds ?? []);
                                if (e.target.checked) set.add(g.id);
                                else set.delete(g.id);
                                x.measuresGroupIds = set.size ? [...set] : undefined;
                              })
                            }
                          />
                          <span>
                            {g.number} {g.name}
                          </span>
                        </label>
                      ))}
                    </div>
                  </Field>
                )}
                <p className="muted small">
                  {p.ctCount} strømtransformere à {p.ctMaxA} A.
                </p>
              </>
            )}
            {p.note && <p className="muted small">{p.note}</p>}
          </div>
        );
      })}
      {candidates.length > 0 && (
        <Field label="Tilføj modul">
          <select value="" onChange={(e) => addModule(e.target.value)} onKeyDown={(e) => e.stopPropagation()}>
            <option value="">Vælg produkt…</option>
            {['Shelly', 'Zigbee', 'Philips Hue', 'IKEA'].map((brand) => {
              const list = candidates.filter((c) => c.brand === brand);
              return list.length ? (
                <optgroup key={brand} label={brand}>
                  {list.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        </Field>
      )}
    </Section>
  );
}
