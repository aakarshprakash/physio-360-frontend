import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StaffLoginsCard } from './StaffLoginsCard';

const http = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn(), POST: vi.fn() }));
vi.mock('@physio/api', async (original) => ({ ...(await original<typeof import('@physio/api')>()), api: http }));

const reply = (status: number, body: unknown) =>
  Promise.resolve(status < 400 ? { data: body, response: new Response(null, { status }) } : { error: body, response: new Response(null, { status }) });
const anu = { id: 7, name: 'Dr. Anu', email: 'anu@clinic.test', role: 'owner', is_active: true, last_login_at: null };

describe('StaffLoginsCard', () => {
  beforeEach(() => {
    Object.values(http).forEach((m) => m.mockReset());
    http.GET.mockImplementation(() => reply(200, { data: [anu] }));
    render(<QueryClientProvider client={new QueryClient()}><StaffLoginsCard tenantId={3} /></QueryClientProvider>);
  });

  it('resets a password after confirmation and shows the temporary one', async () => {
    http.POST.mockReturnValueOnce(reply(200, { data: anu, meta: { temporary_password: 'Kestrel-4821' } }));
    await userEvent.click(await screen.findByRole('button', { name: 'Reset password for Dr. Anu' }));
    expect(http.POST).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByText('Kestrel-4821')).toBeInTheDocument();
    expect(http.POST).toHaveBeenCalledWith('/platform/tenants/3/users/7/password-reset');
  });

  it('saves a new email without touching the password, and shows a taken address on the field', async () => {
    http.PUT.mockReturnValueOnce(reply(422, { message: 'Invalid', errors: { email: ['The email has already been taken.'] } }));
    await userEvent.click(await screen.findByRole('button', { name: 'Edit login for Dr. Anu' }));
    const email = screen.getByLabelText(/^Login email/);
    await userEvent.clear(email);
    await userEvent.type(email, 'new@clinic.test');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('The email has already been taken.')).toBeInTheDocument();
    expect(http.PUT).toHaveBeenCalledWith('/platform/tenants/3/users/7', { body: { email: 'new@clinic.test', password: null } });
  });
});
