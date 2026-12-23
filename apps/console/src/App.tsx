import { api, ApiError, onUnauthorized, unwrap } from '@physio/api';
import { Logo, PageLoader, toast, Toaster } from '@physio/ui';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, IndianRupee, LayoutDashboard, LifeBuoy, LogOut, Mail, ScrollText, Tags } from 'lucide-react';
import { useEffect } from 'react';
import { createBrowserRouter, Navigate, NavLink, Outlet, RouterProvider, useNavigate } from 'react-router';
import { AuditPage } from './pages/AuditPage';
import { DashboardPage } from './pages/DashboardPage';
import { EmailPage } from './pages/EmailPage';
import { LoginPage, type Admin } from './pages/LoginPage';
import { PaymentsPage, useOrders } from './pages/PaymentsPage';
import { PlansPage } from './pages/PlansPage';
import { SupportPage } from './pages/SupportPage';
import { TenantPage } from './pages/TenantPage';
import { TenantsPage } from './pages/TenantsPage';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 } },
});

function useAdmin() {
  return useQuery({
    queryKey: ['admin'],
    queryFn: async () => {
      const { data, response } = await api.GET('/platform/auth/me');
      if (response.status === 401) return null;
      return (data as unknown as { data: Admin }).data;
    },
    retry: false,
  });
}

function Shell() {
  const { data: admin, isLoading } = useAdmin();
  const client = useQueryClient();
  const navigate = useNavigate();

  useEffect(
    () =>
      onUnauthorized(() => {
        // Not clear(): that drops the 'admin' query while its first check is running, and the loader never ends.
        client.setQueryData(['admin'], null);
        client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'admin' });
      }),
    [client],
  );
  const waiting = useOrders('pending', !!admin).data?.meta.pending ?? 0;

  if (isLoading) return <PageLoader />;
  if (!admin) return <Navigate to="/login" replace />;

  const signOut = async () => {
    try {
      await unwrap(api.POST('/platform/auth/logout'));
    } catch (e) {
      // Offline, the server session would live on behind a login screen: say so instead.
      if (!(e instanceof ApiError)) return void toast.error('No connection. You are still signed in.');
    }
    client.clear();
    navigate('/login', { replace: true });
  };

  const link = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive ? 'bg-sidebar-active text-white' : 'text-sidebar-fg hover:bg-sidebar-hover hover:text-white'}`;

  return (
    <div className="min-h-dvh lg:ps-60">
      <aside className="z-30 flex flex-col bg-sidebar lg:fixed lg:inset-y-0 lg:start-0 lg:w-60">
        <div className="flex h-16 items-center justify-between gap-2 px-5">
          <Logo inverted className="h-7" />
          <span className="ms-auto rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/80 lg:ms-0">Console</span>
          {/* Phones have no sidebar footer, so sign-out lives in the top bar there. */}
          <button type="button" aria-label="Sign out" title="Sign out" className="-me-2 grid size-11 cursor-pointer place-items-center rounded-lg text-sidebar-fg hover:bg-sidebar-hover hover:text-white lg:hidden" onClick={signOut}>
            <LogOut className="size-5" />
          </button>
        </div>
        <nav aria-label="Console" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:pt-3">
          <NavLink to="/" end className={link}><LayoutDashboard className="size-[18px]" />Overview</NavLink>
          <NavLink to="/tenants" className={link}><Building2 className="size-[18px]" />Clinics</NavLink>
          <NavLink to="/payments" className={link}>
            <IndianRupee className="size-[18px]" />Payments
            {waiting > 0 && <span className="ms-auto rounded-full bg-warning px-2 text-xs font-bold text-white" aria-label={`${waiting} waiting`}>{waiting}</span>}
          </NavLink>
          <NavLink to="/plans" className={link}><Tags className="size-[18px]" />Plans</NavLink>
          <NavLink to="/support" className={link}><LifeBuoy className="size-[18px]" />Support</NavLink>
          <NavLink to="/email" className={link}><Mail className="size-[18px]" />Email</NavLink>
          <NavLink to="/audit" className={link}><ScrollText className="size-[18px]" />Audit</NavLink>
        </nav>
        <div className="hidden border-t border-white/10 p-4 text-xs text-sidebar-muted lg:block">
          <p className="truncate font-semibold text-white/90">{admin.name}</p>
          <p className="truncate">{admin.email}</p>
          <button type="button" className="mt-3 inline-flex cursor-pointer items-center gap-1.5 text-sidebar-fg hover:text-white" onClick={signOut}>
            <LogOut className="size-3.5" /> Sign out
          </button>
        </div>
      </aside>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
}

const router = createBrowserRouter(
  [
    { path: '/login', element: <LoginPage /> },
    {
      element: <Shell />,
      children: [
        { index: true, element: <DashboardPage /> },
        { path: 'tenants', element: <TenantsPage /> },
        { path: 'tenants/:tenantId', element: <TenantPage /> },
        { path: 'plans', element: <PlansPage /> },
        { path: 'payments', element: <PaymentsPage /> },
        { path: 'audit', element: <AuditPage /> },
        { path: 'support', element: <SupportPage /> },
        { path: 'email', element: <EmailPage /> },
        { path: '*', element: <Navigate to="/" replace /> },
      ],
    },
  ],
  { basename: '/console' },
);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster position="top-center" richColors closeButton />
    </QueryClientProvider>
  );
}
