import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Download, Boxes, AlertTriangle, CalendarClock, IndianRupee } from 'lucide-react';
import { apiClient } from '../api/client';
import { formatCurrency, formatDate } from '../utils/formatters';
import { Card, PageHeader, StatCard, StatusBadge } from '../components/ui/Common';
import { DataTable, Pagination, LoadingState, btnSecondaryCls, inputCls } from '../components/ui/TableAndModals';

export function InventoryOverviewPage() {
  const [search, setSearch] = useState('');
  const [batchStatus, setBatchStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data: dash } = useQuery({
    queryKey: ['inventory-dashboard'],
    queryFn: async () => (await apiClient.get('/inventory/dashboard')).data.data,
  });

  const { data: batchesRes, isLoading } = useQuery({
    queryKey: ['inventory-batches', search, batchStatus, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      if (batchStatus) params.set('batchStatus', batchStatus);
      return (await apiClient.get(`/batches?${params.toString()}`)).data.data;
    },
  });

  const handleExport = async (format) => {
    const res = await apiClient.get(`/inventory/export?format=${format}`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `pharmacy-inventory.${format}`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const s = dash?.summary || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory Overview"
        subtitle="Batch-wise live stock excluding expired, damaged, and blocked stock from sellable totals"
        actions={
          <>
            <button type="button" onClick={() => handleExport('csv')} className={btnSecondaryCls}>
              <Download className="h-4 w-4" /> Export CSV
            </button>
            <button type="button" onClick={() => handleExport('xlsx')} className={btnSecondaryCls}>
              <Download className="h-4 w-4" /> Export Excel
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Usable Units" value={(s.totalAvailableUnits ?? 0).toLocaleString()} tone="success" icon={Boxes} />
        <StatCard label="Purchase Valuation" value={formatCurrency(s.totalInventoryPurchaseValue)} icon={IndianRupee} />
        <StatCard label="Selling Valuation" value={formatCurrency(s.totalInventorySellingValue)} icon={IndianRupee} />
        <StatCard
          label="Expired Stock Value"
          value={formatCurrency(s.expiredStockValue)}
          tone={s.expiredStockValue > 0 ? 'danger' : 'neutral'}
          icon={s.expiredStockValue > 0 ? CalendarClock : AlertTriangle}
        />
      </div>

      <Card
        title="Batch-Wise Inventory"
        actions={
          <div className="flex flex-wrap gap-2">
            <input
              className={`${inputCls} w-52`}
              placeholder="Search medicine or batch..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <select
              className={`${inputCls} w-40`}
              value={batchStatus}
              onChange={(e) => {
                setBatchStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="EXPIRED">EXPIRED</option>
              <option value="DAMAGED">DAMAGED</option>
              <option value="DEPLETED">DEPLETED</option>
              <option value="BLOCKED">BLOCKED</option>
            </select>
          </div>
        }
      >
        {isLoading ? (
          <LoadingState />
        ) : (
          <>
            <DataTable
              data={batchesRes?.items || []}
              columns={[
                {
                  header: 'Medicine',
                  render: (r) => (
                    <Link to={`/medicines/${r.medicineId?._id}`} className="font-medium text-slate-900 hover:underline">
                      {r.medicineId?.medicineName} {r.medicineId?.strength}
                    </Link>
                  ),
                },
                {
                  header: 'Batch No',
                  render: (r) => (
                    <Link to={`/batches/${r._id}`} className="font-mono text-xs text-slate-800 hover:underline">
                      {r.batchNumber}
                    </Link>
                  ),
                },
                { header: 'Expiry', render: (r) => formatDate(r.expiryDate) },
                { header: 'Available', align: 'right', render: (r) => r.availableQuantity },
                { header: 'Purchase Price', align: 'right', render: (r) => formatCurrency(r.purchasePrice) },
                { header: 'Selling Price', align: 'right', render: (r) => formatCurrency(r.sellingPrice) },
                { header: 'Status', render: (r) => <StatusBadge status={r.batchStatus} /> },
              ]}
            />
            <Pagination pagination={batchesRes?.pagination} onPageChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
