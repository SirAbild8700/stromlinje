import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { Modal } from './Modal';

type DialogReq =
  | {
      kind: 'prompt';
      title: string;
      label?: string;
      defaultValue: string;
      multiline?: boolean;
      resolve: (v: string | null) => void;
    }
  | {
      kind: 'choice';
      title: string;
      message: string;
      buttons: { id: string; label: string; primary?: boolean; danger?: boolean }[];
      resolve: (v: string | null) => void;
    };

interface DialogState {
  queue: DialogReq[];
  push: (d: DialogReq) => void;
  pop: () => void;
}

const useDialogs = create<DialogState>((set, get) => ({
  queue: [],
  push: (d) => set({ queue: [...get().queue, d] }),
  pop: () => set({ queue: get().queue.slice(1) }),
}));

export function promptText(title: string, defaultValue = '', label?: string, multiline = false): Promise<string | null> {
  return new Promise((resolve) => useDialogs.getState().push({ kind: 'prompt', title, label, defaultValue, multiline, resolve }));
}

export function choose(
  title: string,
  message: string,
  buttons: { id: string; label: string; primary?: boolean; danger?: boolean }[],
): Promise<string | null> {
  return new Promise((resolve) => useDialogs.getState().push({ kind: 'choice', title, message, buttons, resolve }));
}

export async function confirmDialog(title: string, message: string, okLabel = 'OK'): Promise<boolean> {
  const r = await choose(title, message, [
    { id: 'cancel', label: 'Annuller' },
    { id: 'ok', label: okLabel, primary: true },
  ]);
  return r === 'ok';
}

export async function alertDialog(title: string, message: string): Promise<void> {
  await choose(title, message, [{ id: 'ok', label: 'OK', primary: true }]);
}

/** Nøgle pr. dialog, så to dialoger i træk ikke deler felt og markør. */
const seqs = new WeakMap<DialogReq, number>();
let nextSeq = 1;
function seq(d: DialogReq): number {
  let n = seqs.get(d);
  if (!n) seqs.set(d, (n = nextSeq++));
  return n;
}

export function DialogHost() {
  const current = useDialogs((s) => s.queue[0]);
  const pop = useDialogs((s) => s.pop);
  if (!current) return null;
  const close = (v: string | null) => {
    current.resolve(v);
    pop();
  };
  return (
    <Modal key={seq(current)} label={current.title} onClose={() => close(null)}>
      <h3>{current.title}</h3>
      {current.kind === 'prompt' ? <PromptBody req={current} close={close} /> : <ChoiceBody req={current} close={close} />}
    </Modal>
  );
}

function PromptBody({ req, close }: { req: Extract<DialogReq, { kind: 'prompt' }>; close: (v: string | null) => void }) {
  const [value, setValue] = useState(req.defaultValue);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (!req.multiline || e.ctrlKey)) {
      e.preventDefault();
      close(value);
    }
  };
  return (
    <>
      {req.label && <p className="modal-label">{req.label}</p>}
      {req.multiline ? (
        <textarea ref={ref} value={value} rows={4} onChange={(e) => setValue(e.target.value)} onKeyDown={onKey} />
      ) : (
        <input ref={ref} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={onKey} />
      )}
      {req.multiline && <p className="modal-hint">Ctrl+Enter for at gemme</p>}
      <div className="modal-buttons">
        <button onClick={() => close(null)}>Annuller</button>
        <button className="primary" onClick={() => close(value)}>
          OK
        </button>
      </div>
    </>
  );
}

function ChoiceBody({ req, close }: { req: Extract<DialogReq, { kind: 'choice' }>; close: (v: string | null) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <>
      <p className="modal-message">{req.message}</p>
      <div className="modal-buttons">
        {req.buttons.map((b) => (
          <button
            key={b.id}
            ref={b.primary ? ref : undefined}
            className={b.primary ? 'primary' : b.danger ? 'danger' : undefined}
            onClick={() => close(b.id)}
          >
            {b.label}
          </button>
        ))}
      </div>
    </>
  );
}
