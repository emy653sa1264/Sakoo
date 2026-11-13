import { Building2, Dumbbell, Gavel, GraduationCap, Landmark } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { ROLES, ROLE_INFO, type Role } from './model';

const ICONS: Record<Role, typeof Dumbbell> = {
  student: GraduationCap,
  trainer: Dumbbell,
  club_manager: Building2,
  organization: Landmark,
  referee: Gavel,
};

/** Step 0: five role cards (radio group). The choice becomes final only when the user continues. */
export function RolePicker({ initial, onChoose }: { initial: Role | null; onChoose: (role: Role) => void }) {
  const [selected, setSelected] = useState<Role | null>(initial);
  const [error, setError] = useState<string | undefined>();

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!selected) {
          setError('نقش خود را انتخاب کنید');
          document.getElementById('reg-role-student')?.focus();
          return;
        }
        onChoose(selected);
      }}
      className="flex flex-col gap-4"
    >
      <fieldset className="flex flex-col gap-3" aria-describedby={error ? 'reg-role-error' : undefined}>
        <legend className="mb-2 text-base font-bold">نقش خود را انتخاب کنید</legend>
        {ROLES.map((role) => {
          const Icon = ICONS[role];
          const info = ROLE_INFO[role];
          return (
            <label
              key={role}
              htmlFor={`reg-role-${role}`}
              className={cn(
                'flex min-h-16 cursor-pointer items-start gap-3 rounded-lg border bg-surface p-4',
                selected === role ? 'border-primary bg-primary-soft' : 'border-border',
              )}
            >
              <input
                id={`reg-role-${role}`}
                type="radio"
                name="role"
                value={role}
                aria-labelledby={`reg-role-${role}-title`}
                aria-describedby={`reg-role-${role}-desc`}
                checked={selected === role}
                onChange={() => {
                  setSelected(role);
                  setError(undefined);
                }}
                className={cn('mt-1 size-5 shrink-0', FOCUS_RING)}
              />
              <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-primary" />
              <span className="flex flex-col gap-1">
                <span id={`reg-role-${role}-title`} className="font-bold">{info.title}</span>
                <span id={`reg-role-${role}-desc`} className="text-sm text-foreground-secondary">{info.description}</span>
              </span>
            </label>
          );
        })}
        {error ? (
          <p id="reg-role-error" role="alert" className="text-sm text-danger-soft-foreground">
            {error}
          </p>
        ) : null}
      </fieldset>
      <Button type="submit">ادامه</Button>
    </form>
  );
}
