import { Badge, type BadgeTone } from './ui';
import { humanize } from '../utils/format';

const tones: Record<string, BadgeTone> = {
  DELIVERED: 'success', NOT_DELIVERED: 'danger', FAILED: 'danger', SCHEDULED: 'info', OUT_FOR_DELIVERY: 'info', PENDING: 'info',
  SKIPPED: 'neutral', CANCELLED: 'neutral', ACTIVE: 'success', PAUSED: 'warning', SUSPENDED: 'danger', ENDED: 'neutral',
};

export function StatusBadge({ status, reason }: { status: string; reason?: string | null }) {
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <Badge tone={tones[status] ?? 'neutral'}>{status === 'SCHEDULED' ? 'Pending' : humanize(status)}</Badge>
      {reason && <span className="text-[11px] text-ink-muted">{humanize(reason)}</span>}
    </span>
  );
}
