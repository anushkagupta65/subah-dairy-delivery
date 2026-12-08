import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { StatusBadge } from '../components/StatusBadge';
import { Badge, Button, Card, CardHeader, ErrorBanner, Input, Modal, PageHeader, Select, Spinner, Table, TextArea } from '../components/ui';
import { errorMessage, get, patch, post } from '../services/api';
import type { CustomerDetail, CustomerRow } from '../types/api';
import { dateTime, humanize, inr, newKey, prettyDate } from '../utils/format';

export function CustomersPage() {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['customers', search], queryFn: () => get<CustomerRow[]>('/admin/customers', search ? { search } : undefined) });
  return (
    <>
      <PageHeader title="Customers" description={`${q.data?.length ?? '…'} customers`} actions={<div className="w-64"><Input leftIcon={<Search />} placeholder="Search name or phone" value={search} onChange={(e) => setSearch(e.target.value)} /></div>} />
      <Card>
        <Table
          isLoading={q.isLoading}
          rows={q.data ?? []}
          rowKey={(c) => c.id}
          onRowClick={(c) => setSelected(c.id)}
          columns={[
            { key: 'n', header: 'Customer', render: (c) => <div><div className="font-medium">{c.name ?? 'New customer'}</div><div className="text-xs text-ink-muted">{c.phone}</div></div> },
            { key: 's', header: 'Subscriptions', render: (c) => (c.activeSubscriptions ? <span className="text-ink-secondary">{c.subscriptionSummary}</span> : <span className="text-ink-muted">None</span>) },
            { key: 'w', header: 'Wallet', align: 'right', render: (c) => <span className={`tabular-nums font-medium ${c.lowBalance ? 'text-warning' : ''}`}>{inr(c.walletBalance, 2)}{c.lowBalance && <Badge tone="warning" className="ml-2">Low</Badge>}</span> },
            { key: 'r', header: 'Route', render: (c) => (c.route ? `${c.route} · #${c.routeSequence}` : <span className="text-danger">Unassigned</span>) },
            { key: 'st', header: 'Streak', align: 'right', render: (c) => `${c.streak}d` },
            { key: 'status', header: 'Status', render: (c) => <StatusBadge status={c.status} /> },
          ]}
        />
      </Card>
      {selected && <CustomerDrawer id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}

function CustomerDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['customer', id], queryFn: () => get<CustomerDetail>(`/admin/customers/${id}`) });
  const [adj, setAdj] = useState({ type: 'CREDIT', amount: '', reason: '' });
  const [key, setKey] = useState(newKey());
  const adjust = useMutation({
    mutationFn: () => post(`/admin/customers/${id}/wallet-adjustments`, { type: adj.type, amount: Number(adj.amount), reason: adj.reason, idempotencyKey: key }),
    onSuccess: () => {
      setAdj({ type: 'CREDIT', amount: '', reason: '' });
      setKey(newKey());
      void qc.invalidateQueries({ queryKey: ['customer', id] });
      void qc.invalidateQueries({ queryKey: ['customers'] });
    },
  });
  const status = useMutation({
    mutationFn: (s: string) => patch(`/admin/customers/${id}/status`, { status: s }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['customer', id] }); void qc.invalidateQueries({ queryKey: ['customers'] }); },
  });
  const c = q.data;
  return (
    <Modal open wide title={c?.name ?? 'Customer'} onClose={onClose}>
      {!c ? <Spinner /> : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-ink-secondary">{c.phone}{c.email ? ` · ${c.email}` : ''} · streak {c.streak} days</div>
            <div className="flex items-center gap-2">
              <StatusBadge status={c.status} />
              <Button size="sm" variant={c.status === 'ACTIVE' ? 'danger' : 'secondary'} isLoading={status.isPending} onClick={() => status.mutate(c.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')}>
                {c.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
              </Button>
            </div>
          </div>
          {c.addresses.map((a) => (
            <div key={a.id} className="rounded-md bg-surface-muted p-3 text-sm">
              <div>{a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city} {a.pincode}</div>
              <div className="text-xs text-ink-secondary">Instructions: {a.deliveryInstructions ?? '—'} · Route {a.route ?? 'unassigned'}</div>
            </div>
          ))}

          <Card>
            <CardHeader title="Wallet" description={`Balance ${inr(c.walletBalance, 2)}`} />
            <div className="grid gap-3 p-4 sm:grid-cols-[120px_140px_1fr_auto] sm:items-end">
              <Select label="Type" value={adj.type} onChange={(e) => setAdj({ ...adj, type: e.target.value })}>
                <option value="CREDIT">Credit</option>
                <option value="DEBIT">Debit</option>
              </Select>
              <Input label="Amount (₹)" type="number" min={1} value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} />
              <TextArea label="Reason (required, audited)" className="min-h-10" rows={1} value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} />
              <Button isLoading={adjust.isPending} disabled={!adj.amount || adj.reason.trim().length < 5} onClick={() => adjust.mutate()}>Apply</Button>
            </div>
            <div className="px-4 pb-3"><ErrorBanner message={adjust.error ? errorMessage(adjust.error) : null} /></div>
            <Table
              rows={c.transactions}
              rowKey={(t) => t.id}
              emptyTitle="No transactions"
              columns={[
                { key: 'd', header: 'When', render: (t) => <span className="text-xs">{dateTime(t.createdAt)}</span> },
                { key: 'desc', header: 'Description', render: (t) => <div><div>{t.description}</div><div className="text-[11px] text-ink-muted">{humanize(t.category)} · ref {t.reference.slice(0, 24)}</div></div> },
                { key: 'a', header: 'Amount', align: 'right', render: (t) => <span className={`tabular-nums font-medium ${t.type === 'CREDIT' ? 'text-success' : ''}`}>{t.type === 'CREDIT' ? '+' : '−'}{inr(t.amount, 2)}</span> },
                { key: 'b', header: 'Balance', align: 'right', render: (t) => <span className="tabular-nums text-ink-secondary">{inr(t.balanceAfter, 2)}</span> },
              ]}
            />
          </Card>

          {c.adjustments.length > 0 && (
            <Card>
              <CardHeader title="Manual adjustment audit" />
              <Table rows={c.adjustments} rowKey={(a) => a.id} columns={[
                { key: 'd', header: 'When', render: (a) => dateTime(a.createdAt) },
                { key: 't', header: 'Type', render: (a) => humanize(a.type) },
                { key: 'a', header: 'Amount', align: 'right', render: (a) => inr(a.amount, 2) },
                { key: 'r', header: 'Reason', render: (a) => a.reason },
                { key: 'by', header: 'By', render: (a) => a.admin ?? '—' },
              ]} />
            </Card>
          )}

          <Card>
            <CardHeader title="Subscriptions" />
            <Table rows={c.subscriptions} rowKey={(s) => s.id} emptyTitle="No subscriptions" columns={[
              { key: 'p', header: 'Product', render: (s) => `${s.quantity}× ${s.product} (${s.unitLabel})` },
              { key: 'f', header: 'Frequency', render: (s) => `${humanize(s.frequency)}${s.weekdays.length ? `: ${s.weekdays.map((w) => w.slice(0, 3)).join(', ')}` : ''}` },
              { key: 'd', header: 'Dates', render: (s) => `${prettyDate(s.startDate)}${s.endDate ? ` → ${prettyDate(s.endDate)}` : ''}` },
              { key: 'pa', header: 'Pauses', render: (s) => s.pauses.map((p) => `${prettyDate(p.startDate)}–${p.endDate ? prettyDate(p.endDate) : '…'}`).join(', ') || '—' },
              { key: 's', header: 'Status', render: (s) => <StatusBadge status={s.status} /> },
            ]} />
          </Card>

          <Card>
            <CardHeader title="Recent deliveries" />
            <Table rows={c.deliveries} rowKey={(d) => d.id} emptyTitle="No deliveries yet" columns={[
              { key: 'd', header: 'Date', render: (d) => prettyDate(d.date) },
              { key: 'i', header: 'Items', render: (d) => d.items || '—' },
              { key: 'a', header: 'Amount', align: 'right', render: (d) => inr(d.amount) },
              { key: 's', header: 'Status', render: (d) => <StatusBadge status={d.status} reason={d.failureReason} /> },
            ]} />
          </Card>
        </div>
      )}
    </Modal>
  );
}
