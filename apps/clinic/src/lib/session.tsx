import { api, ApiError, onUnauthorized, unwrap, type Branch, type Permission, type StaffUser, type Tenant } from '@physio/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import i18n from 'i18next';
import { isLanguage } from '@physio/core';
import { setPlanManager } from './errors';

export interface Subscription {
  state: 'none' | 'active' | 'expiring' | 'grace' | 'expired';
  is_trial: boolean;
  plan_name: string | null;
  ends_on: string | null;
  read_only_from: string | null;
  days_left: number | null;
  max_branches: number | null;
  max_staff: number | null;
  is_free?: boolean;
  /** Plan features the clinic loses when the current plan or trial ends (feature keys). */
  expiring_features?: string[];
  /** Only from the subscription overview; counting it on every page load would be wasted work. */
  usage?: { branches: number; staff: number; patients?: number; appointments_per_month?: number; storage_bytes?: number };
}

/** What the clinic's plan includes, resolved by the server. The API enforces it; the UI only reflects it. */
export interface Entitlements {
  restricted: boolean;
  plan_name: string | null;
  is_trial: boolean;
  is_free: boolean;
  /** null = unlimited. */
  limits: Record<'staff' | 'branches' | 'patients' | 'appointments_per_month' | 'storage_mb' | 'api_requests_daily', number | null>;
  included: Record<string, number | null>;
  features: Record<string, boolean | string>;
  addons: { code: string; name: string; quantity: number }[];
}

export interface Session {
  subscription: Subscription;
  entitlements?: Entitlements;
  user: StaffUser;
  tenant: Tenant;
  branches: Branch[];
  permissions: string[];
  must_change_password?: boolean;
}

interface SessionContextValue {
  session: Session;
  can: (permission: Permission) => boolean;
  canAny: (...permissions: Permission[]) => boolean;
  /** Whether the plan includes a feature (true when the server sent no entitlements). */
  hasFeature: (feature: string) => boolean;
  /** The plan has less than the 'full' level of a feature (built-in content only, no custom templates or items). */
  isBasic: (feature: string) => boolean;
  branchId: number | null;
  setBranchId: (id: number | null) => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<unknown>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export const sessionQueryKey = ['session'] as const;

export async function fetchSession(): Promise<Session | null> {
  const { data, response } = await api.GET('/auth/me');
  if (response.status === 401) return null;
  if (!response.ok || !data) throw new Error('Failed to load session');
  return data.data as unknown as Session;
}

/** Loads /auth/me once; null means signed out. */
export function useSessionQuery() {
  return useQuery({ queryKey: sessionQueryKey, queryFn: fetchSession, staleTime: 5 * 60_000, retry: false });
}

const BRANCH_KEY = 'physio360.branch';
/** Plan code from the website's pricing page (signup?plan=<code>), offered on the subscription page after setup. */
export const SIGNUP_PLAN_KEY = 'physio360.signupPlan';

export function SessionProvider({ session, children }: { session: Session; children: ReactNode }) {
  const queryClient = useQueryClient();
  const [branchId, setBranchState] = useState<number | null>(() => {
    try {
      const stored = Number(localStorage.getItem(BRANCH_KEY));
      return session.branches.some((b) => b.id === stored) ? stored : null;
    } catch {
      return null;
    }
  });

  // Staff language preference follows their profile on first load.
  useEffect(() => {
    if (session.user.locale && isLanguage(session.user.locale) && session.user.locale !== i18n.language && !localStorage.getItem('physio360.lang')) {
      void i18n.changeLanguage(session.user.locale);
    }
  }, [session.user.locale]);

  // Any 401 (expired / absolute timeout) drops the cached session -> login screen.
  useEffect(
    () =>
      onUnauthorized(() => {
        queryClient.clear(); // the next person to sign in must not see this person's records
        queryClient.setQueryData(sessionQueryKey, null);
      }),
    [queryClient],
  );

  const setBranchId = useCallback((id: number | null) => {
    setBranchState(id);
    try {
      if (id === null) localStorage.removeItem(BRANCH_KEY);
      else localStorage.setItem(BRANCH_KEY, String(id));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => setPlanManager(session.permissions.includes('settings.manage')), [session.permissions]);

  const value = useMemo<SessionContextValue>(() => {
    const perms = new Set(session.permissions);
    return {
      session,
      can: (p) => perms.has(p),
      canAny: (...ps) => ps.some((p) => perms.has(p)),
      hasFeature: (feature) => {
        const value = session.entitlements?.features[feature];
        return session.entitlements === undefined || (value !== undefined && value !== false && value !== 'none');
      },
      // Below "full" ("basic", or "none"/false on a plan without it): the API refuses custom content (feature:x,full).
      isBasic: (feature) => {
        const value = session.entitlements?.features[feature];
        return value !== undefined && value !== 'full';
      },
      branchId,
      setBranchId,
      refresh: () => queryClient.invalidateQueries({ queryKey: sessionQueryKey }),
      signOut: async () => {
        // Offline, the server session would live on behind a login screen: let the caller say sign-out failed.
        await unwrap(api.POST('/auth/logout')).catch((e) => {
          if (!(e instanceof ApiError)) throw e;
        });
        queryClient.clear();
        queryClient.setQueryData(sessionQueryKey, null);
      },
    };
  }, [session, branchId, setBranchId, queryClient]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}

/** The branch to default new records to: the selected one, else the first accessible. */
export function useDefaultBranchId(): number {
  const { branchId, session } = useSession();
  return branchId ?? session.branches[0]?.id ?? 0;
}
