import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import { DataTable, Pagination, LoadingState, btnPrimaryCls } from '../components/ui/TableAndModals';

export function LowStockPage() {
  const [filterMode, setFilterMode] = useState('low_stock');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['low-stock-medicines', filterMode, page],
    queryFn: async () =>
      (await apiClient.get(`/medicines?status=active&stockStatus=${filterMode}&page=${page}&limit=20`)).data.data,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Low Stock & Out of Stock Management"
        subtitle="Medicines whose usable non-expired stock is at or below reorder threshold"
        actions={
          <Link to="/purchases/new" className={btnPrimaryCls}>
            Create Restock Purchase
          </Link>
        }
      />

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            setFilterMode('low_stock');
            setPage(1);
          }}
          className={`rounded-md px-3 py-1.5 text-xs font-medium border ${
            filterMode === 'low_stock'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-300'
          }`}
        >
          Low Stock
        </button>
        <button
          type="button"
          onClick={() => {
            setFilterMode('out_of_stock');
            setPage(1);
          }}
          className={`rounded-md px-3 py-1.5 text-xs font-medium border ${
            filterMode === 'out_of_stock'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-300'
          }`}
        >
          Out of Stock
        </button>
      </div>

      <Card>
        {isLoading ? (
          <LoadingState />
        ) : (
          <>
            <DataTable
              data={data?.items || []}
              emptyMessage={
                filterMode === 'out_of_stock'
                  ? 'No active medicines are out of stock.'
                  : 'No medicines are currently in low stock.'
              }
              columns={[
                {
                  header: 'Medicine',
                  render: (m) => (
                    <Link to={`/medicines/${m._id}`} className="font-medium text-slate-900 hover:underline">
                      {m.medicineName} {m.strength}
                    </Link>
                  ),
                },
                { header: 'Dosage Form', render: (m) => m.dosageForm },
                { header: 'Manufacturer', render: (m) => m.manufacturer },
                { header: 'Available', align: 'right', render: (m) => <span className="font-semibold">{m.availableStock}</span> },
                { header: 'Reorder Level', align: 'right', render: (m) => m.reorderLevel },
                {
                  header: 'Status',
                  render: (m) => (
                    <StatusBadge
                      status={m.availableStock === 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK'}
                      label={m.availableStock === 0 ? 'Out of Stock' : 'Low Stock'}
                    />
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
