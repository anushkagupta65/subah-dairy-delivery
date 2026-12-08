import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button, Card, CardBody, CardHeader, ErrorBanner, Input, PageHeader, Spinner } from '../components/ui';
import { errorMessage, get, put } from '../services/api';
import type { Settings } from '../types/api';

export function SettingsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['settings'], queryFn: () => get<Settings>('/admin/settings') });
  const [form, setForm] = useState({ orderCutoff: '20:00', riderLockout: '07:00', lowBalanceThreshold: '100' });
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (q.data) setForm({ orderCutoff: q.data.orderCutoff, riderLockout: q.data.riderLockout, lowBalanceThreshold: String(q.data.lowBalanceThreshold) });
  }, [q.data]);
  const save = useMutation({
    mutationFn: () => put<Settings>('/admin/settings', { ...form, lowBalanceThreshold: Number(form.lowBalanceThreshold) }),
    onSuccess: () => { setSaved(true); void qc.invalidateQueries(); },
  });
  if (q.isLoading) return <Spinner />;
  return (
    <>
      <PageHeader title="Settings" description="Operational time rules. All times are Asia/Kolkata and enforced by the server." />
      <Card className="max-w-2xl">
        <CardHeader title="Delivery timing" description="Each change is stored as a new version with an audit log entry." />
        <CardBody className="flex flex-col gap-5">
          <Input label="Order cutoff (evening before delivery)" type="time" value={form.orderCutoff} onChange={(e) => { setSaved(false); setForm({ ...form, orderCutoff: e.target.value }); }}
            hint="At this time tomorrow's orders lock: the demand sheet freezes and customer changes apply from the next eligible day. Allowed 12:00–23:30." />
          <Input label="Rider lockout (delivery morning)" type="time" value={form.riderLockout} onChange={(e) => { setSaved(false); setForm({ ...form, riderLockout: e.target.value }); }}
            hint="From this time riders cannot mark deliveries; open stops become Not Delivered (missed delivery window) and are not charged. Allowed 05:15–23:59." />
          <Input label="Low-balance alert threshold (₹)" type="number" min={0} value={form.lowBalanceThreshold} onChange={(e) => { setSaved(false); setForm({ ...form, lowBalanceThreshold: e.target.value }); }} />
          <ErrorBanner message={save.error ? errorMessage(save.error) : null} />
          {saved && <div className="rounded-md bg-success-light px-3 py-2 text-sm text-success">Saved. The new rules are live.</div>}
          <div><Button isLoading={save.isPending} onClick={() => save.mutate()}>Save settings</Button></div>
        </CardBody>
      </Card>
    </>
  );
}
