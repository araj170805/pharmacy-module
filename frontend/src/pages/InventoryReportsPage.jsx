import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer, Download } from 'lucide-react';
import { apiClient } from '../api/client';
import { formatCurrency, formatDate } from '../utils/formatters';
import { Card, PageHeader, StatCard, StatusBadge } from '../components/ui/Common';
import { DataTable, LoadingState, btnSecondaryCls } from '../components/ui/TableAndModals';

export function InventoryReportsPage() {
  const [nearDays, setNearDays] = useState(90);

  const { data: valuation, isLoading: loadingVal } = useQuery({
    queryKey: ['report-inventory-valuation'],
    queryFn: async () => (await apiClient.get('/reports/inventory-valuation')).data.data,
  });

  const { data: expiryReport } = useQuery({
    queryKey: ['report-expiry-value', nearDays],
    queryFn: async () => (await apiClient.get(`/reports/expiry-value?days=${nearDays}`)).data.data,
  });

  const { data: discrepancy } = useQuery({
    queryKey: ['report-stock-discrepancy'],
    queryFn: async () => (await apiClient.get('/reports/stock-discrepancy')).data.data,
  });

  const openPdf = async () => {
    const res = await apiClient.get('/reports/export-pdf?type=inventory', { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
    window.open(url, '_blank');
  };

  const downloadExcel = async () => {
    const res = await apiClient.get('/reports/export-excel?type=inventory', { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'inventory-valuation-report.xlsx';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  if (loadingVal) return <LoadingState />;
  const s = valuation?.summary || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory Reports & Valuation"
        subtitle="Real-time stock valuation, category breakdown, near-expiry/expired value, and stock discrepancies"
        actions={
          <>
            <button type="button" onClick={downloadExcel} className={btnSecondaryCls}>
              <Download className="h-4 w-4" /> Export Excel
            </button>
            <button type="button" onClick={openPdf} className={btnSecondaryCls}>
              <Printer className="h-4 w-4" /> Printable PDF
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <StatCard label="Usable Units" value={(s.totalUnits ?? 0).toLocaleString()} tone="success" />
        <StatCard label="Purchase Valuation" value={formatCurrency(s.totalPurchaseValue)} />
        <StatCard label="Selling Valuation" value={formatCurrency(s.totalSellingValue)} />
        <StatCard
          label="Expired / Near-Expiry Cost"
          value={`${formatCurrency(expiryReport?.expiredPurchaseValue)} / ${formatCurrency(expiryReport?.nearExpiryPurchaseValue)}`}
          tone="warning"
        />
      </div>

      <Card title="Valuation by Category">
        <DataTable
          data={valuation?.byCategory || []}
          columns={[
            { header: 'Category', render: (c) => c.category },
            { header: 'Units', align: 'right', render: (c) => c.units },
            { header: 'Purchase Value', align: 'right', render: (c) => formatCurrency(c.purchaseValue) },
            { header: 'Selling Value', align: 'right', render: (c) => formatCurrency(c.sellingValue) },
          ]}
        />
      </Card>

      <Card
        title="Near-Expiry Stock Value Report"
        actions={
          <select
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
            value={nearDays}
            onChange={(e) => setNearDays(Number(e.target.value))}
          >
            <option value={30}>Within 30 Days</option>
            <option value={60}>Within 60 Days</option>
            <option value={90}>Within 90 Days</option>
            <option value={180}>Within 180 Days</option>
          </select>
        }
      >
        <DataTable
          data={expiryReport?.nearExpiryBatches || []}
          emptyMessage="No active stock expiring within selected window."
          columns={[
            { header: 'Medicine', render: (b) => b.medicineId?.medicineName || '-' },
            { header: 'Batch', render: (b) => <span className="font-mono text-xs">{b.batchNumber}</span> },
            { header: 'Expiry', render: (b) => formatDate(b.expiryDate) },
            { header: 'Days Left', align: 'right', render: (b) => `${b.daysLeft}d` },
            { header: 'Available Qty', align: 'right', render: (b) => b.availableQuantity },
            { header: 'Cost Value', align: 'right', render: (b) => formatCurrency(b.stockValue) },
          ]}
        />
      </Card>

      <Card
        title="Stock Discrepancy & Adjustment Impact"
        subtitle={`Net Financial Impact: ${formatCurrency(discrepancy?.summary?.netFinancialImpact)}`}
      >
        <DataTable
          data={discrepancy?.rows || []}
          emptyMessage="No stock discrepancies recorded."
          columns={[
            { header: 'Adj No', render: (r) => r.adjustmentNumber },
            { header: 'Type', render: (r) => <StatusBadge status={r.adjustmentType} /> },
            { header: 'Medicine', render: (r) => r.medicineId?.medicineName || '-' },
            { header: 'Batch', render: (r) => r.batchId?.batchNumber || '-' },
            { header: 'Delta', align: 'right', render: (r) => r.quantityDelta },
            { header: 'Impact', align: 'right', render: (r) => formatCurrency(r.financialImpact) },
            { header: 'Reason', render: (r) => r.reason },
          ]}
        />
      </Card>
    </div>
  );
}
