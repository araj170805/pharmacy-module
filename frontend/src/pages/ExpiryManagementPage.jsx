import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import { formatCurrency, formatDate } from '../utils/formatters';
import { Card, PageHeader, StatCard, StatusBadge } from '../components/ui/Common';
import { DataTable, LoadingState, ErrorState } from '../components/ui/TableAndModals';

export function ExpiryManagementPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['expiry-summary'],
    queryFn: async () => (await apiClient.get('/batches/expiry-summary')).data.data,
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to load expiry data." />;

  const { thresholds = [], expired = [], buckets = {}, expiredValue = 0 } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expiry Management"
        subtitle="Batches grouped by configurable warning thresholds from Pharmacy Settings"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Already Expired Batches"
          value={expired.length}
          hint={`Stock Value at Risk: ${formatCurrency(expiredValue)}`}
          tone={expired.length > 0 ? 'danger' : 'neutral'}
        />
        <StatCard
          label="Critical (<= 30 Days)"
          value={thresholds
            .filter((t) => t <= 30)
            .reduce((sum, t) => sum + (buckets[t]?.length || 0), 0)}
          tone="warning"
        />
        <StatCard
          label="Configured Thresholds (Days)"
          value={thresholds.join(', ')}
        />
      </div>

      {expired.length > 0 && (
        <Card title="Expired Stock (Blocked from Billing)">
          <DataTable
            data={expired}
            columns={[
              {
                header: 'Medicine',
                render: (b) => (
                  <Link to={`/medicines/${b.medicineId?._id}`} className="font-medium text-slate-900 hover:underline">
                    {b.medicineId?.medicineName} {b.medicineId?.strength}
                  </Link>
                ),
              },
              { header: 'Batch', render: (b) => <Link to={`/batches/${b._id}`} className="font-mono text-xs hover:underline">{b.batchNumber}</Link> },
              { header: 'Expired On', render: (b) => formatDate(b.expiryDate) },
              { header: 'Qty', align: 'right', render: (b) => b.availableQuantity },
              { header: 'Purchase Value', align: 'right', render: (b) => formatCurrency(b.stockValue) },
              { header: 'Status', render: () => <StatusBadge status="EXPIRED" /> },
            ]}
          />
        </Card>
      )}

      {thresholds.map((t) => {
        const list = buckets[t] || [];
        if (list.length === 0) return null;
        return (
          <Card key={t} title={`Expiring within <= ${t} Days (${list.length} batch${list.length === 1 ? '' : 'es'})`}>
            <DataTable
              data={list}
              columns={[
                {
                  header: 'Medicine',
                  render: (b) => (
                    <Link to={`/medicines/${b.medicineId?._id}`} className="font-medium text-slate-900 hover:underline">
                      {b.medicineId?.medicineName} {b.medicineId?.strength}
                    </Link>
                  ),
                },
                { header: 'Batch', render: (b) => <Link to={`/batches/${b._id}`} className="font-mono text-xs hover:underline">{b.batchNumber}</Link> },
                { header: 'Expiry Date', render: (b) => formatDate(b.expiryDate) },
                { header: 'Days Left', align: 'right', render: (b) => `${b.daysToExpiry}d` },
                { header: 'Available', align: 'right', render: (b) => b.availableQuantity },
                { header: 'Stock Value', align: 'right', render: (b) => formatCurrency(b.stockValue) },
                {
                  header: 'Alert',
                  render: () => (
                    <StatusBadge
                      status={t <= 15 ? 'CRITICAL' : 'WARNING'}
                      label={`<= ${t}d`}
                    />
                  ),
                },
              ]}
            />
          </Card>
        );
      })}
    </div>
  );
}
