/**
 * Tavlekomponenter (v0.32): overspændingsbeskyttelse (SPD), bimålere og omskiftere 1-0-2.
 * Kortet under Tavle → Gruppeskema og redigeringen, der også bruges i tavledesigneren.
 */
import type { Draft } from 'immer';
import { Fragment, useMemo, useState } from 'react';
import { PART_ITEM_KIND, PART_LABEL, PART_SHORT, partAux, partPoles, partWidth, WIRE_COLORS } from '../board/catalog';
import { applyCatalogToPart, catalogChoicesFor, newPart, placePart, removePart, resizePartItems } from '../board/parts';
import { defaultTerminals, terminalText } from '../board/terminals';
import { allItems } from '../catalog/catalog';
import { useCatalog } from '../catalog/store';
import { findReady, readyItems } from '../catalog/ready';
import { addReadyItem } from '../catalog/actions';
import type { BoardPart, BoardPartKind, BoardTerminalDef, Project } from '../model/types';
import { useProject } from '../store/projectStore';
import { confirmDialog } from '../ui/dialogs';
import { useEditor } from '../store/editorStore';
import { legible } from '../canvas/render/context';
import { Check, Field, NumberInput, Select, TextInput } from './fields';

export function updatePart(id: string, fn: (p: Draft<BoardPart>) => void) {
  useProject.getState().mutate((d) => {
    const p = d.boardParts?.find((x) => x.id === id);
    if (!p) return;
    fn(p);
    resizePartItems(d as Project, id);
  });
}

/** Ny tavlekomponent; sættes i tavlen `boardId` (eller den første tavle), hvis der er en. Giver { partId, itemId }. */
export function addPart(kind: BoardPartKind, boardId?: string): { partId: string; itemId: string | null; noRoom: boolean } {
  const project = useProject.getState().project;
  const p = newPart(kind, project);
  const target = boardId ?? project.boards?.[0]?.id;
  let itemId: string | null = null;
  useProject.getState().mutate((d) => {
    (d.boardParts ??= []).push(p);
    if (target) itemId = placePart(d as Project, target, p.id);
  });
  return { partId: p.id, itemId, noRoom: !!target && !itemId };
}

export async function deletePart(p: BoardPart) {
  if (!(await confirmDialog(`Slet ${PART_SHORT[p.kind].toLowerCase()}`, `Slet ${p.name}? Den fjernes også fra tavledesignet med sine ledere.`, 'Slet'))) return;
  useProject.getState().mutate((d) => removePart(d as Project, p.id));
}

/** Kort tekst med komponentens data. */
export function partSummary(p: BoardPart): string {
  if (p.kind === 'spd') return `Type ${p.spdType ?? '2'} · ${(p.phases ?? 1) === 3 ? '3+1' : '1+1'}${p.signal ? ' · meldekontakt' : ''}`;
  if (p.kind === 'maaler') return `${(p.phases ?? 1) === 3 ? '3-faset' : '1-faset'} · ${p.ratingA ?? '?'} A${p.output && p.output !== 'ingen' ? ` · ${p.output}` : ''}`;
  return `${partPoles(p)}-polet · ${p.ratingA ?? '?'} A · II: ${p.source2 || 'forsyning II'}`;
}

function groupsText(project: Project, p: BoardPart): string {
  const nums = (p.groupIds ?? []).map((id) => project.groups.find((g) => g.id === id)?.number).filter(Boolean);
  if (p.kind === 'omskifter') return nums.length ? nums.join(', ') : 'hele tavlen';
  if (p.kind === 'maaler') return nums.length ? nums.join(', ') : '(ingen valgt)';
  return '–';
}

/** Klemmeplanen vist som to rækker (foroven/forneden) med farve efter lederen. */
export function TerminalPlan({ defs, testId }: { defs: BoardTerminalDef[]; testId?: string }) {
  const dark = useEditor((s) => s.dark);
  return (
    <div className="term-plan" data-testid={testId}>
      {(['top', 'bottom'] as const).map((side) => (
        <div key={side} className="term-row">
          <span className="muted small">{side === 'top' ? 'Foroven' : 'Forneden'}</span>
          {defs
            .filter((d) => d.side === side)
            .map((d, i) => (
              <span key={i} className={'term-chip' + (d.role === 'kilde2' ? ' src2' : '')} title={terminalText(d)} style={{ borderColor: d.fn ? legible(WIRE_COLORS[d.fn], dark) : undefined }}>
                {d.label}
              </span>
            ))}
        </div>
      ))}
    </div>
  );
}

function GroupChecks({ project, ids, onChange }: { project: Project; ids: string[]; onChange: (ids: string[]) => void }) {
  if (!project.groups.length) return <p className="muted small">Ingen grupper i projektet endnu.</p>;
  return (
    <div className="part-groups">
      {project.groups.map((g) => (
        <label key={g.id} className="check">
          <input type="checkbox" checked={ids.includes(g.id)} onChange={(e) => onChange(e.target.checked ? [...ids, g.id] : ids.filter((x) => x !== g.id))} data-testid={`part-group-${g.number}`} />
          <span>
            {g.number} {g.name}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Redigering af én tavlekomponent. */
export function BoardPartEditor({ part, showPlan = true }: { part: BoardPart; showPlan?: boolean }) {
  const project = useProject((s) => s.project);
  const catalog = useCatalog((s) => s.catalog);
  const choices = useMemo(() => catalogChoicesFor(allItems(catalog, project), PART_ITEM_KIND[part.kind]), [catalog, project, part.kind]);
  const ci = choices.find((x) => x.id === part.catalogId);
  // Færdige varer, der ikke er lagt i Mine varer endnu (v0.35).
  const ready = useMemo(() => readyItems(PART_ITEM_KIND[part.kind]).filter((r) => !findReady(catalog.items, r)), [catalog, part.kind]);
  const up = (fn: (p: Draft<BoardPart>) => void) => updatePart(part.id, fn);
  const pick = (v: string) => {
    const it = v.startsWith('ready:') ? addReadyItem(v.slice(6)) : choices.find((c) => c.id === v);
    up((x) => applyCatalogToPart(x as BoardPart, it));
  };
  const plan = ci?.board?.terminals?.length ? ci.board.terminals : defaultTerminals({ kind: PART_ITEM_KIND[part.kind], poles: partPoles(part), aux: partAux(part) });
  return (
    <div className="part-editor" data-testid={`part-editor-${part.id}`}>
      <div className="row2">
        <Field label="Betegnelse">
          <TextInput value={part.name} onChange={(v) => up((x) => void (x.name = v || x.name))} />
        </Field>
        <Field label="Vare fra kataloget" helpKey="tavle:Vare fra kataloget">
          <select
            value={part.catalogId ?? ''}
            onChange={(e) => pick(e.target.value)}
            data-testid="part-catalog"
          >
            <option value="">(ingen – typisk klemmeplan)</option>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.elNumber ? ` (${c.elNumber})` : ''}
              </option>
            ))}
            {ready.length > 0 && (
              <optgroup label="Færdige varer (lægges i Mine varer)">
                {ready.map((r) => (
                  <option key={r.id} value={`ready:${r.id}`}>
                    {r.item.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Field>
      </div>
      {part.kind === 'spd' && (
        <>
          <div className="row2">
            <Field label="SPD-type">
              <Select value={part.spdType ?? '2'} options={(['1', '1+2', '2'] as const).map((v) => ({ value: v, label: `Type ${v}` }))} onChange={(v) => up((x) => void (x.spdType = v))} />
            </Field>
            <Field label="Beskytter">
              <Select
                value={part.phases ?? 1}
                options={[
                  { value: 1, label: '1+1 (L og N)' },
                  { value: 3, label: '3+1 (L1–L3 og N)' },
                ]}
                onChange={(v) => up((x) => void (x.phases = v as 1 | 3))}
              />
            </Field>
          </div>
          <Check checked={!!part.signal} onChange={(v) => up((x) => void (x.signal = v))} label="Meldekontakt (11-12-14)" />
        </>
      )}
      {part.kind === 'maaler' && (
        <>
          <div className="row2">
            <Field label="Faser" helpKey="Faser (elmåler)">
              <Select
                value={part.phases ?? 1}
                options={[
                  { value: 1, label: '1-faset' },
                  { value: 3, label: '3-faset' },
                ]}
                onChange={(v) => up((x) => void (x.phases = v as 1 | 3))}
              />
            </Field>
            <Field label="Største strøm (Imax)">
              <NumberInput value={part.ratingA} unit="A" min={1} max={250} allowEmpty onChange={(v) => up((x) => void (x.ratingA = v))} />
            </Field>
          </div>
          <Field label="Udgang til aflæsning">
            <Select
              value={part.output ?? 'ingen'}
              options={[
                { value: 'S0', label: 'S0-impulser' },
                { value: 'Modbus', label: 'Modbus (RS485)' },
                { value: 'ingen', label: 'Ingen (kun display)' },
              ]}
              onChange={(v) => up((x) => void (x.output = v))}
            />
          </Field>
          <Field label="Måler grupperne" helpKey="tavle:Måler grupperne">
            <GroupChecks project={project} ids={part.groupIds ?? []} onChange={(ids) => up((x) => void (x.groupIds = ids))} />
          </Field>
        </>
      )}
      {part.kind === 'omskifter' && (
        <>
          <div className="row2">
            <Field label="Poler" helpKey="Poler (omskifter)">
              <Select
                value={partPoles(part)}
                options={[
                  { value: 1, label: '1-polet (kun L)' },
                  { value: 2, label: '2-polet (L og N)' },
                  { value: 3, label: '3-polet (L1–L3)' },
                  { value: 4, label: '4-polet (L1–L3 og N)' },
                ]}
                onChange={(v) => up((x) => void (x.poles = v))}
              />
            </Field>
            <Field label="Mærkestrøm (In)">
              <NumberInput value={part.ratingA} unit="A" min={1} max={250} allowEmpty onChange={(v) => up((x) => void (x.ratingA = v))} />
            </Field>
          </div>
          <Field label="Forsyning II" hint="Fx generator eller batteri/inverter">
            <TextInput value={part.source2 ?? ''} onChange={(v) => up((x) => void (x.source2 = v))} />
          </Field>
          <Field label="Omskifteren skifter" helpKey="tavle:Omskifteren skifter">
            <Select
              value={part.groupIds?.length ? 'grupper' : 'tavle'}
              options={[
                { value: 'tavle', label: 'Hele tavlen' },
                { value: 'grupper', label: 'Kun valgte grupper' },
              ]}
              onChange={(v) => up((x) => void (x.groupIds = v === 'tavle' ? [] : project.groups.slice(0, 1).map((g) => g.id)))}
            />
          </Field>
          {!!part.groupIds?.length && <GroupChecks project={project} ids={part.groupIds} onChange={(ids) => up((x) => void (x.groupIds = ids))} />}
        </>
      )}
      <div className="row2">
        <Field label="Bredde" helpKey="tavledesign:Bredde" hint={`Tom = ${partWidth({ ...part, width: undefined })} moduler`}>
          <NumberInput value={part.width} unit="mod." min={1} max={24} allowEmpty onChange={(v) => up((x) => void (v ? (x.width = Math.round(v)) : delete x.width))} />
        </Field>
      </div>
      {showPlan && (
        <div className="field">
          <span className="field-label">
            Klemmeplan {ci?.board?.terminals?.length ? `fra ${ci.name}` : '(typisk)'}
          </span>
          <TerminalPlan defs={plan} testId="part-terminals" />
          {!ci?.board?.terminals?.length && <p className="muted small">Har du databladet, kan du taste klemmerne på varen under Indkøb → Varer → Mine varer.</p>}
        </div>
      )}
      {!showPlan && !ci?.board?.terminals?.length && <p className="muted small">Har du databladet, kan du taste klemmerne på varen under Indkøb → Varer → Mine varer.</p>}
    </div>
  );
}

/** Kortet under Tavle → Gruppeskema. */
export function BoardPartsCard({ project }: { project: Project }) {
  const parts = project.boardParts ?? [];
  const [open, setOpen] = useState<string | null>(null);
  const placed = (id: string) => (project.boards ?? []).filter((b) => b.items.some((i) => i.partId === id)).map((b) => b.name);
  const add = (kind: BoardPartKind) => {
    const r = addPart(kind);
    setOpen(r.partId);
    if (r.noRoom) void confirmDialog('Ingen plads', 'Komponenten er oprettet, men der er ikke plads til den i tavlen. Tilføj en række under Tavledesign.', 'OK');
  };
  return (
    <section className="card" data-testid="parts-card">
      <div className="section-head">
        <h3>Overspænding, målere og omskiftere</h3>
        <span className="btn-row">
          {(['spd', 'maaler', 'omskifter'] as const).map((k) => (
            <button key={k} className="small" onClick={() => add(k)} data-testid={`part-add-${k}`}>
              + {PART_SHORT[k]}
            </button>
          ))}
        </span>
      </div>
      {parts.length === 0 ? (
        <p className="muted small">
          Overspændingsbeskyttelse (SPD), bimålere på DIN-skinne (fx til varmepumpe eller lader) og omskiftere 1-0-2 mellem nettet og en generator eller et batteri. De
          sættes i tavledesignet med rigtige klemmer og kommer med i materialelisten og regeltjekket.
        </p>
      ) : (
        <table className="grid-table compact parts-table">
          <thead>
            <tr>
              <th>Betegnelse</th>
              <th>Komponent</th>
              <th>Data</th>
              <th>Grupper</th>
              <th>I tavlen</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {parts.map((p) => {
              const isOpen = open === p.id;
              const where = placed(p.id);
              return (
                <Fragment key={p.id}>
                  <tr className={'clickable' + (isOpen ? ' open' : '')} onClick={() => setOpen(isOpen ? null : p.id)} data-testid={`part-row-${p.id}`}>
                    <td>
                      <b>{p.name}</b>
                    </td>
                    <td>{PART_LABEL[p.kind]}</td>
                    <td>{partSummary(p)}</td>
                    <td>{groupsText(project, p)}</td>
                    <td>
                      {where.length ? (
                        where.join(', ')
                      ) : project.boards?.length ? (
                        <button
                          className="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            let ok = false;
                            useProject.getState().mutate((d) => void (ok = !!placePart(d as Project, d.boards![0].id, p.id)));
                            if (!ok) void confirmDialog('Ingen plads', 'Der er ikke plads i tavlen. Tilføj en række under Tavledesign.', 'OK');
                          }}
                        >
                          Sæt i tavlen
                        </button>
                      ) : (
                        <span className="muted">intet tavledesign</span>
                      )}
                    </td>
                    <td>
                      <button
                        className="danger small"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deletePart(p);
                        }}
                      >
                        Slet
                      </button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="detail-row">
                      <td colSpan={6}>
                        <BoardPartEditor part={p} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
