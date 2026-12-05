import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Plus } from 'lucide-react';
import { apiClient, getApiErrorMessage, getApiFieldErrors } from '../api/client';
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

const passwordRule = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

const createUserFormSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  email: z.string().trim().email('Please enter a valid email address'),
  phone: z.string().trim().max(30).optional().default(''),
  role: z.enum(Object.values(ROLES)),
  password: passwordRule,
  isActive: z.boolean().optional().default(true),
});

const editUserFormSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  phone: z.string().trim().max(30).optional().default(''),
  role: z.enum(Object.values(ROLES)),
  isActive: z.boolean(),
  password: z
    .string()
    .optional()
    .refine(
      (val) => !val || (val.length >= 8 && /[A-Z]/.test(val) && /[0-9]/.test(val)),
      'New password must be at least 8 characters with 1 uppercase letter and 1 number'
    ),
});

export function UsersPage() {
  const { user: currentUser, hasPermission } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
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
          name: payload.name.trim(),
          phone: payload.phone.trim(),
          role: payload.role,
          isActive: payload.isActive,
          ...(payload.password ? { newPassword: payload.password } : {}),
        };
        return apiClient.patch(`/users/${editing._id}`, body);
      }
      return apiClient.post('/users', {
        name: payload.name.trim(),
        email: payload.email.trim(),
        phone: payload.phone.trim(),
        role: payload.role,
        password: payload.password,
        isActive: true,
      });
    },
    onSuccess: () => {
      toast.success(editing ? 'User updated successfully' : 'User created successfully');
      qc.invalidateQueries({ queryKey: ['users-list'] });
      setModalOpen(false);
      setEditing(null);
      setFieldErrors({});
    },
    onError: (err) => {
      const serverFields = getApiFieldErrors(err);
      if (Object.keys(serverFields).length > 0) {
        if (serverFields.newPassword) {
          serverFields.password = serverFields.newPassword;
        }
        setFieldErrors(serverFields);
      }
      toast.error(getApiErrorMessage(err));
    },
  });

  const openCreate = () => {
    setEditing(null);
    setFieldErrors({});
    setForm({ name: '', email: '', phone: '', role: ROLES.PHARMACIST, password: '', isActive: true });
    setModalOpen(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setFieldErrors({});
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

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const schema = editing ? editUserFormSchema : createUserFormSchema;
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      const nextErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      toast.error(parsed.error.issues[0]?.message || 'Please fix the highlighted fields');
      return;
    }
    setFieldErrors({});
    saveMutation.mutate(form);
  };

  const availableRoles = Object.values(ROLES).filter(
    (r) => r !== ROLES.SUPER_ADMIN || currentUser?.role === ROLES.SUPER_ADMIN
  );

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
        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <FormField label="Full Name" required error={fieldErrors.name}>
            <input
              required
              className={inputCls}
              value={form.name}
              onChange={(e) => updateField('name', e.target.value)}
            />
          </FormField>
          {!editing && (
            <FormField label="Email" required error={fieldErrors.email}>
              <input
                type="email"
                required
                className={inputCls}
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
              />
            </FormField>
          )}
          <FormField label="Phone" error={fieldErrors.phone}>
            <input
              className={inputCls}
              value={form.phone}
              onChange={(e) => updateField('phone', e.target.value)}
            />
          </FormField>
          <FormField label="Role" required error={fieldErrors.role}>
            <select
              className={inputCls}
              value={form.role}
              onChange={(e) => updateField('role', e.target.value)}
            >
              {availableRoles.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </FormField>
          <FormField
            label={editing ? 'New Password (leave blank to keep unchanged)' : 'Password'}
            required={!editing}
            error={fieldErrors.password}
          >
            <input
              type="password"
              required={!editing}
              className={inputCls}
              value={form.password}
              onChange={(e) => updateField('password', e.target.value)}
            />
            <p className="text-[11px] text-slate-500 mt-0.5">
              Must be at least 8 characters and include 1 uppercase letter and 1 number.
            </p>
          </FormField>
          {editing && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => updateField('isActive', e.target.checked)}
              />
              Account Active
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saveMutation.isPending} className={btnPrimaryCls}>
              {saveMutation.isPending ? 'Saving...' : 'Save User'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
