import { useQuery } from '@tanstack/react-query';
import { adminKeys, fetchRegistration } from '@/features/admin/api';

export interface RegistrationDetailPanelProps {
  id: string;
  onClose: () => void;
  onDecided: (id: string) => void;
}

export function RegistrationDetailPanel({ id }: RegistrationDetailPanelProps) {
  const q = useQuery({ queryKey: adminKeys.detail(id), queryFn: () => fetchRegistration(id) });
  const d = q.data?.data;
  return <h2>{d ? `${String(d.firstName)} ${String(d.lastName)}` : ''}</h2>;
}
