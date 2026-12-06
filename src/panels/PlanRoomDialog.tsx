import { useEffect, useMemo, useRef, useState } from 'react';
import { ROOM_TYPES, ROOM_TYPE_LABEL, WALL_KINDS } from '../model/catalog';
import type { PlanAlign, PlanSide, PlanSideWall, RoomPlan, RoomType, WallKind } from '../model/types';
import {
  activePlan,
  alignOptions,
  deletePlanRoom,
  formatM,
  parseDim,
  parseDimPair,
  placementLink,
  saveRoom,
  SIDE_NAME,
  usePlanDialog,
  type PlanDialogReq,
} from '../plan/actions';
import { planCells } from '../plan/solve';
import { useProject } from '../store/projectStore';
import { confirmDialog } from '../ui/dialogs';

const SIDES: PlanSide[] = ['e', 's', 'w', 'n'];
const SIDE_TXT: Record<PlanSide, string> = { n: 'nord (over)', s: 'syd (under)', e: 'øst (højre)', w: 'vest (venstre)' };
const EXT_SIDE: Record<PlanSide, string> = { n: 'nordsiden (op)', s: 'sydsiden (ned)', e: 'østsiden (højre)', w: 'vestsiden (venstre)' };

/** Dialog til at oprette eller rette et rum i rumplanen ud fra de indvendige mål. */
export function PlanRoomDialog() {
  const req = usePlanDialog((s) => s.req);
  // Projektet skal læses ved åbning, så dialogen viser de aktuelle værdier.
  useProject((s) => s.project);
  if (!req) return null;
  const plan = activePlan();
  return <DialogBody key={JSON.stringify(req)} req={req} plan={plan} />;
}

function cellLabel(plan: RoomPlan | undefined, cellId: string) {
  if (!plan) return cellId;
  const ext = cellId.endsWith(':ext');
  const id = ext ? cellId.slice(0, -4) : cellId;
  const name = plan.rooms.find((r) => r.id === id)?.name ?? '?';
  return ext ? `${name} (L-delen)` : name;
}

function DialogBody({ req, plan }: { req: PlanDialogReq; plan: RoomPlan | undefined }) {
  const close = usePlanDialog((s) => s.close);
  const last = usePlanDialog((s) => s.last);
  const room = req.mode === 'edit' ? plan?.rooms.find((r) => r.id === req.roomId) : undefined;
  const link = req.mode === 'edit' && plan ? placementLink(plan, req.roomId) : undefined;
  const anchor = req.mode === 'new' ? req.anchor : link ? { cellId: link.a, side: link.side } : undefined;

  const [name, setName] = useState(room?.name ?? `Rum ${(plan?.rooms.length ?? 0) + 1}`);
  const [type, setType] = useState<RoomType>(room?.type ?? 'almindeligt');
  const [wText, setWText] = useState(formatM(room?.widthMm ?? last.w));
  const [dText, setDText] = useState(formatM(room?.depthMm ?? last.d));
  const [a, setA] = useState(anchor?.cellId ?? '');
  const [side, setSide] = useState<PlanSide>(anchor?.side ?? 'e');
  const [align, setAlign] = useState<PlanAlign>(link?.align ?? 'start');
  const [offText, setOffText] = useState(String(link?.offsetMm ?? 0));
  const [wallKind, setWallKind] = useState<WallKind>(link?.wallKind ?? 'indervæg');
  const [lockText, setLockText] = useState(link?.lockedMm !== undefined ? String(link.lockedMm) : '');
  const [hasExt, setHasExt] = useState(!!room?.ext);
  const [sideWalls, setSideWalls] = useState<Record<string, PlanSideWall>>(room?.sideWalls ?? {});
  const [showSides, setShowSides] = useState(!!room?.sideWalls && Object.keys(room.sideWalls).length > 0);
  const setSW = (key: string, sw: PlanSideWall | null) =>
    setSideWalls((cur) => {
      const n = { ...cur };
      if (!sw || (sw.kind === 'ydervæg' && sw.lockedMm === undefined)) delete n[key];
      else n[key] = sw;
      return n;
    });
  const [extSide, setExtSide] = useState<PlanSide>(room?.ext?.side ?? 's');
  const [extLen, setExtLen] = useState(room?.ext ? formatM(room.ext.lengthMm) : '');
  const [extDepth, setExtDepth] = useState(room?.ext ? formatM(room.ext.depthMm) : '');
  const [extAlign, setExtAlign] = useState<'start' | 'end'>(room?.ext?.align ?? 'start');
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameRef.current?.focus();
    nameRef.current?.select();
  }, []);

  // Celler, rummet kan placeres i forhold til (ikke rummet selv).
  const anchors = useMemo(() => {
    if (!plan) return [];
    const own = room ? new Set([room.id, room.id + ':ext']) : new Set<string>();
    return planCells(plan)
      .filter((c) => !own.has(c.id))
      .map((c) => ({ id: c.id, label: cellLabel(plan, c.id) }));
  }, [plan, room]);
  const showPlacement = !!anchor && anchors.length > 0;

  // "4,1 x 2,3" skrevet i ét felt deles op.
  const onWChange = (v: string) => {
    const pair = parseDimPair(v);
    if (pair) {
      setWText(formatM(pair[0]));
      setDText(formatM(pair[1]));
    } else setWText(v);
  };

  const w = parseDim(wText);
  const d = parseDim(dText);
  const area = w && d ? (w * d) / 1e6 : null;
  const extAlong = extSide === 'e' || extSide === 'w';

  const submit = () => {
    if (!name.trim()) return setError('Skriv et navn.');
    if (!w || !d) return setError('Skriv rummets indvendige bredde og dybde, fx 4,1 og 2,3 (meter) eller 4100 og 2300 (mm).');
    let ext;
    if (hasExt) {
      const len = parseDim(extLen);
      const dep = parseDim(extDepth);
      if (!len || !dep) return setError('Skriv L-delens længde og dybde.');
      const sideLen = extAlong ? d : w;
      if (len > sideLen + 0.5) return setError(`L-delen kan højst være ${formatM(sideLen)} m lang langs ${EXT_SIDE[extSide]}.`);
      ext = { side: extSide, lengthMm: len, depthMm: dep, align: extAlign };
    }
    let placement;
    if (showPlacement) {
      if (!a) return setError('Vælg hvilket rum, det ligger ved siden af.');
      const off = parseDim(offText.replace('-', '')) ?? 0;
      const lockedMm = lockText.trim() ? parseFloat(lockText.replace(',', '.')) : undefined;
      if (lockedMm !== undefined && !(lockedMm > 0)) return setError('Vægtykkelsen skal være et tal i mm.');
      placement = {
        a,
        side,
        align,
        offsetMm: align === 'offset' ? (offText.trim().startsWith('-') ? -off : off) : undefined,
        wallKind,
        lockedMm,
      };
    }
    // L-delens sider gemmes kun, når rummet er L-formet
    const sw = Object.fromEntries(Object.entries(sideWalls).filter(([k]) => hasExt || !k.startsWith('ext-')));
    saveRoom(req, { name: name.trim(), type, widthMm: w, depthMm: d, ext, placement, sideWalls: sw });
    close();
  };

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') {
      e.preventDefault();
      submit();
    }
  };

  const title = req.mode === 'edit' ? `Ret ${room?.name ?? 'rum'}` : anchor ? `Nyt rum ${SIDE_NAME[side].split(' (')[0]} ${cellLabel(plan, a)}` : 'Første rum i rumplanen';

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal plan-dialog" role="dialog" aria-label={title} onKeyDown={onKey}>
        <h3>{title}</h3>
        <label className="field">
          <span className="field-label">Navn</span>
          <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} data-testid="plan-name" />
        </label>
        <div className="row2">
          <label className="field">
            <span className="field-label">Bredde (vest–øst)</span>
            <input value={wText} onChange={(e) => onWChange(e.target.value)} placeholder="fx 4,1" data-testid="plan-w" />
          </label>
          <label className="field">
            <span className="field-label">Dybde (nord–syd)</span>
            <input value={dText} onChange={(e) => setDText(e.target.value)} placeholder="fx 2,3" data-testid="plan-d" />
          </label>
        </div>
        <p className="modal-hint">
          Indvendige mål i meter (4,1) eller mm (4100). Du kan også skrive "4,1 x 2,3" i bredde-feltet.
          {area !== null && ` Areal: ${area.toFixed(2).replace('.', ',')} m².`}
        </p>
        <label className="field">
          <span className="field-label">Rumtype</span>
          <select value={type} onChange={(e) => setType(e.target.value as RoomType)}>
            {ROOM_TYPES.filter((t) => t !== 'badekar' && t !== 'brusebassin').map((t) => (
              <option key={t} value={t}>
                {ROOM_TYPE_LABEL[t] ?? t}
              </option>
            ))}
          </select>
        </label>

        {showPlacement && (
          <fieldset className="plan-fieldset">
            <legend>Placering</legend>
            <div className="row2">
              <label className="field">
                <span className="field-label">Ligger</span>
                <select value={side} onChange={(e) => setSide(e.target.value as PlanSide)} data-testid="plan-side">
                  {SIDES.map((s) => (
                    <option key={s} value={s}>
                      {SIDE_NAME[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Rummet</span>
                <select value={a} onChange={(e) => setA(e.target.value)}>
                  {anchors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="row2">
              <label className="field">
                <span className="field-label">Flugter</span>
                <select value={align} onChange={(e) => setAlign(e.target.value as PlanAlign)} data-testid="plan-align">
                  {alignOptions(side).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              {align === 'offset' && (
                <label className="field">
                  <span className="field-label">Forskydning</span>
                  <input value={offText} onChange={(e) => setOffText(e.target.value)} placeholder="mm, fx 500 eller 0,5" />
                </label>
              )}
            </div>
            <div className="row2">
              <label className="field">
                <span className="field-label">Væg imellem</span>
                <select value={wallKind} onChange={(e) => setWallKind(e.target.value as WallKind)}>
                  {WALL_KINDS.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Kendt tykkelse (mm)</span>
                <input value={lockText} onChange={(e) => setLockText(e.target.value)} placeholder="tom = beregnes" data-testid="plan-lock" />
              </label>
            </div>
          </fieldset>
        )}

        <label className="check">
          <input type="checkbox" checked={hasExt} onChange={(e) => setHasExt(e.target.checked)} data-testid="plan-ext" />
          <span>L-formet rum (en ekstra del uden væg imellem)</span>
        </label>
        {hasExt && (
          <fieldset className="plan-fieldset">
            <legend>L-delen</legend>
            <div className="row2">
              <label className="field">
                <span className="field-label">Sidder på</span>
                <select value={extSide} onChange={(e) => setExtSide(e.target.value as PlanSide)}>
                  {SIDES.map((s) => (
                    <option key={s} value={s}>
                      {EXT_SIDE[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Placering langs siden</span>
                <select value={extAlign} onChange={(e) => setExtAlign(e.target.value as 'start' | 'end')}>
                  <option value="start">{extAlong ? 'Øverst (nord)' : 'Til venstre (vest)'}</option>
                  <option value="end">{extAlong ? 'Nederst (syd)' : 'Til højre (øst)'}</option>
                </select>
              </label>
            </div>
            <div className="row2">
              <label className="field">
                <span className="field-label">Længde langs siden</span>
                <input value={extLen} onChange={(e) => setExtLen(e.target.value)} placeholder="fx 1,5" />
              </label>
              <label className="field">
                <span className="field-label">Stikker ud</span>
                <input value={extDepth} onChange={(e) => setExtDepth(e.target.value)} placeholder="fx 1,0" />
              </label>
            </div>
          </fieldset>
        )}

        <label className="check">
          <input type="checkbox" checked={showSides} onChange={(e) => setShowSides(e.target.checked)} data-testid="plan-sides-toggle" />
          <span>Vægtype på siderne uden nabo-rum (standard: ydervæg)</span>
        </label>
        {showSides && (
          <fieldset className="plan-fieldset">
            <legend>Siderne</legend>
            <table className="plan-sides-table">
              <tbody>
                {[...SIDES.map((sd) => ({ key: sd, label: SIDE_TXT[sd] })), ...(hasExt ? SIDES.map((sd) => ({ key: `ext-${sd}`, label: `L-delen, ${SIDE_TXT[sd]}` })) : [])].map(({ key, label }) => {
                  const cur = sideWalls[key];
                  return (
                    <tr key={key}>
                      <td>{label}</td>
                      <td>
                        <select value={cur?.kind ?? ''} onChange={(e) => setSW(key, e.target.value ? { kind: e.target.value as WallKind, ...(cur?.lockedMm !== undefined ? { lockedMm: cur.lockedMm } : {}) } : null)} data-testid={`plan-sidewall-${key}`}>
                          <option value="">Ydervæg (standard)</option>
                          {WALL_KINDS.filter((k) => k.id !== 'ydervæg').map((k) => (
                            <option key={k.id} value={k.id}>
                              {k.label}
                            </option>
                          ))}
                          <option value="ydervæg">Ydervæg med kendt tykkelse</option>
                        </select>
                      </td>
                      <td>
                        <input
                          value={cur?.lockedMm ?? ''}
                          placeholder="tykkelse, mm"
                          disabled={!cur}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value.replace(',', '.'));
                            setSW(key, { kind: cur?.kind ?? 'ydervæg', ...(v > 0 ? { lockedMm: v } : {}) });
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="muted small">Gælder kun, hvor der ikke ligger et andet rum fra planen op ad – fx mod et rum, du tegner i fri hånd.</p>
          </fieldset>
        )}

        {error && <p className="modal-error">{error}</p>}
        <div className="modal-buttons">
          {req.mode === 'edit' && room && (
            <button
              className="danger"
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                if (await confirmDialog('Slet rum', `Slet ${room.name} fra rumplanen?`, 'Slet')) {
                  deletePlanRoom(room.id);
                  close();
                }
              }}
            >
              Slet rum
            </button>
          )}
          <button onClick={close}>Annuller</button>
          <button className="primary" onClick={submit} data-testid="plan-ok">
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
