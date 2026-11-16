import type { ApplicantRole } from '@seko/shared';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { ROLE_INFO, ROLE_ORDER } from '@/lib/registration';
import { FullPageLoader } from '@/routes/guards';
import { SignupFlow } from '@/pages/auth/SignupFlow';
import { RegistrationWizard, RoleStep } from './RegistrationWizard';

const asRole = (v: string | null) => ROLE_ORDER.find((r) => r === v);

/**
 * `/register` (board 03: role first, then only that role's form). Visitors pick one of the five roles, then create
 * their account; signed-in users go straight to the role wizard, which starts on the role from `?role=`.
 */
export function RegisterPage() {
  const { status, user } = useAuth();
  const [params, setParams] = useSearchParams();
  const role = asRole(params.get('role'));
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'anonymous' || !user) {
    if (!role) return <RolePicker onPick={(r) => setParams({ role: r })} />;
    return <SignupFlow role={role} onChangeRole={() => setParams({})} />;
  }
  // Remount per user so the wizard picks up that user's draft.
  return <RegistrationWizard key={user.id} />;
}

function RolePicker({ onPick }: { onPick: (r: ApplicantRole) => void }) {
  const [value, setValue] = useState<ApplicantRole>(ROLE_ORDER[0]);
  return (
    <AuthShell
      title="ثبت‌نام"
      actions={
        <Button className="w-full" onClick={() => onPick(value)}>
          {`ادامه به‌عنوان ${ROLE_INFO[value].title}`}
        </Button>
      }
    >
      <RoleStep value={value} onChange={setValue} />
    </AuthShell>
  );
}
