import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS, ROLES } from '../constants/permissions';
import { formatDateTime } from '../utils/formatters';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import {
  DataTable,
  LoadingState,
  Modal,
  FormField,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
} from '../components/ui/TableAndModals';

export function UsersPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: ROLES.PHARMACIST,
    password: '',
    isActive: true,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['users-list'],
    queryFn: async () => (await apiClient.get('/users?limit=50')).data.data,
  });

  const saveMutation = useMutation({
    mutationFn: async (payload) => {
      if (editing) {
        const body = {
          name: payload.name,
          phone: payload.phone,
          role: payload.role,
          isActive: payload.isActive,
          ...(payload.password ? { newPassword: payload.password } : {}),
        };
        return apiClient.patch(`/users/${editing._id}`, body);
      }
      return apiClient.post('/users', payload);
    },
    onSuccess: () => {
      toast.success(editing ? 'User updated' : 'User created');
      qc.invalidateQueries({ queryKey: ['users-list'] });
      setModalOpen(false);
      setEditing(null);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', email: '', phone: '', role: ROLES.PHARMACIST, password: '', isActive: true });
    setModalOpen(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setForm({
      name: u.name,
      email: u.email,
      phone: u.phone || '',
      role: u.role,
      password: '',
      isActive: u.isActive,
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="User Management"
        subtitle="Manage pharmacy staff accounts, roles, and activation status"
        actions={
          hasPermission(PERMISSIONS.USER_MANAGE) && (
            <button type="button" onClick={openCreate} className={btnPrimaryCls}>
              <Plus className="h-4 w-4" /> Add User
            </button>
          )
        }
      />

      <Card>
        {isLoading ? (
          <LoadingState />
        ) : (
          <DataTable
            data={data?.items || []}
            columns={[
              { header: 'Name', render: (u) => <span className="font-medium text-slate-900">{u.name}</span> },
              { header: 'Email', render: (u) => u.email },
              { header: 'Role', render: (u) => <StatusBadge status="INFO" label={u.role} /> },
              { header: 'Last Login', render: (u) => formatDateTime(u.lastLoginAt) },
              {
                header: 'Status',
                render: (u) => (
                  <StatusBadge status={u.isActive ? 'ACTIVE' : 'BLOCKED'} label={u.isActive ? 'Active' : 'Inactive'} />
                ),
              },
              {
                header: 'Actions',
                align: 'right',
                render: (u) =>
                  hasPermission(PERMISSIONS.USER_MANAGE) && (
                    <button type="button" onClick={() => openEdit(u)} className="text-xs font-medium text-slate-700 hover:underline">
                      Edit
                    </button>
                  ),
              },
            ]}
          />
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit User' : 'Create User'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate(form);
          }}
          className="space-y-3"
        >
          <FormField label="Full Name" required>
            <input
              required
              className={inputCls}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </FormField>
          {!editing && (
            <FormField label="Email" required>
              <input
                type="email"
                required
                className={inputCls}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </FormField>
          )}
          <FormField label="Phone">
            <input
              className={inputCls}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </FormField>
          <FormField label="Role" required>
            <select
              className={inputCls}
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              {Object.values(ROLES).map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </FormField>
          <FormField label={editing ? 'New Password (leave blank to keep unchanged)' : 'Password'} required={!editing}>
            <input
              type="password"
              required={!editing}
              minLength={8}
              className={inputCls}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </FormField>
          {editing && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              Account Active
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saveMutation.isPending} className={btnPrimaryCls}>Save User</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
