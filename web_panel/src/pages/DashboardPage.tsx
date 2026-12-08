import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, Info, Package, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Card, CardBody, CardHeader, ErrorBanner, PageHeader, Spinner, StatCard, Table } from '../components/ui';
import { errorMessage, get } from '../services/api';
import type { Dashboard } from '../types/api';
import { prettyDate } from '../utils/format';

export function DashboardPage() {
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => get<Dashboard>('/admin/dashboard'), refetchInterval: 15_000 });
  if (q.isLoading) return <Spinner />;
  if (q.error || !q.data) return <ErrorBanner message={errorMessage(q.error)} />;
  const d = q.data;
  const c = d.today_counts;
  return (
    <>
      <PageHeader title="Today's operations" description={`${prettyDate(d.today)} · Orders lock ${d.settings.orderCutoff} IST · Rider lockout ${d.settings.riderLockout} IST · auto-refreshes every 15 s`} />

      <div className="mb-6 rounded-lg border border-primary/30 bg-primary-light p-5">
        <div className="text-xs font-semibold tracking-wide text-primary-dark uppercase">Delivered on time today</div>
        <div className="mt-1 flex flex-wrap items-baseline gap-3">
          <span className="text-4xl font-semibold tabular-nums text-primary-dark">{d.onTimeDeliveryRate}%</span>
          <span className="text-sm text-primary-dark/80">{c.delivered} of {c.total} stops · {c.pending} still pending</span>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Delivered" value={c.delivered} tone="success" icon={<CheckCircle2 />} />
        <StatCard label="Pending" value={c.pending} tone="brand" icon={<Clock />} />
        <StatCard label="Not delivered" value={c.notDelivered} tone={c.notDelivered ? 'danger' : 'neutral'} icon={<XCircle />} />
        <StatCard label="Tomorrow's demand" value={`${d.tomorrowDemand.totalUnits} units`} hint={`${d.tomorrowDemand.stops} stops · ${d.tomorrowDemand.locked ? 'locked' : 'still open'}`} icon={<Package />} />
      </div>

      {d.alerts.length > 0 && (
        <Card className="mb-6">
          <CardHeader title="Alerts" />
          <ul className="divide-y divide-line-soft">
            {d.alerts.map((a) => (
              <li key={a.message} className="flex items-start gap-3 px-5 py-3 text-sm">
                {a.level === 'info' ? <Info className="mt-0.5 size-4 text-info" /> : <AlertTriangle className={`mt-0.5 size-4 ${a.level === 'danger' ? 'text-danger' : 'text-warning'}`} />}
                {a.message}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Route-wise performance" description="Today" actions={<Link to="/deliveries" className="text-sm font-medium text-primary hover:underline">Live status →</Link>} />
          <CardBody>
            {d.routes.length ? (
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart data={d.routes.map((r) => ({ name: r.code, Delivered: r.delivered, Pending: r.pending, 'Not delivered': r.notDelivered }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edeae2" />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="Delivered" stackId="a" fill="#2f9e5b" />
                    <Bar dataKey="Pending" stackId="a" fill="#2b6cb0" />
                    <Bar dataKey="Not delivered" stackId="a" fill="#c0392b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-ink-secondary">No deliveries today.</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Tomorrow's demand" description={d.tomorrowDemand.locked ? 'Locked — ready for procurement' : 'Open until cutoff'} actions={<Link to="/demand" className="text-sm font-medium text-primary hover:underline">Demand sheet →</Link>} />
          <Table
            rows={d.tomorrowDemand.products}
            rowKey={(r) => r.productId}
            columns={[
              { key: 'p', header: 'Product', render: (r) => <span className="font-medium">{r.name}</span> },
              { key: 'u', header: 'Unit', render: (r) => <span className="text-ink-secondary">{r.unitLabel}</span> },
              { key: 'q', header: 'Quantity', align: 'right', render: (r) => <span className="font-semibold tabular-nums">{r.totalQuantity}</span> },
            ]}
          />
          <div className="border-t border-line-soft px-5 py-3 text-xs text-ink-muted">
            <Badge tone={d.tomorrowDemand.locked ? 'success' : 'warning'}>{d.tomorrowDemand.locked ? 'Locked' : 'Live'}</Badge>
          </div>
        </Card>
      </div>
    </>
  );
}
