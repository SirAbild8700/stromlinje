/**
 * Punkterne i måleskemaet (v0.29): generelt, eftersyn, særlige forhold og afprøvning.
 *
 * Teksterne er skrevet med egne ord ud fra DS/HD 60364-6 (6.4.2.3 a–p og 6.4.3.2–6.4.3.11) og BEK 1082 § 75.
 * Standardens tekst er ikke kopieret – henvisningen viser, hvor kravet står.
 */
import type { VerifyAnswer } from '../model/types';

export type VerifySection = 'generelt' | 'eftersyn' | 'saerlige' | 'afproevning';

export const SECTION_LABEL: Record<VerifySection, string> = {
  generelt: 'Generelt',
  eftersyn: 'Eftersyn (uden spænding)',
  saerlige: 'Særlige rum og forhold',
  afproevning: 'Afprøvning (målinger og prøver)',
};

/** Hvad programmet ved om installationen – bruges til at foreslå "Ikke aktuelt". */
export interface VerifyFacts {
  hasSpd: boolean;
  hasBath: boolean;
  hasOutdoor: boolean;
  hasLv: boolean;
  hasBus: boolean;
  threePhase: boolean;
  isChange: boolean;
  hasRcd: boolean;
}

/** Måle-kategorier, som afprøvningspunkterne kan udledes af. */
export type MeasureKey = 'rpe' | 'ins' | 'polarity' | 'ik' | 'rcd' | 'phaseSeq' | 'func' | 'vd';

export interface VerifyItem {
  id: string;
  section: VerifySection;
  /** Bogstav i standardens liste (a–p), hvis der er et. */
  letter?: string;
  text: string;
  ref: string;
  /** Begrundelse for at foreslå "Ikke aktuelt" – eller null. */
  na?: (f: VerifyFacts) => string | null;
  /** Afprøvningen kan udledes af disse målinger (ja, når alle er målt og OK; nej ved fejl). */
  from?: MeasureKey[];
}

const ref6 = (x: string) => `DS/HD 60364-6, ${x}`;

export const VERIFY_ITEMS: VerifyItem[] = [
  // Generelt
  { id: 'g-egenkontrol', section: 'generelt', text: 'Hele arbejdet er set efter af den, der har udført det (egenkontrol).', ref: 'BEK 1082 § 75' },
  { id: 'g-bruger', section: 'generelt', text: 'Ejeren har fået vist installationen, hvordan den betjenes, og hvor dokumentationen er.', ref: ref6('6.4.4.4') },
  {
    id: 'g-aendring',
    section: 'generelt',
    text: 'Ved ændring eller udvidelse: det nye forringer ikke sikkerheden i det eksisterende – og omvendt.',
    ref: ref6('6.4.1.5'),
    na: (f) => (f.isChange ? null : 'Projektet er en ny installation (Projekt → Bygning).'),
  },

  // Eftersyn a–p (6.4.2.3)
  { id: 'e-stoed', section: 'eftersyn', letter: 'a', text: 'Beskyttelse mod stød: spændingsførende dele er dækket, og fejlbeskyttelsen (fx RCD, sikring eller dobbelt isolation) er på plads.', ref: ref6('6.4.2.3 a; DS/HD 60364-4-41') },
  { id: 'e-brand', section: 'eftersyn', letter: 'b', text: 'Gennemføringer i brandadskillelser er lukket igen, og materiel kan ikke sætte ild til omgivelserne.', ref: ref6('6.4.2.3 b; DS/HD 60364-4-42 og 5-52, 527') },
  { id: 'e-tvaersnit', section: 'eftersyn', letter: 'c', text: 'Ledernes tværsnit passer til belastningen og til værnet foran.', ref: ref6('6.4.2.3 c; DS/HD 60364-4-43 og 5-52, 523') },
  { id: 'e-vaern', section: 'eftersyn', letter: 'd', text: 'Sikringer, RCD’er og evt. overvågning er valgt og indstillet rigtigt og spiller sammen (selektivitet).', ref: ref6('6.4.2.3 d; DS/HD 60364-5-53, 536') },
  {
    id: 'e-spd',
    section: 'eftersyn',
    letter: 'e',
    text: 'Overspændingsbeskyttelse (SPD) er valgt, placeret og tilsluttet rigtigt.',
    ref: ref6('6.4.2.3 e; DS/HD 60364-5-53, 534'),
    na: (f) => (f.hasSpd ? null : 'Der er ingen overspændingsbeskyttelse i tavledesignet eller materialelisten.'),
  },
  { id: 'e-adskil', section: 'eftersyn', letter: 'f', text: 'Installationen og hver gruppe kan afbrydes og adskilles, og udstyret til det sidder rigtigt.', ref: ref6('6.4.2.3 f; DS/HD 60364-5-53, 536') },
  { id: 'e-ydre', section: 'eftersyn', letter: 'g', text: 'Materiellet tåler forholdene, hvor det sidder (fugt, støv, slag, sol og varme).', ref: ref6('6.4.2.3 g; DS/HD 60364-5-51, 512.2 og 5-52, 522') },
  { id: 'e-farver', section: 'eftersyn', letter: 'h', text: 'Nul er blå, og beskyttelseslederen er gul/grøn (eller tydeligt mærket).', ref: ref6('6.4.2.3 h; DS/HD 60364-5-51, 514.3') },
  { id: 'e-diagram', section: 'eftersyn', letter: 'i', text: 'Tegninger, gruppefortegnelse og nødvendige advarselsskilte er til stede.', ref: ref6('6.4.2.3 i; DS/HD 60364-5-51, 514.5') },
  { id: 'e-maerkning', section: 'eftersyn', letter: 'j', text: 'Grupper, værn, afbrydere og klemmer er mærket, så man kan se, hvad de hører til.', ref: ref6('6.4.2.3 j; DS/HD 60364-5-51, 514') },
  { id: 'e-forbindelser', section: 'eftersyn', letter: 'k', text: 'Lederne er afisoleret, ført ind og spændt rigtigt i alle klemmer og samlinger.', ref: ref6('6.4.2.3 k; DS/HD 60364-5-52, 526') },
  { id: 'e-jording', section: 'eftersyn', letter: 'l', text: 'Jording, beskyttelsesledere og potentialudligning er udført og tilsluttet rigtigt.', ref: ref6('6.4.2.3 l; DS/HD 60364-5-54') },
  { id: 'e-adgang', section: 'eftersyn', letter: 'm', text: 'Materiellet kan nås, så det kan betjenes, kendes og vedligeholdes.', ref: ref6('6.4.2.3 m; DS/HD 60364-5-51, 513') },
  {
    id: 'e-emc',
    section: 'eftersyn',
    letter: 'n',
    text: 'Der er taget hensyn til elektromagnetiske forstyrrelser (fx afstand mellem data- og stærkstrømskabler).',
    ref: ref6('6.4.2.3 n; DS/HD 60364-4-44, 444'),
    na: (f) => (f.hasBus || f.hasLv ? null : 'Der er ingen datakabler (bus) eller lavvolt i projektet.'),
  },
  { id: 'e-udsatte', section: 'eftersyn', letter: 'o', text: 'Udsatte ledende dele (fx metalkapslinger og apparater i klasse I) er forbundet til jord.', ref: ref6('6.4.2.3 o; DS/HD 60364-4-41, 411') },
  { id: 'e-kabler', section: 'eftersyn', letter: 'p', text: 'Kabler og føringsveje er valgt og lagt rigtigt (fastgørelse, beskyttelse og bøjninger).', ref: ref6('6.4.2.3 p; DS/HD 60364-5-52, 521 og 522') },

  // Særlige rum og forhold
  {
    id: 's-bad',
    section: 'saerlige',
    text: 'Baderum: materiellet i zone 0, 1 og 2 har den rigtige kapsling og placering, og grupperne har RCD.',
    ref: 'DS/HD 60364-7-701',
    na: (f) => (f.hasBath ? null : 'Der er ingen baderum eller vådrum i omfanget.'),
  },
  {
    id: 's-ude',
    section: 'saerlige',
    text: 'Udendørs: materiellet er tæt nok (IP), og kabler i jord ligger dybt nok og er beskyttet.',
    ref: 'DS/HD 60364-5-51, 512.2 og 5-52, 522.8.10',
    na: (f) => (f.hasOutdoor ? null : 'Der er intet udendørs materiel eller kabler i jord i omfanget.'),
  },
  {
    id: 's-lavvolt',
    section: 'saerlige',
    text: 'Lavvolt (SELV/PELV): kredsene er adskilt fra 230 V, og forsyningen er af en sikkerhedstype.',
    ref: 'DS/HD 60364-4-41, 414',
    na: (f) => (f.hasLv ? null : 'Der er ingen lavvolt-forsyninger i projektet.'),
  },

  // Afprøvning (6.4.3)
  { id: 'a-gennemgang', section: 'afproevning', letter: 'a', text: 'Gennemgang: beskyttelsesledere og udligningsforbindelser hænger sammen.', ref: ref6('6.4.3.2'), from: ['rpe'] },
  { id: 'a-isolation', section: 'afproevning', letter: 'b', text: 'Isolationsmodstand mellem de spændingsførende ledere og jord.', ref: ref6('6.4.3.3, tabel 6.1'), from: ['ins'] },
  {
    id: 'a-selv',
    section: 'afproevning',
    letter: 'c',
    text: 'Adskillelsen af SELV/PELV er kontrolleret ved isolationsmåling.',
    ref: ref6('6.4.3.4'),
    na: (f) => (f.hasLv ? null : 'Der er ingen lavvolt-forsyninger i projektet.'),
  },
  {
    id: 'a-gulv',
    section: 'afproevning',
    letter: 'd',
    text: 'Isolationsmodstand i gulve og vægge (kun hvor beskyttelsen bygger på ikke-ledende omgivelser).',
    ref: ref6('6.4.3.5'),
    na: () => 'Bruges kun ved ikke-ledende omgivelser – ikke i almindelige boliger.',
  },
  { id: 'a-polaritet', section: 'afproevning', letter: 'e', text: 'Polaritet: enpolede afbrydere og sikringer sidder i fasen, og stik og udtag er vendt rigtigt.', ref: ref6('6.4.3.6'), from: ['polarity'] },
  { id: 'a-afbrydelse', section: 'afproevning', letter: 'f', text: 'Automatisk afbrydelse: fejlsløjfen (Ik/Zs) og RCD’erne kobler ud som krævet.', ref: ref6('6.4.3.7'), from: ['ik', 'rcd'] },
  {
    id: 'a-supplerende',
    section: 'afproevning',
    letter: 'g',
    text: 'Supplerende beskyttelse med RCD (højst 30 mA) er afprøvet.',
    ref: ref6('6.4.3.8'),
    from: ['rcd'],
    na: (f) => (f.hasRcd ? null : 'Der er ingen fejlstrømsafbrydere i omfanget.'),
  },
  {
    id: 'a-fasefoelge',
    section: 'afproevning',
    letter: 'h',
    text: 'Fasefølgen er den samme i hele installationen (flerfasede kredse).',
    ref: ref6('6.4.3.9'),
    from: ['phaseSeq'],
    na: (f) => (f.threePhase ? null : 'Der er ingen 3-fasede grupper i omfanget.'),
  },
  { id: 'a-funktion', section: 'afproevning', letter: 'i', text: 'Funktionsprøve af tavle, afbrydere, styringer og RCD’ernes prøveknap.', ref: ref6('6.4.3.10'), from: ['func'] },
  { id: 'a-spaendingsfald', section: 'afproevning', letter: 'j', text: 'Spændingsfaldet er inden for grænsen (målt eller beregnet).', ref: ref6('6.4.3.11; DS/HD 60364-5-52, 525'), from: ['vd'] },
];

export const ANSWER_LABEL: Record<VerifyAnswer, string> = { ja: 'Ja', nej: 'Nej', ia: 'Ikke aktuelt' };
