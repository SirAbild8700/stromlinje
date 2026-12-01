/** Filtrets data (uden afhængigheder, så editorStore kan bruge det). */
export interface DrawingFilter {
  /** Kabeltyper ('PVIK 3G1,5|Cu'). */
  cableTypes: string[];
  /** Symbol-id'er. */
  symbolIds: string[];
  /** Grupper ('' = uden gruppe). */
  groupIds: string[];
  /** Materialelinjernes nøgler. */
  materialKeys: string[];
  /** Det, der er filtreret fra: nedtonet eller skjult. */
  mode: 'dim' | 'hide';
  in3d: boolean;
  inPrint: boolean;
}

export const EMPTY_FILTER: DrawingFilter = { cableTypes: [], symbolIds: [], groupIds: [], materialKeys: [], mode: 'dim', in3d: true, inPrint: false };
