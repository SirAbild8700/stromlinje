import { Fragment } from 'react';
import { parseBlocks, shortVersion, type Block, type Inline, type ListItem } from '../help/changelog';
import { CHANGES, CURRENT_VERSION, hideNotice, useWhatsNew } from '../help/whatsNew';
import { useEditor } from '../store/editorStore';

export function openWhatsNew() {
  hideNotice();
  useEditor.getState().set({ showWhatsNew: true });
}

/** Lille besked i statuslinjen efter en opdatering. */
export function WhatsNewNotice() {
  const notice = useWhatsNew((s) => s.notice);
  if (!notice) return null;
  return (
    <span className="whatsnew-pill" data-testid="whatsnew-notice">
      <button className="whatsnew-open" onClick={openWhatsNew} title="Se, hvad der er nyt i denne udgave">
        <span className="whatsnew-dot" aria-hidden />
        Opdateret til {shortVersion(notice.version)} – se hvad der er nyt
      </button>
      <button className="whatsnew-close" onClick={hideNotice} aria-label="Skjul beskeden" title="Skjul">
        ×
      </button>
    </span>
  );
}

export function WhatsNewDialog() {
  const show = useEditor((s) => s.showWhatsNew);
  const fresh = useWhatsNew((s) => s.fresh);
  if (!show) return null;
  const close = () => useEditor.getState().set({ showWhatsNew: false });
  // Nye udgaver (siden sidst) er foldet ud; ellers kun den nyeste.
  const open = new Set(fresh.length ? fresh : [CURRENT_VERSION]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal wide whatsnew" role="dialog" aria-label="Hvad er nyt" data-testid="whatsnew-dialog">
        <h3>Hvad er nyt i Strømlinje</h3>
        <p className="muted small">
          Du har version {CURRENT_VERSION}. {fresh.length > 1 ? `${fresh.length} nye udgaver siden sidst er foldet ud.` : ''} Klik på en udgave for at se,
          hvad den bragte.
        </p>
        <div className="whatsnew-list">
          {CHANGES.map((e) => (
            <details key={e.version} open={open.has(e.version)} data-version={e.version}>
              <summary>
                <b>{e.version}</b>
                {e.title && <span> – {e.title}</span>}
                {fresh.includes(e.version) && <span className="whatsnew-new">ny</span>}
              </summary>
              <div className="whatsnew-body">
                {parseBlocks(e.lines).map((b, i) => (
                  <BlockView key={i} b={b} />
                ))}
              </div>
            </details>
          ))}
        </div>
        <div className="modal-buttons">
          <button className="primary" onClick={close} autoFocus>
            Luk
          </button>
        </div>
      </div>
    </div>
  );
}

function BlockView({ b }: { b: Block }) {
  if (b.kind === 'p')
    return (
      <p>
        <InlineView parts={b.text} />
      </p>
    );
  return <ItemsView items={b.items} />;
}

function ItemsView({ items }: { items: ListItem[] }) {
  return (
    <ul>
      {items.map((it, i) => (
        <li key={i}>
          <InlineView parts={it.text} />
          {it.children.length > 0 && <ItemsView items={it.children} />}
        </li>
      ))}
    </ul>
  );
}

function InlineView({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>{p.t === 'b' ? <b>{p.s}</b> : p.t === 'code' ? <code>{p.s}</code> : p.s}</Fragment>
      ))}
    </>
  );
}
