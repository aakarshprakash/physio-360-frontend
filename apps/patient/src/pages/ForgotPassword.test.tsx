import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForgotPassword } from './ForgotPassword';

const post = vi.hoisted(() => vi.fn());
vi.mock('@physio/api', async (original) => ({ ...(await original<typeof import('@physio/api')>()), api: { POST: post } }));

// No i18n instance in unit tests: t() returns the key, which is what we assert on.
const reply = (status: number, body: unknown) =>
  Promise.resolve(status < 400 ? { data: body, response: new Response(null, { status }) } : { error: body, response: new Response(null, { status }) });

async function requestCodeAndFill(onDone = vi.fn()) {
  render(<ForgotPassword clinic="demo" login="+91 98450 00000" onDone={onDone} onBack={vi.fn()} />);
  post.mockReturnValueOnce(reply(202, { message: 'ok' }));
  await userEvent.click(screen.getByRole('button', { name: 'auth.sendCode' }));
  expect(await screen.findByText('auth.codeSent')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText(/auth.code/), '123456');
  await userEvent.type(screen.getByLabelText(/auth.newPassword/), 'NewPassword123');
  await userEvent.type(screen.getByLabelText(/auth.confirm/), 'NewPassword123');
  return onDone;
}

describe('ForgotPassword', () => {
  beforeEach(() => post.mockReset());

  it('sends the code request with the clinic and the phone or email', async () => {
    await requestCodeAndFill();
    expect(post).toHaveBeenCalledWith('/patient/auth/forgot', { body: { clinic: 'demo', login: '+91 98450 00000' } });
  });

  it('says the code is wrong and offers a new one', async () => {
    await requestCodeAndFill();
    post.mockReturnValueOnce(reply(422, { message: 'Invalid', code: 'invalid_code' }));
    await userEvent.click(screen.getByRole('button', { name: 'auth.resetSubmit' }));
    expect(await screen.findByText('auth.codeInvalid')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'auth.resend' })).toBeEnabled();
  });

  it('lets a shared phone number pick the account, then resubmits the same code', async () => {
    const onDone = await requestCodeAndFill();
    post.mockReturnValueOnce(reply(409, { message: 'Choose', code: 'choose_account', accounts: [{ id: 7, first_name: 'Asha' }, { id: 8, first_name: 'Ravi' }] }));
    await userEvent.click(screen.getByRole('button', { name: 'auth.resetSubmit' }));
    post.mockReturnValueOnce(reply(200, { message: 'done' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Ravi' }));
    expect(post).toHaveBeenLastCalledWith('/patient/auth/reset', {
      body: { clinic: 'demo', login: '+91 98450 00000', code: '123456', password: 'NewPassword123', password_confirmation: 'NewPassword123', account_id: 8 },
    });
    expect(onDone).toHaveBeenCalledWith('+91 98450 00000');
  });
});
