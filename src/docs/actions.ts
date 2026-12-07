/** Ændringer af brugervejledningen (v0.29) – egne tekster, placeringer og afsnit. Tom tekst fjerner feltet. */
import type { GuideSection, HouseGuide } from '../model/types';
import { useProject } from '../store/projectStore';

type TextKey = 'intro' | 'boardPlace' | 'mainSwitchPlace' | 'meterPlace' | 'contact';

const tidy = (g: HouseGuide): HouseGuide | undefined => {
  if (g.notes && !Object.keys(g.notes).length) delete g.notes;
  if (g.omit && !g.omit.length) delete g.omit;
  return Object.keys(g).length ? g : undefined;
};

export function setGuideText(key: TextKey, text: string) {
  useProject.getState().mutate((d) => {
    const g: HouseGuide = { ...(d.guide ?? {}) };
    if (text.trim()) g[key] = text;
    else delete g[key];
    d.guide = tidy(g);
  });
}

export function setGuideNote(section: GuideSection, text: string) {
  useProject.getState().mutate((d) => {
    const g: HouseGuide = { ...(d.guide ?? {}), notes: { ...(d.guide?.notes ?? {}) } };
    if (text.trim()) g.notes![section] = text;
    else delete g.notes![section];
    d.guide = tidy(g);
  });
}

export function setGuideSection(section: GuideSection, on: boolean) {
  useProject.getState().mutate((d) => {
    const omit = new Set(d.guide?.omit ?? []);
    if (on) omit.delete(section);
    else omit.add(section);
    d.guide = tidy({ ...(d.guide ?? {}), omit: [...omit] });
  });
}
