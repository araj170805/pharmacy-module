import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { formatDate, formatDateTime } from '../utils/formatters';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import {
  DataTable,
  FormField,
  LoadingState,
  inputCls,
  btnPrimaryCls,
} from '../components/ui/TableAndModals';

export function StockManagementPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [adjustmentType, setAdjustmentType] = useState('PHYSICAL_VERIFICATION');
  const [newQuantity, setNewQuantity] = useState('');
  const [reason, setReason] = useState('');

  const { data: batchesRes, isLoading } = useQuery({
    queryKey: ['batches-for-adjustment'],
    queryFn: async () => (await apiClient.get('/batches?limit=100')).data.data,
  });

  const { data: adjRes } = useQuery({
    queryKey: ['stock-adjustments'],
    queryFn: async () => (await apiClient.get('/inventory/adjustments?limit=25')).data.data,
  });

  const selectedBatch = (batchesRes?.items || []).find((b) => b._id === selectedBatchId);

  const adjustMutation = useMutation({
    mutationFn: async (payload) => apiClient.post('/inventory/adjustments', payload),
    onSuccess: () => {
      toast.success('Stock adjustment recorded and audited');
      qc.invalidateQueries({ queryKey: ['batches-for-adjustment'] });
      qc.invalidateQueries({ queryKey: ['stock-adjustments'] });
      qc.invalidateQueries({ queryKey: ['inventory-dashboard'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      setReason('');
      setNewQuantity('');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  if (isLoading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock Management & Adjustments"
        subtitle="All manual stock corrections, damaged stock write-offs, and physical verifications require a documented reason"
      />

      {hasPermission(PERMISSIONS.STOCK_ADJUST) && (
        <Card title="Record Stock Adjustment">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              adjustMutation.mutate({
                batchId: selectedBatchId,
                adjustmentType,
                newQuantity: Number(newQuantity),
                reason,
              });
            }}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 items-end"
          >
            <FormField label="Select Medicine Batch" required>
              <select
                required
                className={inputCls}
                value={selectedBatchId}
                onChange={(e) => {
                  const bId = e.target.value;
                  setSelectedBatchId(bId);
                  const b = (batchesRes?.items || []).find((x) => x._id === bId);
                  if (b) setNewQuantity(String(b.availableQuantity));
                }}
              >
                <option value="">-- Choose Batch --</option>
                {(batchesRes?.items || []).map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.medicineId?.medicineName} · {b.batchNumber} (Qty: {b.availableQuantity}, Exp: {formatDate(b.expiryDate)})
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Adjustment Type" required>
              <select
                className={inputCls}
                value={adjustmentType}
                onChange={(e) => setAdjustmentType(e.target.value)}
              >
                <option value="PHYSICAL_VERIFICATION">Physical Verification</option>
                <option value="DAMAGED">Damaged Stock</option>
                <option value="MISSING">Missing Stock</option>
                <option value="EXPIRED">Expired Write-off</option>
                <option value="MANUAL_CORRECTION">Manual Correction</option>
                <option value="OPENING_STOCK">Opening Stock</option>
              </select>
            </FormField>

            <FormField
              label={`New Available Qty ${selectedBatch ? `(Current: ${selectedBatch.availableQuantity})` : ''}`}
              required
            >
              <input
                type="number"
                min={0}
                required
                className={inputCls}
                value={newQuantity}
                onChange={(e) => setNewQuantity(e.target.value)}
              />
            </FormField>

            <FormField label="Mandatory Reason" required>
              <input
                required
                minLength={3}
                className={inputCls}
                placeholder="e.g. Broken vials found during audit"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </FormField>

            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <button type="submit" disabled={adjustMutation.isPending} className={btnPrimaryCls}>
                {adjustMutation.isPending ? 'Recording...' : 'Submit Stock Adjustment'}
              </button>
            </div>
          </form>
        </Card>
      )}

      <Card title="Recent Stock Adjustments">
        <DataTable
          data={adjRes?.items || []}
          emptyMessage="No stock adjustments recorded yet."
          columns={[
            { header: 'Adj No', render: (a) => <span className="font-mono text-xs">{a.adjustmentNumber}</span> },
            { header: 'Medicine', render: (a) => a.medicineId?.medicineName || '-' },
            { header: 'Batch', render: (a) => a.batchId?.batchNumber || '-' },
            { header: 'Type', render: (a) => <StatusBadge status={a.adjustmentType} /> },
            { header: 'Prev Qty', align: 'right', render: (a) => a.previousQuantity },
            { header: 'New Qty', align: 'right', render: (a) => a.adjustedQuantity },
            {
              header: 'Delta',
              align: 'right',
              render: (a) => (
                <span className={a.quantityDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                  {a.quantityDelta > 0 ? `+${a.quantityDelta}` : a.quantityDelta}
                </span>
              ),
            },
            { header: 'Reason', render: (a) => a.reason },
            { header: 'By / Date', render: (a) => `${a.performedBy?.name || '-'} · ${formatDateTime(a.createdAt)}` },
          ]}
        />
      </Card>
    </div>
  );
}
