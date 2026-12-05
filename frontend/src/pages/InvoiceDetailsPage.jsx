import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Printer, CreditCard } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { formatCurrency, formatDate, formatDateTime } from '../utils/formatters';
import { Card, PageHeader, StatCard, StatusBadge } from '../components/ui/Common';
import {
  DataTable,
  LoadingState,
  ErrorState,
  Modal,
  FormField,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
} from '../components/ui/TableAndModals';

export function InvoiceDetailsPage() {
  const { id } = useParams();
  const { hasPermission } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ amount: 0, paymentMethod: 'CASH', transactionReference: '' });

  const { data, isLoading, error } = useQuery({
    queryKey: ['invoice-detail', id],
    queryFn: async () => (await apiClient.get(`/billing/sales/${id}`)).data.data,
  });

  const payMutation = useMutation({
    mutationFn: async (payload) => apiClient.post('/payments', payload),
    onSuccess: () => {
      toast.success('Payment recorded');
      qc.invalidateQueries({ queryKey: ['invoice-detail', id] });
      setPayOpen(false);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const handleDownloadPdf = async () => {
    const res = await apiClient.get(`/billing/sales/${id}/invoice-pdf`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
    window.open(url, '_blank');
  };

  if (isLoading) return <LoadingState />;
  if (error || !data?.sale) return <ErrorState message="Invoice not found." />;

  const { sale, payments } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Invoice ${sale.invoiceNumber}`}
        subtitle={`Customer: ${sale.customerName} (${sale.customerPhone || 'No phone'}) · ${formatDateTime(sale.createdAt)}`}
        actions={
          <>
            <button type="button" onClick={handleDownloadPdf} className={btnSecondaryCls}>
              <Printer className="h-4 w-4" /> Print PDF Invoice
            </button>
            {sale.dueAmount > 0 && hasPermission(PERMISSIONS.PAYMENT_WRITE) && (
              <button
                type="button"
                onClick={() => {
                  setPayForm({ amount: sale.dueAmount, paymentMethod: 'CASH', transactionReference: '' });
                  setPayOpen(true);
                }}
                className={btnPrimaryCls}
              >
                <CreditCard className="h-4 w-4" /> Collect Due ({formatCurrency(sale.dueAmount)})
              </button>
            )}
            <Link to="/returns" className={btnSecondaryCls}>
              Process Return
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <StatCard label="Grand Total" value={formatCurrency(sale.grandTotal)} />
        <StatCard label="Paid Amount" value={formatCurrency(sale.paidAmount)} tone="success" />
        <StatCard
          label="Balance Due"
          value={formatCurrency(sale.dueAmount)}
          tone={sale.dueAmount > 0 ? 'warning' : 'neutral'}
        />
        <StatCard label="Payment Status" value={sale.paymentStatus} />
      </div>

      <Card title="Billed Line Items (Historical Price Snapshots)">
        <DataTable
          data={sale.items || []}
          columns={[
            { header: 'Medicine', render: (i) => i.medicineName },
            { header: 'Batch', render: (i) => <span className="font-mono text-xs">{i.batchNumber}</span> },
            { header: 'Expiry', render: (i) => formatDate(i.expiryDateSnapshot) },
            { header: 'Qty', align: 'right', render: (i) => `${i.quantity}${i.returnedQuantity ? ` (-${i.returnedQuantity} ret)` : ''}` },
            { header: 'Unit Price', align: 'right', render: (i) => formatCurrency(i.unitPrice) },
            { header: 'Tax', align: 'right', render: (i) => formatCurrency(i.taxAmount) },
            { header: 'Line Total', align: 'right', render: (i) => <span className="font-medium">{formatCurrency(i.lineTotal)}</span> },
            {
              header: 'Batch Selection',
              render: (i) =>
                i.wasFefoSuggested ? (
                  <StatusBadge status="ACTIVE" label="FEFO" />
                ) : (
                  <StatusBadge status="WARNING" label={`Override: ${i.batchOverrideReason}`} />
                ),
            },
          ]}
        />
      </Card>

      <Card title="Payment History">
        <DataTable
          data={payments || []}
          emptyMessage="No payments recorded for this invoice."
          columns={[
            { header: 'Payment No', render: (p) => <span className="font-mono text-xs">{p.paymentNumber}</span> },
            { header: 'Date', render: (p) => formatDateTime(p.paymentDate) },
            { header: 'Method', render: (p) => p.paymentMethod },
            { header: 'Reference', render: (p) => p.transactionReference || '-' },
            { header: 'Amount', align: 'right', render: (p) => formatCurrency(p.amount) },
            { header: 'Status', render: (p) => <StatusBadge status={p.paymentStatus} /> },
            { header: 'Received By', render: (p) => p.receivedBy?.name || '-' },
          ]}
        />
      </Card>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Collect Invoice Balance">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            payMutation.mutate({
              referenceType: 'SALE',
              referenceId: sale._id,
              ...payForm,
            });
          }}
          className="space-y-3"
        >
          <FormField label={`Amount (Due: ${formatCurrency(sale.dueAmount)})`} required>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={sale.dueAmount}
              required
              className={inputCls}
              value={payForm.amount}
              onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })}
            />
          </FormField>
          <FormField label="Payment Method" required>
            <select
              className={inputCls}
              value={payForm.paymentMethod}
              onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="CARD">Card</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          </FormField>
          <FormField label="Transaction Reference">
            <input
              className={inputCls}
              value={payForm.transactionReference}
              onChange={(e) => setPayForm({ ...payForm, transactionReference: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={payMutation.isPending} className={btnPrimaryCls}>Record Payment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
