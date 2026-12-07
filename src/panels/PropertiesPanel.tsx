/** Egenskaber for det valgte (højre panel). Felterne pr. elementtype ligger i props/ (delt op i v0.27). */
import { assignGroupToSelection, deleteSelection } from '../app/commands';
import type { Cable, Device, Dimension, FurnitureRun, ItemKind, Opening, Room, Sheet, TextNote, Wall } from '../model/types';
import { FurnitureProps } from './FurnitureSection';
import { useEditor } from '../store/editorStore';
import { Field } from './fields';
import { HelpScope } from '../help/HelpTip';
import { COLL, KIND_LABEL, useSheet, GroupSelect } from './props/shared';
import { DeviceProps } from './props/DeviceProps';
import { CableProps } from './props/CableProps';
import { WallProps, OpeningProps, RoomProps } from './props/BuildingProps';
import { TextProps, DimensionProps, SheetProperties } from './props/SheetProps';

export function PropertiesPanel() {
  const sheet = useSheet();
  const selection = useEditor((s) => s.selection);
  if (!sheet) return null;
  if (selection.length === 0)
    return (
      <HelpScope place="ark">
        <SheetProperties sheet={sheet} />
      </HelpScope>
    );
  const kinds = new Set(selection.map((r) => r.kind));
  const ids = selection.map((r) => r.id);
  if (kinds.size > 1) return <MixedProperties sheet={sheet} />;
  const kind = [...kinds][0];
  const items = (((sheet as any)[COLL[kind]] ?? []) as { id: string }[]).filter((x) => ids.includes(x.id));
  if (items.length === 0) return null;
  const [one, many] = KIND_LABEL[kind];
  const title = items.length === 1 ? one : `${items.length} ${many}`;
  return (
    <div className="props">
      <div className="props-title">
        <h3>{title}</h3>
        <button className="danger small" onClick={deleteSelection} title="Slet (Delete)">
          Slet
        </button>
      </div>
      {kind === 'device' && (
        <HelpScope place="symbol">
          <DeviceProps items={items as Device[]} sheet={sheet} />
        </HelpScope>
      )}
      {kind === 'cable' && (
        <HelpScope place="kabel">
          <CableProps items={items as Cable[]} sheet={sheet} />
        </HelpScope>
      )}
      {kind === 'wall' && (
        <HelpScope place="væg">
          <WallProps items={items as Wall[]} sheet={sheet} />
        </HelpScope>
      )}
      {kind === 'opening' && (
        <HelpScope place="åbning">
          <OpeningProps items={items as Opening[]} sheet={sheet} />
        </HelpScope>
      )}
      {kind === 'room' && (
        <HelpScope place="rum">
          <RoomProps items={items as Room[]} sheet={sheet} />
        </HelpScope>
      )}
      {kind === 'text' && <TextProps items={items as TextNote[]} />}
      {kind === 'dimension' && <DimensionProps items={items as Dimension[]} />}
      {kind === 'furniture' && (
        <HelpScope place="inventar">
          <FurnitureProps items={items as FurnitureRun[]} sheet={sheet} />
        </HelpScope>
      )}
    </div>
  );
}

export function MixedProperties({ sheet }: { sheet: Sheet }) {
  const selection = useEditor((s) => s.selection);
  const counts = new Map<ItemKind, number>();
  selection.forEach((r) => counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1));
  const hasGroupables = selection.some((r) => r.kind === 'device' || r.kind === 'cable');
  const groupIds = selection
    .map((r) =>
      r.kind === 'device'
        ? sheet.devices.find((d) => d.id === r.id)?.groupId
        : r.kind === 'cable'
          ? sheet.cables.find((c) => c.id === r.id)?.groupId
          : null,
    )
    .filter((x) => x !== null);
  const sameGroup = groupIds.every((g) => g === groupIds[0]) ? groupIds[0] : undefined;
  return (
    <div className="props">
      <div className="props-title">
        <h3>{selection.length} elementer</h3>
        <button className="danger small" onClick={deleteSelection}>
          Slet
        </button>
      </div>
      <p className="muted">
        {[...counts.entries()].map(([k, n]) => `${n} ${n === 1 ? KIND_LABEL[k][0].toLowerCase() : KIND_LABEL[k][1]}`).join(', ')}
      </p>
      {hasGroupables && (
        <Field label="Gruppe (symboler og kabler)">
          <GroupSelect value={sameGroup ?? undefined} onChange={assignGroupToSelection} />
        </Field>
      )}
    </div>
  );
}
