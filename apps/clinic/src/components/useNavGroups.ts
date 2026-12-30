import type { Permission } from '@physio/api';
import {
  BarChart3,
  BellRing,
  Building2,
  CalendarCheck2,
  CalendarDays,
  CalendarOff,
  ClipboardList,
  Dumbbell,
  FileText,
  Globe,
  Inbox,
  LayoutDashboard,
  MessageSquareText,
  Package,
  ReceiptText,
  ScrollText,
  Settings,
  Stethoscope,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../lib/session';
import { useOnlineBookingCount } from '../routes/online-bookings/useOnlineBookingCount';

export interface NavItem {
  /** Path, optionally with a query string (e.g. a settings section). */
  to: string;
  /** Names the item's guide in `help.guides`. */
  key: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  permissions?: Permission[];
  /** Plan feature the page needs; without it the item is hidden, or shown locked to plan managers. */
  feature?: string;
  /** Still listed without the feature: the page opens read-only (e.g. after a downgrade). */
  readOnlyWithoutFeature?: boolean;
  end?: boolean;
  /** Small count pill (e.g. requests waiting). */
  badge?: number;
}

interface NavGroup {
  key: string;
  label: string;
  items: NavItem[];
}

/** The pages this user can reach, by role and plan. Shared by the sidebar and the help guide. */
export function useNavGroups() {
  const { t } = useTranslation();
  const { can, canAny, hasFeature } = useSession();
  const { data: pendingBookings } = useOnlineBookingCount(canAny('appointments.manage'));

  const groups: NavGroup[] = [
    {
      key: 'overview',
      label: t('nav.groups.overview'),
      items: [{ to: '/', key: 'dashboard', label: t('nav.dashboard'), icon: LayoutDashboard, end: true }],
    },
    {
      key: 'practice',
      label: t('nav.groups.practice'),
      items: [
        { to: '/appointments', key: 'appointments', label: t('nav.appointments'), icon: CalendarDays, permissions: ['appointments.view'] },
        { to: '/patients', key: 'patients', label: t('nav.patients'), icon: Users, permissions: ['patients.view'] },
        { to: '/online-bookings', key: 'onlineBookings', label: t('nav.onlineBookings'), icon: Globe, permissions: ['appointments.manage'], badge: pendingBookings },
        { to: '/enquiries', key: 'enquiries', label: t('nav.enquiries'), icon: Inbox, permissions: ['enquiries.manage'] },
        { to: '/consultations', key: 'consultations', label: t('nav.consultations'), icon: Stethoscope, permissions: ['clinical.view'] },
      ],
    },
    {
      key: 'clinical',
      label: t('nav.groups.clinical'),
      items: [
        { to: '/treatment-plans', key: 'treatmentPlans', label: t('nav.treatmentPlans'), icon: ClipboardList, permissions: ['clinical.view'] },
        { to: '/prescriptions', key: 'prescriptions', label: t('nav.prescriptions'), icon: FileText, permissions: ['clinical.view'] },
        { to: '/exercises', key: 'exercises', label: t('nav.exercises'), icon: Dumbbell, permissions: ['clinical.view', 'exercises.manage'] },
      ],
    },
    {
      key: 'finance',
      label: t('nav.groups.finance'),
      items: [
        { to: '/billing', key: 'billing', label: t('nav.billing'), icon: ReceiptText, permissions: ['billing.view'] },
        { to: '/packages', key: 'packages', label: t('nav.packages'), icon: Package, permissions: ['billing.view'], feature: 'packages', readOnlyWithoutFeature: true },
        { to: '/payment-reminders', key: 'paymentReminders', label: t('nav.paymentReminders'), icon: BellRing, permissions: ['messages.send'], feature: 'messaging' },
        { to: '/reports', key: 'reports', label: t('nav.reports'), icon: BarChart3, permissions: ['reports.view'] },
      ],
    },
    {
      key: 'communication',
      label: t('nav.groups.communication'),
      items: [{ to: '/messages', key: 'messages', label: t('nav.messages'), icon: MessageSquareText, permissions: ['messages.send'], feature: 'messaging', readOnlyWithoutFeature: true }],
    },
    {
      key: 'team',
      label: t('nav.groups.team'),
      items: [
        { to: '/staff', key: 'staff', label: t('nav.staff'), icon: UserCog, permissions: ['staff.manage'] },
        { to: '/attendance', key: 'attendance', label: t('nav.attendance'), icon: CalendarCheck2, feature: 'hr_payroll' },
        { to: '/leave', key: 'leave', label: t('nav.leave'), icon: CalendarOff, feature: 'hr_payroll' },
        { to: '/payroll', key: 'payroll', label: t('nav.payroll'), icon: Wallet, feature: 'hr_payroll' },
      ],
    },
    {
      key: 'admin',
      label: t('nav.groups.admin'),
      items: [
        { to: '/settings?section=branches', key: 'branches', label: t('nav.branches'), icon: Building2, permissions: ['settings.manage'] },
        { to: '/settings', key: 'settings', label: t('nav.settings'), icon: Settings, permissions: ['settings.manage'] },
        { to: '/audit', key: 'audit', label: t('nav.audit'), icon: ScrollText, permissions: ['audit.view'], feature: 'audit_logs', readOnlyWithoutFeature: true },
      ],
    },
  ];

  const planManager = can('settings.manage');
  const isLocked = (i: NavItem) => !!i.feature && !hasFeature(i.feature) && !i.readOnlyWithoutFeature;
  const visibleGroups = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => (!i.permissions || canAny(...i.permissions)) && (!isLocked(i) || planManager)) }))
    .filter((g) => g.items.length > 0);

  return { visibleGroups, isLocked };
}
