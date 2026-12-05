import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, CheckCheck } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { formatDateTime } from '../utils/formatters';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import { DataTable, Pagination, LoadingState, btnPrimaryCls, btnSecondaryCls, inputCls } from '../components/ui/TableAndModals';

export function NotificationsPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [type, setType] = useState('');
  const [isRead, setIsRead] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['notifications-page', type, isRead, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (type) params.set('type', type);
      if (isRead !== '') params.set('isRead', isRead);
      return (await apiClient.get(`/notifications?${params.toString()}`)).data.data;
    },
  });

  const runChecksMutation = useMutation({
    mutationFn: async () => apiClient.post('/notifications/run-checks'),
    onSuccess: () => {
      toast.success('Notification checks completed');
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const markReadMutation = useMutation({
    mutationFn: async (id) => apiClient.patch(`/notifications/${id}/read`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: async () => apiClient.post('/notifications/mark-all-read'),
    onSuccess: () => {
      toast.success('All notifications marked as read');
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications & Alerts"
        subtitle={`Automated expiry, low-stock, out-of-stock, and purchase due reminders (${data?.unreadCount || 0} unread)`}
        actions={
          <>
            <button type="button" onClick={() => markAllMutation.mutate()} className={btnSecondaryCls}>
              <CheckCheck className="h-4 w-4" /> Mark All Read
            </button>
            {hasPermission(PERMISSIONS.NOTIFICATION_MANAGE) && (
              <button
                type="button"
                onClick={() => runChecksMutation.mutate()}
                disabled={runChecksMutation.isPending}
                className={btnPrimaryCls}
              >
                <RefreshCw className="h-4 w-4" />
                {runChecksMutation.isPending ? 'Scanning...' : 'Run Alert Check Now'}
              </button>
            )}
          </>
        }
      />

      <Card
        actions={
          <div className="flex gap-2">
            <select
              className={`${inputCls} w-44`}
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Alert Types</option>
              <option value="EXPIRY_WARNING">Expiry Warning</option>
              <option value="EXPIRED_BATCH">Expired Batch</option>
              <option value="LOW_STOCK">Low Stock</option>
              <option value="OUT_OF_STOCK">Out of Stock</option>
              <option value="PURCHASE_REMINDER">Purchase Due</option>
            </select>
            <select
              className={`${inputCls} w-32`}
              value={isRead}
              onChange={(e) => {
                setIsRead(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option value="false">Unread</option>
              <option value="true">Read</option>
            </select>
          </div>
        }
      >
        {isLoading ? (
          <LoadingState />
        ) : (
          <>
            <DataTable
              data={data?.items || []}
              emptyMessage="No notifications match the selected filters."
              columns={[
                { header: 'Severity', render: (n) => <StatusBadge status={n.severity} /> },
                { header: 'Type', render: (n) => n.type },
                {
                  header: 'Alert',
                  render: (n) => (
                    <div className={n.isRead ? 'opacity-70' : 'font-medium text-slate-900'}>
                      <div>{n.title}</div>
                      <div className="text-xs text-slate-500 font-normal whitespace-normal max-w-md">{n.message}</div>
                    </div>
                  ),
                },
                { header: 'Created', render: (n) => formatDateTime(n.createdAt) },
                {
                  header: 'Action',
                  align: 'right',
                  render: (n) =>
                    n.isRead ? (
                      <span className="text-xs text-slate-400">Read</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => markReadMutation.mutate(n._id)}
                        className="text-xs font-medium text-slate-700 hover:underline"
                      >
                        Mark Read
                      </button>
                    ),
                },
              ]}
            />
            <Pagination pagination={data?.pagination} onPageChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
