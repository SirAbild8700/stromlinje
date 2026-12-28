import { useEditor } from '../store/editorStore';
import { RenderContext, type RenderCtx } from '../canvas/render/context';
import { cableDash } from '../canvas/render/Layers';
import { SheetDrawing } from '../canvas/render/SheetDrawing';
import { SymbolGlyph } from '../canvas/render/SymbolGlyph';
import type { Project, Sheet } from '../model/types';
import { itemsText } from '../model/itemLabels';
import { getSymbol } from '../symbols/library';
import { fadedOn } from '../app/fade';
import { itemView } from '../filter/fade';
import { filterMatch, filterSummary } from '../filter/filter';
import { protectionLabel } from '../panels/GroupsPanel';
import { legendData, pageLayout, type PrintOptions } from './layout';

import type { ReactElement } from 'react';

const FONT = { fontFamily: 'Arial, Helvetica, sans-serif' };

export function PrintPage({ project, sheet, options, preview }: { project: Project; sheet: Sheet; options: PrintOptions; preview?: boolean }) {
  const L = pageLayout(project, sheet, options);
  // Filteret kommer med på udskriften, hvis det er valgt
  const { filter: f, fade } = useEditor.getState();
  const filter = f.inPrint && !options.noFilter ? filterMatch(project, sheet, f) : null;
  // Dæmpet og skjult i hånden (v0.40): kun hvis det er valgt – og så står det nederst på siden, at noget mangler
  const hand = fade.inPrint && !options.noFilter ? fade.sheets[sheet.id] : undefined;
  const faded = hand && fadedOn(sheet, hand);
  const ctx: RenderCtx = {
    view: itemView(filter, hand),
    mode: 'print',
    zoom: 1,
    settings: project.settings,
    groups: new Map(project.groups.map((g) => [g.id, g])),
    dcSupplies: new Map((project.dcSupplies ?? []).map((x) => [x.id, x])),
    colorByGroup: options.color,
    showCableLabels: options.cableLabels,
    showWallLengths: !!options.wallLengths,
  };
  const layers = {
    underlay: options.underlay,
    grid: false,
    rooms: true,
    zones: false,
    walls: true,
    furniture: useEditor.getState().layers.furniture,
    // Taget kommer med, hvis laget er slået til på tegningen.
    roof: useEditor.getState().layers.roof,
    cables: true,
    devices: true,
    texts: true,
    dimensions: true,
  };
  const d = L.drawing;
  const date = new Date().toLocaleDateString('da-DK');
  return (
    <svg
      className="print-svg light"
      width={preview ? '100%' : `${L.paperW}mm`}
      height={preview ? '100%' : `${L.paperH}mm`}
      viewBox={`0 0 ${L.paperW} ${L.paperH}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x={0} y={0} width={L.paperW} height={L.paperH} fill="#fff" />
      <svg x={d.x} y={d.y} width={d.w} height={d.h} viewBox={`${L.world.x} ${L.world.y} ${L.world.w} ${L.world.h}`} overflow="hidden">
        <RenderContext.Provider value={ctx}>
          <SheetDrawing sheet={sheet} layers={layers} />
        </RenderContext.Provider>
      </svg>
      <rect x={d.x} y={d.y} width={d.w} height={d.h} fill="none" stroke="#000" strokeWidth={0.35} />
      {L.legend && <Legend project={project} sheet={sheet} x={L.legend.x} y={L.legend.y} w={L.legend.w} h={L.legend.h} options={options} />}
      {L.footer && (
        <text x={L.footer.x} y={L.footer.y + 3} fontSize={2.8} fill="#000" style={FONT}>
          {project.name} · {sheet.name} · Målestok 1:{L.scale} ({options.paper}) · {date}
          {filter ? ` · Udvalg: ${filterSummary(project, f)}` : ''}
          {faded?.hide.length ? ` · Skjult: ${itemsText(faded.hide)}` : ''}
          {faded?.dim.length ? ` · Dæmpet: ${itemsText(faded.dim)}` : ''}
        </text>
      )}
    </svg>
  );
}

function Legend({ project, sheet, x, y, w, h, options }: { project: Project; sheet: Sheet; x: number; y: number; w: number; h: number; options: PrintOptions }) {
  const data = legendData(project, sheet);
  const row = 5.2;
  const fs = 2.5;
  const rows: ReactElement[] = [];
  let cy = y + 6;
  const heading = (t: string) => {
    rows.push(
      <text key={'h' + t} x={x + 2} y={cy} fontSize={3} fontWeight={700} style={FONT}>
        {t}
      </text>,
    );
    cy += row * 0.9;
  };
  const maxY = y + h - 3;
  const ctx: RenderCtx = {
    mode: 'print',
    zoom: 1,
    settings: project.settings,
    groups: new Map(),
    colorByGroup: false,
    showCableLabels: false,
  };
  if (data.symbolIds.length) {
    heading('Signaturforklaring');
    for (const id of data.symbolIds) {
      if (cy > maxY) break;
      rows.push(
        <g key={'s' + id}>
          <SymbolGlyph symbolId={id} x={x + 5} y={cy - 1.2} rotationDeg={0} size={4.4} strokeUnit={0.06} />
          <text x={x + 10} y={cy} fontSize={fs} style={FONT}>
            {getSymbol(id).name}
          </text>
        </g>,
      );
      cy += row;
    }
    cy += 1.5;
  }
  if (data.cables.length && cy < maxY) {
    heading('Kabler');
    for (const c of data.cables) {
      if (cy > maxY) break;
      const sw = 0.45;
      rows.push(
        <g key={'c' + c.key}>
          <line x1={x + 2} y1={cy - 1} x2={x + 8.5} y2={cy - 1} stroke="var(--d-cable)" strokeWidth={sw} strokeDasharray={cableDash(c.sample, sw)} />
          <text x={x + 10} y={cy} fontSize={fs} style={FONT}>
            {c.label}
          </text>
        </g>,
      );
      cy += row * 0.85;
    }
    cy += 1.5;
  }
  if (data.groups.length && cy < maxY) {
    heading('Grupper');
    for (const g of data.groups) {
      if (cy > maxY) break;
      rows.push(
        <g key={'g' + g.id}>
          {options.color && <rect x={x + 2} y={cy - 2.6} width={3} height={3} fill={g.color} />}
          <text x={x + (options.color ? 6.5 : 2)} y={cy} fontSize={fs} style={FONT}>
            <tspan fontWeight={700}>{g.number}</tspan> {g.name}
          </text>
          <text x={x + (options.color ? 6.5 : 2)} y={cy + 2.8} fontSize={fs * 0.8} fill="#444" style={FONT}>
            {protectionLabel(g)}
          </text>
        </g>,
      );
      cy += row * 1.3;
    }
  }
  return (
    <RenderContext.Provider value={ctx}>
      <g>
        <rect x={x} y={y} width={w} height={h} fill="none" stroke="#000" strokeWidth={0.35} />
        {rows}
      </g>
    </RenderContext.Provider>
  );
}
