import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import { DataTable, Pagination, LoadingState, inputCls } from '../components/ui/TableAndModals';

export function SalesHistoryPage() {
  const [search, setSearch] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['sales-history', search, paymentStatus, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      if (paymentStatus) params.set('paymentStatus', paymentStatus);
      return (await apiClient.get(`/billing/sales?${params.toString()}`)).data.data;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales & Invoice History"
        subtitle="Search previous pharmacy bills, payment statuses, and printable invoices"
      />

      <Card
        actions={
          <div className="flex gap-2">
            <input
              className={`${inputCls} w-60`}
              placeholder="Search invoice, customer, phone..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <select
              className={`${inputCls} w-36`}
              value={paymentStatus}
              onChange={(e) => {
                setPaymentStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Payments</option>
              <option value="PAID">PAID</option>
              <option value="PARTIAL">PARTIAL</option>
              <option value="UNPAID">UNPAID</option>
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
              columns={[
                {
                  header: 'Invoice No',
                  render: (s) => (
                    <Link to={`/billing/invoices/${s._id}`} className="font-mono text-xs font-medium text-slate-900 hover:underline">
                      {s.invoiceNumber}
                    </Link>
                  ),
                },
                { header: 'Date', render: (s) => formatDateTime(s.createdAt) },
                { header: 'Customer', render: (s) => `${s.customerName}${s.customerPhone ? ` (${s.customerPhone})` : ''}` },
                { header: 'Total', align: 'right', render: (s) => formatCurrency(s.grandTotal) },
                { header: 'Paid', align: 'right', render: (s) => formatCurrency(s.paidAmount) },
                { header: 'Due', align: 'right', render: (s) => formatCurrency(s.dueAmount) },
                { header: 'Payment', render: (s) => <StatusBadge status={s.paymentStatus} /> },
                { header: 'Sale Status', render: (s) => <StatusBadge status={s.saleStatus} /> },
                {
                  header: 'Action',
                  align: 'right',
                  render: (s) => (
                    <Link to={`/billing/invoices/${s._id}`} className="text-xs font-medium text-slate-700 hover:underline">
                      Open Invoice
                    </Link>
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
