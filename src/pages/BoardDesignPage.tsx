import type { Draft } from 'immer';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { redo, undo } from '../app/commands';
import { addMissing, canPlace, findFree, newBoard, orphanItems, suggestWiring } from '../board/autoplace';
import { BoardSvg, termKey, type BoardSel } from '../board/BoardSvg';
import { itemLabel, KIND_LABEL, MANUAL_KINDS, MODULE_MM, PART_ITEM_KIND, PART_SHORT, poleKind, WIRE_COLORS, WIRE_KIND_LABEL } from '../board/catalog';
import { applyCatalogToPart, boardItemCatalog, newPart, placePart } from '../board/parts';
import { defAt, fitsTerminal, sideDefs, terminalText } from '../board/terminals';
import { allItems } from '../catalog/catalog';
import { useCatalog } from '../catalog/store';
import { findReady, READY_ITEMS } from '../catalog/ready';
import { addReadyItem } from '../catalog/actions';
import { addPart, BoardPartEditor } from '../panels/BoardParts';
import { useEditor } from '../store/editorStore';
import { boardHeat, boardSpace } from '../board/heat';
import { boardGeom, dragCorner, routeAll, terminalPos } from '../board/layout';
import { tablesFrom, TT, useTables } from '../calc/tables';
import { newId } from '../model/ids';
import type { BoardDesign, BoardItem, BoardPartKind, BoardTerminal, BoardWireKind, BoardWireStyle, CatalogItem, Point, Project } from '../model/types';
import { Check, Field, NumberInput, Select, TextInput } from '../panels/fields';
import { printDocument, type DocSpec } from '../print/PrintDialog';
import { useProject } from '../store/projectStore';
import { confirmDialog } from '../ui/dialogs';
import { StatusBadge } from './common';
import { AutoHelp } from '../help/HelpTip';

const STYLES: { value: BoardWireStyle; label: string }[] = [
  { value: 'bundt', label: 'Vinkelrette bundter' },
  { value: 'kanal', label: 'Kabelkanaler' },
  { value: 'bag', label: 'Bag skinnen' },
  { value: 'bue', label: 'Buede ledere' },
  { value: 'lige', label: 'Lige linjer' },
];
const KINDS: BoardWireKind[] = ['L', 'L1', 'L2', 'L3', 'N', 'PE', 'DC+', 'DC-', 'styring'];
const CS = [0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25];
const fmt = (n: number, d = 1) => n.toLocaleString('da-DK', { maximumFractionDigits: d });

type Tool = 'vælg' | 'leder' | 'kamskinne';

const BoardView3D = lazy(() => import('../board/BoardView3D'));

function upBoard(id: string, fn: (b: Draft<BoardDesign>) => void) {
  useProject.getState().mutate((d) => {
    const b = d.boards?.find((x) => x.id === id);
    if (b) fn(b);
  });
}

export function BoardDesignPage() {
  const project = useProject((s) => s.project);
  const boards = project.boards ?? [];
  const [boardId, setBoardId] = useState<string | null>(boards[0]?.id ?? null);
  const board = boards.find((b) => b.id === boardId) ?? boards[0] ?? null;
  useEffect(() => {
    if (!board && boards[0]) setBoardId(boards[0].id);
  }, [board, boards]);

  const create = () => {
    const b = newBoard(project, boards.length ? `Tavle ${boards.length + 1}` : 'Hovedtavle');
    useProject.getState().mutate((d) => void (d.boards ??= []).push(b));
    setBoardId(b.id);
  };

  if (!board)
    return (
      <div className="page">
        <div className="page-head">
          <h2>Tavledesign</h2>
        </div>
        <section className="card">
          <p>
            Her bygger du tavlen op: komponenterne på DIN-skinnerne, ledernes føring og hvor meget plads og varme der er. Grupper, fejlstrømsafbrydere,
            24 V-forsyninger og Shelly Pro-moduler hentes fra projektet og placeres automatisk – derefter flytter du rundt, som du vil.
          </p>
          <button className="primary" onClick={create} data-testid="board-create">
            Opret tavle ud fra projektet
          </button>
        </section>
      </div>
    );
  return <Designer key={board.id} board={board} boards={boards} setBoardId={setBoardId} onCreate={create} />;
}

function Designer({ board, boards, setBoardId, onCreate }: { board: BoardDesign; boards: BoardDesign[]; setBoardId: (id: string) => void; onCreate: () => void }) {
  const project = useProject((s) => s.project);
  const tv = useTables((s) => s.values);
  const tver = useTables((s) => s.verified);
  const T = useMemo(() => tablesFrom({ values: tv, verified: tver }), [tv, tver]);
  const [tool, setTool] = useState<Tool>('vælg');
  const [mode, setMode] = useState<'2d' | '3d'>('2d');
  const [sel, setSel] = useState<BoardSel>(null);
  const [lastCs, setLastCs] = useState(2.5);
  const [hover, setHover] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [vp, setVp] = useState<{ s: number; x: number; y: number } | null>(null);
  // Igangværende handlinger
  const [ghost, setGhost] = useState<{ item: BoardItem; row: number; pos: number; ok: boolean } | null>(null);
  const drag = useRef<{ kind: 'item'; it: BoardItem; dx: number } | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number } | { kind: 'handle'; wireId: string; index: number; pts: Point[]; ortho: boolean } | null>(null);
  const [tempWps, setTempWps] = useState<{ wireId: string; wps: Point[] } | null>(null);
  const [draft, setDraft] = useState<{ from: BoardTerminal; pts: Point[] } | null>(null);
  const [busStart, setBusStart] = useState<{ row: number; mod: number } | null>(null);
  const [mouse, setMouse] = useState<Point | null>(null);

  const geom = useMemo(() => boardGeom(board), [board]);
  const view = useMemo(() => (tempWps ? { ...board, wires: board.wires.map((w) => (w.id === tempWps.wireId ? { ...w, waypoints: tempWps.wps } : w)) } : board), [board, tempWps]);
  const routes = useMemo(() => routeAll(view, geom), [view, geom]);
  const heat = useMemo(() => boardHeat(board, project, T), [board, project, T]);
  const space = boardSpace(board);
  const orphans = useMemo(() => orphanItems(board, project), [board, project]);
  const catalog = useCatalog((s) => s.catalog);
  const boardCatalog = useMemo(() => allItems(catalog, project).filter((x) => x.board?.kind && !x.protection), [catalog, project]);
  const readyLeft = useMemo(() => READY_ITEMS.filter((r) => !findReady(catalog.items, r)), [catalog]);

  // Hop hertil fra regeltjekket ("Vis i tavlen")
  const focus = useEditor((s) => s.boardFocus);
  useEffect(() => {
    if (!focus) return;
    if (focus.boardId !== board.id) {
      if (boards.some((b) => b.id === focus.boardId)) setBoardId(focus.boardId);
      return;
    }
    setTool('vælg');
    setSel(focus.wireId ? { kind: 'wire', id: focus.wireId } : focus.itemId ? { kind: 'item', id: focus.itemId } : null);
    useEditor.setState({ boardFocus: null });
  }, [focus, board.id, boards, setBoardId]);

  // Størrelse og tilpasning
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const fit = () => {
    const s = Math.min((size.w - 40) / geom.W, (size.h - 40) / geom.H);
    setVp({ s, x: (size.w - geom.W * s) / 2, y: (size.h - geom.H * s) / 2 });
  };
  useEffect(() => {
    if (!vp && size.w > 50) fit();
  }, [size, vp]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = vp ?? { s: 1, x: 20, y: 20 };
  const toMm = (e: { clientX: number; clientY: number }): Point => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - v.x) / v.s, y: (e.clientY - r.top - v.y) / v.s };
  };

  // Tastatur (fortryd/slet/afbryd) – tegnesidens genveje virker ikke her.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === 'Escape') {
        setDraft(null);
        setBusStart(null);
        setTool('vælg');
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (sel) deleteSel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const deleteSel = () => {
    if (!sel) return;
    upBoard(board.id, (b) => {
      if (sel.kind === 'item') {
        b.items = b.items.filter((i) => i.id !== sel.id);
        b.wires = b.wires.filter((w) => !('itemId' in w.from && w.from.itemId === sel.id) && !('itemId' in w.to && w.to.itemId === sel.id));
      } else if (sel.kind === 'wire') b.wires = b.wires.filter((w) => w.id !== sel.id);
      else b.busbars = b.busbars.filter((x) => x.id !== sel.id);
    });
    setSel(null);
  };

  const guessKind = (a: BoardTerminal, c: BoardTerminal): BoardWireKind => {
    for (const t of [a, c]) {
      if ('itemId' in t) {
        const it = board.items.find((i) => i.id === t.itemId);
        if (!it) continue;
        const ph = it.groupId ? project.groups.find((x) => x.id === it.groupId)?.phase : undefined;
        return poleKind(it, t.side, t.pole, ph);
      }
    }
    return 'L';
  };

  const finishWire = (to: BoardTerminal) => {
    if (!draft) return;
    const kind = guessKind(draft.from, to);
    const w = { id: newId('led'), from: draft.from, to, kind, crossSectionMm2: lastCs, ...(draft.pts.length ? { waypoints: draft.pts } : {}) };
    upBoard(board.id, (b) => void b.wires.push(w));
    setDraft(null);
    setSel({ kind: 'wire', id: w.id });
  };

  const onTerminal = (e: React.PointerEvent, t: BoardTerminal) => {
    e.stopPropagation();
    if (tool !== 'leder') return;
    if (!draft) setDraft({ from: t, pts: [] });
    else finishWire(t);
  };

  const onBgDown = (e: React.PointerEvent) => {
    const p = toMm(e);
    if (tool === 'leder' && e.button === 0) {
      // Klik ved kanten: ind/ud af tavlen
      const edge = p.y < 18 ? 'top' : p.y > geom.H - 18 ? 'bottom' : null;
      if (edge && p.x > 0 && p.x < geom.W) {
        const t: BoardTerminal = { edge, x: Math.round(p.x) };
        if (!draft) setDraft({ from: t, pts: [] });
        else finishWire(t);
        return;
      }
      if (draft) setDraft({ ...draft, pts: [...draft.pts, { x: Math.round(p.x), y: Math.round(p.y) }] });
      return;
    }
    if (tool === 'kamskinne' && e.button === 0) {
      const row = Math.round((p.y - geom.railY(0)) / board.railPitchMm);
      const mod = Math.floor((p.x - geom.railX0) / MODULE_MM);
      if (row < 0 || row >= board.rows || mod < 0 || mod >= board.modulesPerRow) return;
      if (!busStart) setBusStart({ row, mod });
      else {
        if (busStart.row === row) {
          const bb = { id: newId('kam'), row, from: Math.min(busStart.mod, mod), to: Math.max(busStart.mod, mod), side: 'top' as const, phases: 1 as const };
          upBoard(board.id, (b) => void b.busbars.push(bb));
          setSel({ kind: 'busbar', id: bb.id });
        }
        setBusStart(null);
      }
      return;
    }
    setSel(null);
    drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };

  const onItemDown = (e: React.PointerEvent, it: BoardItem) => {
    if (tool === 'kamskinne') return; // lad klikket gå igennem til baggrunden
    e.stopPropagation();
    if (tool !== 'vælg') return;
    setSel({ kind: 'item', id: it.id });
    const p = toMm(e);
    drag.current = { kind: 'item', it, dx: p.x - (geom.railX0 + it.pos * MODULE_MM) };
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const onWireDown = (e: React.PointerEvent, w: { id: string }) => {
    if (tool !== 'vælg') return;
    e.stopPropagation();
    setSel({ kind: 'wire', id: w.id });
  };

  const onHandleDown = (e: React.PointerEvent, wireId: string, index: number) => {
    e.stopPropagation();
    const r = routes.get(wireId);
    const w = board.wires.find((x) => x.id === wireId);
    if (!r || !w) return;
    const style = w.style ?? board.style;
    drag.current = { kind: 'handle', wireId, index, pts: r.points, ortho: style === 'bundt' || style === 'kanal' };
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const onMove = (e: React.PointerEvent) => {
    const p = toMm(e);
    setMouse(p);
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'pan') setVp({ ...v, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy });
    else if (d.kind === 'item') {
      const pos = Math.round((p.x - d.dx - geom.railX0) / MODULE_MM);
      const row = Math.max(0, Math.min(board.rows - 1, Math.round((p.y - geom.railY(0)) / board.railPitchMm)));
      setGhost({ item: d.it, row, pos, ok: canPlace(board, d.it.id, row, pos, d.it.width) });
    } else if (d.kind === 'handle') setTempWps({ wireId: d.wireId, wps: dragCorner(d.pts, d.index, { x: Math.round(p.x), y: Math.round(p.y) }, d.ortho) });
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === 'item' && ghost) {
      if (ghost.ok && (ghost.row !== d.it.row || ghost.pos !== d.it.pos))
        upBoard(board.id, (b) => {
          const it = b.items.find((i) => i.id === d.it.id);
          if (it) (it.row = ghost.row), (it.pos = ghost.pos);
        });
      setGhost(null);
    }
    if (d?.kind === 'handle' && tempWps) {
      const wps = tempWps.wps;
      upBoard(board.id, (b) => {
        const w = b.wires.find((x) => x.id === tempWps.wireId);
        if (w) w.waypoints = wps;
      });
      setTempWps(null);
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const f = Math.exp(-e.deltaY * 0.0015);
    const s = Math.min(20, Math.max(0.2, v.s * f));
    setVp({ s, x: mx - ((mx - v.x) * s) / v.s, y: my - ((my - v.y) * s) / v.s });
  };

  const draftPts = draft ? [terminalPos(board, geom, draft.from)?.p ?? { x: 0, y: 0 }, ...draft.pts, ...(mouse ? [mouse] : [])] : null;

  const addManual = (k: (typeof MANUAL_KINDS)[number]) => {
    const at = findFree(board, k.width);
    if (!at) return void confirmDialog('Ingen plads', 'Der er ikke plads på skinnerne. Tilføj en række, eller gør rækkerne længere.', 'OK');
    const it: BoardItem = { id: newId('tk'), kind: k.kind, width: k.width, poles: k.poles, label: '', ...at };
    upBoard(board.id, (b) => void b.items.push(it));
    setSel({ kind: 'item', id: it.id });
  };

  const addPartHere = (kind: BoardPartKind) => {
    const r = addPart(kind, board.id);
    if (r.itemId) setSel({ kind: 'item', id: r.itemId });
    else void confirmDialog('Ingen plads', `${PART_SHORT[kind]} er oprettet under Tavle, men der er ikke plads på skinnerne. Tilføj en række, eller gør rækkerne længere.`, 'OK');
  };

  /** Sæt en vare fra Mine varer i tavlen (SPD/måler/omskifter bliver en tavlekomponent i projektet). */
  const addCatalogItem = (ci: CatalogItem) => {
    const spec = ci.board!;
    const partKind = (Object.keys(PART_ITEM_KIND) as BoardPartKind[]).find((k) => PART_ITEM_KIND[k] === spec.kind);
    if (partKind) {
      const p = newPart(partKind, project);
      applyCatalogToPart(p, ci);
      let itemId: string | null = null;
      useProject.getState().mutate((d) => {
        (d.boardParts ??= []).push(p);
        itemId = placePart(d as Project, board.id, p.id);
      });
      if (itemId) setSel({ kind: 'item', id: itemId });
      else void confirmDialog('Ingen plads', `${ci.name} er oprettet under Tavle, men der er ikke plads på skinnerne.`, 'OK');
      return;
    }
    const width = spec.width ?? MANUAL_KINDS.find((k) => k.kind === spec.kind)?.width ?? 2;
    const at = findFree(board, width);
    if (!at) return void confirmDialog('Ingen plads', 'Der er ikke plads på skinnerne. Tilføj en række, eller gør rækkerne længere.', 'OK');
    const poles = spec.poles ?? MANUAL_KINDS.find((k) => k.kind === spec.kind)?.poles ?? 2;
    const it: BoardItem = { id: newId('tk'), kind: spec.kind, width, poles, label: ci.name, catalogId: ci.id, ...at, ...(spec.lossW !== undefined ? { lossW: spec.lossW } : {}), ...(spec.ratingA ? { ratingA: spec.ratingA } : {}) };
    upBoard(board.id, (b) => void b.items.push(it));
    setSel({ kind: 'item', id: it.id });
  };

  const suggest = async () => {
    if (board.wires.length && !(await confirmDialog('Foreslå ledninger', 'De nuværende ledere og kamskinner erstattes af et nyt forslag. Fortsæt?', 'Erstat'))) return;
    const v = (i: number) => T.get('tavle-tjek').values[i][0];
    const s = suggestWiring(board, project, { line1: v(TT.spdLine1), pe1: v(TT.spdPe1), line2: v(TT.spdLine2), pe2: v(TT.spdPe2) });
    upBoard(board.id, (b) => {
      b.wires = s.wires;
      b.busbars = s.busbars;
    });
  };

  const print = () => printDocument(boardDesignDoc(project, board));

  return (
    <div className="board-designer" data-testid="board-designer">
      <aside className="bd-left">
        <div className="bd-boards">
          <select value={board.id} onChange={(e) => setBoardId(e.target.value)}>
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <button className="small" onClick={onCreate} title="Ny tavle">
            +
          </button>
        </div>
        <div className="bd-tools" role="group" aria-label="Værktøj">
          {(
            [
              ['vælg', 'Vælg og flyt'],
              ['leder', 'Tegn leder'],
              ['kamskinne', 'Kamskinne'],
            ] as [Tool, string][]
          ).map(([t, l]) => (
            <button key={t} className={tool === t ? 'on' : ''} onClick={() => (setTool(t), setDraft(null), setBusStart(null))} data-tool={t}>
              {l}
            </button>
          ))}
        </div>
        <p className="muted small">
          {tool === 'vælg' && 'Træk komponenterne langs skinnerne. Klik på en leder for at rette den – træk i de firkantede knækpunkter.'}
          {tool === 'leder' && (draft ? 'Klik på en klemme for at slutte (eller ved kanten for ud af tavlen). Klik på tomme steder for knækpunkter. Esc afbryder.' : 'Klik på en klemme (eller ved tavlens top/bund) for at starte en leder.')}
          {tool === 'kamskinne' && (busStart ? 'Klik på det sidste modul på samme række.' : 'Klik på det første modul, kamskinnen skal dække.')}
        </p>
        <div className="bd-section">
          <h4>Fra projektet</h4>
          <button
            onClick={() =>
              upBoard(board.id, (b) => {
                const r = addMissing(b as BoardDesign, project);
                if (r.noRoom) setTimeout(() => confirmDialog('Ingen plads', `${r.noRoom} komponent(er) kunne ikke være på skinnerne.`, 'OK'));
              })
            }
          >
            Tilføj manglende
          </button>
          <button onClick={suggest} data-testid="board-suggest">
            Foreslå ledninger
          </button>
          <AutoHelp k="knap:Foreslå ledninger" />
          {board.wires.length > 0 && (
            <button
              onClick={async () => {
                if (await confirmDialog('Fjern ledere', 'Fjern alle ledere og kamskinner?', 'Fjern'))
                  upBoard(board.id, (b) => {
                    b.wires = [];
                    b.busbars = [];
                  });
              }}
            >
              Fjern alle ledere
            </button>
          )}
          {orphans.length > 0 && (
            <div className="bd-warn">
              {orphans.length} komponent(er) findes ikke i projektet længere.{' '}
              <button
                className="small"
                onClick={() =>
                  upBoard(board.id, (b) => {
                    const ids = new Set(orphans.map((o) => o.id));
                    b.items = b.items.filter((i) => !ids.has(i.id));
                    b.wires = b.wires.filter((w) => !('itemId' in w.from && ids.has(w.from.itemId)) && !('itemId' in w.to && ids.has(w.to.itemId)));
                  })
                }
              >
                Fjern
              </button>
            </div>
          )}
        </div>
        <div className="bd-section">
          <h4>Tilføj komponent</h4>
          <div className="bd-palette">
            {(['spd', 'maaler', 'omskifter'] as const).map((k) => (
              <button key={k} className="small" onClick={() => addPartHere(k)} data-testid={`bd-add-${k}`}>
                {k === 'omskifter' ? 'Omskifter 1-0-2' : k === 'spd' ? 'Overspænding (SPD)' : 'Elmåler'}
              </button>
            ))}
            {MANUAL_KINDS.filter((k) => k.kind !== 'overspænding').map((k) => (
              <button key={k.kind} className="small" onClick={() => addManual(k)}>
                {KIND_LABEL[k.kind]}
              </button>
            ))}
          </div>
          <select
            value=""
            onChange={(e) => {
              const v = e.target.value;
              const ci = v.startsWith('ready:') ? addReadyItem(v.slice(6)) : boardCatalog.find((x) => x.id === v);
              if (ci?.board) addCatalogItem(ci);
            }}
            data-testid="bd-add-catalog"
          >
            <option value="">Fra Mine varer …</option>
            {boardCatalog.map((ci) => (
              <option key={ci.id} value={ci.id}>
                {ci.name} ({KIND_LABEL[ci.board!.kind].toLowerCase()})
              </option>
            ))}
            {readyLeft.length > 0 && (
              <optgroup label="Færdige varer (lægges i Mine varer)">
                {readyLeft.map((r) => (
                  <option key={r.id} value={`ready:${r.id}`}>
                    {r.item.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
        <div className="bd-section">
          <h4>Ledere</h4>
          <div className="bd-legend">
            {(['L1', 'L2', 'L3', 'N', 'PE', 'DC+', 'DC-'] as BoardWireKind[]).map((k) => (
              <span key={k}>
                <i style={{ background: WIRE_COLORS[k], ...(k === 'PE' ? { backgroundImage: 'repeating-linear-gradient(90deg, #f2d218 0 4px, transparent 4px 8px)' } : {}) }} />
                {WIRE_KIND_LABEL[k]}
              </span>
            ))}
          </div>
          <Field label="Nye ledere">
            <Select value={lastCs} options={CS.map((c) => ({ value: c, label: `${fmt(c, 2)} mm²` }))} onChange={setLastCs} />
          </Field>
        </div>
        <div className="bd-section">
          <button onClick={fit}>Tilpas visning</button>
          <button onClick={print}>Udskriv tavletegning…</button>
        </div>
      </aside>

      <div className="bd-canvas" ref={wrap}>
        <span className="seg bd-mode" role="group" aria-label="Visning">
          <button className={mode === '2d' ? 'on' : ''} onClick={() => setMode('2d')} data-mode="2d">
            2D
          </button>
          <button className={mode === '3d' ? 'on' : ''} onClick={() => setMode('3d')} data-mode="3d">
            3D
          </button>
        </span>
        {mode === '3d' && (
          <Suspense fallback={<p className="muted" style={{ padding: 20 }}>Indlæser 3D …</p>}>
            <BoardView3D board={board} project={project} />
          </Suspense>
        )}
        <svg
          style={{ display: mode === '3d' ? 'none' : undefined, cursor: tool === 'vælg' ? 'default' : 'crosshair' }}
          ref={svgRef}
          width={size.w}
          height={size.h}
          onPointerDown={onBgDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onWheel={onWheel}
          onContextMenu={(e) => e.preventDefault()}
          data-testid="board-svg"
        >
          <rect width={size.w} height={size.h} fill="#f6f7f9" />
          <g transform={`translate(${v.x} ${v.y}) scale(${v.s})`}>
            <BoardSvg
              board={view}
              project={project}
              geom={geom}
              routes={routes}
              sel={sel}
              ghost={ghost}
              showTerminals={tool === 'leder'}
              hoverTerminal={hover}
              draft={draftPts}
              onItemDown={onItemDown}
              onWireDown={onWireDown}
              onBusbarDown={(e, id) => {
                if (tool !== 'vælg') return;
                e.stopPropagation();
                setSel({ kind: 'busbar', id });
              }}
              onTerminal={onTerminal}
              onTerminalHover={setHover}
              onHandleDown={tool === 'vælg' ? onHandleDown : undefined}
            />
            {busStart && (
              <rect x={geom.railX0 + busStart.mod * MODULE_MM} y={geom.railY(busStart.row) - 40} width={MODULE_MM} height={8} fill="#c98a3a" opacity={0.7} pointerEvents="none" />
            )}
          </g>
        </svg>
      </div>

      <aside className="bd-right props">
        {sel ? (
          <SelectionProps board={board} sel={sel} heatItem={sel.kind === 'item' ? heat.items.find((i) => i.itemId === sel.id) : undefined} route={sel.kind === 'wire' ? routes.get(sel.id) : undefined} onDelete={deleteSel} />
        ) : (
          <BoardProps board={board} />
        )}
        <section className="section">
          <div className="section-head">
            <h4>Plads</h4>
          </div>
          <p className="bd-kv" data-testid="board-space">
            <b>{space.used}</b> af {space.total} moduler brugt · <b>{space.free}</b> ledige ({fmt(space.reservePct, 0)} % reserve)
          </p>
        </section>
        <section className="section" data-testid="board-heat">
          <div className="section-head">
            <h4>Varme</h4>
            <StatusBadge level={heat.level} />
          </div>
          <table className="kv">
            <tbody>
              <tr>
                <td>Effekttab, komponenter</td>
                <td>{fmt(heat.totalW - heat.wiresW)} W</td>
              </tr>
              <tr>
                <td>Effekttab, ledere</td>
                <td>{fmt(heat.wiresW)} W</td>
              </tr>
              <tr>
                <td>
                  <b>I alt</b>
                </td>
                <td>
                  <b>{fmt(heat.totalW)} W</b>
                  {heat.maxLossW ? ` af ${fmt(heat.maxLossW)} W` : ''}
                </td>
              </tr>
              <tr>
                <td>Tavlens mål (B × H × D)</td>
                <td>
                  {fmt(heat.size.w, 0)} × {fmt(heat.size.h, 0)} × {fmt(heat.size.d, 0)} mm
                </td>
              </tr>
              <tr>
                <td>Temperaturstigning</td>
                <td>ca. {fmt(heat.deltaT)} K</td>
              </tr>
              <tr>
                <td>Inde i tavlen</td>
                <td>ca. {fmt(heat.insideC)} °C</td>
              </tr>
            </tbody>
          </table>
          {heat.messages.map((m) => (
            <p key={m} className="muted small">
              {m}
            </p>
          ))}
          <p className="muted small">Vejledende beregning (k · effektiv overflade). Tallene kan rettes under Fil → Tabelværdier.</p>
        </section>
      </aside>
    </div>
  );
}

function BoardProps({ board: b }: { board: BoardDesign }) {
  const up = (fn: (x: Draft<BoardDesign>) => void) => upBoard(b.id, fn);
  const minRows = Math.max(1, ...b.items.map((i) => i.row + 1));
  const minMods = Math.max(4, ...b.items.map((i) => i.pos + i.width));
  return (
    <>
      <div className="props-title">
        <h3>Tavle</h3>
        <button
          className="danger small"
          onClick={async () => {
            if (await confirmDialog('Slet tavle', `Slet ${b.name}?`, 'Slet')) useProject.getState().mutate((d) => void (d.boards = (d.boards ?? []).filter((x) => x.id !== b.id)));
          }}
        >
          Slet
        </button>
      </div>
      <Field label="Navn">
        <TextInput value={b.name} onChange={(v) => up((x) => void (x.name = v || x.name))} />
      </Field>
      <div className="row2">
        <Field label="Rækker (DIN-skinner)">
          <NumberInput value={b.rows} min={minRows} max={12} onChange={(v) => up((x) => void (x.rows = Math.round(v ?? x.rows)))} />
        </Field>
        <Field label="Moduler pr. række">
          <NumberInput value={b.modulesPerRow} min={minMods} max={72} onChange={(v) => up((x) => void (x.modulesPerRow = Math.round(v ?? x.modulesPerRow)))} />
        </Field>
      </div>
      <div className="row2">
        <Field label="Rækkeafstand">
          <NumberInput value={b.railPitchMm} unit="mm" min={100} max={400} onChange={(v) => up((x) => void (x.railPitchMm = v ?? 125))} />
        </Field>
        <Field label="Dybde">
          <NumberInput value={b.depthMm} unit="mm" min={50} max={600} onChange={(v) => up((x) => void (x.depthMm = v ?? 100))} />
        </Field>
      </div>
      <div className="row2">
        <Field label="Kapsling">
          <Select value={b.material} options={[{ value: 'plast', label: 'Plast' }, { value: 'metal', label: 'Metal' }]} onChange={(v) => up((x) => void (x.material = v))} />
        </Field>
        <Field label="Montage">
          <Select value={b.mounting} options={[{ value: 'påvæg', label: 'På væg' }, { value: 'indbygget', label: 'Indbygget' }]} onChange={(v) => up((x) => void (x.mounting = v))} />
        </Field>
      </div>
      <div className="row2">
        <Field label="Max effekttab" hint="Fra tavlens datablad">
          <NumberInput value={b.maxLossW} unit="W" allowEmpty min={1} onChange={(v) => up((x) => void (x.maxLossW = v))} />
        </Field>
        <Field label="Omgivelse">
          <NumberInput value={b.ambientC} unit="°C" min={-20} max={60} onChange={(v) => up((x) => void (x.ambientC = v ?? 25))} />
        </Field>
      </div>
      <Field label="Afstand bagplade–skinne" hint="Plads til ledere bag DIN-skinnen">
        <NumberInput value={b.railStandoffMm ?? 25} unit="mm" min={12} max={120} onChange={(v) => up((x) => void (x.railStandoffMm = v ?? 25))} />
      </Field>
      <Field label="Lederføring">
        <Select value={b.style} options={STYLES} onChange={(v) => up((x) => void ((x.style = v), v === 'kanal' && (x.ducts = true)))} />
      </Field>
      <Check checked={b.ducts} onChange={(v) => up((x) => void (x.ducts = v))} label="Kabelkanaler mellem rækkerne og i siderne" />
      {b.ducts && (
        <Field label="Kanalbredde">
          <NumberInput value={b.ductMm} unit="mm" min={15} max={80} onChange={(v) => up((x) => void (x.ductMm = v ?? 30))} />
        </Field>
      )}
    </>
  );
}

function SelectionProps({ board, sel, heatItem, route, onDelete }: { board: BoardDesign; sel: NonNullable<BoardSel>; heatItem?: { lossW: number; currentA: number | null; ratingA: number | null; estimated: boolean }; route?: { length: number }; onDelete: () => void }) {
  const project = useProject((s) => s.project);
  if (sel.kind === 'item') {
    const it = board.items.find((i) => i.id === sel.id);
    if (!it) return null;
    const part = it.partId ? project.boardParts?.find((x) => x.id === it.partId) : undefined;
    const linked = !!(it.groupId || it.rcdUnitId || it.dcSupplyId || it.smart || part);
    const up = (fn: (x: Draft<BoardItem>) => void) =>
      upBoard(board.id, (b) => {
        const x = b.items.find((i) => i.id === it.id);
        if (x) fn(x);
      });
    return (
      <>
        <div className="props-title">
          <h3>{KIND_LABEL[it.kind]}</h3>
          <button className="danger small" onClick={onDelete}>
            Slet
          </button>
        </div>
        {part ? (
          <BoardPartEditor part={part} showPlan={false} />
        ) : (
          <>
            {linked ? (
              <p className="note">{itemLabel(it, project)} – hentet fra projektet.</p>
            ) : (
              <Field label="Betegnelse">
                <TextInput value={it.label} onChange={(v) => up((x) => void (x.label = v))} />
              </Field>
            )}
            {!linked && <ItemCatalogField item={it} onChange={(id) => up((x) => void (id ? (x.catalogId = id) : delete x.catalogId))} />}
            <div className="row2">
              <Field label="Bredde">
                <NumberInput
                  value={it.width}
                  unit="mod."
                  min={1}
                  max={24}
                  onChange={(v) => {
                    const w = Math.round(v ?? it.width);
                    if (canPlace(board, it.id, it.row, it.pos, w)) up((x) => void (x.width = w));
                  }}
                />
              </Field>
              {!it.terminals?.length && (
                <Field label="Poler/klemmer">
                  <NumberInput value={it.poles} min={0} max={24} onChange={(v) => up((x) => void (x.poles = Math.round(v ?? it.poles)))} />
                </Field>
              )}
            </div>
          </>
        )}
        <div className="row2">
          {!linked && (
            <Field label="Mærkestrøm">
              <NumberInput value={it.ratingA} unit="A" allowEmpty min={0} onChange={(v) => up((x) => void (x.ratingA = v))} />
            </Field>
          )}
          <Field label="Effekttab" hint={it.kind === 'psu' ? 'Fast værdi (ellers ud fra virkningsgrad)' : 'Ved mærkestrøm – tom = tabelværdi'}>
            <NumberInput value={it.lossW} unit="W" allowEmpty min={0} onChange={(v) => up((x) => void (x.lossW = v))} />
          </Field>
        </div>
        {heatItem && (
          <p className="bd-kv">
            Effekttab nu: <b>{fmt(heatItem.lossW, 2)} W</b>
            {heatItem.currentA !== null && heatItem.ratingA ? ` ved ${fmt(heatItem.currentA)} A af ${fmt(heatItem.ratingA)} A${heatItem.estimated ? ' (anslået)' : ''}` : ''}
          </p>
        )}
        <ItemTerminals board={board} item={it} project={project} />
      </>
    );
  }
  if (sel.kind === 'busbar') {
    const bb = board.busbars.find((x) => x.id === sel.id);
    if (!bb) return null;
    const up = (fn: (x: Draft<(typeof board.busbars)[number]>) => void) =>
      upBoard(board.id, (b) => {
        const x = b.busbars.find((y) => y.id === bb.id);
        if (x) fn(x);
      });
    return (
      <>
        <div className="props-title">
          <h3>Kamskinne</h3>
          <button className="danger small" onClick={onDelete}>
            Slet
          </button>
        </div>
        <div className="row2">
          <Field label="Faser">
            <Select value={bb.phases} options={[{ value: 1, label: '1-faset' }, { value: 3, label: '3-faset' }]} onChange={(v) => up((x) => void (x.phases = v))} />
          </Field>
          <Field label="Side">
            <Select value={bb.side} options={[{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bund' }]} onChange={(v) => up((x) => void (x.side = v))} />
          </Field>
        </div>
        <p className="bd-kv">
          Række {bb.row + 1}, modul {bb.from + 1}–{bb.to + 1} ({bb.to - bb.from + 1} moduler)
        </p>
      </>
    );
  }
  const w = board.wires.find((x) => x.id === sel.id);
  if (!w) return null;
  const up = (fn: (x: Draft<(typeof board.wires)[number]>) => void) =>
    upBoard(board.id, (b) => {
      const x = b.wires.find((y) => y.id === w.id);
      if (x) fn(x);
    });
  return (
    <>
      <div className="props-title">
        <h3>Leder</h3>
        <button className="danger small" onClick={onDelete}>
          Slet
        </button>
      </div>
      <div className="row2">
        <Field label="Funktion">
          <Select value={w.kind} options={KINDS.map((k) => ({ value: k, label: WIRE_KIND_LABEL[k] }))} onChange={(v) => up((x) => void (x.kind = v))} />
        </Field>
        <Field label="Tværsnit">
          <Select value={w.crossSectionMm2} options={CS.map((c) => ({ value: c, label: `${fmt(c, 2)} mm²` }))} onChange={(v) => up((x) => void (x.crossSectionMm2 = v))} />
        </Field>
      </div>
      <Field label="Føring">
        <Select
          value={w.style ?? ''}
          options={[{ value: '' as const, label: `Som tavlen (${STYLES.find((s) => s.value === board.style)?.label.toLowerCase()})` }, ...STYLES]}
          onChange={(v) => up((x) => void (v ? (x.style = v as BoardWireStyle) : delete x.style))}
        />
      </Field>
      {route && <p className="bd-kv">Længde ca. {fmt(route.length / 1000, 2)} m</p>}
      {w.waypoints?.length ? (
        <button onClick={() => up((x) => void delete x.waypoints)}>Nulstil føring</button>
      ) : (
        <p className="muted small">Træk i de firkantede punkter for at ændre føringen.</p>
      )}
    </>
  );
}

/** Vare fra kataloget til en komponent, der er sat i hånden. */
function ItemCatalogField({ item, onChange }: { item: BoardItem; onChange: (id: string | null) => void }) {
  const project = useProject((s) => s.project);
  const catalog = useCatalog((s) => s.catalog);
  const choices = useMemo(() => allItems(catalog, project).filter((x) => x.board?.kind === item.kind), [catalog, project, item.kind]);
  if (!choices.length && !item.catalogId) return null;
  return (
    <Field label="Vare fra kataloget" helpKey="tavle:Vare fra kataloget">
      <select value={item.catalogId ?? ''} onChange={(e) => onChange(e.target.value || null)} data-testid="item-catalog">
        <option value="">(ingen – typisk klemmeplan)</option>
        {choices.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Komponentens klemmer med de ledere, der sidder på dem (rød = forkert leder på klemmen). */
function ItemTerminals({ board, item, project }: { board: BoardDesign; item: BoardItem; project: Project }) {
  const catalog = useCatalog((s) => s.catalog);
  const ci = useMemo(() => boardItemCatalog(project, item, allItems(catalog, project)), [project, item, catalog]);
  const at = (side: 'top' | 'bottom', i: number) =>
    board.wires.filter((w) => [w.from, w.to].some((t) => 'itemId' in t && t.itemId === item.id && t.side === side && t.pole === i));
  const sides = (['top', 'bottom'] as const).map((side) => ({ side, defs: sideDefs(item, side) }));
  if (!sides.some((x) => x.defs.length)) return null;
  return (
    <section className="section" data-testid="item-terminals">
      <div className="section-head">
        <h4>Klemmer {item.terminals?.length && ci ? `(fra ${ci.name})` : '(typisk plan)'}</h4>
      </div>
      <div className="term-plan">
        {sides.map(({ side, defs }) => (
          <div key={side} className="term-row">
            <span className="muted small">{side === 'top' ? 'Foroven' : 'Forneden'}</span>
            {defs.map((d, i) => {
              const ws = at(side, i);
              const bad = ws.some((w) => !fitsTerminal(defAt(item, side, i), w.kind));
              return (
                <span
                  key={i}
                  className={'term-chip' + (bad ? ' bad' : '') + (d.role === 'kilde2' ? ' src2' : '')}
                  title={`${terminalText(d)}${ws.length ? ` – ${ws.map((w) => WIRE_KIND_LABEL[w.kind]).join(', ')}` : ' – ingen leder'}`}
                  style={{ borderColor: d.fn ? WIRE_COLORS[d.fn] : undefined, opacity: ws.length ? 1 : 0.6 }}
                  data-testid={`term-${side}-${i}`}
                >
                  {d.label}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className="muted small">Hold musen over en klemme for at se, hvad den er til, og hvilke ledere der sidder på den. Halvgennemsigtig = ingen leder.</p>
    </section>
  );
}

/** Tavletegning til udskrift. */
/** Tavledesignet til udskrift (også i PDF-mappen). */
export function boardDesignDoc(project: Project, board: BoardDesign): DocSpec {
  return { name: `${project.name} – ${board.name}`, paper: 'A4', landscape: true, render: () => <BoardPrint board={board} /> };
}

function BoardPrint({ board }: { board: BoardDesign }) {
  const project = useProject.getState().project;
  const state = useTables.getState();
  const T = tablesFrom({ values: state.values, verified: state.verified });
  const g = boardGeom(board);
  const routes = routeAll(board, g);
  const heat = boardHeat(board, project, T);
  const space = boardSpace(board);
  const counts = new Map<string, number>();
  for (const w of board.wires) counts.set(`${w.kind}|${w.crossSectionMm2}`, (counts.get(`${w.kind}|${w.crossSectionMm2}`) ?? 0) + (routes.get(w.id)?.length ?? 0));
  return (
    <div>
      <h1 className="doc-title">
        {board.name} – {project.name}
      </h1>
      <p className="doc-sub">
        {board.rows} rækker × {board.modulesPerRow} moduler · {space.used} moduler brugt, {space.free} ledige · effekttab ca. {fmt(heat.totalW)} W · ca. {fmt(heat.insideC)} °C inde i
        tavlen ved {fmt(board.ambientC)} °C · {new Date().toLocaleDateString('da-DK')}
      </p>
      <svg viewBox={`-5 -5 ${g.W + 10} ${g.H + 10}`} style={{ width: '100%', maxHeight: '150mm' }}>
        <BoardSvg board={board} project={project} geom={g} routes={routes} print />
      </svg>
      <div className="doc-section">
        <h2>Ledere i tavlen</h2>
        <table className="doc-table">
          <tbody>
            {[...counts.entries()].map(([k, len]) => {
              const [kind, cs] = k.split('|');
              return (
                <tr key={k}>
                  <td>{WIRE_KIND_LABEL[kind as BoardWireKind]}</td>
                  <td>{fmt(Number(cs), 2)} mm²</td>
                  <td style={{ textAlign: 'right' }}>ca. {fmt((len / 1000) * 1.1, 1)} m</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export { termKey };
