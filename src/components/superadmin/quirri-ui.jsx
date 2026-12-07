'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { Controller } from 'react-hook-form';
import { applyFieldFilter, getFieldRule, rejectedCharacters } from '@/lib/validation';
import {
  ASSIGNED_CODE_HINT,
  ASSIGNED_CODE_LOCKED_HINT,
  ASSIGNED_ON_SAVE_LABEL,
} from '@/lib/ids/uniqueSeries';
import QuirriSelect from '@/components/superadmin/QuirriSelect';
import QuirriCombobox from '@/components/superadmin/QuirriCombobox';
import IndiaLocationFields from '@/components/superadmin/IndiaLocationFields';

export { QuirriSelect, QuirriCombobox, IndiaLocationFields };

export function QuirriToolbar({ title, subtitle, children }) {
  return (
    <div className="section-head">
      <div>
        <div className="t">{title}</div>
        {subtitle ? <div className="d">{subtitle}</div> : null}
      </div>
      {children ? <div style={{ display: 'flex', gap: 9 }}>{children}</div> : null}
    </div>
  );
}

export function QuirriFilters({ children }) {
  return <div className="toolbar">{children}</div>;
}

export function QuirriHero({ title, description }) {
  return (
    <div className="banner">
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
  );
}

export function QuirriMetricCards({ items, columns }) {
  return (
    <div className={`stats${columns ? ` c${columns}` : ''}`}>
      {items.map((item) => (
        <div key={item.title || item.k} className="stat">
          <div className="k">{item.title || item.k}</div>
          <div className="v">{item.value ?? item.v}</div>
          {item.trend || item.s ? (
            <div className={`s${item.trendUp ? ' up' : ''}${item.trendDown ? ' down' : ''}`}>
              {item.trend || item.s}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function QuirriSectionTitle({ title, extra, action }) {
  return (
    <div className="card-h">
      <h3>{title}</h3>
      {extra ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{extra}</span> : null}
      {action}
    </div>
  );
}

export function QuirriTable({ columns, children }) {
  return (
    <div className="card">
      <table>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col}>{col}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function QuirriLinkButton({ children, onClick, danger = false, type = 'button' }) {
  return (
    <button
      type={type}
      className={`link${danger ? ' danger' : ''}`}
      onClick={onClick}
      style={{ background: 'none', border: 'none', padding: 0, font: 'inherit' }}
    >
      {children}
    </button>
  );
}

export function QuirriBtn({ children, variant = 'default', className = '', type = 'button', onClick, disabled }) {
  const variantClass = {
    primary: 'btn-primary',
    light: 'btn-ghost',
    ghost: 'btn-ghost',
    danger: 'btn-danger',
    default: 'btn-ghost',
  }[variant] ?? 'btn-ghost';

  return (
    <button
      type={type}
      className={`btn ${variantClass} ${className}`.trim()}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

export function QuirriFormGrid({ children }) {
  return <div className="grid2">{children}</div>;
}

export function QuirriField({ label, children, full = false, hint, htmlFor, error, errorId, note }) {
  return (
    <div className="field" style={full ? { gridColumn: '1 / -1' } : undefined}>
      {label ? <label htmlFor={htmlFor}>{label}</label> : null}
      {children}
      {error ? (
        <div id={errorId} className="hint field-error" role="alert">{error}</div>
      ) : hint ? (
        <div className="hint">{hint}</div>
      ) : null}
      {note ? <div className="hint" role="status">{note}</div> : null}
    </div>
  );
}

/**
 * Catalog-bound text input — uses FIELD_RULES for maxLength, inputMode, charset filter.
 * Wire with react-hook-form via QuirriRHFField or Controlled value/onChange.
 */
const CHARSET_HINT_TYPES = new Set([
  'personName',
  'institutionName',
  'departmentName',
  'programmeName',
  'subjectName',
  'placeName',
  'academicLabel',
  'code',
  'subjectCode',
  'address',
]);

export function QuirriControlledField({
  label,
  fieldType,
  name,
  value,
  onChange,
  onBlur,
  error: fieldError,
  hint,
  full = false,
  disabled = false,
  placeholder,
  id,
  inputRef,
  multiline = false,
  rows = 4,
  ...rest
}) {
  const rule = getFieldRule(fieldType);
  const fieldId = id || name || rule.id;
  const [removed, setRemoved] = useState([]);
  const [shortened, setShortened] = useState(false);
  // "First name is required" must not stay under a name being typed: an error is hidden from the
  // first keystroke until the form validates again (blur or submit).
  const edited = useRef(false); // leaving a field nobody changed must not reformat its stored text
  const [answered, setAnswered] = useState(null);
  const error = fieldError && fieldError === answered ? null : fieldError;

  // The value shown is the cleaned / formatted one, so React would put the cursor at the end after
  // every change in the middle and the next digit would land in the wrong place (D-31). Keep it
  // before the same characters instead.
  const inputEl = useRef(null);
  const charsAfterCaret = useRef(null);
  const meaningful = (text) => (fieldType === 'phone' ? text.replace(/\D/g, '') : applyFieldFilter(fieldType, text));
  useLayoutEffect(() => {
    const el = inputEl.current;
    const after = charsAfterCaret.current;
    charsAfterCaret.current = null;
    if (!after || !el || document.activeElement !== el) return;
    let pos = el.value.length;
    while (pos > 0 && meaningful(el.value.slice(pos)).length < after) pos -= 1;
    el.setSelectionRange(pos, pos);
  });

  const handleChange = (e) => {
    const raw = String(e.target.value ?? '');
    const filtered = applyFieldFilter(fieldType, raw, value);
    // D-19: say what was left out, and keep saying it until the field is used again.
    if (CHARSET_HINT_TYPES.has(fieldType)) {
      const bad = rejectedCharacters(fieldType, raw);
      if (bad.length) setRemoved((prev) => [...new Set([...prev, ...bad])]);
      setShortened(raw.length - filtered.length > 0 && filtered.length === rule.max);
    }
    // A phone typed or pasted over the "+91" was rearranged: the end is the right place there.
    const keepCaret = fieldType === 'phone' ? raw.startsWith('+91') : CHARSET_HINT_TYPES.has(fieldType);
    if (keepCaret && e.target.selectionEnd != null) {
      inputEl.current = e.target;
      charsAfterCaret.current = meaningful(raw.slice(e.target.selectionEnd)).length;
    }
    edited.current = true;
    if (fieldError) setAnswered(fieldError);
    if (typeof onChange === 'function') {
      onChange(filtered);
    }
  };

  const handleBlur = (e) => {
    setAnswered(null);
    // D-19: trim / collapse spaces on blur so leading/trailing spaces are not saved.
    if (edited.current && typeof onChange === 'function' && typeof value === 'string' && CHARSET_HINT_TYPES.has(fieldType)) {
      const trimmed = rule.format ? rule.format(value) : value.trim().replace(/\s+/g, ' ');
      if (trimmed !== value) onChange(trimmed);
    }
    if (typeof onBlur === 'function') onBlur(e);
  };

  const shared = {
    ref: inputRef,
    id: fieldId,
    name,
    disabled,
    placeholder,
    value: value ?? '',
    onChange: handleChange,
    onBlur: handleBlur,
    onFocus: () => { setRemoved([]); setShortened(false); },
    'aria-invalid': Boolean(error),
    'aria-describedby': error ? `${fieldId}-error` : undefined,
    // D-05: native maxLength would silently cut pasted digits on phone; Zod validates instead.
    // The same for names: the note below says when a pasted text was too long.
    ...(fieldType === 'phone' || CHARSET_HINT_TYPES.has(fieldType) ? {} : { maxLength: rule.max }),
    ...rest,
  };

  return (
    <QuirriField
      label={label}
      full={full}
      htmlFor={fieldId}
      error={typeof error === 'string' ? error : error?.message}
      errorId={`${fieldId}-error`}
      hint={hint}
      note={[
        removed.length ? `Left out: ${removed.slice(0, 12).join(' ')} — not allowed here (${rule.labelHint}).` : null,
        shortened ? `Only the first ${rule.max} characters were kept.` : null,
      ].filter(Boolean).join(' ') || null}
    >
      {multiline ? (
        <textarea {...shared} rows={rows} style={{ minHeight: rows * 22, resize: 'vertical' }} />
      ) : (
        <input
          type={rule.type || 'text'}
          inputMode={rule.inputMode}
          autoComplete={rule.autoComplete}
          {...shared}
          // Autofill / grammar extensions inject inline styles before hydration.
          suppressHydrationWarning
        />
      )}
    </QuirriField>
  );
}

/** Identity code assigned from the unique series — visible, not typed.
 * D-08: create mode always shows “Assigned on save” — never a guessed SUB-0001. */
export function AssignedCodeField({
  control,
  name = 'code',
  label,
  editing = false,
  full = false,
}) {
  if (!editing) {
    return (
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <QuirriControlledField
            fieldType="code"
            label={label}
            name={field.name}
            value={ASSIGNED_ON_SAVE_LABEL}
            onChange={() => {}}
            onBlur={field.onBlur}
            inputRef={field.ref}
            disabled
            full={full}
            hint={ASSIGNED_CODE_HINT}
          />
        )}
      />
    );
  }
  return (
    <QuirriRHFField
      control={control}
      name={name}
      fieldType="code"
      label={label}
      disabled
      full={full}
      hint={ASSIGNED_CODE_LOCKED_HINT}
    />
  );
}

/** react-hook-form Controller wrapper around QuirriControlledField */
export function QuirriRHFField({
  control,
  name,
  fieldType,
  label,
  hint,
  full,
  disabled,
  placeholder,
  ...rest
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <QuirriControlledField
          fieldType={fieldType}
          label={label}
          name={field.name}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          inputRef={field.ref}
          error={fieldState.error}
          hint={hint}
          full={full}
          disabled={disabled}
          placeholder={placeholder}
          {...rest}
        />
      )}
    />
  );
}

export function QuirriPillList({ items }) {
  return (
    <div className="chips" style={{ marginBottom: 22 }}>
      {items.map((item) => (
        <span key={item} className="chip">{item}</span>
      ))}
    </div>
  );
}

export function SearchBox({ placeholder, value, onChange }) {
  const rule = getFieldRule('search');
  const handleChange = (e) => {
    const next = applyFieldFilter('search', e.target.value, value);
    onChange?.({ ...e, target: { ...e.target, value: next } });
  };
  return (
    <div className="search">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="11" cy="11" r="7" />
        <path d="M21 21l-4-4" />
      </svg>
      <input
        type="search"
        inputMode={rule.inputMode}
        maxLength={rule.max}
        placeholder={placeholder}
        value={value}
        onChange={handleChange}
        autoComplete="off"
        // Browser extensions (autofill / grammar tools) add inline styles before hydration.
        suppressHydrationWarning
      />
    </div>
  );
}

export const IconPlus = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M12 5v14M5 12h14" />
  </svg>
);
