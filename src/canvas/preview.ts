import type { Device, Dimension, FurnitureRun, Opening, Point, Wall } from '../model/types';
import type { SnapKind } from './snap';

export type PreviewShape =
  | { t: 'wall'; a: Point; b: Point; thicknessMm: number }
  | { t: 'polyline'; points: Point[]; closed?: boolean; color?: string; dashed?: boolean; width?: number }
  | { t: 'device'; device: Device }
  | { t: 'opening'; wall: Wall; opening: Opening }
  | { t: 'dimension'; dim: Dimension }
  | { t: 'label'; at: Point; text: string }
  | { t: 'marker'; at: Point }
  | { t: 'furniture'; run: FurnitureRun };

export interface Preview {
  shapes: PreviewShape[];
  snap?: { point: Point; kind: SnapKind } | null;
  box?: { a: Point; b: Point } | null;
}

export type HandleKind = 'wall-a' | 'wall-b' | 'cable-vertex' | 'room-vertex' | 'dim-a' | 'dim-b' | 'dim-offset' | 'opening-move';

export interface Handle {
  kind: HandleKind;
  id: string;
  index: number;
  at: Point;
}
