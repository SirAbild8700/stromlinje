import { getSymbol, type SymbolPrim } from './library';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Symbolet som selvstændig SVG-tekst (bruges til 3D-teksturer). */
export function symbolSvgString(symbolId: string, color: string, sizePx = 128): string {
  const def = getSymbol(symbolId);
  const sw = 0.07;
  const fill = (f?: string) => (f === 'stroke' ? color : f === 'bg' ? '#ffffff' : 'none');
  const prim = (p: SymbolPrim, mask = false): string => {
    const style = mask ? `fill="#ffffff" stroke="none"` : `stroke="${color}" stroke-width="${(p as any).width ?? sw}" fill="${fill((p as any).fill)}"`;
    switch (p.t) {
      case 'path':
        return `<path d="${p.d}" ${style} stroke-linecap="round" stroke-linejoin="round"/>`;
      case 'circle':
        return `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" ${style}/>`;
      case 'rect':
        return `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" ${style}/>`;
      case 'text':
        return mask
          ? ''
          : `<text x="${p.x}" y="${p.y}" font-size="${p.size}" font-weight="${p.bold ? 700 : 500}" text-anchor="middle" dominant-baseline="central" fill="${color}" font-family="Arial, Helvetica, sans-serif">${esc(p.text)}</text>`;
    }
  };
  const body = [...(def.mask ?? []).map((p) => prim(p, true)), ...def.prims.map((p) => prim(p))].join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="-0.75 -0.75 1.5 1.5"><circle cx="0" cy="0" r="0.72" fill="#ffffff" fill-opacity="0.92" stroke="${color}" stroke-width="0.03"/>${body}</svg>`;
}
