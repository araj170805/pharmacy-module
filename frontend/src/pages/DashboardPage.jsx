import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Pill,
  Boxes,
  IndianRupee,
  AlertTriangle,
  CalendarClock,
  XCircle,
  ArrowRight,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import {
  Card,
  PageHeader,
  StatCard,
  StatusBadge,
} from '../components/ui/Common';
import { DataTable, LoadingState, ErrorState } from '../components/ui/TableAndModals';

export function DashboardPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['inventory-dashboard'],
    queryFn: async () => (await apiClient.get('/inventory/dashboard')).data.data,
  });

  const { data: salesData } = useQuery({
    queryKey: ['dashboard-sales-today'],
    queryFn: async () => {
      const today = new Date().toISOString().slice(0, 10);
      return (await apiClient.get(`/reports/sales-summary?startDate=${today}&endDate=${today}`)).data.data;
    },
  });

  const { data: unreadData } = useQuery({
    queryKey: ['notifications-unread-count'],
    queryFn: async () => (await apiClient.get('/notifications/unread-count')).data.data,
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message="Could not load dashboard metrics." onRetry={refetch} />;

  const s = data?.summary || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pharmacy Dashboard"
        subtitle="Real-time batch-level stock, expiry alerts, and daily sales overview"
        actions={
          <>
            <Link
              to="/medicines/new"
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Add Medicine
            </Link>
            <Link
              to="/billing"
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Open Billing POS
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active Medicines" value={s.totalMedicines ?? 0} icon={Pill} />
        <StatCard
          label="Usable Stock Units"
          value={(s.totalAvailableUnits ?? 0).toLocaleString()}
          hint={`Purchase Value: ${formatCurrency(s.totalInventoryPurchaseValue)}`}
          tone="success"
          icon={Boxes}
        />
        <StatCard
          label="Expiring / Expired Batches"
          value={`${s.expiringBatchesCount ?? 0} / ${s.expiredBatchesCount ?? 0}`}
          hint={`Window: <= ${s.expiryWindowDays ?? 90} days`}
          tone={s.expiredBatchesCount > 0 ? 'danger' : s.expiringBatchesCount > 0 ? 'warning' : 'neutral'}
          icon={CalendarClock}
        />
        <StatCard
          label="Low / Out of Stock"
          value={`${s.lowStockCount ?? 0} / ${s.outOfStockCount ?? 0}`}
          hint={`Today's Sales: ${formatCurrency(salesData?.totals?.totalSales)}`}
          tone={s.outOfStockCount > 0 ? 'danger' : s.lowStockCount > 0 ? 'warning' : 'neutral'}
          icon={s.outOfStockCount > 0 ? XCircle : AlertTriangle}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          title="Low & Out of Stock Alerts"
          subtitle="Medicines at or below configured reorder level"
          actions={
            <div className="flex items-center gap-3">
              {unreadData?.unreadCount > 0 && (
                <Link
                  to="/notifications"
                  className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                >
                  {unreadData.unreadCount} Unread Notification{unreadData.unreadCount === 1 ? '' : 's'}
                </Link>
              )}
              <Link to="/low-stock" className="text-xs font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1">
                View All <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          }
        >
          <DataTable
            data={data?.lowStockMedicines || []}
            emptyMessage="All active medicines are sufficiently stocked."
            columns={[
              {
                header: 'Medicine',
                render: (r) => (
                  <Link to={`/medicines/${r._id}`} className="font-medium text-slate-900 hover:underline">
                    {r.medicineName} {r.strength}
                  </Link>
                ),
              },
              { header: 'Available', align: 'right', render: (r) => r.availableStock },
              { header: 'Reorder', align: 'right', render: (r) => r.reorderLevel },
              {
                header: 'Status',
                render: (r) => (
                  <StatusBadge
                    status={r.stockStatus}
                    label={r.stockStatus === 'OUT_OF_STOCK' ? 'Out of Stock' : 'Low Stock'}
                  />
                ),
              },
            ]}
          />
        </Card>

        <Card
          title="Recent Stock Ledger"
          subtitle="Latest audited stock movements"
          actions={
            <Link to="/stock/transactions" className="text-xs font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1">
              Full Ledger <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          <DataTable
            data={data?.recentTransactions || []}
            emptyMessage="No stock movements recorded yet."
            columns={[
              { header: 'Type', render: (r) => <StatusBadge status={r.transactionType} /> },
              {
                header: 'Medicine / Batch',
                render: (r) => (
                  <div>
                    <div className="font-medium text-slate-900">{r.medicineId?.medicineName || '-'}</div>
                    <div className="text-xs text-slate-500">Batch: {r.batchId?.batchNumber || '-'}</div>
                  </div>
                ),
              },
              {
                header: 'Qty',
                align: 'right',
                render: (r) => (
                  <span className={r.quantity >= 0 ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'}>
                    {r.quantity > 0 ? `+${r.quantity}` : r.quantity}
                  </span>
                ),
              },
              { header: 'Time', render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.timestamp)}</span> },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}
