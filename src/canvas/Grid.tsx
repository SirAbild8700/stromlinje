import { memo } from 'react';
import type { Viewport } from '../store/editorStore';

export const Grid = memo(function Grid({ vp, w, h, gridMm }: { vp: Viewport; w: number; h: number; gridMm: number }) {
  if (gridMm <= 0 || !(vp.zoom > 0) || !Number.isFinite(vp.zoom)) return null;
  let step = gridMm;
  for (let i = 0; i < 60 && step * vp.zoom < 9; i++) step *= step === gridMm && gridMm % 1 === 0 ? 5 : 2;
  if (step * vp.zoom < 9) return null;
  const major = step * 10;
  const x0 = Math.floor(vp.x / step) * step;
  const y0 = Math.floor(vp.y / step) * step;
  const x1 = vp.x + w / vp.zoom;
  const y1 = vp.y + h / vp.zoom;
  const minor: string[] = [];
  const majorD: string[] = [];
  for (let x = x0; x <= x1; x += step) {
    const d = `M${x} ${vp.y}V${y1}`;
    (Math.abs(x % major) < 1e-6 ? majorD : minor).push(d);
  }
  for (let y = y0; y <= y1; y += step) {
    const d = `M${vp.x} ${y}H${x1}`;
    (Math.abs(y % major) < 1e-6 ? majorD : minor).push(d);
  }
  const sw = 1 / vp.zoom;
  return (
    <g pointerEvents="none">
      <path d={minor.join('')} stroke="var(--d-grid)" strokeWidth={sw} fill="none" />
      <path d={majorD.join('')} stroke="var(--d-grid-2)" strokeWidth={sw} fill="none" />
    </g>
  );
});
