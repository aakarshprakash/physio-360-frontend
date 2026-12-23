import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';

const post = vi.hoisted(() => vi.fn());
vi.mock('@physio/api', async (original) => ({ ...(await original<typeof import('@physio/api')>()), api: { POST: post } }));

const reply = (status: number, body: unknown) =>
  Promise.resolve(status < 400 ? { data: body, response: new Response(null, { status }) } : { error: body, response: new Response(null, { status }) });

async function signIn() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><LoginPage /></MemoryRouter>
    </QueryClientProvider>,
  );
  await userEvent.type(screen.getByLabelText(/^Email/), 'ops@sysnac.test');
  await userEvent.type(screen.getByLabelText(/^Password/), 'secret-password');
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('console LoginPage', () => {
  beforeEach(() => post.mockReset());

  it('asks for the authenticator code and never shows an enrollment secret', async () => {
    post.mockReturnValueOnce(reply(200, { data: { two_factor: 'required' } }));
    await signIn();
    expect(await screen.findByLabelText(/6-digit code/)).toBeInTheDocument();
    expect(screen.queryByAltText(/QR code/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('totp-secret')).not.toBeInTheDocument();
  });

  it('shows the server message when the operator has no authenticator set up', async () => {
    const message = 'Two-step sign-in is not set up. Ask an operator to run platform:reset-2fa.';
    post.mockReturnValueOnce(reply(422, { message, errors: { email: [message] } }));
    await signIn();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByLabelText(/6-digit code/)).not.toBeInTheDocument();
  });
});
