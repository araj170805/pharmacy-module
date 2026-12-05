import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { ROLES } from '../constants/permissions';
import { Card, PageHeader } from '../components/ui/Common';
import { LoadingState, btnPrimaryCls } from '../components/ui/TableAndModals';

export function RolesPermissionsPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const [selectedRole, setSelectedRole] = useState(ROLES.PHARMACIST);
  const [checkedPerms, setCheckedPerms] = useState([]);

  const { data, isLoading } = useQuery({
    queryKey: ['roles-matrix'],
    queryFn: async () => (await apiClient.get('/users/roles/matrix')).data.data,
  });

  useEffect(() => {
    if (data?.roles) {
      const found = data.roles.find((r) => r.role === selectedRole);
      setCheckedPerms(found?.permissions || []);
    }
  }, [data, selectedRole]);

  const saveMutation = useMutation({
    mutationFn: async () =>
      apiClient.put(`/users/roles/${selectedRole}`, { permissions: checkedPerms }),
    onSuccess: () => {
      toast.success(`Permissions updated for ${selectedRole}`);
      qc.invalidateQueries({ queryKey: ['roles-matrix'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  if (isLoading) return <LoadingState />;

  const roles = data?.roles || [];
  const allPermissions = data?.allPermissions || [];
  const isSuperAdmin = selectedRole === ROLES.SUPER_ADMIN;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roles & Permissions"
        subtitle="Configure clinic-scoped backend RBAC permissions for each pharmacy role"
      />

      <div className="flex flex-wrap gap-2">
        {roles.map((r) => (
          <button
            key={r.role}
            type="button"
            onClick={() => setSelectedRole(r.role)}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
              selectedRole === r.role
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {r.role}
          </button>
        ))}
      </div>

      <Card
        title={`Permissions for ${selectedRole}`}
        subtitle={isSuperAdmin ? 'SUPER_ADMIN always retains full system permissions' : 'Select allowed operations'}
        actions={
          !isSuperAdmin && (
            <button
              type="button"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
              className={btnPrimaryCls}
            >
              {saveMutation.isPending ? 'Saving...' : 'Save Permissions'}
            </button>
          )
        }
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {allPermissions.map((perm) => {
            const checked = checkedPerms.includes(perm);
            return (
              <label
                key={perm}
                className="flex items-center gap-2.5 rounded-md border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  disabled={isSuperAdmin}
                  checked={checked}
                  onChange={(e) => {
                    if (e.target.checked) setCheckedPerms([...checkedPerms, perm]);
                    else setCheckedPerms(checkedPerms.filter((p) => p !== perm));
                  }}
                />
                <span className="font-mono">{perm}</span>
              </label>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
