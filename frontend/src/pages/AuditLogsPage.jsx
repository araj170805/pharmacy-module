import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { formatDateTime } from '../utils/formatters';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import { DataTable, Pagination, LoadingState, inputCls } from '../components/ui/TableAndModals';

export function AuditLogsPage() {
  const [filters, setFilters] = useState({ module: '', search: '', status: '', page: 1 });

  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', filters],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(filters.page), limit: '25' });
      if (filters.module) params.set('module', filters.module);
      if (filters.search) params.set('search', filters.search);
      if (filters.status) params.set('status', filters.status);
      return (await apiClient.get(`/audit-logs?${params.toString()}`)).data.data;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity & Audit Logs"
        subtitle="Complete security, inventory, billing, and configuration audit trail"
      />

      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 mb-4">
          <input
            className={inputCls}
            placeholder="Search user, action, description..."
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
          />
          <select
            className={inputCls}
            value={filters.module}
            onChange={(e) => setFilters({ ...filters, module: e.target.value, page: 1 })}
          >
            <option value="">All Modules</option>
            <option value="AUTH">AUTH</option>
            <option value="MEDICINES">MEDICINES</option>
            <option value="BATCHES">BATCHES</option>
            <option value="INVENTORY">INVENTORY</option>
            <option value="PURCHASES">PURCHASES</option>
            <option value="BILLING">BILLING</option>
            <option value="PAYMENTS">PAYMENTS</option>
            <option value="RETURNS">RETURNS</option>
            <option value="IMPORTS">IMPORTS</option>
            <option value="USERS">USERS</option>
            <option value="ROLES">ROLES</option>
            <option value="SETTINGS">SETTINGS</option>
          </select>
          <select
            className={inputCls}
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
          >
            <option value="">All Outcomes</option>
            <option value="SUCCESS">SUCCESS</option>
            <option value="FAILURE">FAILURE</option>
          </select>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : (
          <>
            <DataTable
              data={data?.items || []}
              columns={[
                { header: 'Time', render: (a) => formatDateTime(a.timestamp) },
                { header: 'User', render: (a) => `${a.userName} (${a.userRole || 'System'})` },
                { header: 'Module', render: (a) => <span className="font-mono text-xs">{a.module}</span> },
                { header: 'Action', render: (a) => <span className="font-mono text-xs">{a.action}</span> },
                {
                  header: 'Description',
                  render: (a) => <span className="whitespace-normal max-w-md block">{a.description}</span>,
                },
                { header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
              ]}
            />
            <Pagination
              pagination={data?.pagination}
              onPageChange={(p) => setFilters({ ...filters, page: p })}
            />
          </>
        )}
      </Card>
    </div>
  );
}
