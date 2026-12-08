import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, ErrorBanner, Input, Modal, PageHeader, Select, StatCard, Table, TextArea, Toggle } from '../components/ui';
import { errorMessage, get, patch, post } from '../services/api';
import type { Offer } from '../types/api';
import { dateTime, humanize, inr } from '../utils/format';

const TYPE_HELP: Record<string, string> = {
  RECHARGE_BONUS: 'Flat ₹ bonus credited when a recharge meets the minimum amount.',
  WALLET_CASHBACK: 'Percent of the recharge credited back (cap with "max benefit").',
  INTRO_PRICE: 'Matching products charged at the value (₹ per unit) for the first N delivered days. N = per-customer limit.',
};
type Draft = { id?: string; code: string; title: string; description: string; type: string; value: string; maxDiscountAmount: string; minTransactionAmount: string; validFrom: string; validUntil: string; perCustomerLimit: string; totalRedemptionLimit: string; eligibility: string; productCategory: string; isActive: boolean };
const toLocal = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 16);
const fromLocal = (v: string) => new Date(`${v}:00+05:30`).toISOString();
const blank = (): Draft => ({ code: '', title: '', description: '', type: 'RECHARGE_BONUS', value: '', maxDiscountAmount: '', minTransactionAmount: '', validFrom: toLocal(new Date().toISOString()), validUntil: toLocal(new Date(Date.now() + 30 * 86_400_000).toISOString()), perCustomerLimit: '1', totalRedemptionLimit: '', eligibility: 'ALL_CUSTOMERS', productCategory: '', isActive: true });

function status(o: Offer) {
  const now = Date.now();
  if (!o.isActive) return <Badge>Off</Badge>;
  if (new Date(o.validFrom).getTime() > now) return <Badge tone="info">Scheduled</Badge>;
  if (new Date(o.validUntil).getTime() <= now) return <Badge>Expired</Badge>;
  return <Badge tone="success">Live</Badge>;
}

export function OffersPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['offers'], queryFn: () => get<Offer[]>('/admin/offers') });
  const [draft, setDraft] = useState<Draft | null>(null);
  const num = (v: string) => (v === '' ? null : Number(v));
  const save = useMutation({
    mutationFn: (d: Draft) => {
      const body = {
        code: d.code, title: d.title, description: d.description || null, type: d.type, value: Number(d.value),
        maxDiscountAmount: num(d.maxDiscountAmount), minTransactionAmount: num(d.minTransactionAmount),
        validFrom: fromLocal(d.validFrom), validUntil: fromLocal(d.validUntil), perCustomerLimit: Number(d.perCustomerLimit),
        totalRedemptionLimit: num(d.totalRedemptionLimit), eligibility: d.eligibility, productCategory: d.productCategory || null, isActive: d.isActive,
      };
      return d.id ? patch(`/admin/offers/${d.id}`, body) : post('/admin/offers', body);
    },
    onSuccess: () => { setDraft(null); void qc.invalidateQueries({ queryKey: ['offers'] }); },
  });
  const toggle = useMutation({ mutationFn: (o: Offer) => patch(`/admin/offers/${o.id}`, { isActive: !o.isActive }), onSuccess: () => qc.invalidateQueries({ queryKey: ['offers'] }) });
  const rows = q.data ?? [];
  const set = (k: keyof Draft, v: string | boolean) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  return (
    <>
      <PageHeader title="Offers" description="All eligibility and benefit calculations happen on the server." actions={<Button leftIcon={<Plus className="size-4" />} onClick={() => { save.reset(); setDraft(blank()); }}>Create offer</Button>} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard label="Live offers" value={rows.filter((o) => o.isActive && new Date(o.validUntil) > new Date() && new Date(o.validFrom) <= new Date()).length} tone="brand" />
        <StatCard label="Customers who used offers" value={rows.reduce((s, o) => s + o.customersUsed, 0)} />
        <StatCard label="Total benefit given" value={inr(rows.reduce((s, o) => s + o.totalBenefit, 0), 2)} />
      </div>
      <ErrorBanner message={toggle.error ? errorMessage(toggle.error) : null} />
      <Card>
        <Table isLoading={q.isLoading} rows={rows} rowKey={(o) => o.id} columns={[
          { key: 't', header: 'Offer', render: (o) => <div><div className="font-medium">{o.title}</div><div className="text-xs text-ink-muted">{o.code} · {humanize(o.type)} · {humanize(o.eligibility)}</div></div> },
          { key: 'v', header: 'Value', render: (o) => (o.type === 'WALLET_CASHBACK' ? `${o.value}%${o.maxDiscountAmount ? ` (max ${inr(o.maxDiscountAmount)})` : ''}` : o.type === 'INTRO_PRICE' ? `${inr(o.value)}/unit ${o.productCategory ?? ''}` : inr(o.value)) + (o.minTransactionAmount ? ` on ≥ ${inr(o.minTransactionAmount)}` : '') },
          { key: 'w', header: 'Window (IST)', render: (o) => <span className="text-xs">{dateTime(o.validFrom)} → {dateTime(o.validUntil)}</span> },
          { key: 'l', header: 'Limit', align: 'right', render: (o) => `${o.perCustomerLimit}/customer` },
          { key: 'u', header: 'Customers used', align: 'right', render: (o) => o.customersUsed },
          { key: 'b', header: 'Total benefit', align: 'right', render: (o) => <span className="font-medium tabular-nums">{inr(o.totalBenefit, 2)}</span> },
          { key: 's', header: 'Status', render: status },
          { key: 'a', header: '', align: 'right', render: (o) => (
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => toggle.mutate(o)}>{o.isActive ? 'Switch off' : 'Switch on'}</Button>
              <Button size="sm" variant="secondary" leftIcon={<Pencil className="size-3" />} onClick={() => { save.reset(); setDraft({ id: o.id, code: o.code, title: o.title, description: o.description ?? '', type: o.type, value: String(o.value), maxDiscountAmount: o.maxDiscountAmount?.toString() ?? '', minTransactionAmount: o.minTransactionAmount?.toString() ?? '', validFrom: toLocal(o.validFrom), validUntil: toLocal(o.validUntil), perCustomerLimit: String(o.perCustomerLimit), totalRedemptionLimit: o.totalRedemptionLimit?.toString() ?? '', eligibility: o.eligibility, productCategory: o.productCategory ?? '', isActive: o.isActive }); }}>Edit</Button>
            </div>
          ) },
        ]} />
      </Card>
      <Modal open={!!draft} wide title={draft?.id ? 'Edit offer' : 'Create offer'} onClose={() => setDraft(null)} footer={<><Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button><Button isLoading={save.isPending} onClick={() => draft && save.mutate(draft)}>Save</Button></>}>
        {draft && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Code" value={draft.code} onChange={(e) => set('code', e.target.value.toUpperCase())} />
            <Input label="Title" value={draft.title} onChange={(e) => set('title', e.target.value)} />
            <div className="sm:col-span-2"><TextArea label="Description" value={draft.description} onChange={(e) => set('description', e.target.value)} /></div>
            <Select label="Type" value={draft.type} onChange={(e) => set('type', e.target.value)}>
              <option value="RECHARGE_BONUS">Recharge bonus (flat ₹)</option>
              <option value="WALLET_CASHBACK">Recharge cashback (%)</option>
              <option value="INTRO_PRICE">Intro price per unit (first N days)</option>
            </Select>
            <Input label={draft.type === 'WALLET_CASHBACK' ? 'Value (%)' : 'Value (₹)'} type="number" min={0} value={draft.value} onChange={(e) => set('value', e.target.value)} hint={TYPE_HELP[draft.type]} />
            <Input label="Minimum recharge (₹)" type="number" value={draft.minTransactionAmount} onChange={(e) => set('minTransactionAmount', e.target.value)} disabled={draft.type === 'INTRO_PRICE'} />
            <Input label="Max benefit (₹)" type="number" value={draft.maxDiscountAmount} onChange={(e) => set('maxDiscountAmount', e.target.value)} />
            <Input label="Starts (IST)" type="datetime-local" value={draft.validFrom} onChange={(e) => set('validFrom', e.target.value)} />
            <Input label="Ends (IST)" type="datetime-local" value={draft.validUntil} onChange={(e) => set('validUntil', e.target.value)} />
            <Input label={draft.type === 'INTRO_PRICE' ? 'Days per customer' : 'Uses per customer'} type="number" min={1} value={draft.perCustomerLimit} onChange={(e) => set('perCustomerLimit', e.target.value)} />
            <Input label="Total redemption cap (optional)" type="number" value={draft.totalRedemptionLimit} onChange={(e) => set('totalRedemptionLimit', e.target.value)} />
            <Select label="Eligibility" value={draft.eligibility} onChange={(e) => set('eligibility', e.target.value)}>
              <option value="ALL_CUSTOMERS">All customers</option>
              <option value="NEW_CUSTOMERS">New customers (no prior delivery)</option>
            </Select>
            <Input label="Product category (intro price)" value={draft.productCategory} onChange={(e) => set('productCategory', e.target.value)} disabled={draft.type !== 'INTRO_PRICE'} placeholder="Milk" />
            <Toggle checked={draft.isActive} onChange={(v) => set('isActive', v)} label="Switched on" />
            <div className="sm:col-span-2"><ErrorBanner message={save.error ? errorMessage(save.error) : null} /></div>
          </div>
        )}
      </Modal>
    </>
  );
}
