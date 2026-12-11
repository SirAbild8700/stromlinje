import type { ReactNode } from 'react';

/** Enkle stregikoner til værktøjslinjen (24×24). */
const P = (d: string) => <path d={d} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />;

export const ICONS: Record<string, ReactNode> = {
  select: P('M5 3l13 8-6 1.5L9 19z'),
  pan: P('M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3'),
  wall: (
    <>
      <rect x="3" y="9" width="18" height="6" fill="currentColor" opacity={0.25} />
      {P('M3 9h18v6H3z')}
    </>
  ),
  door: P('M4 20h4M8 20V6a12 12 0 0 1 12 12M20 18v2h-2'),
  window: P('M3 9h18v6H3zM3 12h18'),
  room: (
    <>
      <path d="M4 5h11l5 5v9H4z" fill="currentColor" opacity={0.15} />
      {P('M4 5h11l5 5v9H4z')}
    </>
  ),
  device: P('M6 15a6 6 0 0 1 12 0M12 15v6M6 9h12'),
  builder: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2.5" fill="currentColor" opacity={0.12} />
      {P('M7.5 3h9A2.5 2.5 0 0 1 19 5.5v13a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18.5v-13A2.5 2.5 0 0 1 7.5 3zM8 6.5h8v3H8zM10 15h0M14 15h0')}
      <circle cx="12" cy="15" r="3" fill="none" stroke="currentColor" strokeWidth={1.4} />
    </>
  ),
  cable: P('M4 18c3 0 4-12 8-12s5 12 8 12M4 18h0M20 18h0'),
  text: P('M5 6h14M12 6v13M9 19h6'),
  furniture: (
    <>
      <rect x="3" y="11" width="18" height="9" fill="currentColor" opacity={0.15} />
      {P('M3 11h18v9H3zM3 9h18M9 11v9M15 11v9M5 4h14v3H5z')}
    </>
  ),
  dimension: P('M3 16h18M3 12v8M21 12v8M6 13l-3 3 3 3M18 13l3 3-3 3M9 9h6'),
  plan: (
    <>
      <path d="M3 4h8v7H3zM13 4h8v10h-8zM3 13h8v7H3z" fill="currentColor" opacity={0.15} />
      {P('M3 4h8v7H3zM13 4h8v10h-8zM3 13h8v7H3zM15 18h4M17 16v4')}
    </>
  ),
  house: (
    <>
      <path d="M4 11l8-7 8 7v9H4z" fill="currentColor" opacity={0.15} />
      {P('M3 12l9-8 9 8M5 10.5V20h14v-9.5M10 20v-5h4v5')}
    </>
  ),
  calibrate: P('M4 20L20 4M7 17l2 2M10 14l2 2M13 11l2 2M16 8l2 2'),
};
