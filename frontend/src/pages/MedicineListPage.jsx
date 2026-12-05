import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { formatCurrency, formatDate } from '../utils/formatters';
import { PageHeader, StatusBadge, Card } from '../components/ui/Common';
import {
  DataTable,
  Pagination,
  LoadingState,
  ConfirmDialog,
  inputCls,
  btnPrimaryCls,
} from '../components/ui/TableAndModals';

export function MedicineListPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [filters, setFilters] = useState({
    search: '',
    category: '',
    dosageForm: '',
    stockStatus: '',
    status: 'active',
    page: 1,
  });
  const [toggleTarget, setToggleTarget] = useState(null);

  const { data: options } = useQuery({
    queryKey: ['medicine-filter-options'],
    queryFn: async () => (await apiClient.get('/medicines/filters/options')).data.data,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['medicines-list', filters],
    queryFn: async () => {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== '' && v != null) params.set(k, String(v));
      });
      params.set('limit', '15');
      return (await apiClient.get(`/medicines?${params.toString()}`)).data.data;
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, isActive }) =>
      apiClient.patch(`/medicines/${id}/status`, { isActive }),
    onSuccess: () => {
      toast.success('Medicine status updated');
      qc.invalidateQueries({ queryKey: ['medicines-list'] });
      setToggleTarget(null);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Medicine Catalog"
        subtitle="Manage medicine formulations, strengths, reorder levels, and batch availability"
        actions={
          hasPermission(PERMISSIONS.MEDICINE_WRITE) && (
            <Link to="/medicines/new" className={btnPrimaryCls}>
              <Plus className="h-4 w-4" /> Add Medicine
            </Link>
          )
        }
      />

      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 mb-4">
          <div className="relative lg:col-span-2">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              className={`${inputCls} pl-9`}
              placeholder="Search name, generic, brand, barcode, batch..."
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
            />
          </div>
          <select
            className={inputCls}
            value={filters.category}
            onChange={(e) => setFilters({ ...filters, category: e.target.value, page: 1 })}
          >
            <option value="">All Categories</option>
            {(options?.categories || []).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            className={inputCls}
            value={filters.stockStatus}
            onChange={(e) => setFilters({ ...filters, stockStatus: e.target.value, page: 1 })}
          >
            <option value="">All Stock States</option>
            <option value="in_stock">In Stock</option>
            <option value="low_stock">Low Stock</option>
            <option value="out_of_stock">Out of Stock</option>
            <option value="expiring_soon">Expiring Soon</option>
            <option value="expired">Has Expired Stock</option>
          </select>
          <select
            className={inputCls}
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
          >
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
            <option value="all">All Medicines</option>
          </select>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : (
          <>
            <DataTable
              data={data?.items || []}
              columns={[
                {
                  header: 'Medicine',
                  render: (r) => (
                    <div>
                      <Link to={`/medicines/${r._id}`} className="font-medium text-slate-900 hover:underline">
                        {r.medicineName}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {r.genericName || r.brandName || '-'} · {r.dosageForm} {r.strength}
                      </div>
                    </div>
                  ),
                },
                { header: 'Category', render: (r) => r.category },
                { header: 'Manufacturer', render: (r) => r.manufacturer },
                {
                  header: 'Available Stock',
                  align: 'right',
                  render: (r) => {
                    const status =
                      r.availableStock === 0
                        ? 'OUT_OF_STOCK'
                        : r.availableStock <= r.reorderLevel
                          ? 'LOW_STOCK'
                          : 'IN_STOCK';
                    return (
                      <div className="flex items-center justify-end gap-2">
                        <span className="font-medium">{r.availableStock}</span>
                        <StatusBadge
                          status={status}
                          label={status === 'IN_STOCK' ? 'OK' : status === 'LOW_STOCK' ? 'Low' : 'Out'}
                        />
                      </div>
                    );
                  },
                },
                {
                  header: 'Nearest Expiry',
                  render: (r) => (r.nearestExpiryDate ? formatDate(r.nearestExpiryDate) : '-'),
                },
                {
                  header: 'Price Range',
                  align: 'right',
                  render: (r) =>
                    r.minSellingPrice != null
                      ? formatCurrency(r.minSellingPrice)
                      : '-',
                },
                {
                  header: 'Actions',
                  align: 'right',
                  render: (r) => (
                    <div className="flex justify-end gap-2 text-xs">
                      <Link to={`/medicines/${r._id}`} className="text-slate-700 hover:underline font-medium">
                        View
                      </Link>
                      {hasPermission(PERMISSIONS.MEDICINE_WRITE) && (
                        <Link to={`/medicines/${r._id}/edit`} className="text-slate-700 hover:underline font-medium">
                          Edit
                        </Link>
                      )}
                      {hasPermission(PERMISSIONS.MEDICINE_DEACTIVATE) && (
                        <button
                          type="button"
                          onClick={() => setToggleTarget(r)}
                          className={r.isActive ? 'text-rose-600 hover:underline' : 'text-emerald-700 hover:underline'}
                        >
                          {r.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
            <Pagination
              pagination={data?.pagination}
              onPageChange={(p) => setFilters({ ...filters, page: p })}
            />
          </>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={() =>
          toggleMutation.mutate({ id: toggleTarget._id, isActive: !toggleTarget.isActive })
        }
        loading={toggleMutation.isPending}
        title={toggleTarget?.isActive ? 'Deactivate Medicine' : 'Activate Medicine'}
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Activate'}
        tone={toggleTarget?.isActive ? 'danger' : 'primary'}
        message={
          toggleTarget?.isActive
            ? `Deactivating "${toggleTarget?.medicineName}" prevents it from being billed while preserving all historical batches and invoices.`
            : `Reactivate "${toggleTarget?.medicineName}" for billing and purchases?`
        }
      />
    </div>
  );
}
