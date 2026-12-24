/**
 * Farver i 3D. Tegningens farver er navne i styles/base.css (de følger temaet), men three.js skal have rigtige farver,
 * og selve huset ser ens ud i begge temaer – kun baggrunden og gitteret skifter (v0.39).
 */
export const INK_3D = '#1b1d21';
export const CABLE_3D = '#2b4c7e';

export const FLOOR_3D: Record<string, string> = {
  almindeligt: '#f3f1ea',
  baderum: '#dbeefa',
  vådrum: '#e3f2fb',
  køkken: '#fcefd9',
  bryggers: '#eef4e2',
  teknikrum: '#ece6f5',
  garage: '#ebebeb',
  udhus: '#efe9e1',
  udendørs: '#e6f3e2',
  kælder: '#ededf2',
  loft: '#f4efe6',
  badekar: '#b9dcf5',
  brusebassin: '#b9dcf5',
};

export const backdrop = (dark: boolean) => (dark ? { sky: '#1b1f25', axis: '#4b5563', line: '#2f3640' } : { sky: '#eef1f5', axis: '#c3c9d2', line: '#dde1e7' });
