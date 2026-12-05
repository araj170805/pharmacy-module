import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, CheckCheck, ExternalLink } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { formatDateTime } from '../utils/formatters';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import {
  DataTable,
  Pagination,
  LoadingState,
  ErrorState,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from '../components/ui/TableAndModals';

function getNotificationTarget(n) {
  const medId = n.medicineId?._id || n.medicineId;
  const batchId = n.batchId?._id || n.batchId;
  if (batchId && (n.type === 'EXPIRY_WARNING' || n.type === 'EXPIRED_BATCH')) {
    return `/batches/${batchId}`;
  }
  if (medId) {
    return `/medicines/${medId}`;
  }
  if (n.purchaseId) {
    return '/purchases';
  }
  return '/inventory';
}

export function NotificationsPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [type, setType] = useState('');
  const [isRead, setIsRead] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, error, refetch } = useQuery({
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
    onSuccess: (res) => {
      const created = res.data?.data?.createdCount ?? 0;
      toast.success(
        created > 0
          ? `Notification check finished (${created} new alert${created === 1 ? '' : 's'})`
          : 'Notification check completed'
      );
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
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const markAllMutation = useMutation({
    mutationFn: async () => apiClient.patch('/notifications/read-all'),
    onSuccess: () => {
      toast.success('All notifications marked as read');
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const handleOpenNotification = (n) => {
    if (!n.isRead) {
      markReadMutation.mutate(n._id);
    }
    navigate(getNotificationTarget(n));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications & Alerts"
        subtitle={`Automated expiry, low-stock, out-of-stock, and purchase due reminders (${data?.unreadCount || 0} unread)`}
        actions={
          <>
            <button
              type="button"
              onClick={() => markAllMutation.mutate()}
              disabled={markAllMutation.isPending || !(data?.unreadCount > 0)}
              className={btnSecondaryCls}
            >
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
        ) : error ? (
          <ErrorState message="Failed to load notifications." onRetry={refetch} />
        ) : (
          <>
            <DataTable
              data={data?.items || []}
              emptyMessage="No notifications match the selected filters."
              columns={[
                { header: 'Severity', render: (n) => <StatusBadge status={n.severity} /> },
                { header: 'Type', render: (n) => <StatusBadge status={n.type} label={n.type.replace(/_/g, ' ')} /> },
                {
                  header: 'Alert',
                  render: (n) => (
                    <button
                      type="button"
                      onClick={() => handleOpenNotification(n)}
                      className={`text-left group ${n.isRead ? 'opacity-70' : 'font-medium text-slate-900'}`}
                    >
                      <div className="inline-flex items-center gap-1.5 group-hover:underline">
                        <span>{n.title}</span>
                        <ExternalLink className="h-3 w-3 text-slate-400 group-hover:text-slate-700" />
                      </div>
                      <div className="text-xs text-slate-500 font-normal whitespace-normal max-w-md">
                        {n.message}
                      </div>
                    </button>
                  ),
                },
                { header: 'Created', render: (n) => formatDateTime(n.createdAt) },
                {
                  header: 'Action',
                  align: 'right',
                  render: (n) => (
                    <div className="flex items-center justify-end gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => handleOpenNotification(n)}
                        className="font-medium text-slate-700 hover:underline"
                      >
                        View
                      </button>
                      {n.isRead ? (
                        <span className="text-slate-400">Read</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => markReadMutation.mutate(n._id)}
                          className="font-medium text-slate-700 hover:underline"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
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
