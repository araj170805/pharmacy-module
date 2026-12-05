import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { formatCurrency, formatDate } from '../utils/formatters';
import { Card, PageHeader, StatCard, StatusBadge } from '../components/ui/Common';
import { DataTable, LoadingState, ErrorState, btnPrimaryCls } from '../components/ui/TableAndModals';

export function SupplierDetailsPage() {
  const { id } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ['supplier-detail', id],
    queryFn: async () => (await apiClient.get(`/suppliers/${id}`)).data.data,
  });

  if (isLoading) return <LoadingState />;
  if (error || !data?.supplier) return <ErrorState message="Supplier not found." />;

  const { supplier, purchases } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={supplier.supplierName}
        subtitle={`${supplier.phone} · ${supplier.email || 'No email'} · Terms: ${supplier.paymentTerms}`}
        actions={
          <Link to="/purchases/new" className={btnPrimaryCls}>
            New Purchase Order
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Outstanding Balance"
          value={formatCurrency(supplier.outstandingBalance)}
          tone={supplier.outstandingBalance > 0 ? 'warning' : 'success'}
        />
        <StatCard label="Total Purchases" value={purchases?.length || 0} />
        <StatCard label="GSTIN" value={supplier.gstin || 'N/A'} />
      </div>

      <Card title="Supplier Profile">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-sm">
          <div><span className="text-xs text-slate-500 block">Contact Person</span>{supplier.contactPerson || '-'}</div>
          <div><span className="text-xs text-slate-500 block">Drug License No</span>{supplier.drugLicenseNumber || '-'}</div>
          <div><span className="text-xs text-slate-500 block">Address</span>{supplier.address || '-'}</div>
        </div>
      </Card>

      <Card title="Purchase History">
        <DataTable
          data={purchases || []}
          emptyMessage="No purchases recorded for this supplier."
          columns={[
            { header: 'PO Number', render: (p) => <span className="font-mono text-xs">{p.purchaseNumber}</span> },
            { header: 'Supplier Inv', render: (p) => p.supplierInvoiceNumber },
            { header: 'Date', render: (p) => formatDate(p.purchaseDate) },
            { header: 'Grand Total', align: 'right', render: (p) => formatCurrency(p.grandTotal) },
            { header: 'Due', align: 'right', render: (p) => formatCurrency(p.dueAmount) },
            { header: 'Status', render: (p) => <StatusBadge status={p.purchaseStatus} /> },
            { header: 'Payment', render: (p) => <StatusBadge status={p.paymentStatus} /> },
          ]}
        />
      </Card>
    </div>
  );
}
