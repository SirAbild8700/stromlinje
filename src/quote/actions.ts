/** Tilbud (v0.28): oprette, rette og slette tilbuddet i projektet. Hver ændring er ét fortryd-trin. */
import { newId } from '../model/ids';
import type { Quote, QuoteLine } from '../model/types';
import { useProject } from '../store/projectStore';
import { newQuote } from './budget';
import { useSender } from './sender';

const mutateQuote = (f: (q: Quote) => void) =>
  useProject.getState().mutate((d) => {
    if (d.quote) f(d.quote);
  });

/** Nyt tilbud med standardværdierne fra Mine oplysninger og det næste tilbudsnummer. */
export function createQuote() {
  const project = useProject.getState().project;
  if (project.quote) return;
  const no = useSender.getState().takeQuoteNo();
  const q = newQuote(project, useSender.getState().sender, no);
  useProject.getState().mutate((d) => {
    d.quote = q;
  });
}

export function updateQuote(patch: Partial<Quote>) {
  mutateQuote((q) => Object.assign(q, patch));
}

export function updateCustomer(patch: Partial<Quote['customer']>) {
  mutateQuote((q) => Object.assign(q.customer, patch));
}

export function deleteQuote() {
  useProject.getState().mutate((d) => {
    delete d.quote;
  });
}

/** Etape med eller ej (alle valgt = null, så nye etaper kommer med af sig selv). */
export function toggleQuoteStage(id: string, on: boolean, allIds: string[]) {
  mutateQuote((q) => {
    const cur = new Set(q.stageIds ?? allIds);
    if (on) cur.add(id);
    else cur.delete(id);
    q.stageIds = allIds.every((x) => cur.has(x)) ? null : allIds.filter((x) => cur.has(x));
  });
}

export function addQuoteLine(text = '', amount = 0) {
  mutateQuote((q) => {
    q.lines.push({ id: newId('ql'), text, amount });
  });
}

export function updateQuoteLine(id: string, patch: Partial<QuoteLine>) {
  mutateQuote((q) => {
    const l = q.lines.find((x) => x.id === id);
    if (l) Object.assign(l, patch);
  });
}

export function removeQuoteLine(id: string) {
  mutateQuote((q) => {
    q.lines = q.lines.filter((x) => x.id !== id);
  });
}

export function moveQuoteLine(id: string, dir: -1 | 1) {
  mutateQuote((q) => {
    const i = q.lines.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= q.lines.length) return;
    [q.lines[i], q.lines[j]] = [q.lines[j], q.lines[i]];
  });
}

/** Indledning og betingelser fra Mine oplysninger igen. */
export function resetQuoteTexts() {
  const s = useSender.getState().sender;
  updateQuote({ intro: s.quoteIntro, terms: s.terms });
}
