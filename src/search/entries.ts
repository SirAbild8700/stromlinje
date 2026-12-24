/**
 * Søgning (v0.25): alt, man kan finde med Ctrl+K – kommandoer fra menuerne, sider, værktøjer, visninger, symboler,
 * Mine varer, projektets ark, grupper, rum og symboler med betegnelse, regler, tabeller, hjælp og forklaringer.
 * Listen bygges, hver gang søgevinduet åbnes, så den altid passer til projektet.
 */
import { showOnDrawing, switchSheet, zoomToSelection } from '../app/commands';
import { buildMenus, LAYER_LABELS } from '../app/menus';
import { AREAS } from '../app/navigation';
import { RULES } from '../calc/rules';
import { DEFAULT_TABLES } from '../calc/tables';
import { openCatalogItem, placeCatalogItem } from '../catalog/actions';
import { KIND_LABEL as ITEM_KIND_LABEL } from '../catalog/catalog';
import { useCatalog } from '../catalog/store';
import { allFieldHelp } from '../help/fieldHelp';
import { HELP_TOPICS, KEYS } from '../help/topics';
import { ROOM_TYPE_LABEL } from '../model/catalog';
import type { ItemRef } from '../model/types';
import { HOUSE_LABEL, HOUSE_MODES, TOOLS } from '../panels/Toolbar';
import { HOUSE_TOOLS } from '../store/editorStore';
import { TEXT_KINDS } from '../store/drawText';
import { setDrawText, setRightHidden, useEditor, type RightPanelTab, type View3DOptions } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { SYMBOLS, getSymbol } from '../symbols/library';
import type { SearchEntry } from './match';
import { inGroup } from '../assembly/units';

/** Ekstra søgeord for sider. */
const PAGE_KEYWORDS: Record<string, string> = {
  regler: 'tjekliste kontrol bek 1082',
  tavle: 'tavleskema dimensionering',
  fortegnelse: 'gruppefortegnelse tavlelåge strimler din-skinne mærkning',
  kabelvalg: 'tværsnit kabelstørrelse spændingsfald tab spildstrøm tilbagebetaling elpris driftstimer kwh 2,5 mm² betaler sig',
  maaleskema: 'verifikation slutkontrol afprøvning eftersyn målinger isolation rcd',
  dokumentation: 'brugervejledning pdf-mappe aflevering forside indholdsfortegnelse',
};

const ed = () => useEditor.getState();
const toDrawing = () => ed().section !== 'tegning' && ed().set({ section: 'tegning' });
const clean = (s: string) => s.replace(/…/g, '').trim();

/** Markér et element (evt. på et andet ark) og zoom ind på det. */
function selectAndZoom(sheetId: string, ref: ItemRef) {
  toDrawing();
  if (ed().activeSheetId !== sheetId) switchSheet(sheetId);
  ed().setSelection([ref]);
  ed().set({ rightTab: 'egenskaber' });
  requestAnimationFrame(() => requestAnimationFrame(() => zoomToSelection()));
}

function menuEntries(): SearchEntry[] {
  const out: SearchEntry[] = [];
  const layerLabels = new Set(Object.values(LAYER_LABELS));
  for (const [menu, items] of Object.entries(buildMenus())) {
    items.forEach((it, i) => {
      if (it === 'sep') return;
      const onDrawing = (menu === 'Rediger' && it.label !== 'Fortryd' && it.label !== 'Gentag') || menu === 'Vis';
      const run = () => {
        if (onDrawing) toDrawing();
        it.action();
      };
      if (it.recent)
        return out.push({ id: `seneste:${clean(it.label)}:${i}`, kind: 'kommando', label: `Åbn ${clean(it.label)}`, detail: `Seneste projekter${it.shortcut ? ` · ${it.shortcut}` : ''}`, keywords: 'åbn seneste projekt fil', run });
      const layer = layerLabels.has(it.label);
      const state = it.checked === undefined ? '' : it.checked ? ' · slået til' : ' · slået fra';
      out.push({
        id: `menu:${menu}:${it.label}`,
        kind: layer ? 'visning' : 'kommando',
        label: layer ? `Vis/skjul ${it.label.charAt(0).toLowerCase()}${it.label.slice(1)}` : clean(it.label),
        detail: `${menu}${layer ? ' → lag' : ''}${state}`,
        keywords: layer ? 'lag vis skjul tegning' : menu,
        shortcut: it.shortcut,
        disabled: it.disabled,
        run,
      });
    });
  }
  return out;
}

function pageEntries(): SearchEntry[] {
  const out: SearchEntry[] = [];
  for (const a of AREAS)
    for (const p of a.pages) {
      if (p.id === 'katalog') continue;
      out.push({
        id: `side:${p.id}`,
        kind: 'side',
        label: p.label,
        detail: a.hidden ? 'Fil' : a.label === p.label ? 'Fane' : `${a.label} → ${p.label}`,
        keywords: `${a.label} ${p.title ?? ''} ${PAGE_KEYWORDS[p.id] ?? ''}`,
        help: p.title,
        run: () => ed().set({ section: p.id }),
      });
    }
  out.push(
    { id: 'side:katalog', kind: 'side', label: 'Mine varer', detail: 'Indkøb → Varer', keywords: 'varer katalog standardsæt', run: () => ed().set({ section: 'katalog' }) },
    { id: 'side:priser', kind: 'side', label: 'Alle priser', detail: 'Indkøb → Varer', keywords: 'varer prisbog priser import grossist forhandler', run: () => ed().set({ section: 'priser' }) },
    {
      id: 'side:sammenlign',
      kind: 'side',
      label: 'Sammenlign forhandlere',
      detail: 'Indkøb → Varer',
      keywords: 'forhandlere grossister billigste pris projekt materialeliste sammenligning',
      run: () => ed().set({ section: 'sammenlign' }),
    },
    {
      id: 'side:forhandlere',
      kind: 'side',
      label: 'Forhandlere',
      detail: 'Indkøb → Varer',
      keywords: 'grossister lemvigh solar dahl byggemarked webshop søgelink farve vis skjul ny forhandler',
      run: () => ed().set({ section: 'katalog', suppliersOpen: true }),
    },
    {
      id: 'side:byggemarkeder',
      kind: 'side',
      label: 'Automatiske priser fra byggemarkeder',
      detail: 'Indkøb → Varer → Forhandlere',
      keywords: 'bauhaus silvan stark harald nyborg lavprisel byggemarked hent priser automatisk opdater nu 14 dage forslag',
      run: () => ed().set({ section: 'katalog', suppliersOpen: true }),
    },
  );
  const tabs: [RightPanelTab, string, string][] = [
    ['egenskaber', 'Egenskaber', 'det valgte på tegningen'],
    ['rumplan', 'Rumplan (panel)', 'rum indvendige mål vægge'],
    ['grupper', 'Grupper (panel)', 'grupper sikringer lavvolt forsyninger aktiv gruppe'],
    ['projekt', 'Projekt (panel)', 'projektindstillinger forsyning ze jordingssystem rumhøjde gitter'],
  ];
  for (const [id, label, kw] of tabs)
    out.push({
      id: `panel:${id}`,
      kind: 'side',
      label,
      detail: 'Panelet til højre',
      keywords: kw,
      run: () => {
        toDrawing();
        ed().set({ rightTab: id });
        setRightHidden(false);
      },
    });
  return out;
}

function toolEntries(): SearchEntry[] {
  // Rumplan, rum, væg og kalibrér ligger under "Hus" (v0.26)
  const house: SearchEntry[] = HOUSE_MODES.map((m) => ({
    id: `hus:${m.id}`,
    kind: 'værktøj' as const,
    label: `${HOUSE_LABEL} → ${m.label}`,
    detail: 'Værktøj',
    shortcut: m.id === 'rum' ? undefined : m.key,
    keywords: `tegn hus ${TOOLS.filter((t) => t.key === m.key && HOUSE_TOOLS.has(t.id)).map((t) => t.label).join(' ')}`,
    help: m.help,
    run: () => {
      toDrawing();
      ed().setHouseMode(m.id);
    },
  }));
  return [...house, ...TOOLS.filter((t) => !HOUSE_TOOLS.has(t.id)).map((t) => ({
    id: `værktøj:${t.id}`,
    kind: 'værktøj' as const,
    label: t.label,
    detail: 'Værktøj',
    shortcut: t.key,
    keywords: 'tegn',
    run: () => {
      toDrawing();
      ed().setTool(t.id);
    },
  }))];
}

function viewEntries(): SearchEntry[] {
  const e = ed();
  const on = (b: boolean) => (b ? ' · slået til' : ' · slået fra');
  const toggle3d = (patch: Partial<View3DOptions>) => () => {
    toDrawing();
    if (ed().viewMode === '2d') ed().set({ viewMode: 'split' });
    ed().set({ view3d: { ...ed().view3d, ...patch } });
  };
  const v = e.view3d;
  const roofHidden = v.roof === 'skjul' && !v.trusses && !v.roofTrim;
  return [
    { id: 'vis:gitter-snap', kind: 'visning', label: 'Snap til gitter', detail: `Statuslinjen${on(e.snapGrid)}`, shortcut: 'F9', run: () => ed().set({ snapGrid: !ed().snapGrid }) },
    { id: 'vis:objekt-snap', kind: 'visning', label: 'Snap til objekter', detail: `Statuslinjen${on(e.snapObjects)}`, shortcut: 'F3', run: () => ed().set({ snapObjects: !ed().snapObjects }) },
    { id: 'vis:ortho', kind: 'visning', label: 'Ortogonal (lås til vandret/lodret)', detail: `Statuslinjen${on(e.ortho)}`, shortcut: 'F8', keywords: 'vinkellås vinkel', run: () => ed().set({ ortho: !ed().ortho }) },
    {
      id: 'vis:strøm',
      kind: 'visning',
      label: e.sim.on ? 'Slå simuleret strøm fra' : 'Sæt strøm på (simulering)',
      detail: 'Statuslinjen → Strøm',
      keywords: 'simulering strøm afbrydere lamper lyse',
      run: () => {
        toDrawing();
        ed().set({ sim: { ...ed().sim, on: !ed().sim.on } });
      },
    },
    // Hver slags tekst for sig ("Egne tekster" findes i forvejen som lag)
    ...TEXT_KINDS.filter((k) => k.id !== 'notes').map((k): SearchEntry => ({
      id: `vis:tekst-${k.id}`,
      kind: 'visning',
      label: `Vis/skjul ${k.label.charAt(0).toLowerCase()}${k.label.slice(1)}`,
      detail: `Tekst på tegningen${on(e.text[k.id])}`,
      keywords: 'tekst navn betegnelse label fylder skjul',
      help: k.hint,
      run: () => {
        toDrawing();
        setDrawText({ [k.id]: !ed().text[k.id] });
      },
    })),
    {
      id: 'vis:filter',
      kind: 'visning',
      label: 'Filter på tegningen',
      detail: 'Statuslinjen → Filter',
      keywords: 'filter nedton skjul kabeltype gruppe',
      run: () => {
        toDrawing();
        ed().set({ showFilter: true });
      },
    },
    { id: 'vis:xray', kind: 'visning', label: 'Gennemsigtige vægge i 3D', detail: `3D${on(v.xray)}`, keywords: 'røntgen se kabler i væggen', run: toggle3d({ xray: !v.xray }) },
    { id: 'vis:etager', kind: 'visning', label: 'Alle etager i 3D', detail: `3D${on(v.allFloors)}`, keywords: 'stablet', run: toggle3d({ allFloors: !v.allFloors }) },
    { id: 'vis:zoner', kind: 'visning', label: 'Områder i baderum i 3D', detail: `3D${on(v.zones)}`, keywords: 'zone 0 1 2 bad', run: toggle3d({ zones: !v.zones }) },
    { id: 'vis:rum3d', kind: 'visning', label: 'Rum i 3D', detail: `3D${on(v.rooms)}`, run: toggle3d({ rooms: !v.rooms }) },
    { id: 'vis:navne3d', kind: 'visning', label: 'Navne i 3D', detail: `3D${on(v.labels)}`, keywords: 'tekster betegnelser', run: toggle3d({ labels: !v.labels }) },
    { id: 'vis:spær3d', kind: 'visning', label: 'Gitterspær i 3D', detail: `3D${on(v.trusses)}`, keywords: 'tag spær', run: toggle3d({ trusses: !v.trusses }) },
    {
      id: 'vis:tag3d',
      kind: 'visning',
      label: roofHidden ? 'Vis taget i 3D' : 'Skjul taget i 3D',
      detail: '3D',
      keywords: 'tag tagflade gavle udhæng se ned i huset',
      run: toggle3d(roofHidden ? { roof: 'gennemsigtig', trusses: true, roofTrim: true } : { roof: 'skjul', trusses: false, roofTrim: false }),
    },
  ];
}

function symbolEntries(): SearchEntry[] {
  return SYMBOLS.map((s) => ({
    id: `symbol:${s.id}`,
    kind: 'symbol' as const,
    label: s.name,
    detail: `Sæt ind · ${s.category}`,
    keywords: `${s.id.replace(/-/g, ' ')} ${s.materialName ?? ''} placér indsæt`,
    symbolId: s.id,
    run: () => {
      toDrawing();
      ed().set({ activeSymbolId: s.id, activeCatalogId: null, tool: 'device', statusMessage: `${s.name}: klik for at placere · Esc afslutter` });
    },
  }));
}

function catalogEntries(): SearchEntry[] {
  return useCatalog.getState().catalog.items.map((it) => ({
    id: `vare:${it.id}`,
    kind: 'vare' as const,
    label: it.name,
    detail: `${ITEM_KIND_LABEL[it.kind]}${it.elNumber ? ` · EL ${it.elNumber}` : ''}${it.symbolId ? ' · sæt ind' : ''}`,
    keywords: `${it.elNumber ?? ''} ${(it.elNumber ?? '').replace(/\s/g, '')} ${it.ean ?? ''} ${(it.matchKeys ?? []).join(' ')} vare`,
    symbolId: it.symbolId,
    run: () => {
      if (it.symbolId) {
        toDrawing();
        placeCatalogItem(it);
      } else openCatalogItem(it.id);
    },
  }));
}

function projectEntries(): SearchEntry[] {
  const p = useProject.getState().project;
  const out: SearchEntry[] = [];
  const many = p.sheets.length > 1;
  for (const s of p.sheets) {
    out.push({
      id: `ark:${s.id}`,
      kind: 'ark',
      label: s.name,
      detail: `Ark · ${s.devices.length} symboler`,
      keywords: 'etage ark',
      run: () => {
        toDrawing();
        if (ed().activeSheetId !== s.id) switchSheet(s.id);
      },
    });
    for (const r of s.rooms)
      out.push({
        id: `rum:${r.id}`,
        kind: 'rum',
        label: r.name || ROOM_TYPE_LABEL[r.type] || 'Rum',
        detail: `${ROOM_TYPE_LABEL[r.type] ?? 'Rum'}${many ? ` · ${s.name}` : ''}`,
        keywords: `rum ${ROOM_TYPE_LABEL[r.type] ?? ''}`,
        run: () => selectAndZoom(s.id, { kind: 'room', id: r.id }),
      });
    const bySymbol = new Map<string, number>();
    for (const d of s.devices) {
      bySymbol.set(d.symbolId, (bySymbol.get(d.symbolId) ?? 0) + 1);
      const sym = getSymbol(d.symbolId);
      if (!d.label?.trim() && sym.id !== 'tavle' && sym.id !== 'tavle-under') continue;
      out.push({
        id: `element:${d.id}`,
        kind: 'på tegningen',
        label: d.label?.trim() ? `${d.label.trim()} (${sym.name.toLowerCase()})` : sym.name,
        detail: `Symbol på tegningen${many ? ` · ${s.name}` : ''}`,
        keywords: `${sym.name} ${d.props.productName ?? ''}`,
        symbolId: d.symbolId,
        run: () => selectAndZoom(s.id, { kind: 'device', id: d.id }),
      });
    }
  }
  // "Find alle" pr. symboltype i projektet
  const counts = new Map<string, number>();
  for (const s of p.sheets) for (const d of s.devices) counts.set(d.symbolId, (counts.get(d.symbolId) ?? 0) + 1);
  for (const [symbolId, n] of counts) {
    const sym = getSymbol(symbolId);
    out.push({
      id: `alle:${symbolId}`,
      kind: 'på tegningen',
      label: `Find alle: ${sym.name}`,
      detail: `${n} stk. i projektet`,
      keywords: `${symbolId.replace(/-/g, ' ')} marker vis`,
      symbolId,
      run: () => {
        const refs = p.sheets.flatMap((s) => s.devices.filter((d) => d.symbolId === symbolId).map((d) => ({ sheetId: s.id, kind: 'device' as const, id: d.id })));
        showOnDrawing(refs, { symbolIds: [symbolId] });
      },
    });
  }
  for (const g of p.groups) {
    out.push({
      id: `gruppe:${g.id}`,
      kind: 'gruppe',
      label: `Gruppe ${g.number}${g.name ? ` – ${g.name}` : ''}`,
      detail: `${g.protection.type} ${g.protection.curve ?? ''}${g.protection.ratingA} A${g.rcd ? ` · RCD ${g.rcd.ratingMa} mA` : ''}`,
      keywords: `gr ${g.number} gr${g.number} gruppe${g.number} kreds`,
      run: () => {
        const refs = p.sheets.flatMap((s) => [
          ...s.devices.filter((d) => inGroup(d, g.id)).map((d) => ({ sheetId: s.id, kind: 'device' as const, id: d.id })),
          ...s.cables.filter((c) => c.groupId === g.id).map((c) => ({ sheetId: s.id, kind: 'cable' as const, id: c.id })),
        ]);
        if (refs.length) showOnDrawing(refs, { groupIds: [g.id] });
        else toDrawing();
        ed().set({ rightTab: 'grupper', activeGroupId: g.id });
        setRightHidden(false);
      },
    });
  }
  return out;
}

function referenceEntries(): SearchEntry[] {
  const out: SearchEntry[] = [];
  for (const r of RULES)
    out.push({
      id: `regel:${r.id}`,
      kind: 'regel',
      label: r.title,
      detail: `Regeltjek · ${r.area} · ${r.ref}`,
      keywords: 'regel krav kontrol',
      help: r.about,
      run: () => ed().set({ section: 'regler', focusTarget: { kind: 'rule', id: r.id } }),
    });
  for (const t of DEFAULT_TABLES)
    out.push({
      id: `tabel:${t.id}`,
      kind: 'tabel',
      label: t.title,
      detail: `Fil → Tabelværdier · ${t.source}`,
      keywords: 'tabel tabelværdier værdier',
      help: t.description,
      run: () => ed().set({ section: 'tabeller', focusTarget: { kind: 'table', id: t.id } }),
    });
  for (const h of HELP_TOPICS)
    out.push({
      id: `hjælp:${h.id}`,
      kind: 'hjælp',
      label: h.title,
      detail: 'Hjælp',
      keywords: `hjælp hvordan ${h.keywords ?? ''}`,
      help: h.text,
      run: () => ed().set({ showHelp: true, focusTarget: { kind: 'help', id: h.id } }),
    });
  for (const f of allFieldHelp())
    out.push({ id: `felt:${f.key}`, kind: 'felt', label: f.label, detail: f.place ? `Forklaring · ${f.place}` : 'Forklaring', keywords: 'hvad betyder forklaring', help: f.text });
  for (const [k, v] of KEYS)
    out.push({ id: `genvej:${k}`, kind: 'genvej', label: v, detail: 'Tastaturgenvej', shortcut: k, keywords: 'genvej tast tastatur', run: () => ed().set({ showHelp: true }) });
  return out;
}

/** Alle søgbare ting lige nu. */
export function buildSearchEntries(): SearchEntry[] {
  const parts: (() => SearchEntry[])[] = [pageEntries, toolEntries, menuEntries, viewEntries, projectEntries, symbolEntries, catalogEntries, referenceEntries];
  const out: SearchEntry[] = [];
  for (const f of parts) {
    try {
      out.push(...f());
    } catch (e) {
      // Én del, der fejler, må ikke tage hele søgningen med sig.
      console.warn('Søgning:', e);
    }
  }
  return out;
}

/** Forslag, når søgefeltet er tomt. */
export const SUGGESTED = ['side:tavle', 'side:regler', 'side:materialer', 'side:katalog', 'værktøj:cable', 'værktøj:plan', 'menu:Fil:Udskriv / gem som PDF…'];
