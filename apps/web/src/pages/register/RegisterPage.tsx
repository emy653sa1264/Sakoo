import { useAuth } from '@/lib/auth';
import { FullPageLoader } from '@/routes/guards';
import { SignupFlow } from '@/pages/auth/SignupFlow';
import { RegistrationWizard } from './RegistrationWizard';

/** `/register`: visitors create an account first; signed-in users go straight to the role wizard. */
export function RegisterPage() {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'anonymous' || !user) return <SignupFlow />;
  // Remount per user so the wizard picks up that user's draft.
  return <RegistrationWizard key={user.id} />;
}
