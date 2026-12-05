import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { formatDateTime } from '../utils/formatters';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import { DataTable, Pagination, LoadingState, inputCls } from '../components/ui/TableAndModals';

export function StockTransactionsPage() {
  const [filters, setFilters] = useState({
    transactionType: '',
    search: '',
    startDate: '',
    endDate: '',
    page: 1,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['stock-transactions', filters],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(filters.page), limit: '25' });
      Object.entries(filters).forEach(([k, v]) => {
        if (k !== 'page' && v) params.set(k, v);
      });
      return (await apiClient.get(`/inventory/transactions?${params.toString()}`)).data.data;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock Transaction History"
        subtitle="Immutable ledger of every purchase, sale, return, adjustment, and expiry write-off"
      />

      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 mb-4">
          <input
            className={inputCls}
            placeholder="Search reference or description..."
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
          />
          <select
            className={inputCls}
            value={filters.transactionType}
            onChange={(e) => setFilters({ ...filters, transactionType: e.target.value, page: 1 })}
          >
            <option value="">All Transaction Types</option>
            <option value="PURCHASE">PURCHASE</option>
            <option value="SALE">SALE</option>
            <option value="SALE_RETURN">SALE_RETURN</option>
            <option value="PURCHASE_RETURN">PURCHASE_RETURN</option>
            <option value="ADJUSTMENT">ADJUSTMENT</option>
            <option value="DAMAGE">DAMAGE</option>
            <option value="EXPIRED">EXPIRED</option>
            <option value="OPENING_STOCK">OPENING_STOCK</option>
          </select>
          <input
            type="date"
            className={inputCls}
            value={filters.startDate}
            onChange={(e) => setFilters({ ...filters, startDate: e.target.value, page: 1 })}
          />
          <input
            type="date"
            className={inputCls}
            value={filters.endDate}
            onChange={(e) => setFilters({ ...filters, endDate: e.target.value, page: 1 })}
          />
        </div>

        {isLoading ? (
          <LoadingState />
        ) : (
          <>
            <DataTable
              data={data?.items || []}
              columns={[
                { header: 'Timestamp', render: (t) => formatDateTime(t.timestamp) },
                { header: 'Type', render: (t) => <StatusBadge status={t.transactionType} /> },
                { header: 'Medicine', render: (t) => t.medicineId?.medicineName || '-' },
                { header: 'Batch', render: (t) => <span className="font-mono text-xs">{t.batchId?.batchNumber || '-'}</span> },
                { header: 'Prev', align: 'right', render: (t) => t.previousStock },
                {
                  header: 'Delta',
                  align: 'right',
                  render: (t) => (
                    <span className={t.quantity >= 0 ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'}>
                      {t.quantity > 0 ? `+${t.quantity}` : t.quantity}
                    </span>
                  ),
                },
                { header: 'New', align: 'right', render: (t) => t.newStock },
                { header: 'Ref', render: (t) => t.referenceNumber || '-' },
                { header: 'User', render: (t) => t.performedBy?.name || 'System' },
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
