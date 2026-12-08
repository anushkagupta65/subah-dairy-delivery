import { useQuery } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { useMemo, useState } from 'react';
import { StatusBadge } from '../components/StatusBadge';
import { Card, CardHeader, ErrorBanner, PageHeader, Select, Spinner, StatCard, Table } from '../components/ui';
import { API_BASE_URL, errorMessage, get, tokenStore } from '../services/api';
import type { DeliveryStatus } from '../types/api';
import { inr, istToday, prettyDate, timeIST, humanize } from '../utils/format';

async function openPhoto(id: string) {
  const r = await fetch(`${API_BASE_URL}/admin/proofs/${id}/photo`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
  if (r.ok) window.open(URL.createObjectURL(await r.blob()), '_blank');
}

export function DeliveriesPage() {
  const [date, setDate] = useState(istToday());
  const [route, setRoute] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const q = useQuery({ queryKey: ['deliveries', date], queryFn: () => get<DeliveryStatus>('/admin/deliveries', { date }), refetchInterval: 10_000 });
  const rows = useMemo(
    () => (q.data?.deliveries ?? []).filter((d) => (route === 'ALL' || d.routeCode === route) && (status === 'ALL' || (status === 'PENDING' ? d.status === 'SCHEDULED' : d.status === status))),
    [q.data, route, status],
  );
  const c = q.data?.counts;
  return (
    <>
      <PageHeader
        title="Delivery status"
        description="Updates live as riders mark stops (refreshes every 10 s)."
        actions={<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 rounded-md border border-line bg-surface px-3 text-sm" aria-label="Date" />}
      />
      {q.isLoading && <Spinner />}
      <ErrorBanner message={q.error ? errorMessage(q.error) : null} />
      {c && q.data && (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Delivered" value={c.delivered} tone="success" />
            <StatCard label="Pending" value={c.pending} tone="brand" />
            <StatCard label="Not delivered" value={c.notDelivered} tone={c.notDelivered ? 'danger' : 'neutral'} />
            <StatCard label="Skipped" value={c.skipped} />
          </div>
          <Card className="mb-6">
            <CardHeader title="By route" description={prettyDate(q.data.date)} />
            <Table
              rows={q.data.routes}
              rowKey={(r) => r.code}
              columns={[
                { key: 'r', header: 'Route', render: (r) => <div><div className="font-medium">{r.code}</div><div className="text-xs text-ink-muted">{r.name}</div></div> },
                { key: 'rider', header: 'Rider', render: (r) => r.riderName ?? <span className="text-danger">Unassigned</span> },
                { key: 't', header: 'Stops', align: 'right', render: (r) => r.total },
                { key: 'd', header: 'Delivered', align: 'right', render: (r) => <span className="text-success">{r.delivered}</span> },
                { key: 'p', header: 'Pending', align: 'right', render: (r) => r.pending },
                { key: 'n', header: 'Not delivered', align: 'right', render: (r) => <span className={r.notDelivered ? 'text-danger' : ''}>{r.notDelivered}</span> },
                { key: 'pct', header: 'Progress', render: (r) => <div className="h-2 w-28 overflow-hidden rounded-full bg-surface-muted"><div className="h-full bg-primary" style={{ width: `${r.total ? ((r.delivered + r.notDelivered) / r.total) * 100 : 0}%` }} /></div> },
              ]}
            />
          </Card>
          <Card>
            <CardHeader
              title="Stops"
              actions={
                <div className="flex gap-2">
                  <Select value={route} onChange={(e) => setRoute(e.target.value)} aria-label="Route">
                    <option value="ALL">All routes</option>
                    {q.data.routes.map((r) => <option key={r.code} value={r.code}>{r.code}</option>)}
                  </Select>
                  <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
                    {['ALL', 'PENDING', 'DELIVERED', 'NOT_DELIVERED', 'SKIPPED'].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
                  </Select>
                </div>
              }
            />
            <Table
              rows={rows}
              rowKey={(r) => r.id}
              columns={[
                { key: 'seq', header: '#', render: (r) => <span className="text-ink-muted">{r.routeCode ?? '—'}·{r.sequence ?? '—'}</span> },
                { key: 'c', header: 'Customer', render: (r) => <div><div className="font-medium">{r.customerName}</div><div className="text-xs text-ink-muted">{r.address}</div></div> },
                { key: 'i', header: 'Items', render: (r) => <span className="text-ink-secondary">{r.items}</span> },
                { key: 'a', header: 'Amount', align: 'right', render: (r) => inr(r.amount) },
                { key: 's', header: 'Status', render: (r) => <StatusBadge status={r.status} reason={r.failureReason} /> },
                { key: 't', header: 'Time', render: (r) => timeIST(r.completedAt) },
                {
                  key: 'p', header: 'Proof', render: (r) =>
                    r.proof ? (
                      r.proof.type === 'PHOTO' ? (
                        <button className="text-primary hover:underline" onClick={() => openPhoto(r.proof!.id)}>Photo</button>
                      ) : (
                        <a className="inline-flex items-center gap-1 text-primary hover:underline" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${r.proof.latitude},${r.proof.longitude}`}><MapPin className="size-3" />GPS</a>
                      )
                    ) : '—',
                },
              ]}
            />
          </Card>
        </>
      )}
    </>
  );
}
