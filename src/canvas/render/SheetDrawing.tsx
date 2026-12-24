import type { Sheet } from '../../model/types';
import type { LayerId } from '../../store/editorStore';
import { ZoneTextsLayer, ZonesLayer } from './ZonesLayer';
import { RoofLayer } from './RoofLayer';
import { FurnitureLayer } from './FurnitureLayer';
import { CablesLayer, DevicesLayer, DimensionsLayer, RoomNamesLayer, RoomsLayer, TextsLayer, UnderlayLayer, WallsLayer } from './Layers';

/** Hele tegningen for et ark (uden gitter/markering). Bruges både på skærm og til udskrift. */
export function SheetDrawing({ sheet, layers }: { sheet: Sheet; layers: Record<LayerId, boolean> }) {
  return (
    <>
      {layers.underlay && <UnderlayLayer underlay={sheet.underlay} />}
      {layers.rooms && <RoomsLayer rooms={sheet.rooms} />}
      {layers.zones && <ZonesLayer sheet={sheet} />}
      {layers.walls && <WallsLayer walls={sheet.walls} openings={sheet.openings} />}
      {layers.furniture && sheet.furniture?.length ? <FurnitureLayer runs={sheet.furniture} /> : null}
      {layers.roof && sheet.roof && <RoofLayer sheet={sheet} />}
      {layers.rooms && <RoomNamesLayer sheet={sheet} />}
      {layers.zones && <ZoneTextsLayer sheet={sheet} />}
      {layers.cables && <CablesLayer cables={sheet.cables} />}
      {layers.devices && <DevicesLayer devices={sheet.devices} />}
      {layers.dimensions && <DimensionsLayer dimensions={sheet.dimensions} />}
      {layers.texts && <TextsLayer texts={sheet.texts} />}
    </>
  );
}
