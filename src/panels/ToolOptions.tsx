import { CABLE_PRESETS, WALL_KINDS } from '../model/catalog';
import { useProject } from '../store/projectStore';
import { useShallow } from 'zustand/react/shallow';
import { setDrawText, houseModeOf, useEditor, type HouseMode, type ViewMode } from '../store/editorStore';
import { getSymbol } from '../symbols/library';
import { FURNITURE_KINDS } from '../furniture/catalog';
import type { FurnitureKind } from '../model/types';
import { SymbolIcon } from '../canvas/render/SymbolGlyph';
import { NumberInput } from './fields';
import { cableChoices } from '../catalog/catalog';
import { useCatalog } from '../catalog/store';
import { AutoHelp, HelpTip } from '../help/HelpTip';
import { HOUSE_LABEL, HOUSE_MODES } from './Toolbar';
import { importUnderlayCmd } from '../app/commands';
import { useBuilder } from '../canvas/tools/builder';
import { configSummary } from '../assembly/builder';

export function ToolOptions() {
  const tool = useEditor((s) => s.tool);
  const ed = useEditor(
    useShallow((s) => ({
      activeGroupId: s.activeGroupId,
      activeWallKind: s.activeWallKind,
      wallThicknessMm: s.wallThicknessMm,
      wallMode: s.wallMode,
      roomMode: s.roomMode,
      text: s.text,
      doorWidthMm: s.doorWidthMm,
      windowWidthMm: s.windowWidthMm,
      hingeRight: s.hingeRight,
      activeSymbolId: s.activeSymbolId,
      activeCablePresetId: s.activeCablePresetId,
      textSizeMm: s.textSizeMm,
      set: s.set,
    })),
  );
  const groups = useProject((s) => s.project.groups);
  const supplies = useProject((s) => s.project.dcSupplies);
  const activeDc = useEditor((s) => s.activeDcSupplyId);
  const roofPlace = useEditor((s) => s.roofPlace);
  const furn = useEditor(useShallow((s) => ({ kind: s.furnitureKind, mode: s.furnitureMode, moduleMm: s.furnitureModuleMm })));
  const hasRoof = useProject((s) => !!s.project.sheets.find((x) => x.id === useEditor.getState().activeSheetId)?.roof);
  const activeSheetId = useEditor((s) => s.activeSheetId);
  const underlay = useProject((s) => {
    const u = s.project.sheets.find((x) => x.id === activeSheetId)?.underlay;
    return u ? (u.calibrated ? 'kalibreret' : 'ukalibreret') : null;
  });
  const houseMode = useEditor((s) => houseModeOf(s));
  const set = ed.set;
  const wallMeasure = useEditor((s) => s.wallMeasure);
  const selected = useEditor((s) => s.selection.length > 0);
  const catalog = useCatalog((s) => s.catalog);
  const cables = cableChoices(catalog, CABLE_PRESETS);
  const dcSelect = (
    <label className="opt">
      Forsyning
      <select value={activeDc ?? ''} onChange={(e) => set({ activeDcSupplyId: e.target.value || null })} onKeyDown={(e) => e.stopPropagation()} data-testid="dc-active">
        <option value="">{supplies?.length === 1 ? `(${supplies[0].name})` : '(ingen)'}</option>
        {(supplies ?? []).map((x) => (
          <option key={x.id} value={x.id}>
            {x.name} – {x.outputV} V DC
          </option>
        ))}
      </select>
    </label>
  );
  const groupSelect = (
    <label className="opt">
      Gruppe
      <select value={ed.activeGroupId ?? ''} onChange={(e) => set({ activeGroupId: e.target.value || null })} onKeyDown={(e) => e.stopPropagation()}>
        <option value="">(ingen)</option>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.number} – {g.name}
          </option>
        ))}
      </select>
    </label>
  );
  const wallKindSelect = (
    <>
      <label className="opt">
        Vægtype
        <select
          value={ed.activeWallKind}
          onChange={(e) => {
            const k = WALL_KINDS.find((x) => x.id === e.target.value)!;
            set({ activeWallKind: k.id, wallThicknessMm: k.thicknessMm });
          }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {WALL_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
      </label>
      <label className="opt">
        Tykkelse
        <NumberInput value={ed.wallThicknessMm} unit="mm" min={10} width={90} onChange={(v) => set({ wallThicknessMm: v ?? 100 })} />
      </label>
    </>
  );
  let content = null;
  switch (tool) {
    case 'wall':
      content = (
        <>
          {wallKindSelect}
          <span className="seg" role="group" aria-label="Tegnemåde">
            <button className={ed.wallMode === 'linje' ? 'on' : ''} onClick={() => set({ wallMode: 'linje' })}>
              Linje
            </button>
            <button className={ed.wallMode === 'rektangel' ? 'on' : ''} onClick={() => set({ wallMode: 'rektangel' })}>
              Rektangel
            </button>
          </span>
          <span className="seg" role="group" aria-label="Mål til" title="Hvad længderne måles til: væggens midte, eller indersiden (indvendige mål – væggene lægges udenom)">
            <button className={wallMeasure === 'midte' ? 'on' : ''} onClick={() => set({ wallMeasure: 'midte' })} data-testid="wall-measure-midte">
              Mål til midte
            </button>
            <button className={wallMeasure === 'inderside' ? 'on' : ''} onClick={() => set({ wallMeasure: 'inderside' })} data-testid="wall-measure-inderside">
              Indvendige mål
            </button>
          </span>
          <AutoHelp k="værktøj:Indvendige mål" />
          <label className="opt">
            <input type="checkbox" checked={ed.text.walls} onChange={(e) => setDrawText({ walls: e.target.checked })} /> Vis væglængder
          </label>
          {wallMeasure === 'inderside' ? (
            <Hint more={`Væggene lægges udenom, når du lukker figuren ved første punkt eller dobbeltklikker. ${LOCK_HELP}`}>Klik på de indvendige hjørner</Hint>
          ) : ed.wallMode === 'linje' ? (
            <Hint more={`Dobbeltklik eller Esc slutter væggen. ${LOCK_HELP}`}>Klik fra hjørne til hjørne</Hint>
          ) : (
            <Hint>Klik på to modsatte hjørner</Hint>
          )}
        </>
      );
      break;
    case 'room':
      content =
        houseMode === 'fri' ? (
          <>
            {wallKindSelect}
            <Hint more={`Luk rummet med Enter eller ved første punkt. Ligger det op ad rumplanen, følger det med, når planen rettes. ${LOCK_HELP}`}>
              Klik på de indvendige hjørner
            </Hint>
          </>
        ) : (
          <>
            <span className="seg" role="group" aria-label="Tegnemåde for rum">
              <button className={ed.roomMode === 'klik' ? 'on' : ''} onClick={() => set({ roomMode: 'klik' })} data-testid="room-mode-klik">
                Klik i rummet
              </button>
              <button
                className={ed.roomMode === 'hjørner' ? 'on' : ''}
                onClick={() => set({ roomMode: 'hjørner' })}
                title="Tegn et område hjørne for hjørne uden at lave vægge – fx badekar eller brusebassin"
                data-testid="room-mode-hjoerner"
              >
                Hjørner (uden vægge)
              </button>
            </span>
            {ed.roomMode === 'klik' ? (
              <Hint more="Rummets type (bad, køkken …) vælges bagefter i Egenskaber. Du kan også dobbeltklikke i et rum, når Vælg er valgt.">Klik i et rum, og giv det et navn</Hint>
            ) : (
              <Hint more="Et badekar eller brusebassin tegnes som et rum inde i badet og får typen badekar eller brusebassin i Egenskaber.">Klik på hjørnerne, og slut med Enter</Hint>
            )}
          </>
        );
      break;
    case 'calibrate':
      content = (
        <>
          <button onClick={() => void importUnderlayCmd()} data-testid="house-import-underlay">
            {underlay ? 'Indlæs en anden plantegning …' : 'Indlæs plantegning (PDF eller billede) …'}
          </button>
          {underlay && (
            <Hint more={underlay === 'kalibreret' ? 'Passer målestokken ikke, så klik på to punkter med et kendt mål, og tast det rigtige mål.' : undefined}>
              {underlay === 'ukalibreret' ? 'Klik på to punkter med et kendt mål, fx en ydervæg' : 'Målestokken er sat – vælg Vægge, og tegn ovenpå'}
            </Hint>
          )}
        </>
      );
      break;
    case 'plan':
      content = (
        <>
          <label className="opt">
            <input type="checkbox" checked={ed.text.walls} onChange={(e) => setDrawText({ walls: e.target.checked })} /> Vis væglængder
          </label>
          <Hint more="Klik i et rum for at rette dets mål. Vægtykkelser og udvendige mål står i fanen Rumplan til højre.">Klik ved siden af et rum for at sætte et nyt ind</Hint>
        </>
      );
      break;
    case 'door':
    case 'window':
      content = (
        <>
          <label className="opt">
            Bredde
            <NumberInput
              value={tool === 'door' ? ed.doorWidthMm : ed.windowWidthMm}
              unit="mm"
              min={100}
              width={90}
              onChange={(v) => set(tool === 'door' ? { doorWidthMm: v ?? 900 } : { windowWidthMm: v ?? 1200 })}
            />
          </label>
          {tool === 'door' && (
            <label className="opt">
              <input type="checkbox" checked={ed.hingeRight} onChange={(e) => set({ hingeRight: e.target.checked })} /> Hængsel i modsat side (F)
            </label>
          )}
        </>
      );
      break;
    case 'device': {
      const sym = getSymbol(ed.activeSymbolId);
      content = (
        <>
          <span className="opt">
            <SymbolIcon symbolId={sym.id} size={24} /> {sym.name}
          </span>
          {sym.lowVoltage ? dcSelect : groupSelect}
          {sym.lowVoltage && !supplies?.length && <span className="opt-hint">Opret en lavvolt-forsyning under Grupper.</span>}
          {hasRoof && !sym.wallMounted && (
            <span className="seg" role="group" aria-label="Montering under taget" data-testid="roof-place">
              {(
                [
                  ['rum', 'I rummet', 'Loft/rum: fri højde'],
                  ['underflange', 'Underflange', 'På siden af spærets underflange i loftrummet'],
                  ['overflange', 'Skråspær', 'På siden af det skrå spær (overflangen) – højden følger taget'],
                ] as const
              ).map(([id, label, title]) => (
                <button key={id} className={roofPlace === id ? 'on' : ''} title={title} onClick={() => set({ roofPlace: id })}>
                  {label}
                </button>
              ))}
            </span>
          )}
          <Hint more={hasRoof && !sym.wallMounted ? 'Under udhænget sætter symbolet sig i beklædningen. Esc slutter.' : 'Stikkontakter, afbrydere og andet på væg sætter sig selv på nærmeste væg. Esc slutter.'}>
            Klik, hvor det skal sidde · R drejer
          </Hint>
        </>
      );
      break;
    }
    case 'builder':
      content = (
        <>
          {groupSelect}
          <BuilderLast />
          <Hint more="Så åbner vinduet, hvor du vælger komponenter, montage og serie. Shift+klik sætter det samme ind igen uden vinduet. R drejer.">Klik på væggen, hvor det skal sidde</Hint>
        </>
      );
      break;
    case 'furniture': {
      const k = FURNITURE_KINDS[furn.kind];
      content = (
        <>
          <label className="opt">
            Inventar
            <select value={furn.kind} onChange={(e) => set({ furnitureKind: e.target.value as FurnitureKind })} onKeyDown={(e) => e.stopPropagation()} data-testid="furn-kind">
              {(Object.keys(FURNITURE_KINDS) as FurnitureKind[]).map((id) => (
                <option key={id} value={id}>
                  {FURNITURE_KINDS[id].label}
                </option>
              ))}
            </select>
          </label>
          <span className="seg" role="group" aria-label="Tegnemåde for inventar" data-testid="furn-mode">
            <button className={furn.mode === 'række' ? 'on' : ''} onClick={() => set({ furnitureMode: 'række' })} title="Klik ved start og slut – rækken deles i moduler">
              Række
            </button>
            <button className={furn.mode === 'modul' ? 'on' : ''} onClick={() => set({ furnitureMode: 'modul' })} title="Ét modul pr. klik – sætter sig i forlængelse af de andre">
              Modul
            </button>
          </span>
          {furn.mode === 'modul' && (
            <label className="opt">
              Bredde
              <select value={furn.moduleMm} onChange={(e) => set({ furnitureModuleMm: +e.target.value })} onKeyDown={(e) => e.stopPropagation()}>
                {[150, 200, 300, 400, 450, 500, 600, 800, 900, 1000, 1200].map((w) => (
                  <option key={w} value={w}>
                    {w} mm
                  </option>
                ))}
              </select>
            </label>
          )}
          <Hint
            more={`${k.wall ? 'Bagkanten sætter sig mod nærmeste væg.' : 'Fritstående: dybden går til venstre for retningen og kan vendes.'} Moduler og indhold rettes i Egenskaber.`}
          >
            {furn.mode === 'række' ? 'Klik ved start og slut' : 'Klik for hvert modul'}
          </Hint>
        </>
      );
      break;
    }
    case 'cable':
      content = (
        <>
          <label className="opt">
            Kabel
            <select value={ed.activeCablePresetId} onChange={(e) => set({ activeCablePresetId: e.target.value })} onKeyDown={(e) => e.stopPropagation()} data-testid="cable-preset">
              {cables.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {['svagstrøm', 'data'].includes(cables.find((p) => p.id === ed.activeCablePresetId)?.spec.kind ?? '') ? dcSelect : groupSelect}
          <label className="opt">
            <input type="checkbox" checked={ed.text.cables} onChange={(e) => setDrawText({ cables: e.target.checked })} /> Vis kabelbetegnelser
          </label>
        </>
      );
      break;
    case 'text':
      content = (
        <label className="opt">
          Størrelse
          <NumberInput
            value={ed.textSizeMm ?? useProject.getState().project.settings.textSizeMm}
            unit="mm"
            min={20}
            width={90}
            onChange={(v) => set({ textSizeMm: v ?? null })}
          />
        </label>
      );
      break;
    case 'select':
      content = (
        <Hint more="Shift+klik lægger til markeringen. Trækker du en ramme fra højre mod venstre, tages alt, den rører. R drejer, Delete sletter, og dobbeltklik i et rum giver det navn og type.">
          {selected ? 'Træk for at flytte · R drejer · Delete sletter' : 'Klik for at vælge · træk en ramme om flere'}
        </Hint>
      );
      break;
    default:
      content = null;
  }
  return (
    <>
      {houseMode && <HouseBar mode={houseMode} />}
      <div className="tool-options">
        <div className="tool-options-main">{content}</div>
        <ViewSwitch />
      </div>
    </>
  );
}

const LOCK_HELP = 'Retningen er låst til vandret og lodret; hold Shift for trin på 15°. Et præcist mål tastes og sluttes med Enter, fx 3,6m eller 3,6m<30 (30° skråt).';

/** Kort hjælp til værktøjet: det vigtigste i få ord, resten bag "?" (v0.38). */
function Hint({ children, more }: { children: string; more?: string }) {
  return (
    <span className="opt-hint">
      <span>{children}</span>
      {more && <HelpTip text={more} title="Sådan gør du" />}
    </span>
  );
}

/** Værktøjet "Hus": vælg måden at tegne huset på (v0.26). */
function HouseBar({ mode }: { mode: HouseMode }) {
  const setHouseMode = useEditor((s) => s.setHouseMode);
  const m = HOUSE_MODES.find((x) => x.id === mode)!;
  return (
    <div className="house-bar" data-testid="house-bar">
      <b className="house-title">{HOUSE_LABEL}</b>
      <span className="seg" role="group" aria-label="Tegn huset">
        {HOUSE_MODES.map((x) => (
          <button key={x.id} className={x.id === mode ? 'on' : ''} title={`${x.help} (${x.key})`} onClick={() => setHouseMode(x.id)} data-testid={`house-mode-${x.id}`}>
            {x.label}
          </button>
        ))}
      </span>
      <span className="house-help">
        <span>{m.brief}</span>
        <HelpTip text={m.help} title={m.label} />
      </span>
    </div>
  );
}

function ViewSwitch() {
  const mode = useEditor((s) => s.viewMode);
  const set = useEditor((s) => s.set);
  const opts: { id: ViewMode; label: string; title: string }[] = [
    { id: '2d', label: '2D', title: 'Kun tegningen' },
    { id: 'split', label: '2D | 3D', title: 'Tegning og 3D side om side' },
    { id: '3d', label: '3D', title: 'Kun 3D' },
  ];
  return (
    <span className="seg view-switch" role="group" aria-label="Visning">
      {opts.map((o) => (
        <button key={o.id} className={mode === o.id ? 'on' : ''} title={o.title} onClick={() => set({ viewMode: o.id })} data-view={o.id}>
          {o.label}
        </button>
      ))}
    </span>
  );
}

/** Sidst byggede stik/afbryder (Shift+klik sætter den ind igen). */
function BuilderLast() {
  const last = useBuilder((s) => s.last);
  return (
    <span className="opt" data-testid="builder-last" title="Sidst byggede – dialogen starter med den">
      Sidst: {configSummary(last)}
    </span>
  );
}
