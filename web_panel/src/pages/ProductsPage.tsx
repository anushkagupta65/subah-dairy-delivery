import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, ErrorBanner, Input, Modal, PageHeader, Table, TextArea, Toggle } from '../components/ui';
import { errorMessage, get, patch, post } from '../services/api';
import type { Product } from '../types/api';
import { inr } from '../utils/format';

type Draft = Omit<Product, 'id'> & { id?: string };
const empty: Draft = { sku: '', name: '', description: '', category: 'Milk', unitLabel: '', unitPrice: 0, imageUrl: null, isActive: true, isSubscribable: true, isAddonAvailable: true, sortOrder: 0 };

export function ProductsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['products'], queryFn: () => get<Product[]>('/admin/products') });
  const [draft, setDraft] = useState<Draft | null>(null);
  const save = useMutation({
    mutationFn: (d: Draft) => {
      const { id, ...body } = d;
      const payload = { ...body, unitPrice: Number(body.unitPrice), sortOrder: Number(body.sortOrder), description: body.description || null, imageUrl: body.imageUrl || null };
      return id ? patch(`/admin/products/${id}`, payload) : post('/admin/products', payload);
    },
    onSuccess: () => {
      setDraft(null);
      void qc.invalidateQueries({ queryKey: ['products'] });
    },
  });
  const toggle = useMutation({
    mutationFn: (p: Product) => patch(`/admin/products/${p.id}`, { isActive: !p.isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['products'] }),
  });
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  return (
    <>
      <PageHeader title="Products" description="Prices are snapshotted on each delivery, so edits never rewrite history." actions={<Button leftIcon={<Plus className="size-4" />} onClick={() => { save.reset(); setDraft({ ...empty }); }}>Add product</Button>} />
      <ErrorBanner message={toggle.error ? errorMessage(toggle.error) : null} />
      <Card>
        <Table
          isLoading={q.isLoading}
          rows={q.data ?? []}
          rowKey={(p) => p.id}
          columns={[
            { key: 'n', header: 'Product', render: (p) => <div><div className="font-medium">{p.name}</div><div className="text-xs text-ink-muted">{p.sku} · {p.category}</div></div> },
            { key: 'u', header: 'Unit', render: (p) => p.unitLabel },
            { key: 'p', header: 'Price', align: 'right', render: (p) => <span className="tabular-nums font-medium">{inr(p.unitPrice, 2)}</span> },
            { key: 'f', header: 'Available for', render: (p) => <span className="text-xs text-ink-secondary">{[p.isSubscribable && 'Subscription', p.isAddonAvailable && 'Add-on'].filter(Boolean).join(', ') || '—'}</span> },
            { key: 's', header: 'Status', render: (p) => <Badge tone={p.isActive ? 'success' : 'neutral'}>{p.isActive ? 'Active' : 'Inactive'}</Badge> },
            {
              key: 'a', header: '', align: 'right', render: (p) => (
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => toggle.mutate(p)}>{p.isActive ? 'Deactivate' : 'Activate'}</Button>
                  <Button size="sm" variant="secondary" leftIcon={<Pencil className="size-3" />} onClick={() => { save.reset(); setDraft({ ...p }); }}>Edit</Button>
                </div>
              ),
            },
          ]}
        />
      </Card>
      <Modal
        open={!!draft}
        title={draft?.id ? 'Edit product' : 'Add product'}
        onClose={() => setDraft(null)}
        footer={<><Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button><Button isLoading={save.isPending} onClick={() => draft && save.mutate(draft)}>Save</Button></>}
      >
        {draft && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} />
            <Input label="SKU" value={draft.sku} onChange={(e) => set('sku', e.target.value)} disabled={!!draft.id} />
            <Input label="Category" value={draft.category} onChange={(e) => set('category', e.target.value)} hint="Milk, Curd, Paneer, Ghee, Butter…" />
            <Input label="Unit" value={draft.unitLabel} onChange={(e) => set('unitLabel', e.target.value)} placeholder="500 ml pouch" />
            <Input label="Price (₹)" type="number" min={0} step="0.5" value={draft.unitPrice} onChange={(e) => set('unitPrice', e.target.value as unknown as number)} />
            <Input label="Sort order" type="number" value={draft.sortOrder} onChange={(e) => set('sortOrder', e.target.value as unknown as number)} />
            <div className="sm:col-span-2"><TextArea label="Description" value={draft.description ?? ''} onChange={(e) => set('description', e.target.value)} /></div>
            <div className="flex flex-wrap gap-4 sm:col-span-2">
              <Toggle checked={draft.isActive} onChange={(v) => set('isActive', v)} label="Active" />
              <Toggle checked={draft.isSubscribable} onChange={(v) => set('isSubscribable', v)} label="Subscribable" />
              <Toggle checked={draft.isAddonAvailable} onChange={(v) => set('isAddonAvailable', v)} label="One-time add-on" />
            </div>
            <div className="sm:col-span-2"><ErrorBanner message={save.error ? errorMessage(save.error) : null} /></div>
          </div>
        )}
      </Modal>
    </>
  );
}
