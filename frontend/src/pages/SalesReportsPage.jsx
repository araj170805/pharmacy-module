import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer, Download } from 'lucide-react';
import { apiClient } from '../api/client';
import { formatCurrency } from '../utils/formatters';
import { Card, PageHeader, StatCard } from '../components/ui/Common';
import { DataTable, LoadingState, btnSecondaryCls, inputCls } from '../components/ui/TableAndModals';

export function SalesReportsPage() {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [granularity, setGranularity] = useState('daily');

  const queryStr = new URLSearchParams({
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    granularity,
  }).toString();

  const { data: salesRep, isLoading } = useQuery({
    queryKey: ['report-sales', queryStr],
    queryFn: async () => (await apiClient.get(`/reports/sales?${queryStr}`)).data.data,
  });

  const { data: medProfit } = useQuery({
    queryKey: ['report-medicine-profit', queryStr],
    queryFn: async () => (await apiClient.get(`/reports/medicine-sales?${queryStr}`)).data.data,
  });

  const { data: supplierPurchases } = useQuery({
    queryKey: ['report-supplier-purchases', queryStr],
    queryFn: async () => (await apiClient.get(`/reports/supplier-purchases?${queryStr}`)).data.data,
  });

  const { data: outstanding } = useQuery({
    queryKey: ['report-outstanding'],
    queryFn: async () => (await apiClient.get('/reports/outstanding-payments')).data.data,
  });

  const openPdf = async () => {
    const res = await apiClient.get(`/reports/export-pdf?type=sales&${queryStr}`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
    window.open(url, '_blank');
  };

  const downloadExcel = async () => {
    const res = await apiClient.get(`/reports/export-excel?type=sales&${queryStr}`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sales-profit-report.xlsx';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  if (isLoading) return <LoadingState />;
  const s = salesRep?.summary || {};
  const p = medProfit?.summary || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales, Margin & Financial Reports"
        subtitle="Computed using historical purchase-price snapshots so price updates never skew past margins"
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

      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input type="date" className={inputCls} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <input type="date" className={inputCls} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          <select className={inputCls} value={granularity} onChange={(e) => setGranularity(e.target.value)}>
            <option value="daily">Daily Breakdown</option>
            <option value="monthly">Monthly Breakdown</option>
          </select>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <StatCard label="Total Sales" value={formatCurrency(s.grandTotal)} hint={`${s.invoiceCount || 0} invoices`} />
        <StatCard label="Gross Profit" value={formatCurrency(p.totalProfit)} tone="success" />
        <StatCard
          label="Customer Receivables"
          value={formatCurrency(outstanding?.totalReceivable)}
          tone={outstanding?.totalReceivable > 0 ? 'warning' : 'neutral'}
        />
        <StatCard
          label="Supplier Payables"
          value={formatCurrency(outstanding?.totalPayable)}
          tone={outstanding?.totalPayable > 0 ? 'warning' : 'neutral'}
        />
      </div>

      <Card title="Medicine-Wise Sales & Margin Report">
        <DataTable
          data={medProfit?.rows || []}
          emptyMessage="No sales data in selected period."
          columns={[
            { header: 'Medicine', render: (r) => r.medicineName },
            { header: 'Net Qty', align: 'right', render: (r) => r.unitsSold },
            { header: 'Gross Revenue', align: 'right', render: (r) => formatCurrency(r.grossRevenue) },
            { header: 'Tax', align: 'right', render: (r) => formatCurrency(r.taxCollected) },
            { header: 'Cost (Snapshot)', align: 'right', render: (r) => formatCurrency(r.totalCost) },
            { header: 'Gross Profit', align: 'right', render: (r) => <span className="text-emerald-700 font-medium">{formatCurrency(r.grossProfit)}</span> },
            { header: 'Margin %', align: 'right', render: (r) => `${Number(r.marginPercent || 0).toFixed(1)}%` },
          ]}
        />
      </Card>

      <Card title="Supplier-Wise Purchase Report">
        <DataTable
          data={supplierPurchases?.rows || []}
          emptyMessage="No confirmed purchases in selected period."
          columns={[
            { header: 'Supplier', render: (r) => r.supplierName },
            { header: 'Orders', align: 'right', render: (r) => r.purchaseCount },
            { header: 'Total Purchased', align: 'right', render: (r) => formatCurrency(r.totalAmount) },
            { header: 'Paid', align: 'right', render: (r) => formatCurrency(r.paidAmount) },
            { header: 'Due', align: 'right', render: (r) => formatCurrency(r.dueAmount) },
          ]}
        />
      </Card>
    </div>
  );
}
