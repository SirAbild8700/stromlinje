/** Det, alle regler deler under én kørsel af regeltjekket (v0.27). */
import type { BuildingSettings, Cable, Device, Group, Project, Sheet } from '../../model/types';
import type { Tables } from '../tables';
import type { BathZone } from '../zones';
import type { Finding } from '../rules';

export interface RuleCtx {
  project: Project;
  T: Tables;
  b: BuildingSettings;
  groups: Map<string, Group>;
  zonesBySheet: Map<string, BathZone[]>;
  allDevices: { s: Sheet; d: Device }[];
  /** Symbolerne + indsatser med funktion som egne "symboler" (v0.26). */
  allUnits: { s: Sheet; d: Device }[];
  allCables: { s: Sheet; c: Cable }[];
  /** Kør én regel: fund, eller { na } når den ikke er relevant. */
  run: (id: string, fn: () => Finding[] | { na: string }) => void;
}
