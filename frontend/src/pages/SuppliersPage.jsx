import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { formatCurrency } from '../utils/formatters';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import {
  DataTable,
  Pagination,
  LoadingState,
  Modal,
  FormField,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
} from '../components/ui/TableAndModals';

const EMPTY_FORM = {
  supplierName: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  gstin: '',
  drugLicenseNumber: '',
  paymentTerms: 'Net 30',
};

export function SuppliersPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const { data, isLoading } = useQuery({
    queryKey: ['suppliers', search, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      return (await apiClient.get(`/suppliers?${params.toString()}`)).data.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (payload) =>
      editing ? apiClient.put(`/suppliers/${editing._id}`, payload) : apiClient.post('/suppliers', payload),
    onSuccess: () => {
      toast.success(editing ? 'Supplier updated' : 'Supplier created');
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      setModalOpen(false);
      setEditing(null);
      setForm(EMPTY_FORM);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (s) => {
    setEditing(s);
    setForm({
      supplierName: s.supplierName || '',
      contactPerson: s.contactPerson || '',
      phone: s.phone || '',
      email: s.email || '',
      address: s.address || '',
      gstin: s.gstin || '',
      drugLicenseNumber: s.drugLicenseNumber || '',
      paymentTerms: s.paymentTerms || 'Net 30',
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers"
        subtitle="Manage pharmaceutical distributors, drug license numbers, GSTINs, and payable balances"
        actions={
          hasPermission(PERMISSIONS.SUPPLIER_WRITE) && (
            <button type="button" onClick={openCreate} className={btnPrimaryCls}>
              <Plus className="h-4 w-4" /> Add Supplier
            </button>
          )
        }
      />

      <Card
        actions={
          <input
            className={`${inputCls} w-64`}
            placeholder="Search supplier, phone, GSTIN..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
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
                  header: 'Supplier',
                  render: (s) => (
                    <Link to={`/suppliers/${s._id}`} className="font-medium text-slate-900 hover:underline">
                      {s.supplierName}
                    </Link>
                  ),
                },
                { header: 'Contact', render: (s) => s.contactPerson || '-' },
                { header: 'Phone', render: (s) => s.phone },
                { header: 'GSTIN', render: (s) => s.gstin || '-' },
                {
                  header: 'Outstanding',
                  align: 'right',
                  render: (s) => (
                    <span className={s.outstandingBalance > 0 ? 'text-amber-700 font-medium' : ''}>
                      {formatCurrency(s.outstandingBalance)}
                    </span>
                  ),
                },
                {
                  header: 'Status',
                  render: (s) => (
                    <StatusBadge status={s.isActive ? 'ACTIVE' : 'BLOCKED'} label={s.isActive ? 'Active' : 'Inactive'} />
                  ),
                },
                {
                  header: 'Actions',
                  align: 'right',
                  render: (s) => (
                    <div className="flex justify-end gap-2 text-xs">
                      <Link to={`/suppliers/${s._id}`} className="text-slate-700 hover:underline">
                        Details
                      </Link>
                      {hasPermission(PERMISSIONS.SUPPLIER_WRITE) && (
                        <button type="button" onClick={() => openEdit(s)} className="text-slate-700 hover:underline">
                          Edit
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Supplier' : 'Add Supplier'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate(form);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Supplier Name" required>
              <input
                required
                className={inputCls}
                value={form.supplierName}
                onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
              />
            </FormField>
            <FormField label="Contact Person">
              <input
                className={inputCls}
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              />
            </FormField>
            <FormField label="Phone" required>
              <input
                required
                className={inputCls}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </FormField>
            <FormField label="Email">
              <input
                type="email"
                className={inputCls}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </FormField>
            <FormField label="GSTIN">
              <input
                className={inputCls}
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value })}
              />
            </FormField>
            <FormField label="Drug License No">
              <input
                className={inputCls}
                value={form.drugLicenseNumber}
                onChange={(e) => setForm({ ...form, drugLicenseNumber: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Payment Terms">
            <input
              className={inputCls}
              value={form.paymentTerms}
              onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
            />
          </FormField>
          <FormField label="Address">
            <textarea
              rows={2}
              className={inputCls}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saveMutation.isPending} className={btnPrimaryCls}>
              {saveMutation.isPending ? 'Saving...' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
