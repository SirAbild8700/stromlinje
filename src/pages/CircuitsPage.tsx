import { useMemo, useState, type ReactNode } from 'react';
import { switchSheet } from '../app/commands';
import type { Device, Sheet } from '../model/types';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { getSymbol } from '../symbols/library';
import { endKey, type WiringPlan } from '../wiring/auto';
import { mergeIssues, type SimResult } from '../wiring/simulate';
import { COLOR_HEX, deviceTerminals, effectiveColor, isPowerCable, isSwitchProfile, moduleTerminals, profileOf, unitsOf } from '../wiring/terminals';
import { toggleMcb, toggleSwitch, useSimulation } from '../wiring/useWiring';
import { getProduct } from '../smart/catalog';
import { EmptyState, toDrawing } from '../ui/EmptyState';

const BOX_W = 190;
const ROW = 17;
const HEAD = 30;
const COL_GAP = 120;
const ROW_GAP = 26;

interface Box {
  d: Device;
  x: number;
  y: number;
  h: number;
  rows: { id: string; label: string }[];
}

/** Strømvejsskema pr. gruppe: symbolerne med klemmer, lederne imellem og simuleret strøm. */
export function CircuitsPage() {
  const project = useProject((s) => s.project);
  const activeSheet = useEditor((s) => s.activeSheetId);
  const simState = useEditor((s) => s.sim);
  const [group, setGroup] = useState<string>('');
  const { sheet, plan, sim } = useSimulation(activeSheet, true);
  const set = useEditor((s) => s.set);
  if (!sheet || !plan || !sim) return null;
  const devs = sheet.devices.filter((d) => {
    const p = profileOf(d);
    if (!p) return false;
    if (p === 'board') return true;
    if (!group) return [...sheet.cables, ...plan.links].some((c) => isPowerCable(c) && (c.fromDeviceId === d.id || c.toDeviceId === d.id));
    return plan.groupOf.get(d.id) === group;
  });
  // Kun tavler på skemaet (de er altid med) = ingen kabler at vise
  if (!devs.some((d) => profileOf(d) !== 'board') && !group)
    return (
      <div className="page circuits-page" data-testid="circuits-page">
        <div className="page-head">
          <h2>Strømveje og simulering</h2>
        </div>
        <EmptyState action={toDrawing} testId="circuits-empty">
          Skemaet viser lederne mellem symbolerne på {sheet.name}, når du har tegnet kabler mellem dem.
        </EmptyState>
      </div>
    );
  const issues = mergeIssues(sim.issues.filter((x) => !group || !x.deviceIds?.length || x.deviceIds.some((id) => devs.some((d) => d.id === id))));
  const lampsOn = [...sim.lamps.values()].filter(Boolean).length;
  return (
    <div className="page circuits-page" data-testid="circuits-page">
      <div className="page-head">
        <h2>Strømveje og simulering</h2>
        <div className="btn-row">
          {project.sheets.length > 1 && (
            <select value={sheet.id} onChange={(e) => switchSheet(e.target.value)}>
              {project.sheets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <select value={group} onChange={(e) => setGroup(e.target.value)} data-testid="circuit-group">
            <option value="">Alle grupper</option>
            {project.groups.map((g) => (
              <option key={g.id} value={g.id}>
                Gruppe {g.number} – {g.name}
              </option>
            ))}
          </select>
          <button className={simState.on ? 'primary' : ''} onClick={() => set({ sim: { ...simState, on: !simState.on } })} data-testid="sim-toggle">
            {simState.on ? 'Strøm på ⚡' : 'Sæt strøm på'}
          </button>
          {simState.on && (
            <button onClick={() => set({ sim: { on: true, switches: {}, mcbOff: [] } })} title="Alle afbrydere fra og alle sikringer slået til">
              Nulstil
            </button>
          )}
        </div>
      </div>
      <p className="muted small">
        Lederne er forbundet automatisk (L, N og PE videre, afbryderen i fasen, tilbageleder til lampen) – ret dem ved at klikke på et symbol. Med
        strøm på kan du trykke på afbryderne og sikringerne i skemaet eller på tegningen.
        {simState.on ? ` ${lampsOn} lampe(r) tændt.` : ''}
      </p>
      <div className="circuits-layout">
        <div className="card circuits-diagram">
          <Diagram sheet={sheet} plan={plan} sim={simState.on ? sim : null} devs={devs} group={group} />
        </div>
        <div className="card circuits-issues" data-testid="circuit-issues">
          <h3>Tjek af forbindelserne</h3>
          {issues.length === 0 ? (
            <p className="ok">✓ Ingen fejl fundet.</p>
          ) : (
            <ul className="issue-list">
              {issues.map((x, i) => (
                <li key={i} className={x.level}>
                  <span>{x.message}</span>
                  {!!(x.deviceIds?.length || x.cableIds?.length) && (
                    <button
                      className="small"
                      onClick={() => {
                        if (x.deviceIds?.length === 1) useEditor.getState().set({ wiringDeviceId: x.deviceIds[0] });
                        else {
                          useEditor.getState().setSelection([...(x.deviceIds ?? []).map((id) => ({ kind: 'device' as const, id })), ...(x.cableIds ?? []).map((id) => ({ kind: 'cable' as const, id }))]);
                          useEditor.getState().set({ section: 'tegning' });
                        }
                      }}
                    >
                      Vis
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/** Forkort et langt navn med "…" (hele navnet vises, når musen holdes over). */
const short = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

function Diagram({ sheet, plan, sim, devs, group }: { sheet: Sheet; plan: WiringPlan; sim: SimResult | null; devs: Device[]; group: string }) {
  const project = useProject((s) => s.project);
  const name = (d: Device) => d.label || getSymbol(d.symbolId).name;
  const boxes = useMemo(() => layout(sheet, plan, devs, group, project), [sheet, plan, devs, group, project]);
  const byId = new Map(boxes.map((b) => [b.d.id, b]));
  const rowY = (b: Box, target: string) => {
    const i = b.rows.findIndex((r) => r.id === target);
    return b.y + HEAD + (i < 0 ? 0 : i) * ROW + ROW / 2;
  };
  const W = Math.max(400, ...boxes.map((b) => b.x + BOX_W + 40));
  const H = Math.max(200, ...boxes.map((b) => b.y + b.h + 30));
  const wires: ReactNode[] = [];
  for (const c of [...sheet.cables, ...plan.links]) {
    if (!isPowerCable(c)) continue;
    const A = c.fromDeviceId ? byId.get(c.fromDeviceId) : undefined;
    const B = c.toDeviceId ? byId.get(c.toDeviceId) : undefined;
    if (!A && !B) continue;
    (plan.cores.get(c.id) ?? []).forEach((k, i) => {
      if (k.spare) return;
      const ta = A ? plan.ends.get(A.d.id)?.get(endKey(c.id, i)) : undefined;
      const tb = B ? plan.ends.get(B.d.id)?.get(endKey(c.id, i)) : undefined;
      const right = A && B ? A.x <= B.x : true;
      const pa = A ? { x: right ? A.x + BOX_W : A.x, y: ta && ta !== 'X' ? rowY(A, ta) : A.y + A.h - 6 } : null;
      const pb = B ? { x: right ? B.x : B.x + BOX_W, y: tb && tb !== 'X' ? rowY(B, tb) : B.y + B.h - 6 } : null;
      const col = COLOR_HEX[effectiveColor(k)];
      const st = sim?.conductors.get(endKey(c.id, i));
      const off = (i - 1) * 3;
      const key = `${c.id}-${i}`;
      if (pa && pb) {
        const dx = Math.max(40, Math.abs(pb.x - pa.x) / 2);
        const d = `M${pa.x},${pa.y} C${pa.x + (right ? dx : -dx) + off},${pa.y} ${pb.x - (right ? dx : -dx) + off},${pb.y} ${pb.x},${pb.y}`;
        if (st === 'L') wires.push(<path key={key + 'g'} d={d} stroke="var(--live)" strokeOpacity={0.35} strokeWidth={7} fill="none" />);
        // På mørk baggrund får lederne en lys kant, så sort og brun kan ses
        wires.push(<path key={key + 'k'} d={d} stroke="var(--d-wire-halo)" strokeWidth={4} fill="none" />);
        wires.push(<path key={key} d={d} stroke={col} strokeWidth={2} fill="none" strokeDasharray={k.color === 'gulgrøn' ? '6 4' : undefined} />);
        if (k.color === 'gulgrøn') wires.push(<path key={key + 'y'} d={d} stroke="var(--pe-yellow)" strokeWidth={2} fill="none" strokeDasharray="6 4" strokeDashoffset={6} />);
      }
      for (const [p, t] of [
        [pa, ta],
        [pb, tb],
      ] as const)
        if (p && !t) wires.push(<circle key={key + p.x + p.y} cx={p.x} cy={p.y} r={4} fill="var(--d-live)" stroke="var(--panel)" />);
    });
  }
  return (
    <svg width={W} height={H} className="circuit-svg" data-testid="circuit-svg">
      {wires}
      {boxes.map((b) => {
        const p = profileOf(b.d);
        const lit = sim?.lamps.get(b.d.id);
        const sock = sim?.sockets.get(b.d.id);
        const issue = sim?.issues.some((x) => x.deviceIds?.includes(b.d.id) && x.level !== 'info');
        return (
          <g key={b.d.id} data-device={b.d.id}>
            <rect x={b.x} y={b.y} width={BOX_W} height={b.h} rx={6} fill={lit ? 'var(--d-lit)' : 'var(--panel)'} stroke={issue ? 'var(--d-live)' : 'var(--muted)'} strokeWidth={issue ? 1.8 : 1} />
            <text
              x={b.x + 8}
              y={b.y + 18}
              className="circuit-title"
              onClick={() => useEditor.getState().set({ wiringDeviceId: b.d.id })}
              style={{ cursor: 'pointer' }}
            >
              <title>{name(b.d)}</title>
              {short(name(b.d), profileOf(b.d) === 'lamp' || sock ? 21 : 24)}
            </text>
            {p === 'lamp' && <circle cx={b.x + BOX_W - 16} cy={b.y + 14} r={8} fill={lit ? '#ffd400' : 'var(--hover)'} stroke={lit ? '#e0a800' : 'var(--muted)'} />}
            {sock && <circle cx={b.x + BOX_W - 16} cy={b.y + 14} r={6} fill={sock.swapped ? '#e07b18' : sock.live ? (sock.pe ? 'var(--d-on)' : 'var(--d-live)') : 'var(--d-off)'} />}
            {sim &&
              unitsOf(b.d)
                .filter((u) => isSwitchProfile(u.profile) || (u.uid && sim.sockets.has(u.id)))
                .map((u) => {
                  // Hovedafbryderen i titellinjen; afbrydere/stik i en samlet komponent ud for deres første klemme
                  const row = u.uid ? b.rows.findIndex((r) => r.id.startsWith(`T:${u.prefix}`)) : -1;
                  const y = row >= 0 ? b.y + HEAD + row * ROW : b.y + 5;
                  if (!isSwitchProfile(u.profile)) {
                    const so = sim.sockets.get(u.id)!;
                    return <circle key={u.id} cx={b.x + BOX_W - 16} cy={y + 9} r={6} fill={so.swapped ? '#e07b18' : so.live ? (so.pe ? 'var(--d-on)' : 'var(--d-live)') : 'var(--d-off)'} />;
                  }
                  const pos = useEditor.getState().sim.switches[u.id] ?? 0;
                  return (
                    <g key={u.id} onClick={() => toggleSwitch(u.id, u.profile === 'krone')} style={{ cursor: 'pointer' }} data-testid={`sw-${u.id}`}>
                      <rect x={b.x + BOX_W - 52} y={y} width={44} height={18} rx={9} fill={pos ? 'var(--d-on)' : 'var(--line)'} />
                      <text x={b.x + BOX_W - 30} y={y + 13} textAnchor="middle" className="circuit-sw">
                        {u.profile === 'krone' ? `${pos & 1 ? '1' : '–'}/${pos & 2 ? '2' : '–'}` : u.profile === 'korr' || u.profile === 'kryds' ? (pos ? 'B' : 'A') : pos ? 'TIL' : 'FRA'}
                      </text>
                    </g>
                  );
                })}
            {b.rows.map((r, i) => {
              const live = sim?.liveTargets.has(`${b.d.id}|${r.id}`);
              const gid = p === 'board' ? r.id.match(/^T:([^:]+):/)?.[1] : undefined;
              const g = gid ? project.groups.find((x) => x.id === gid) : undefined;
              const tripped = gid ? sim?.tripped.get(gid) : undefined;
              const off = gid ? useEditor.getState().sim.mcbOff.includes(gid) : false;
              return (
                <g key={r.id}>
                  <text x={b.x + 10} y={b.y + HEAD + i * ROW + 12} className={'circuit-row' + (live ? ' live' : '')}>
                    {r.label}
                  </text>
                  {g && sim && r.id.endsWith(':N') && (
                    <g onClick={() => toggleMcb(g.id)} style={{ cursor: 'pointer' }} data-testid={`mcb-${g.id}`}>
                      <rect x={b.x + BOX_W - 62} y={b.y + HEAD + (i - 1) * ROW + 2} width={54} height={ROW * 2 - 4} rx={4} fill={tripped ? 'var(--danger-soft)' : off ? 'var(--hover)' : 'var(--ok-soft)'} stroke={tripped ? 'var(--d-live)' : 'var(--muted)'} />
                      <text x={b.x + BOX_W - 35} y={b.y + HEAD + (i - 1) * ROW + 20} textAnchor="middle" className="circuit-sw">
                        {tripped ? 'UDLØST' : off ? 'FRA' : 'TIL'}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

function layout(sheet: Sheet, plan: WiringPlan, devs: Device[], group: string, project: ReturnType<typeof useProject.getState>['project']): Box[] {
  const ids = new Set(devs.map((d) => d.id));
  const adj = new Map<string, string[]>();
  for (const c of [...sheet.cables, ...plan.links]) {
    if (!isPowerCable(c) || !c.fromDeviceId || !c.toDeviceId) continue;
    if (!ids.has(c.fromDeviceId) || !ids.has(c.toDeviceId)) continue;
    (adj.get(c.fromDeviceId) ?? adj.set(c.fromDeviceId, []).get(c.fromDeviceId)!).push(c.toDeviceId);
    (adj.get(c.toDeviceId) ?? adj.set(c.toDeviceId, []).get(c.toDeviceId)!).push(c.fromDeviceId);
  }
  const depth = new Map<string, number>();
  const order: string[] = [];
  const roots = devs.filter((d) => profileOf(d) === 'board').map((d) => d.id);
  const q = [...roots];
  roots.forEach((r) => depth.set(r, 0));
  while (q.length) {
    const x = q.shift()!;
    order.push(x);
    for (const y of adj.get(x) ?? []) if (!depth.has(y)) (depth.set(y, depth.get(x)! + 1), q.push(y));
  }
  // Ikke forbundne: til sidst
  for (const d of devs) if (!depth.has(d.id)) (depth.set(d.id, Math.max(0, ...depth.values()) + 1), order.push(d.id));
  const used = (d: Device) => new Set([...(plan.ends.get(d.id)?.values() ?? [])]);
  const rowsFor = (d: Device) => {
    const u = used(d);
    const rows: { id: string; label: string }[] = [];
    const board = profileOf(d) === 'board';
    for (const t of deviceTerminals(d, project)) {
      const id = `T:${t.id}`;
      if (board) {
        const gid = t.id.split(':')[0];
        if (t.id !== 'PE' && group && gid !== group) continue;
        if (!u.has(id) && t.id !== 'PE') continue;
      }
      rows.push({ id, label: t.label });
    }
    for (const m of d.smart ?? []) for (const t of moduleTerminals(m)) if (u.has(`M:${m.id}:${t.id}`) || t.required) rows.push({ id: `M:${m.id}:${t.id}`, label: `${(m.name || getProduct(m.productId).name).slice(0, 10)} ${t.id}` });
    for (const j of plan.junctions.get(d.id) ?? []) rows.push({ id: `J:${j.id}`, label: `⧉ ${j.label}` });
    return rows;
  };
  const colY = new Map<number, number>();
  const boxes: Box[] = [];
  for (const id of order) {
    const d = devs.find((x) => x.id === id)!;
    const col = depth.get(id)!;
    const rows = rowsFor(d);
    const h = HEAD + Math.max(1, rows.length) * ROW + 8;
    const y = colY.get(col) ?? 20;
    boxes.push({ d, x: 20 + col * (BOX_W + COL_GAP), y, h, rows });
    colY.set(col, y + h + ROW_GAP);
  }
  return boxes;
}
