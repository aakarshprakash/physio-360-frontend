import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SmtpForm } from '../index';

const saved = { host: 'smtp.example.com', port: 587, username: 'clinic', from_address: 'hello@example.com', from_name: 'Clinic' };
const labels = {
  host: 'Host', port: 'Port', username: 'Username', password: 'Password', passwordKeep: 'Keep', fromAddress: 'From address', fromName: 'From name',
  save: 'Save', test: 'Send test email', testHint: 'Hint', remove: 'Remove', removeConfirm: 'Sure?', cancel: 'Cancel',
};
const handlers = () => ({ onSave: vi.fn().mockResolvedValue({}), onTest: vi.fn().mockResolvedValue({ ok: true, message: 'Sent' }), onRemove: vi.fn().mockResolvedValue(undefined) });

describe('SmtpForm', () => {
  it('sends a test email with the saved settings and shows the result', async () => {
    const on = handlers();
    render(<SmtpForm saved={saved} canTest labels={labels} {...on} />);
    await userEvent.click(screen.getByRole('button', { name: 'Send test email' }));
    expect(on.onTest).toHaveBeenCalledOnce();
    expect(await screen.findByText('Sent')).toBeInTheDocument();
  });

  it('does not test settings that are not saved yet', async () => {
    render(<SmtpForm saved={saved} canTest labels={labels} {...handlers()} />);
    await userEvent.type(screen.getByLabelText(/^Host/), '.uk');
    expect(screen.getByRole('button', { name: 'Send test email' })).toBeDisabled();
  });

  it('keeps the saved password when the field is left empty', async () => {
    const on = handlers();
    render(<SmtpForm saved={saved} canTest labels={labels} {...on} />);
    await userEvent.click(screen.getByLabelText(/^Port/));
    await userEvent.click(screen.getByRole('option', { name: /465/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(on.onSave).toHaveBeenCalledWith({ ...saved, port: 465, password: null });
  });

  it('shows server messages and keeps what was typed', async () => {
    const on = { ...handlers(), onSave: vi.fn().mockResolvedValue({ host: 'Not a public server' }) };
    render(<SmtpForm saved={null} canTest={false} labels={labels} {...on} />);
    await userEvent.type(screen.getByLabelText(/^Host/), 'localhost');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Not a public server')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Host/)).toHaveValue('localhost');
  });
});
