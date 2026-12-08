import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, CardHeader, ErrorBanner, Input, Modal, PageHeader, Select, Table } from '../components/ui';
import { del, errorMessage, get, patch, post } from '../services/api';
import type { CustomerRow, Rider, RouteInfo } from '../types/api';
import { addDays, istToday, prettyDate } from '../utils/format';

export function RidersPage() {
  const qc = useQueryClient();
  const riders = useQuery({ queryKey: ['riders'], queryFn: () => get<Rider[]>('/admin/riders') });
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => get<RouteInfo[]>('/admin/routes') });
  const customers = useQuery({ queryKey: ['customers', ''], queryFn: () => get<CustomerRow[]>('/admin/customers') });
  const [newRider, setNewRider] = useState<{ fullName: string; phone: string; vehicleNumber: string } | null>(null);
  const [newRoute, setNewRoute] = useState<{ code: string; name: string } | null>(null);
  const [assign, setAssign] = useState<{ routeId: string; addressId: string; sequence: string } | null>(null);
  const [dated, setDated] = useState<{ routeId: string; date: string; riderId: string } | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['riders'] }); void qc.invalidateQueries({ queryKey: ['routes'] }); void qc.invalidateQueries({ queryKey: ['customers'] }); };

  const createRider = useMutation({ mutationFn: () => post('/admin/riders', newRider), onSuccess: () => { setNewRider(null); refresh(); } });
  const createRoute = useMutation({ mutationFn: () => post('/admin/routes', newRoute), onSuccess: () => { setNewRoute(null); refresh(); } });
  const setDefault = useMutation({ mutationFn: (v: { id: string; riderId: string | null }) => patch(`/admin/routes/${v.id}`, { defaultRiderId: v.riderId }), onSuccess: refresh });
  const addStop = useMutation({
    mutationFn: () => post(`/admin/routes/${assign!.routeId}/stops`, { addressId: assign!.addressId, sequence: assign!.sequence ? Number(assign!.sequence) : undefined }),
    onSuccess: () => { setAssign(null); refresh(); },
  });
  const removeStop = useMutation({ mutationFn: (v: { routeId: string; stopId: string }) => del(`/admin/routes/${v.routeId}/stops/${v.stopId}`), onSuccess: refresh });
  const assignDate = useMutation({ mutationFn: () => post(`/admin/routes/${dated!.routeId}/assignments`, { date: dated!.date, riderId: dated!.riderId }), onSuccess: () => { setDated(null); refresh(); } });

  const unassigned = (customers.data ?? []).filter((c) => c.addressId && !c.route);
  const anyError = [setDefault, removeStop].find((m) => m.error)?.error;

  return (
    <>
      <PageHeader
        title="Riders & routes"
        description="Assign customers to ordered routes and riders to routes. Changes update today's open stops and tomorrow's route immediately."
        actions={<><Button variant="secondary" leftIcon={<Plus className="size-4" />} onClick={() => setNewRoute({ code: '', name: '' })}>New route</Button><Button leftIcon={<Plus className="size-4" />} onClick={() => setNewRider({ fullName: '', phone: '', vehicleNumber: '' })}>Add rider</Button></>}
      />
      <ErrorBanner message={anyError ? errorMessage(anyError) : null} />
      <Card className="mb-6">
        <CardHeader title="Riders" />
        <Table isLoading={riders.isLoading} rows={riders.data ?? []} rowKey={(r) => r.id} columns={[
          { key: 'n', header: 'Rider', render: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-muted">{r.phone}</div></div> },
          { key: 'v', header: 'Vehicle', render: (r) => r.vehicleNumber ?? '—' },
          { key: 'r', header: 'Default routes', render: (r) => r.routes.join(', ') || '—' },
          { key: 't', header: "Today's stops", align: 'right', render: (r) => r.todayStops },
          { key: 's', header: 'Status', render: (r) => <Badge tone={r.status === 'ACTIVE' ? 'success' : 'neutral'}>{r.status}</Badge> },
        ]} />
      </Card>

      {unassigned.length > 0 && (
        <div className="mb-6 rounded-lg border border-warning/30 bg-warning-light p-4 text-sm">
          <strong>{unassigned.length} customer(s) not on any route:</strong> {unassigned.map((c) => c.name ?? c.phone).join(', ')}. Their deliveries will not appear on a rider's list.
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        {(routes.data ?? []).map((route) => (
          <Card key={route.id}>
            <CardHeader
              title={`${route.code} · ${route.name}`}
              description={`${route.stops.length} stops`}
              actions={<Button size="sm" leftIcon={<Plus className="size-3" />} onClick={() => setAssign({ routeId: route.id, addressId: '', sequence: '' })}>Add customer</Button>}
            />
            <div className="grid gap-3 border-b border-line-soft p-4 sm:grid-cols-2">
              <Select label="Default rider" value={route.defaultRiderId ?? ''} onChange={(e) => setDefault.mutate({ id: route.id, riderId: e.target.value || null })}>
                <option value="">— none —</option>
                {(riders.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
              <div className="flex flex-col gap-1.5 text-xs text-ink-secondary">
                <span className="font-medium">Dated assignments</span>
                {route.assignments.length ? route.assignments.map((a) => <span key={a.id}>{prettyDate(a.date)} → {a.riderName}</span>) : <span>Uses default rider</span>}
                <button className="self-start text-primary hover:underline" onClick={() => setDated({ routeId: route.id, date: istToday(), riderId: route.defaultRiderId ?? '' })}>Assign rider for a date</button>
              </div>
            </div>
            <Table rows={route.stops} rowKey={(s) => s.id} emptyTitle="No customers on this route" columns={[
              { key: 'seq', header: '#', render: (s) => s.sequence },
              { key: 'c', header: 'Customer', render: (s) => <div><div className="font-medium">{s.customerName ?? s.phone}</div><div className="text-xs text-ink-muted">{s.address}</div></div> },
              { key: 'x', header: '', align: 'right', render: (s) => <Button size="sm" variant="ghost" aria-label="Remove from route" onClick={() => removeStop.mutate({ routeId: route.id, stopId: s.id })}><Trash2 className="size-3.5" /></Button> },
            ]} />
          </Card>
        ))}
      </div>

      <Modal open={!!newRider} title="Add rider" onClose={() => setNewRider(null)} footer={<Button isLoading={createRider.isPending} onClick={() => createRider.mutate()}>Create rider</Button>}>
        {newRider && (
          <div className="flex flex-col gap-3">
            <Input label="Full name" value={newRider.fullName} onChange={(e) => setNewRider({ ...newRider, fullName: e.target.value })} />
            <Input label="Phone" inputMode="tel" value={newRider.phone} onChange={(e) => setNewRider({ ...newRider, phone: e.target.value })} hint="The rider signs in to the Subah app with this number" />
            <Input label="Vehicle number" value={newRider.vehicleNumber} onChange={(e) => setNewRider({ ...newRider, vehicleNumber: e.target.value })} />
            <ErrorBanner message={createRider.error ? errorMessage(createRider.error) : null} />
          </div>
        )}
      </Modal>
      <Modal open={!!newRoute} title="New route" onClose={() => setNewRoute(null)} footer={<Button isLoading={createRoute.isPending} onClick={() => createRoute.mutate()}>Create route</Button>}>
        {newRoute && (
          <div className="flex flex-col gap-3">
            <Input label="Code" value={newRoute.code} onChange={(e) => setNewRoute({ ...newRoute, code: e.target.value })} placeholder="R3" />
            <Input label="Name" value={newRoute.name} onChange={(e) => setNewRoute({ ...newRoute, name: e.target.value })} />
            <ErrorBanner message={createRoute.error ? errorMessage(createRoute.error) : null} />
          </div>
        )}
      </Modal>
      <Modal open={!!assign} title="Assign customer to route" onClose={() => setAssign(null)} footer={<Button disabled={!assign?.addressId} isLoading={addStop.isPending} onClick={() => addStop.mutate()}>Assign</Button>}>
        {assign && (
          <div className="flex flex-col gap-3">
            <Select label="Customer" value={assign.addressId} onChange={(e) => setAssign({ ...assign, addressId: e.target.value })}>
              <option value="">Select…</option>
              {(customers.data ?? []).filter((c) => c.addressId).map((c) => <option key={c.id} value={c.addressId!}>{c.name ?? c.phone} {c.route ? `(currently ${c.route})` : '(unassigned)'}</option>)}
            </Select>
            <Input label="Stop position (optional)" type="number" min={1} value={assign.sequence} onChange={(e) => setAssign({ ...assign, sequence: e.target.value })} hint="Leave empty to add at the end" />
            <ErrorBanner message={addStop.error ? errorMessage(addStop.error) : null} />
          </div>
        )}
      </Modal>
      <Modal open={!!dated} title="Assign rider for a date" onClose={() => setDated(null)} footer={<Button disabled={!dated?.riderId} isLoading={assignDate.isPending} onClick={() => assignDate.mutate()}>Assign</Button>}>
        {dated && (
          <div className="flex flex-col gap-3">
            <Input label="Date" type="date" min={istToday()} max={addDays(istToday(), 30)} value={dated.date} onChange={(e) => setDated({ ...dated, date: e.target.value })} />
            <Select label="Rider" value={dated.riderId} onChange={(e) => setDated({ ...dated, riderId: e.target.value })}>
              <option value="">Select…</option>
              {(riders.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
            <ErrorBanner message={assignDate.error ? errorMessage(assignDate.error) : null} />
          </div>
        )}
      </Modal>
    </>
  );
}
