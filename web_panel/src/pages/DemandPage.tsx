import { useQuery } from '@tanstack/react-query';
import { Lock, LockOpen, Printer, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, CardHeader, ErrorBanner, PageHeader, Spinner, StatCard, Table } from '../components/ui';
import { errorMessage, get } from '../services/api';
import type { Demand } from '../types/api';
import { addDays, dateTime, istToday, prettyDate } from '../utils/format';

export function DemandPage() {
  const [date, setDate] = useState(addDays(istToday(), 1));
  const q = useQuery({ queryKey: ['demand', date], queryFn: () => get<Demand>('/admin/demand', { date }), refetchInterval: 10_000 });
  const d = q.data;
  return (
    <>
      <PageHeader
        title="Demand sheet"
        description="Units to procure and pack, computed from active subscriptions, frequencies, start dates, skips, pauses and one-time add-ons."
        actions={
          <>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 rounded-md border border-line bg-surface px-3 text-sm" aria-label="Delivery date" />
            <Button variant="secondary" leftIcon={<RefreshCw className="size-4" />} onClick={() => q.refetch()} isLoading={q.isFetching}>Refresh</Button>
            <Button variant="secondary" leftIcon={<Printer className="size-4" />} onClick={() => window.print()}>Print</Button>
          </>
        }
      />
      {q.isLoading && <Spinner />}
      <ErrorBanner message={q.error ? errorMessage(q.error) : null} />
      {d && (
        <>
          <div className={`mb-6 flex items-start gap-3 rounded-lg border p-4 ${d.locked ? 'border-success/30 bg-success-light' : 'border-warning/30 bg-warning-light'}`}>
            {d.locked ? <Lock className="mt-0.5 size-5 text-success" /> : <LockOpen className="mt-0.5 size-5 text-warning" />}
            <div className="text-sm">
              <div className="font-semibold">{d.locked ? `Locked for ${prettyDate(d.date)}` : `Open — locks at ${d.cutoffLabel} IST on ${dateTime(d.cutoffAt)}`}</div>
              <div className="text-ink-secondary">
                {d.locked
                  ? `Frozen ${d.lockedAt ? dateTime(d.lockedAt) : 'at cutoff'}. Customer changes now apply from the following day.`
                  : 'Customer skips, pauses, quantity changes and add-ons placed before cutoff update this sheet immediately.'}
              </div>
            </div>
          </div>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Total units" value={d.totalUnits} tone="brand" />
            <StatCard label="Stops" value={d.stops} />
            <StatCard label="Skipped households" value={d.skippedStops} />
            <StatCard label="Products" value={d.products.length} />
          </div>
          <Card>
            <CardHeader title={`Products for ${prettyDate(d.date)}`} actions={<Badge tone={d.locked ? 'success' : 'warning'}>{d.locked ? 'Locked' : 'Live'}</Badge>} />
            <Table
              rows={d.products}
              rowKey={(r) => r.productId}
              emptyTitle="No demand for this date"
              columns={[
                { key: 'name', header: 'Product', render: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-muted">{r.unitLabel}</div></div> },
                { key: 'sub', header: 'Subscriptions', align: 'right', render: (r) => <span className="tabular-nums">{r.subscriptionQuantity}</span> },
                { key: 'add', header: 'Add-ons', align: 'right', render: (r) => <span className="tabular-nums">{r.addonQuantity}</span> },
                ...d.routes.map((code) => ({ key: code, header: code, align: 'right' as const, render: (r: Demand['products'][number]) => <span className="tabular-nums text-ink-secondary">{r.byRoute[code] ?? 0}</span> })),
                { key: 'total', header: 'Total', align: 'right', render: (r) => <span className="text-base font-semibold tabular-nums">{r.totalQuantity}</span> },
              ]}
            />
          </Card>
        </>
      )}
    </>
  );
}
