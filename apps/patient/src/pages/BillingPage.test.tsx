import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { SessionProvider, type PatientSession } from '../lib/session';
import { BillingPage } from './BillingPage';

const get = vi.hoisted(() => vi.fn());
vi.mock('@physio/api', async (original) => ({ ...(await original<typeof import('@physio/api')>()), api: { GET: get, POST: vi.fn() } }));

const session = {
  patient: { id: 1, mrn: 'MRN-1', first_name: 'Asha', full_name: 'Asha K', email: null, phone: null, preferred_language: 'en' },
  clinic: { id: 1, name: 'Demo', slug: 'demo', timezone: 'Asia/Kolkata', country_code: 'IN', currency: { code: 'INR', symbol: '₹', exponent: 2 }, online_payments_enabled: true },
} as unknown as PatientSession;

const invoice = (id: number, number: string, status: string, balance: number) => ({ id, number, status, balance_minor: balance, total_minor: 100000, issue_date: '2026-12-20' });

function show(url: string) {
  get.mockResolvedValue({
    data: { data: [invoice(1, 'INV-1', 'posted', 50000), invoice(2, 'INV-2', 'posted', 50000), invoice(3, 'INV-3', 'credited', 0)] },
    response: new Response(null, { status: 200 }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <SessionProvider session={session}><BillingPage /></SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('BillingPage', () => {
  it('shows the paid invoice as processing on return from the gateway, and only that one', async () => {
    show('/invoices?razorpay_payment_link_status=paid&razorpay_payment_link_reference_id=INV-2-101500');
    expect(await screen.findByText('billing.processing')).toBeInTheDocument();
    expect(screen.getAllByText('billing.due')).toHaveLength(1); // INV-1 is still payable
    expect(screen.getAllByRole('button', { name: /billing.pay/ })).toHaveLength(1);
  });

  it('labels credited invoices as credited, not paid', async () => {
    show('/invoices');
    expect(await screen.findByText('billing.credited')).toBeInTheDocument();
    expect(screen.queryByText('billing.paid')).not.toBeInTheDocument();
  });
});
