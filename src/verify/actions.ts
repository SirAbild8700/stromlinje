/** Måleskema (v0.29): oprette og rette skemaerne i projektet. Hver ændring er ét fortryd-trin. */
import type { GroupMeasure, RcdMeasure, Verification, VerifyAnswer } from '../model/types';
import { useSender } from '../quote/sender';
import { useProject } from '../store/projectStore';
import { newVerification } from './verify';

const mutateV = (scopeId: string, f: (v: Verification) => void) =>
  useProject.getState().mutate((d) => {
    const v = d.verifications?.[scopeId];
    if (v) f(v);
  });

export function createVerification(scopeId: string) {
  const p = useProject.getState().project;
  if (p.verifications?.[scopeId]) return;
  const v = newVerification(p, useSender.getState().sender);
  useProject.getState().mutate((d) => {
    d.verifications = { ...(d.verifications ?? {}), [scopeId]: v };
  });
}

export function deleteVerification(scopeId: string) {
  useProject.getState().mutate((d) => {
    if (d.verifications) delete d.verifications[scopeId];
    if (d.verifications && !Object.keys(d.verifications).length) delete d.verifications;
  });
}

export function updateVerification(scopeId: string, patch: Partial<Pick<Verification, 'date' | 'address' | 'orderNo' | 'installer' | 'inspector' | 'instrument' | 'notes'>>) {
  mutateV(scopeId, (v) => Object.assign(v, patch));
}

/** Svar på et punkt (null = intet svar). */
export function setAnswer(scopeId: string, itemId: string, answer: VerifyAnswer | null) {
  mutateV(scopeId, (v) => {
    if (answer) v.answers[itemId] = answer;
    else delete v.answers[itemId];
  });
}

/** Brug programmets forslag på alle punkter uden svar. */
export function applySuggestions(scopeId: string, suggestions: Record<string, { answer: VerifyAnswer }>) {
  mutateV(scopeId, (v) => {
    for (const [id, s] of Object.entries(suggestions)) if (!v.answers[id]) v.answers[id] = s.answer;
  });
}

/** Felterne med patch sat ind; tomme værdier (undefined, null, '') fjerner feltet. */
function patched<T extends object>(cur: T | undefined, patch: Partial<T>): T {
  const out: Record<string, unknown> = { ...(cur ?? {}) };
  for (const [k, val] of Object.entries(patch)) {
    if (val === undefined || val === null || val === '') delete out[k];
    else out[k] = val;
  }
  return out as T;
}

function patchRecord<T extends object>(rec: Record<string, T>, key: string, patch: Partial<T>) {
  const next = patched(rec[key], patch);
  if (Object.keys(next).length) rec[key] = next;
  else delete rec[key];
}

export function setGroupMeasure(scopeId: string, groupId: string, patch: Partial<GroupMeasure>) {
  mutateV(scopeId, (v) => patchRecord(v.groups, groupId, patch));
}

export function setRcdMeasure(scopeId: string, key: string, patch: Partial<RcdMeasure>) {
  mutateV(scopeId, (v) => patchRecord(v.rcds, key, patch));
}

export function setSupplyMeasure(scopeId: string, patch: Partial<Verification['supply']>) {
  mutateV(scopeId, (v) => {
    v.supply = patched(v.supply, patch);
  });
}

/** Ryd alle målinger og svar (skemaets oplysninger bevares). */
export function clearVerification(scopeId: string) {
  mutateV(scopeId, (v) => {
    v.answers = {};
    v.groups = {};
    v.rcds = {};
    v.supply = {};
  });
}
