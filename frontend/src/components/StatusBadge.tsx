import { Loader2, CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { RepoStatus } from '../types';

interface Config {
  label: string;
  className: string;
  Icon: React.ComponentType<{ className?: string }>;
  spin?: boolean;
}

const configs: Record<RepoStatus, Config> = {
  indexed: { label: 'Indexed', className: 'status-indexed', Icon: CheckCircle2 },
  indexing: { label: 'Indexing', className: 'status-indexing', Icon: Loader2, spin: true },
  pending: { label: 'Pending', className: 'status-pending', Icon: Clock },
  failed: { label: 'Failed', className: 'status-failed', Icon: XCircle },
};

interface Props {
  status: RepoStatus;
}

export default function StatusBadge({ status }: Props) {
  const config = configs[status] ?? configs.pending;
  const { label, className, Icon, spin } = config;

  return (
    <span className={className}>
      <Icon className={`w-3 h-3 ${spin ? 'animate-spin' : ''}`} />
      {label}
    </span>
  );
}
