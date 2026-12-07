/** Mine oplysninger (v0.28): afsenderen på tilbud og standardtekster. Bruges på siden Mine data. */
import { useSender, type SenderInfo } from '../quote/sender';
import { HelpScope } from '../help/HelpTip';
import { Field, NumberInput, TextInput } from './fields';

export function SenderForm() {
  const s = useSender((x) => x.sender);
  const up = useSender((x) => x.update);
  const text = (k: keyof SenderInfo, label: string, placeholder?: string, multiline?: boolean) => (
    <Field label={label}>
      <TextInput value={String(s[k] ?? '')} onChange={(v) => up({ [k]: v })} placeholder={placeholder} multiline={multiline} />
    </Field>
  );
  return (
    <HelpScope place="oplysninger">
      <div className="sender-form" data-testid="sender-form">
        <div className="sender-grid">
          {text('name', 'Navn eller firma', 'Fx Jensens El')}
          {text('contact', 'Kontaktperson')}
          {text('phone', 'Telefon')}
          {text('email', 'Mail')}
          {text('address', 'Adresse', 'Vej og nr.\nPostnr. og by', true)}
          {text('web', 'Hjemmeside')}
          {text('cvr', 'CVR-nr.')}
          {text('authNo', 'Aut.-nr.')}
          {text('bank', 'Bank (reg. og konto)')}
        </div>
        <h4>Til nye tilbud</h4>
        <div className="sender-grid">
          <Field label="Avance">
            <NumberInput value={s.markupPct} onChange={(v) => up({ markupPct: v ?? 0 })} unit="%" min={0} max={500} />
          </Field>
          <Field label="Gyldighed">
            <NumberInput value={s.validDays} onChange={(v) => up({ validDays: Math.round(v ?? 30) })} unit="dage" min={1} max={365} />
          </Field>
          <Field label="Næste tilbudsnr.">
            <NumberInput value={s.nextQuoteNo} onChange={(v) => up({ nextQuoteNo: Math.round(v ?? 1) })} min={1} decimals={0} />
          </Field>
        </div>
        <div className="sender-texts">
          {text('quoteIntro', 'Indledning', undefined, true)}
          {text('terms', 'Betingelser', undefined, true)}
        </div>
      </div>
    </HelpScope>
  );
}
