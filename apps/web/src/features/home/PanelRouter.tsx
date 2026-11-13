import { Navigate, useLocation, useParams } from 'react-router';
import { Forbidden } from '@sakko/web-common';
import { useAuth } from '@/features/auth/useAuth';
import { ComingSoon } from '@/app/pages';
import { ROLE_ROUTES, SEGMENT_ROLE } from './panel-model';
import { RoleHome } from './RoleHome';

/** /panel: each role goes to its own home; accounts not yet approved go to /status. */
export function PanelIndex() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.status !== 'approved') return <Navigate to="/status" replace />;
  const r = ROLE_ROUTES[user.role];
  return r ? <Navigate to={`/panel/${r.segment}`} replace /> : <Forbidden />;
}

/** /panel/:segment: a wrong-role URL shows Forbidden (cosmetic; the API enforces the role with 403). */
export function PanelRole() {
  const { segment = '' } = useParams();
  const { user } = useAuth();
  if (!user) return null;
  if (user.status !== 'approved') return <Navigate to="/status" replace />;
  const role = SEGMENT_ROLE[segment];
  if (!role || role !== user.role) return <Forbidden />;
  return <RoleHome role={role} />;
}

/** Tile target: states the feature is not built yet (Phase 2+), never fake content. */
export function PanelSectionSoon() {
  const { segment = '', section = '' } = useParams();
  const { user } = useAuth();
  const state = useLocation().state as { label?: string } | null;
  if (!user || SEGMENT_ROLE[segment] !== user.role) return <Forbidden />;
  return <ComingSoon feature={state?.label ?? section} phase={2} />;
}
