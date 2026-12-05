import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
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
  FormField,
  inputCls,
  btnPrimaryCls,
} from '../components/ui/TableAndModals';

export function BatchDetailsPage() {
  const { id } = useParams();
  const { hasPermission } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['batch-detail', id],
    queryFn: async () => (await apiClient.get(`/batches/${id}`)).data.data,
  });

  const [form, setForm] = useState({ sellingPrice: 0, batchStatus: 'ACTIVE', notes: '' });

  useEffect(() => {
    if (data?.batch) {
      setForm({
        sellingPrice: data.batch.sellingPrice,
        batchStatus: data.batch.batchStatus,
        notes: data.batch.notes || '',
      });
    }
  }, [data]);

  const updateMutation = useMutation({
    mutationFn: async (payload) => apiClient.patch(`/batches/${id}`, payload),
    onSuccess: () => {
      toast.success('Batch updated');
      qc.invalidateQueries({ queryKey: ['batch-detail', id] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  if (isLoading) return <LoadingState />;
  if (error || !data?.batch) return <ErrorState message="Batch not found." />;

  const { batch, transactions } = data;
  const med = batch.medicineId || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Batch ${batch.batchNumber}`}
        subtitle={`${med.medicineName || ''} ${med.strength || ''} · Expires ${formatDate(batch.expiryDate)}`}
        actions={
          <Link to={`/medicines/${med._id}`} className="text-sm font-medium text-slate-700 hover:underline">
            View Medicine
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <StatCard label="Available Quantity" value={batch.availableQuantity} tone="success" />
        <StatCard label="Received Quantity" value={batch.quantityReceived} />
        <StatCard label="Purchase Price" value={formatCurrency(batch.purchasePrice)} />
        <StatCard label="Selling Price" value={formatCurrency(batch.sellingPrice)} />
      </div>

      {hasPermission(PERMISSIONS.BATCH_WRITE) && (
        <Card title="Batch Controls (Status & Pricing)" subtitle="Stock quantity changes must go through Stock Management or Billing">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateMutation.mutate(form);
            }}
            className="grid grid-cols-1 gap-4 sm:grid-cols-4 items-end"
          >
            <FormField label="Selling Price">
              <input
                type="number"
                step="0.01"
                min={0}
                className={inputCls}
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: Number(e.target.value) })}
              />
            </FormField>
            <FormField label="Batch Status">
              <select
                className={inputCls}
                value={form.batchStatus}
                onChange={(e) => setForm({ ...form, batchStatus: e.target.value })}
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="BLOCKED">BLOCKED</option>
                <option value="DAMAGED">DAMAGED</option>
                <option value="EXPIRED">EXPIRED</option>
              </select>
            </FormField>
            <FormField label="Notes">
              <input
                className={inputCls}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </FormField>
            <button type="submit" disabled={updateMutation.isPending} className={btnPrimaryCls}>
              {updateMutation.isPending ? 'Saving...' : 'Update Batch'}
            </button>
          </form>
        </Card>
      )}

      <Card title="Batch Stock Transaction Ledger">
        <DataTable
          data={transactions || []}
          emptyMessage="No stock transactions recorded for this batch."
          columns={[
            { header: 'Date', render: (t) => formatDateTime(t.timestamp) },
            { header: 'Type', render: (t) => <StatusBadge status={t.transactionType} /> },
            { header: 'Previous', align: 'right', render: (t) => t.previousStock },
            {
              header: 'Change',
              align: 'right',
              render: (t) => (
                <span className={t.quantity >= 0 ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'}>
                  {t.quantity > 0 ? `+${t.quantity}` : t.quantity}
                </span>
              ),
            },
            { header: 'New Stock', align: 'right', render: (t) => t.newStock },
            { header: 'Reference', render: (t) => t.referenceNumber || '-' },
            { header: 'Description', render: (t) => t.description },
            { header: 'By', render: (t) => t.performedBy?.name || 'System' },
          ]}
        />
      </Card>
    </div>
  );
}
