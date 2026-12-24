import type { Group, Project } from '../model/types';

/** Simpelt enstregsskema: forsyning → fejlstrømsafbrydere → grupper. */
export function SingleLine({ project, color = true }: { project: Project; color?: boolean }) {
  const units = project.rcdUnits ?? [];
  const byUnit = new Map<string, Group[]>();
  const loose: Group[] = [];
  for (const g of project.groups) {
    if (g.rcdUnitId && units.some((u) => u.id === g.rcdUnitId)) (byUnit.get(g.rcdUnitId) ?? byUnit.set(g.rcdUnitId, []).get(g.rcdUnitId)!).push(g);
    else loose.push(g);
  }
  const blocks: { title: string | null; sub: string; groups: Group[] }[] = [
    ...units.map((u) => ({ title: u.name, sub: `${u.ratingA} A · ${u.ratingMa} mA · type ${u.type}`, groups: byUnit.get(u.id) ?? [] })),
    ...(loose.length ? [{ title: null, sub: '', groups: loose }] : []),
  ];
  const COL = 74;
  const GAP = 22;
  const X0 = 30;
  let x = X0;
  const placed = blocks.map((b) => {
    const w = Math.max(1, b.groups.length) * COL;
    const r = { ...b, x, w };
    x += w + GAP;
    return r;
  });
  const width = Math.max(x - GAP + X0, 360);
  const s = project.settings.supply;
  const busY = 70;
  const rcdY = 100;
  const mcbY = 175;
  const height = 300;
  const ink = 'var(--d-ink)';
  const paper = 'var(--d-paper)';
  const fs = { fontFamily: 'Arial, Helvetica, sans-serif' };
  return (
    <svg className="single-line" viewBox={`0 0 ${width} ${height}`} width="100%" style={{ maxWidth: width }} role="img" aria-label="Enstregsskema">
      <rect x={X0} y={8} width={210} height={36} rx={4} fill={paper} stroke={ink} />
      <text x={X0 + 8} y={23} fontSize={11} fontWeight={700} fill={ink} style={fs}>
        Forsyning {s.system}, {s.phases === 3 ? '3 × 400/230 V' : `${s.voltageV} V`}
      </text>
      <text x={X0 + 8} y={37} fontSize={10} fill="var(--d-ink-2)" style={fs}>
        {s.mainFuseA ? `Stikledning ${s.mainFuseA} A` : 'Stikledning –'} · Ze {s.zeOhm !== undefined ? `${String(s.zeOhm).replace('.', ',')} Ω` : '–'}
      </text>
      <line x1={X0 + 20} y1={44} x2={X0 + 20} y2={busY} stroke={ink} strokeWidth={2} />
      <line x1={X0} y1={busY} x2={width - X0} y2={busY} stroke={ink} strokeWidth={3} />
      {placed.map((b, bi) => {
        const cx = b.x + b.w / 2;
        return (
          <g key={bi}>
            {b.title ? (
              <>
                <line x1={cx} y1={busY} x2={cx} y2={rcdY} stroke={ink} strokeWidth={1.5} />
                <rect x={b.x + 4} y={rcdY} width={b.w - 8} height={38} rx={4} fill="var(--d-furn-appliance)" stroke={ink} />
                <text x={cx} y={rcdY + 16} fontSize={11} fontWeight={700} textAnchor="middle" fill={ink} style={fs}>
                  {b.title}
                </text>
                <text x={cx} y={rcdY + 30} fontSize={9.5} textAnchor="middle" fill="var(--d-ink-2)" style={fs}>
                  {b.sub}
                </text>
                <line x1={b.x + COL / 2} y1={rcdY + 52} x2={b.x + b.w - COL / 2} y2={rcdY + 52} stroke={ink} strokeWidth={2} />
                <line x1={cx} y1={rcdY + 38} x2={cx} y2={rcdY + 52} stroke={ink} strokeWidth={1.5} />
              </>
            ) : (
              <line x1={b.x + COL / 2} y1={busY} x2={b.x + b.w - COL / 2} y2={busY} stroke={ink} strokeWidth={3} />
            )}
            {b.groups.length === 0 && (
              <text x={cx} y={mcbY + 14} fontSize={10} textAnchor="middle" fill="var(--d-ink-3)" style={fs}>
                ingen grupper
              </text>
            )}
            {b.groups.map((g, i) => {
              const gx = b.x + COL * i + COL / 2;
              const top = b.title ? rcdY + 52 : busY;
              const p = g.protection;
              const label = p.type === 'smeltesikring' ? `${p.ratingA} A` : p.type === 'ingen' ? '–' : `${p.curve}${p.ratingA}`;
              const own = !g.rcdUnitId && (g.rcd.present || p.type === 'RCBO');
              return (
                <g key={g.id}>
                  <line x1={gx} y1={top} x2={gx} y2={mcbY} stroke={ink} strokeWidth={1.5} />
                  <rect x={gx - 24} y={mcbY} width={48} height={30} rx={3} fill={paper} stroke={ink} />
                  <text x={gx} y={mcbY + 13} fontSize={11} fontWeight={700} textAnchor="middle" fill={ink} style={fs}>
                    {label}
                  </text>
                  <text x={gx} y={mcbY + 25} fontSize={8.5} textAnchor="middle" fill="var(--d-ink-2)" style={fs}>
                    {p.type === 'RCBO' ? `RCBO ${g.rcd.ratingMa}mA` : own ? `+RCD ${g.rcd.ratingMa}mA` : p.poles > 1 ? `${p.poles}-polet` : g.phase}
                  </text>
                  <line x1={gx} y1={mcbY + 30} x2={gx} y2={mcbY + 52} stroke={color ? g.color : ink} strokeWidth={3} />
                  <circle cx={gx} cy={mcbY + 62} r={10} fill={color ? g.color : paper} stroke={ink} />
                  <text x={gx} y={mcbY + 66} fontSize={10.5} fontWeight={700} textAnchor="middle" fill={color ? '#fff' : ink} style={fs}>
                    {g.number}
                  </text>
                  <text x={gx} y={mcbY + 88} fontSize={9.5} textAnchor="middle" fill={ink} style={fs}>
                    {truncate(g.name, 13)}
                  </text>
                  <text x={gx} y={mcbY + 100} fontSize={9} textAnchor="middle" fill="var(--d-ink-2)" style={fs}>
                    {g.phase}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
