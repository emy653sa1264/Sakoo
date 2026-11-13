import { fromJalali, normalizeDigits } from '@sakko/web-common';
import { TextField } from '../controls';
import { MSG, fieldId, todayIso, type Errors } from '../model';

export type FieldKind = 'text' | 'integer' | 'jalali' | 'entityId';
export interface FieldSpec {
  name: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  hint?: string;
}
export interface RoleSpec {
  fields: FieldSpec[];
  /** Cross-field rules, run only when the per-field rules passed. */
  cross?: (values: Record<string, string>, today: string) => Errors;
}
export interface RoleFieldsProps {
  values: Record<string, string>;
  errors: Errors;
  onChange: (name: string, value: string) => void;
}

const MSG_YEARS = 'سابقه باید عددی صحیح بین ۰ تا ۷۰ سال باشد';
const MSG_ENTITY = 'شناسهٔ ملی باید ۱۱ رقم باشد';

export function validateSpec(spec: RoleSpec, values: Record<string, string>, today: string = todayIso()): Errors {
  const e: Errors = {};
  for (const f of spec.fields) {
    const raw = (values[f.name] ?? '').trim();
    if (!raw) {
      if (f.required) e[f.name] = MSG.required;
      continue;
    }
    const latin = normalizeDigits(raw);
    if (f.kind === 'text' && raw.length > 100) e[f.name] = 'حداکثر ۱۰۰ نویسه';
    if (f.kind === 'integer' && !(/^\d{1,2}$/.test(latin) && Number(latin) <= 70)) e[f.name] = MSG_YEARS;
    if (f.kind === 'entityId' && !/^\d{11}$/.test(latin)) e[f.name] = MSG_ENTITY;
    if (f.kind === 'jalali' && !fromJalali(raw)) e[f.name] = MSG.jalali;
  }
  if (Object.keys(e).length === 0 && spec.cross) Object.assign(e, spec.cross(values, today));
  return e;
}

/** API `roleFields` object: optional empties omitted, numbers as numbers, dates as Gregorian ISO. */
export function buildRoleFields(spec: RoleSpec, values: Record<string, string>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const f of spec.fields) {
    const raw = (values[f.name] ?? '').trim();
    if (!raw) continue;
    if (f.kind === 'integer') out[f.name] = Number(normalizeDigits(raw));
    else if (f.kind === 'jalali') out[f.name] = fromJalali(raw) ?? raw;
    else if (f.kind === 'entityId') out[f.name] = normalizeDigits(raw);
    else out[f.name] = raw;
  }
  return out;
}

export function RoleFieldSet({ spec, values, errors, onChange }: RoleFieldsProps & { spec: RoleSpec }) {
  return (
    <>
      {spec.fields.map((f) => {
        const numeric = f.kind !== 'text';
        return (
          <TextField
            key={f.name}
            id={fieldId(`rf-${f.name}`)}
            name={f.name}
            label={f.label}
            optional={!f.required}
            hint={f.hint ?? (f.kind === 'jalali' ? 'نمونه: ۱۴۰۴/۰۱/۱۵' : undefined)}
            value={values[f.name] ?? ''}
            error={errors[f.name]}
            ltr={numeric}
            inputMode={numeric ? 'numeric' : undefined}
            maxLength={f.kind === 'text' ? 100 : 20}
            onChange={(v) => onChange(f.name, numeric ? normalizeDigits(v) : v)}
          />
        );
      })}
    </>
  );
}
