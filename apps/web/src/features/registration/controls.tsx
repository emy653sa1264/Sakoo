import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { fieldId } from './model';

/** Label + control + hint + error with aria wiring. `children` receives the props the control must spread. */
export interface ControlProps {
  id: string;
  'aria-invalid': boolean;
  'aria-describedby'?: string;
}

export function FieldShell({
  id,
  label,
  optional,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string;
  children: (p: ControlProps) => React.ReactNode;
}) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {optional ? <span className="text-foreground-secondary"> (اختیاری)</span> : null}
      </label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': describedBy })}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-foreground-secondary">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger-soft-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function TextField({
  name,
  id = fieldId(name),
  label,
  value,
  onChange,
  error,
  hint,
  optional,
  ltr,
  type,
  inputMode,
  autoComplete,
  maxLength,
  placeholder,
}: {
  name: string;
  id?: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
  optional?: boolean;
  ltr?: boolean;
  type?: string;
  inputMode?: 'numeric' | 'text' | 'tel';
  autoComplete?: string;
  maxLength?: number;
  placeholder?: string;
}) {
  return (
    <FieldShell id={id} label={label} optional={optional} hint={hint} error={error}>
      {(p) => (
        <Input
          {...p}
          name={name}
          type={type}
          dir={ltr ? 'ltr' : undefined}
          className={cn(ltr && 'text-start')}
          inputMode={inputMode}
          autoComplete={autoComplete}
          maxLength={maxLength}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </FieldShell>
  );
}

export interface Option {
  id: string;
  name: string;
}

export function SelectField({
  name,
  label,
  value,
  onChange,
  options,
  placeholder,
  error,
  hint,
  disabled,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  placeholder: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <FieldShell id={fieldId(name)} label={label} hint={hint} error={error}>
      {(p) => (
        <select
          {...p}
          name={name}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 w-full min-w-0 rounded-md border border-input-border bg-surface px-3 text-sm text-foreground focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-invalid:border-danger disabled:opacity-50"
        >
          <option value="">{placeholder}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}
    </FieldShell>
  );
}
