import { api, ApiError, unwrap } from '@physio/api';
import { Alert, Badge, Button, Card, CardContent, CardHeader, ConfirmDialog, Dialog, DialogContent, Field, Input, Skeleton, Table, Td, Th, toast } from '@physio/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Pencil } from 'lucide-react';
import { useState } from 'react';

interface StaffLogin {
  id: number;
  name: string;
  email: string;
  role: string | null;
  is_active: boolean;
  last_login_at: string | null;
}

// Routes newer than the generated API types go through a loose client.
type Loose = (path: string, init?: { body: unknown }) => Promise<never>;
const loose = api as unknown as { GET: Loose; PUT: Loose; POST: Loose };

/** Who can sign in to this clinic, with a way back in for someone who is locked out. */
export function StaffLoginsCard({ tenantId }: { tenantId: number }) {
  const client = useQueryClient();
  const path = `/platform/tenants/${tenantId}/users`;
  const [editing, setEditing] = useState<StaffLogin | null>(null);
  const [issued, setIssued] = useState<{ user: StaffLogin; password: string } | null>(null);

  const { data: users, error } = useQuery({
    queryKey: ['tenant-users', tenantId],
    queryFn: async () => (await unwrap(loose.GET(path)) as unknown as { data: StaffLogin[] }).data,
  });

  const reset = useMutation({
    mutationFn: async (user: StaffLogin) => (await unwrap(loose.POST(`${path}/${user.id}/password-reset`)) as unknown as { data: StaffLogin; meta: { temporary_password: string } }),
    onSuccess: (r) => setIssued({ user: r.data, password: r.meta.temporary_password }),
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  return (
    <Card>
      <CardHeader title="Staff logins" />
      <CardContent>
        {error ? <Alert tone="danger">{error.message}</Alert> : !users ? <Skeleton className="h-32" /> : (
          <Table>
            <thead><tr><Th>Name</Th><Th>Login email</Th><Th>Role</Th><Th>Last sign-in</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <Td className="font-semibold">{u.name} {!u.is_active && <Badge>Inactive</Badge>}</Td>
                  <Td>{u.email}</Td>
                  <Td className="capitalize">{u.role?.replaceAll('_', ' ') ?? '—'}</Td>
                  <Td className="whitespace-nowrap text-fg-muted">{u.last_login_at ? new Date(u.last_login_at).toLocaleString() : 'Never'}</Td>
                  <Td>
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" aria-label={`Edit login for ${u.name}`} onClick={() => setEditing(u)}><Pencil />Edit login</Button>
                      <ConfirmDialog
                        tone="danger"
                        title={`Reset ${u.name}'s password?`}
                        description="Their current password stops working and they are signed out of every device. You get a temporary password to pass on."
                        confirmLabel="Reset password"
                        onConfirm={() => reset.mutateAsync(u)}
                        trigger={<Button size="sm" variant="outline" aria-label={`Reset password for ${u.name}`}><KeyRound />Reset password</Button>}
                      />
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </CardContent>
      {editing && <EditLoginDialog path={`${path}/${editing.id}`} user={editing} onClose={() => setEditing(null)} onSaved={() => {
        void client.invalidateQueries({ queryKey: ['tenant-users', tenantId] });
        void client.invalidateQueries({ queryKey: ['tenant', tenantId] }); // shows the owner's email
      }} />}
      {issued && <IssuedDialog {...issued} onClose={() => setIssued(null)} />}
    </Card>
  );
}

function EditLoginDialog({ path, user, onClose, onSaved }: { path: string; user: StaffLogin; onClose: () => void; onSaved: () => void }) {
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState('');
  const save = useMutation({
    mutationFn: () => unwrap(loose.PUT(path, { body: { email, password: password || null } })),
    onSuccess: () => {
      toast.success('Login updated');
      onSaved();
      onClose();
    },
  });
  const invalid = save.error instanceof ApiError && save.error.isValidation ? save.error.errors : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`Edit login: ${user.name}`}
        description="Saving a change signs them out of every device."
        footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} disabled={!email || (email === user.email && !password)} onClick={() => save.mutate()}>Save</Button></>}
      >
        <div className="space-y-4">
          {save.error && !invalid && <Alert tone="danger">{save.error.message}</Alert>}
          <Field label="Login email" required error={invalid?.email?.[0]}><Input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="New password" hint="Leave blank to keep the current one. They choose their own at next sign-in." error={invalid?.password?.[0]}>
            <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function IssuedDialog({ user, password, onClose }: { user: StaffLogin; password: string; onClose: () => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Email: ${user.email}\nPassword: ${password}`);
      toast.success('Copied');
    } catch {
      toast.error('Could not copy. Select the password and copy it by hand.');
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Temporary password" description={`Shown only once. ${user.name} chooses a new password at next sign-in.`} footer={<><Button variant="outline" onClick={() => void copy()}><Copy />Copy login</Button><Button onClick={onClose}>Done</Button></>}>
        <p className="text-sm text-fg-muted">{user.email}</p>
        <p className="mt-1 select-all font-mono text-xl font-semibold tracking-wide">{password}</p>
      </DialogContent>
    </Dialog>
  );
}
