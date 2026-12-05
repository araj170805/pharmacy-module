import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, CheckCircle2, CreditCard, XCircle } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { formatCurrency, formatDate } from '../utils/formatters';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import {
  DataTable,
  Pagination,
  LoadingState,
  Modal,
  FormField,
  ConfirmDialog,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
} from '../components/ui/TableAndModals';

export function PurchasesPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [purchaseStatus, setPurchaseStatus] = useState('');
  const [page, setPage] = useState(1);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState({ amount: 0, paymentMethod: 'BANK_TRANSFER', transactionReference: '' });

  const { data, isLoading } = useQuery({
    queryKey: ['purchases-list', search, purchaseStatus, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      if (purchaseStatus) params.set('purchaseStatus', purchaseStatus);
      return (await apiClient.get(`/purchases?${params.toString()}`)).data.data;
    },
  });

  const confirmMutation = useMutation({
    mutationFn: async (id) => apiClient.post(`/purchases/${id}/confirm`, {}),
    onSuccess: () => {
      toast.success('Purchase confirmed and stock batches updated');
      qc.invalidateQueries({ queryKey: ['purchases-list'] });
      qc.invalidateQueries({ queryKey: ['inventory-dashboard'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      setConfirmTarget(null);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const cancelMutation = useMutation({
    mutationFn: async ({ id, reason }) => apiClient.post(`/purchases/${id}/cancel`, { reason }),
    onSuccess: () => {
      toast.success('Purchase cancelled');
      qc.invalidateQueries({ queryKey: ['purchases-list'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      setCancelTarget(null);
      setCancelReason('');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const payMutation = useMutation({
    mutationFn: async (payload) => apiClient.post('/payments', payload),
    onSuccess: () => {
      toast.success('Supplier payment recorded');
      qc.invalidateQueries({ queryKey: ['purchases-list'] });
      setPayTarget(null);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Management"
        subtitle="Confirm supplier invoices to generate batches and update stock atomically"
        actions={
          hasPermission(PERMISSIONS.PURCHASE_WRITE) && (
            <Link to="/purchases/new" className={btnPrimaryCls}>
              <Plus className="h-4 w-4" /> Create Purchase
            </Link>
          )
        }
      />

      <Card
        actions={
          <div className="flex gap-2">
            <input
              className={`${inputCls} w-56`}
              placeholder="Search PO or invoice no..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <select
              className={`${inputCls} w-36`}
              value={purchaseStatus}
              onChange={(e) => {
                setPurchaseStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">DRAFT</option>
              <option value="CONFIRMED">CONFIRMED</option>
              <option value="CANCELLED">CANCELLED</option>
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
                { header: 'PO Number', render: (p) => <span className="font-mono text-xs font-medium">{p.purchaseNumber}</span> },
                { header: 'Supplier', render: (p) => p.supplierId?.supplierName || '-' },
                { header: 'Supplier Inv', render: (p) => p.supplierInvoiceNumber },
                { header: 'Date', render: (p) => formatDate(p.purchaseDate) },
                { header: 'Grand Total', align: 'right', render: (p) => formatCurrency(p.grandTotal) },
                { header: 'Due', align: 'right', render: (p) => formatCurrency(p.dueAmount) },
                { header: 'PO Status', render: (p) => <StatusBadge status={p.purchaseStatus} /> },
                { header: 'Payment', render: (p) => <StatusBadge status={p.paymentStatus} /> },
                {
                  header: 'Actions',
                  align: 'right',
                  render: (p) => (
                    <div className="flex justify-end gap-2 text-xs">
                      {p.purchaseStatus === 'DRAFT' && hasPermission(PERMISSIONS.PURCHASE_CONFIRM) && (
                        <button
                          type="button"
                          onClick={() => setConfirmTarget(p)}
                          className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Confirm
                        </button>
                      )}
                      {p.purchaseStatus === 'CONFIRMED' && p.dueAmount > 0 && hasPermission(PERMISSIONS.PAYMENT_WRITE) && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(p);
                            setPayForm({ amount: p.dueAmount, paymentMethod: 'BANK_TRANSFER', transactionReference: '' });
                          }}
                          className="inline-flex items-center gap-1 text-slate-700 hover:underline font-medium"
                        >
                          <CreditCard className="h-3.5 w-3.5" /> Pay
                        </button>
                      )}
                      {p.purchaseStatus !== 'CANCELLED' && hasPermission(PERMISSIONS.PURCHASE_WRITE) && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(p)}
                          className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
            <Pagination pagination={data?.pagination} onPageChange={setPage} />
          </>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={() => confirmMutation.mutate(confirmTarget._id)}
        loading={confirmMutation.isPending}
        tone="primary"
        title="Confirm Purchase Order"
        confirmLabel="Confirm & Add Stock"
        message={`Confirm ${confirmTarget?.purchaseNumber} (${confirmTarget?.items?.length} item(s))? This will immediately create/update batches and record stock ledger transactions.`}
      />

      <Modal open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} title={`Cancel ${cancelTarget?.purchaseNumber}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            cancelMutation.mutate({ id: cancelTarget._id, reason: cancelReason });
          }}
          className="space-y-4"
        >
          <FormField label="Cancellation Reason" required>
            <input
              required
              minLength={3}
              className={inputCls}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCancelTarget(null)} className={btnSecondaryCls}>
              Close
            </button>
            <button type="submit" disabled={cancelMutation.isPending} className="rounded-md bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700">
              Cancel Purchase
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Record Payment for ${payTarget?.purchaseNumber}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            payMutation.mutate({
              referenceType: 'PURCHASE',
              referenceId: payTarget._id,
              ...payForm,
            });
          }}
          className="space-y-3"
        >
          <FormField label={`Amount (Max Due: ${formatCurrency(payTarget?.dueAmount)})`} required>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={payTarget?.dueAmount}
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
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="UPI">UPI</option>
              <option value="CASH">Cash</option>
              <option value="CARD">Card</option>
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
            <button type="button" onClick={() => setPayTarget(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={payMutation.isPending} className={btnPrimaryCls}>Record Payment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
