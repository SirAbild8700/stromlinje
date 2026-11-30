import { useEffect, useState, type ReactNode } from 'react';

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="field-input">{children}</span>
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

const fmt = (v: number | undefined | null, decimals?: number) =>
  v === undefined || v === null || Number.isNaN(v)
    ? ''
    : decimals !== undefined
      ? v.toFixed(decimals).replace('.', ',')
      : String(Math.round(v * 1000) / 1000).replace('.', ',');

export function NumberInput({
  value,
  onChange,
  unit,
  min,
  max,
  allowEmpty,
  decimals,
  placeholder,
  width,
  disabled,
}: {
  value: number | undefined | null;
  onChange: (v: number | undefined) => void;
  unit?: string;
  min?: number;
  max?: number;
  allowEmpty?: boolean;
  decimals?: number;
  placeholder?: string;
  width?: number;
  disabled?: boolean;
}) {
  const [text, setText] = useState(fmt(value, decimals));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setText(fmt(value, decimals));
  }, [value, focus, decimals]);
  const commit = () => {
    const t = text.trim().replace(',', '.');
    if (t === '') {
      if (allowEmpty) onChange(undefined);
      else setText(fmt(value, decimals));
      return;
    }
    let v = parseFloat(t);
    if (!Number.isFinite(v)) {
      setText(fmt(value, decimals));
      return;
    }
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    if (v !== value) onChange(v);
    setText(fmt(v, decimals));
  };
  return (
    <span className="num-input" style={width ? { width } : undefined}>
      <input
        value={text}
        inputMode="decimal"
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => setFocus(true)}
        onBlur={() => {
          setFocus(false);
          commit();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setText(fmt(value, decimals));
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {unit && <span className="unit">{unit}</span>}
    </span>
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
  multiline,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  const [text, setText] = useState(value);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setText(value);
  }, [value, focus]);
  const commit = () => {
    if (text !== value) onChange(text);
  };
  const common = {
    value: text,
    placeholder,
    onFocus: () => setFocus(true),
    onBlur: () => {
      setFocus(false);
      commit();
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Enter' && (!multiline || e.ctrlKey)) (e.target as HTMLElement).blur();
      if (e.key === 'Escape') {
        setText(value);
        setTimeout(() => (e.target as HTMLElement).blur());
      }
    },
  };
  return multiline ? (
    <textarea rows={3} {...common} onChange={(e) => setText(e.target.value)} />
  ) : (
    <input {...common} onChange={(e) => setText(e.target.value)} />
  );
}

export function Select<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <select
      value={value === undefined ? '' : String(value)}
      onChange={(e) => {
        const opt = options.find((o) => String(o.value) === e.target.value);
        if (opt) onChange(opt.value);
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {value === undefined && <option value="">—</option>}
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h4>{title}</h4>
        {actions}
      </div>
      {children}
    </section>
  );
}
