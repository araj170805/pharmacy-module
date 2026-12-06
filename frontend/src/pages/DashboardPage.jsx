import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Pill,
  Boxes,
  AlertTriangle,
  CalendarClock,
  XCircle,
  ArrowRight,
  ShoppingCart,
  TrendingUp,
  Activity,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { useAuth } from '../context/AuthContext';
import { PERMISSIONS } from '../constants/permissions';
import {
  Card,
  PageHeader,
  StatCard,
  StatusBadge,
} from '../components/ui/Common';
import { DataTable, LoadingState, ErrorState } from '../components/ui/TableAndModals';

export function DashboardPage() {
  const { hasPermission } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const weekStartDate = new Date();
  weekStartDate.setDate(weekStartDate.getDate() - 6);
  const weekStart = weekStartDate.toISOString().slice(0, 10);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['inventory-dashboard'],
    queryFn: async () => (await apiClient.get('/inventory/dashboard')).data.data,
  });

  const { data: salesData, isError: salesError, isLoading: salesLoading } = useQuery({
    queryKey: ['dashboard-sales-today'],
    queryFn: async () => {
      const today = new Date().toISOString().slice(0, 10);
      return (await apiClient.get(`/reports/sales-summary?startDate=${today}&endDate=${today}`)).data.data;
    },
    enabled: hasPermission(PERMISSIONS.REPORT_READ),
  });

  const { data: salesTrend, isError: trendError, isLoading: trendLoading } = useQuery({
    queryKey: ['dashboard-sales-trend', weekStart, today],
    queryFn: async () => (
      await apiClient.get(`/reports/sales?startDate=${weekStart}&endDate=${today}&granularity=daily`)
    ).data.data,
    enabled: hasPermission(PERMISSIONS.REPORT_READ),
  });

  const { data: purchaseSummary, isError: purchaseError, isLoading: purchaseLoading } = useQuery({
    queryKey: ['dashboard-purchases-today', today],
    queryFn: async () => (
      await apiClient.get(`/reports/supplier-purchases?startDate=${today}&endDate=${today}`)
    ).data.data,
    enabled: hasPermission(PERMISSIONS.REPORT_READ),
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
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Add Medicine
            </Link>
            <Link
              to="/billing"
              className="rounded-lg bg-lime-300 px-3 py-2 text-sm font-semibold text-[#073D38] hover:bg-lime-400"
            >
              Open Billing POS
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Active Medicines" value={s.totalMedicines ?? 0} icon={Pill} />
        <StatCard
          label="Available stock"
          value={(s.totalAvailableUnits ?? 0).toLocaleString()}
          hint={`Valuation ${formatCurrency(s.totalInventoryPurchaseValue)}`}
          tone="success"
          icon={Boxes}
        />
        <StatCard
          label="Low stock medicines"
          value={s.lowStockCount ?? 0}
          hint={`${s.outOfStockCount ?? 0} out of stock`}
          tone={s.outOfStockCount > 0 ? 'danger' : s.lowStockCount > 0 ? 'warning' : 'neutral'}
          icon={s.outOfStockCount > 0 ? XCircle : AlertTriangle}
          featured
        />
        <StatCard
          label="Expiring batches"
          value={s.expiringBatchesCount ?? 0}
          hint={`${s.expiredBatchesCount ?? 0} expired · ${s.expiryWindowDays ?? 90} day window`}
          tone={s.expiredBatchesCount > 0 ? 'danger' : s.expiringBatchesCount > 0 ? 'warning' : 'neutral'}
          icon={CalendarClock}
        />
        <StatCard
          label="Today's sales"
          value={salesData ? formatCurrency(salesData.totals?.totalSales) : '—'}
          hint={!hasPermission(PERMISSIONS.REPORT_READ)
            ? 'Sales report access required'
            : salesData?.summary?.invoiceCount != null
              ? `${salesData.summary.invoiceCount} invoices`
              : salesError ? 'Sales data unavailable' : salesLoading ? 'Loading sales...' : 'No sales summary'}
          icon={TrendingUp}
        />
        <StatCard
          label="Today's purchases"
          value={purchaseSummary?.rows
            ? formatCurrency(purchaseSummary.rows.reduce((total, row) => total + Number(row.totalAmount || 0), 0))
            : '—'}
          hint={!hasPermission(PERMISSIONS.REPORT_READ)
            ? 'Purchase report access required'
            : purchaseSummary?.rows
              ? `${purchaseSummary.rows.reduce((total, row) => total + Number(row.purchaseCount || 0), 0)} confirmed orders`
              : purchaseError ? 'Purchase data unavailable' : purchaseLoading ? 'Loading purchases...' : 'No purchase summary'}
          icon={ShoppingCart}
        />
      </div>

      <Card
        title="Sales overview"
        subtitle="Daily sales over the last seven days"
        actions={<span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><Activity className="h-3.5 w-3.5 text-teal-700" /> Sales revenue</span>}
      >
        {salesTrend?.timeline?.length ? (
          <div role="img" aria-label="Daily sales revenue over the last seven days" className="grid grid-cols-7 items-end gap-2 sm:gap-4">
            {Array.from({ length: 7 }, (_, index) => {
              const date = new Date();
              date.setDate(date.getDate() - (6 - index));
              const dateKey = date.toISOString().slice(0, 10);
              const sale = salesTrend.timeline.find((entry) => entry._id === dateKey);
              const maxSales = Math.max(...salesTrend.timeline.map((entry) => Number(entry.grandTotal || 0)), 1);
              const amount = Number(sale?.grandTotal || 0);
              const height = amount ? Math.max((amount / maxSales) * 100, 8) : 3;
              return (
                <div key={dateKey} className="flex min-w-0 flex-col items-center gap-2">
                  <span className="hidden text-[10px] text-slate-500 sm:block">
                    {amount ? formatCurrency(amount) : '—'}
                  </span>
                  <div className="flex h-28 w-full items-end rounded-md bg-slate-50 p-1">
                    <div
                      className={`w-full rounded-sm ${amount ? 'bg-lime-400' : 'bg-slate-200'}`}
                      style={{ height: `${height}%` }}
                      title={`${dateKey}: ${formatCurrency(amount)}`}
                    />
                  </div>
                  <span className="text-[10px] font-medium text-slate-500 sm:text-xs">
                    {date.toLocaleDateString('en-IN', { weekday: 'short' })}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex h-36 items-center justify-center text-sm text-slate-500">
            {!hasPermission(PERMISSIONS.REPORT_READ)
              ? 'Sales overview requires report access.'
              : trendError
                ? 'Sales overview is unavailable.'
                : trendLoading
                  ? 'Loading sales overview...'
                  : 'No sales recorded in this period.'}
          </div>
        )}
      </Card>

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
