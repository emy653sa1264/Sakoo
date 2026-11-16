import type { ApplicantRole } from '@seko/shared';
import { ROLE_INFO, ROLE_ORDER } from '@/lib/registration';
import { cn } from '@/lib/utils';

const LAST_ROLE_KEY = 'seko.loginRole';

/** The role chosen at the last sign-in on this browser (a per-viewer convenience; storage may be unavailable). */
export function lastLoginRole(): ApplicantRole {
  try {
    const v = localStorage.getItem(LAST_ROLE_KEY);
    return ROLE_ORDER.find((r) => r === v) ?? 'coach';
  } catch {
    return 'coach';
  }
}

export function rememberLoginRole(role: ApplicantRole) {
  try {
    localStorage.setItem(LAST_ROLE_KEY, role);
  } catch {
    /* private mode: nothing to remember */
  }
}

/** «ورود به‌عنوان»: compact role chips above the sign-in form. */
export function LoginRolePicker({ value, onChange }: { value: ApplicantRole; onChange: (r: ApplicantRole) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-bold text-ink">ورود به‌عنوان</legend>
      <div role="radiogroup" aria-label="ورود به‌عنوان" className="flex flex-wrap gap-2">
        {ROLE_ORDER.map((r) => {
          const info = ROLE_INFO[r];
          const on = value === r;
          return (
            <label
              key={r}
              className={cn(
                'inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-control border px-3 text-sm font-bold transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-primary/30',
                on ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink hover:border-primary/40',
              )}
            >
              <input type="radio" name="login-role" value={r} checked={on} onChange={() => onChange(r)} className="sr-only" />
              <info.icon className="size-4" aria-hidden="true" />
              {info.title}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
