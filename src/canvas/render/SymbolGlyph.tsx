import { memo } from 'react';
import { getSymbol, type SymbolPrim } from '../../symbols/library';
import { INK, PAPER } from './context';

interface Props {
  symbolId: string;
  x: number;
  y: number;
  rotationDeg: number;
  mirrored?: boolean;
  size: number;
  color?: string;
  /** Stregbredde i enheds-koordinater. */
  strokeUnit: number;
}

function prim(p: SymbolPrim, i: number, color: string, strokeUnit: number, rotationDeg: number, maskOnly = false) {
  const fill = (f?: 'none' | 'stroke' | 'bg') => (f === 'stroke' ? color : f === 'bg' ? PAPER : 'none');
  const common = maskOnly
    ? { fill: PAPER, stroke: 'none' }
    : { stroke: color, strokeWidth: (p as any).width ?? strokeUnit, fill: fill((p as any).fill) };
  switch (p.t) {
    case 'path':
      return <path key={i} d={p.d} {...common} strokeLinecap="round" strokeLinejoin="round" />;
    case 'circle':
      return <circle key={i} cx={p.cx} cy={p.cy} r={p.r} {...common} />;
    case 'rect':
      return <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.rx} {...common} />;
    case 'text':
      if (maskOnly) return null;
      return (
        <text
          key={i}
          x={p.x}
          y={p.y}
          fontSize={p.size}
          fontWeight={p.bold ? 700 : 500}
          textAnchor="middle"
          dominantBaseline="central"
          fill={color}
          transform={`rotate(${-rotationDeg} ${p.x} ${p.y})`}
          style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
        >
          {p.text}
        </text>
      );
  }
}

export const SymbolGlyph = memo(function SymbolGlyph(props: Props) {
  const def = getSymbol(props.symbolId);
  const color = props.color ?? INK;
  const t = `translate(${props.x} ${props.y}) rotate(${props.rotationDeg}) scale(${props.mirrored ? -props.size : props.size} ${props.size})`;
  return (
    <g transform={t}>
      {def.mask?.map((p, i) => prim(p, i, color, props.strokeUnit, props.rotationDeg, true))}
      {def.prims.map((p, i) => prim(p, i, color, props.strokeUnit, props.rotationDeg))}
    </g>
  );
});

/** Lille selvstændig SVG til paletter og signaturforklaring. */
export function SymbolIcon({ symbolId, size = 28, color = INK }: { symbolId: string; size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="-0.65 -0.65 1.3 1.3" aria-hidden>
      <SymbolGlyph symbolId={symbolId} x={0} y={0} rotationDeg={0} size={1} color={color} strokeUnit={0.06} />
    </svg>
  );
}
