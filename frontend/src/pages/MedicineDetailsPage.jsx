import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { formatCurrency, formatDate } from '../utils/formatters';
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

export function MedicineDetailsPage() {
  const { id } = useParams();
  const { hasPermission } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchForm, setBatchForm] = useState({
    batchNumber: '',
    manufacturingDate: '',
    expiryDate: '',
    quantityReceived: 0,
    purchasePrice: 0,
    sellingPrice: 0,
    mrp: '',
    supplierId: '',
    notes: '',
  });

  const { data: med, isLoading, error } = useQuery({
    queryKey: ['medicine-detail', id],
    queryFn: async () => (await apiClient.get(`/medicines/${id}`)).data.data,
  });

  const { data: suppliersRes } = useQuery({
    queryKey: ['suppliers-dropdown'],
    queryFn: async () => (await apiClient.get('/suppliers?limit=100&isActive=true')).data.data,
    enabled: batchModalOpen,
  });

  const addBatchMutation = useMutation({
    mutationFn: async (payload) => apiClient.post('/batches', { ...payload, medicineId: id }),
    onSuccess: () => {
      toast.success('Batch added with opening stock transaction');
      qc.invalidateQueries({ queryKey: ['medicine-detail', id] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      setBatchModalOpen(false);
      setBatchForm({
        batchNumber: '',
        manufacturingDate: '',
        expiryDate: '',
        quantityReceived: 0,
        purchasePrice: 0,
        sellingPrice: 0,
        mrp: '',
        supplierId: '',
        notes: '',
      });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  if (isLoading) return <LoadingState />;
  if (error || !med) return <ErrorState message="Medicine not found." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${med.medicineName} ${med.strength || ''}`}
        subtitle={`${med.genericName || 'No generic'} · ${med.dosageForm} · ${med.manufacturer}`}
        actions={
          <>
            {hasPermission(PERMISSIONS.MEDICINE_WRITE) && (
              <Link to={`/medicines/${id}/edit`} className={btnSecondaryCls}>
                <Edit className="h-4 w-4" /> Edit Medicine
              </Link>
            )}
            {hasPermission(PERMISSIONS.BATCH_WRITE) && (
              <button type="button" onClick={() => setBatchModalOpen(true)} className={btnPrimaryCls}>
                <Plus className="h-4 w-4" /> Add Batch
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <StatCard label="Usable Stock" value={med.availableStock ?? 0} tone="success" />
        <StatCard label="Active Batches" value={med.usableBatchesCount ?? 0} />
        <StatCard
          label="Expired Stock"
          value={med.expiredStock ?? 0}
          tone={med.expiredStock > 0 ? 'danger' : 'neutral'}
        />
        <StatCard label="Reorder Level" value={med.reorderLevel ?? 0} />
      </div>

      <Card title="Catalog Specifications">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-sm">
          <div><span className="text-xs text-slate-500 block">Category</span>{med.category}</div>
          <div><span className="text-xs text-slate-500 block">Pack / Unit</span>{med.packSize} / {med.unit}</div>
          <div><span className="text-xs text-slate-500 block">Barcode</span>{med.barcode || '-'}</div>
          <div><span className="text-xs text-slate-500 block">HSN / GST</span>{med.hsnCode || '-'} / {med.gstRate}%</div>
          <div><span className="text-xs text-slate-500 block">Prescription Required</span>{med.prescriptionRequired ? 'Yes (RX)' : 'No'}</div>
          <div><span className="text-xs text-slate-500 block">Status</span><StatusBadge status={med.isActive ? 'ACTIVE' : 'BLOCKED'} label={med.isActive ? 'Active' : 'Inactive'} /></div>
        </div>
      </Card>

      <Card title="Batches (Sorted by Earliest Expiry - FEFO)">
        <DataTable
          data={med.batches || []}
          emptyMessage="No batches created for this medicine yet."
          columns={[
            {
              header: 'Batch No',
              render: (b) => (
                <Link to={`/batches/${b._id}`} className="font-mono text-xs font-medium text-slate-900 hover:underline">
                  {b.batchNumber}
                </Link>
              ),
            },
            { header: 'Expiry Date', render: (b) => formatDate(b.expiryDate) },
            { header: 'Received', align: 'right', render: (b) => b.quantityReceived },
            { header: 'Available', align: 'right', render: (b) => <span className="font-semibold">{b.availableQuantity}</span> },
            { header: 'Purchase Price', align: 'right', render: (b) => formatCurrency(b.purchasePrice) },
            { header: 'Selling Price', align: 'right', render: (b) => formatCurrency(b.sellingPrice) },
            { header: 'Supplier', render: (b) => b.supplierId?.supplierName || '-' },
            { header: 'Status', render: (b) => <StatusBadge status={b.batchStatus} /> },
          ]}
        />
      </Card>

      <Modal open={batchModalOpen} onClose={() => setBatchModalOpen(false)} title="Add Medicine Batch">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addBatchMutation.mutate({
              ...batchForm,
              mrp: batchForm.mrp === '' ? undefined : Number(batchForm.mrp),
              supplierId: batchForm.supplierId || null,
            });
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Batch Number" required>
              <input
                required
                className={inputCls}
                value={batchForm.batchNumber}
                onChange={(e) => setBatchForm({ ...batchForm, batchNumber: e.target.value })}
              />
            </FormField>
            <FormField label="Opening Quantity" required>
              <input
                type="number"
                min={0}
                required
                className={inputCls}
                value={batchForm.quantityReceived}
                onChange={(e) => setBatchForm({ ...batchForm, quantityReceived: Number(e.target.value) })}
              />
            </FormField>
            <FormField label="Manufacturing Date">
              <input
                type="date"
                className={inputCls}
                value={batchForm.manufacturingDate}
                onChange={(e) => setBatchForm({ ...batchForm, manufacturingDate: e.target.value })}
              />
            </FormField>
            <FormField label="Expiry Date" required>
              <input
                type="date"
                required
                className={inputCls}
                value={batchForm.expiryDate}
                onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })}
              />
            </FormField>
            <FormField label="Purchase Price" required>
              <input
                type="number"
                step="0.01"
                min={0}
                required
                className={inputCls}
                value={batchForm.purchasePrice}
                onChange={(e) => setBatchForm({ ...batchForm, purchasePrice: Number(e.target.value) })}
              />
            </FormField>
            <FormField label="Selling Price" required>
              <input
                type="number"
                step="0.01"
                min={0}
                required
                className={inputCls}
                value={batchForm.sellingPrice}
                onChange={(e) => setBatchForm({ ...batchForm, sellingPrice: Number(e.target.value) })}
              />
            </FormField>
          </div>
          <FormField label="Supplier (optional)">
            <select
              className={inputCls}
              value={batchForm.supplierId}
              onChange={(e) => setBatchForm({ ...batchForm, supplierId: e.target.value })}
            >
              <option value="">-- Select Supplier --</option>
              {(suppliersRes?.items || []).map((s) => (
                <option key={s._id} value={s._id}>{s.supplierName}</option>
              ))}
            </select>
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBatchModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={addBatchMutation.isPending} className={btnPrimaryCls}>
              {addBatchMutation.isPending ? 'Saving...' : 'Create Batch'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
