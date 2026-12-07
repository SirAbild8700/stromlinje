/** Fælles hjælpere til tegneværktøjerne (v0.27). */
import { distanceToPolyline } from '../../model/geometry';
import type { Point, RoomType } from '../../model/types';

export const ANGLE_HINT = (ortho: boolean) => (ortho ? 'Shift: 15°-trin · F8: fri vinkel' : 'Shift: 15°-trin · F8: lås til vandret/lodret');

export function guessRoomType(name: string): RoomType {
  const n = name.toLowerCase();
  if (/badekar/.test(n)) return 'badekar';
  if (/brusebassin|brusekar|bruseniche/.test(n)) return 'brusebassin';
  if (/bad|toilet|wc/.test(n)) return 'baderum';
  if (/køkken|kokken|alrum/.test(n)) return 'køkken';
  if (/bryggers|vaskerum/.test(n)) return 'bryggers';
  if (/teknik|fyr/.test(n)) return 'teknikrum';
  if (/garage|carport/.test(n)) return 'garage';
  if (/udhus|skur/.test(n)) return 'udhus';
  if (/terrasse|have|udendørs|ude/.test(n)) return 'udendørs';
  if (/kælder/.test(n)) return 'kælder';
  if (/loft/.test(n)) return 'loft';
  return 'almindeligt';
}

export function distanceToCable(p: Point, pts: Point[]) {
  return distanceToPolyline(p, pts);
}
