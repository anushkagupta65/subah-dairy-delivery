import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BarChart3, Bike, ClipboardList, LayoutDashboard, LogOut, Package, Settings, Tag, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Spinner } from './components/ui';
import { AdminLayout, type NavItem } from './layouts/AdminLayout';
import { CustomersPage } from './pages/CustomersPage';
import { DashboardPage } from './pages/DashboardPage';
import { DeliveriesPage } from './pages/DeliveriesPage';
import { DemandPage } from './pages/DemandPage';
import { LoginPage } from './pages/LoginPage';
import { OffersPage } from './pages/OffersPage';
import { ProductsPage } from './pages/ProductsPage';
import { RidersPage } from './pages/RidersPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuthProvider, useAuth } from './services/auth';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } } });

const navItems: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: <LayoutDashboard /> },
  { to: '/deliveries', label: 'Delivery status', icon: <ClipboardList /> },
  { to: '/demand', label: 'Demand sheet', icon: <BarChart3 /> },
  { to: '/customers', label: 'Customers', icon: <Users /> },
  { to: '/riders', label: 'Riders & routes', icon: <Bike /> },
  { to: '/products', label: 'Products', icon: <Package /> },
  { to: '/offers', label: 'Offers', icon: <Tag /> },
  { to: '/settings', label: 'Settings', icon: <Settings /> },
];

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner label="Checking session…" />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function Shell() {
  const { user, logout } = useAuth();
  return (
    <AdminLayout
      navItems={navItems}
      footer={
        <div className="flex items-center justify-between gap-2 px-2">
          <div className="min-w-0 text-xs">
            <div className="truncate font-medium text-ink">{user?.fullName ?? 'Admin'}</div>
            <div className="truncate text-ink-muted">{user?.phone}</div>
          </div>
          <button type="button" onClick={() => void logout()} className="rounded-md p-2 text-ink-secondary hover:bg-surface-muted" aria-label="Log out" title="Log out">
            <LogOut className="size-4" />
          </button>
        </div>
      }
    />
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<Protected><Shell /></Protected>}>
              <Route index element={<DashboardPage />} />
              <Route path="deliveries" element={<DeliveriesPage />} />
              <Route path="demand" element={<DemandPage />} />
              <Route path="customers" element={<CustomersPage />} />
              <Route path="riders" element={<RidersPage />} />
              <Route path="products" element={<ProductsPage />} />
              <Route path="offers" element={<OffersPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
