import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, Barcode, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { formatCurrency, formatDate } from '../utils/formatters';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import {
  Modal,
  FormField,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
} from '../components/ui/TableAndModals';

function createIdempotencyKey() {
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function BillingPosPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountPercent, setDiscountPercent] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paidAmount, setPaidAmount] = useState('');
  const [transactionReference, setTransactionReference] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [overrideBatches, setOverrideBatches] = useState([]);
  const [overrideForm, setOverrideForm] = useState({ batchId: '', reason: '' });

  const { data: searchRes } = useQuery({
    queryKey: ['pos-medicine-search', search],
    queryFn: async () => {
      const params = new URLSearchParams({ status: 'active', stockStatus: 'in_stock', limit: '12' });
      if (search) params.set('search', search);
      return (await apiClient.get(`/medicines?${params.toString()}`)).data.data;
    },
  });

  useEffect(() => {
    if (cart.length === 0) {
      setPreview(null);
      setPreviewError('');
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.post('/billing/preview-fefo', {
          discountPercent: Number(discountPercent || 0),
          items: cart.map((c) => ({
            medicineId: c.medicineId,
            quantity: Number(c.quantity),
            overrideBatchId: c.overrideBatchId || null,
            overrideReason: c.overrideReason || '',
          })),
        });
        setPreview(res.data.data);
        setPreviewError('');
      } catch (err) {
        setPreviewError(getApiErrorMessage(err, 'Unable to allocate FEFO stock'));
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [cart, discountPercent]);

  const addMedicineToCart = (med) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.medicineId === med._id && !i.overrideBatchId);
      if (existing) {
        return prev.map((i) =>
          i.medicineId === med._id && !i.overrideBatchId
            ? { ...i, quantity: Math.min(med.availableStock, i.quantity + 1) }
            : i
        );
      }
      return [
        ...prev,
        {
          medicineId: med._id,
          medicineName: med.medicineName,
          dosageForm: med.dosageForm,
          strength: med.strength,
          availableStock: med.availableStock,
          quantity: 1,
          overrideBatchId: null,
          overrideReason: '',
        },
      ];
    });
  };

  const handleBarcodeLookup = async (e) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;
    try {
      const res = await apiClient.get(`/medicines/barcode/${encodeURIComponent(barcodeInput.trim())}`);
      const med = res.data.data;
      if (med.availableStock <= 0) {
        toast.warning(`${med.medicineName} is currently out of stock`);
      } else {
        addMedicineToCart(med);
      }
      setBarcodeInput('');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Barcode not found'));
    }
  };

  const openBatchOverride = async (cartItem) => {
    try {
      const res = await apiClient.get(`/medicines/${cartItem.medicineId}/availability`);
      setOverrideBatches(res.data.data.eligibleBatches || []);
      setOverrideTarget(cartItem);
      setOverrideForm({
        batchId: cartItem.overrideBatchId || res.data.data.suggestedFefoBatchId || '',
        reason: cartItem.overrideReason || '',
      });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const confirmSaleMutation = useMutation({
    mutationFn: async () =>
      apiClient.post('/billing/sales', {
        idempotencyKey,
        customerName: customerName || 'Walk-in Customer',
        customerPhone,
        discountPercent: Number(discountPercent || 0),
        paymentMethod,
        paidAmount: paidAmount === '' ? preview?.grandTotal : Number(paidAmount),
        transactionReference,
        items: cart.map((c) => ({
          medicineId: c.medicineId,
          quantity: Number(c.quantity),
          overrideBatchId: c.overrideBatchId || null,
          overrideReason: c.overrideReason || '',
        })),
      }),
    onSuccess: (res) => {
      const sale = res.data.data.sale;
      toast.success(`Invoice ${sale.invoiceNumber} generated`);
      qc.invalidateQueries({ queryKey: ['pos-medicine-search'] });
      qc.invalidateQueries({ queryKey: ['inventory-dashboard'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      setIdempotencyKey(createIdempotencyKey());
      navigate(`/billing/invoices/${sale._id}`);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing / Point of Sale"
        subtitle="Automatic FEFO (First Expiry, First Out) batch selection with transactional stock deduction"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Medicine Search & Barcode */}
        <div className="lg:col-span-5 space-y-4">
          <Card title="Find Medicines" className="pos-search">
            <div className="space-y-3">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  className={`${inputCls} pl-9`}
                  placeholder="Search medicine, generic, strength..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <form onSubmit={handleBarcodeLookup} className="flex gap-2">
                <div className="relative flex-1">
                  <Barcode className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    className={`${inputCls} pl-9`}
                    placeholder="Scan or enter barcode + Enter"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                  />
                </div>
                <button type="submit" className={btnSecondaryCls}>Scan</button>
              </form>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-md max-h-[460px] overflow-y-auto">
                {(searchRes?.items || []).map((med) => (
                  <div key={med._id} className="flex items-center justify-between p-2.5 hover:bg-slate-50">
                    <div className="min-w-0 pr-2">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {med.medicineName} {med.strength}
                      </p>
                      <p className="text-xs text-slate-500">
                        {med.dosageForm} · Avail: <strong className="text-emerald-700">{med.availableStock}</strong> · Nearest Exp: {formatDate(med.nearestExpiryDate)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addMedicineToCart(med)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 shrink-0"
                    >
                      + Add
                    </button>
                  </div>
                ))}
                {!searchRes?.items?.length && (
                  <p className="p-4 text-center text-xs text-slate-500">No active in-stock medicines found.</p>
                )}
              </div>
            </div>
          </Card>
        </div>

        {/* Right: Cart & FEFO Allocation */}
        <div className="lg:col-span-7 space-y-4">
          <Card title={`Cart (${cart.length} item${cart.length === 1 ? '' : 's'})`} className="pos-cart">
            {cart.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Select medicines from the left panel or scan a barcode to start billing.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                  {cart.map((item, idx) => (
                    <div key={`${item.medicineId}-${idx}`} className="p-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900">
                          {item.medicineName} {item.strength}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs text-slate-500">
                            Usable Stock: {item.availableStock}
                          </span>
                          {item.overrideBatchId ? (
                            <StatusBadge status="WARNING" label="Manual Batch Override" />
                          ) : (
                            <StatusBadge status="ACTIVE" label="FEFO Auto-Selected" />
                          )}
                          {hasPermission(PERMISSIONS.BILLING_OVERRIDE_BATCH) && (
                            <button
                              type="button"
                              onClick={() => openBatchOverride(item)}
                              className="text-xs text-slate-700 underline hover:text-slate-900"
                            >
                              Change Batch
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={item.availableStock}
                          className={`${inputCls} w-20 text-center`}
                          value={item.quantity}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value || 1));
                            setCart((prev) =>
                              prev.map((c, i) => (i === idx ? { ...c, quantity: val } : c))
                            );
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setCart(cart.filter((_, i) => i !== idx))}
                          className="text-rose-600 hover:text-rose-800 p-1"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {previewError && (
                  <div className="flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{previewError}</span>
                  </div>
                )}

                {preview && !previewError && (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Backend FEFO Batch Allocation Breakdown
                    </p>
                    <div className="space-y-1 text-xs">
                      {preview.items.map((line, i) => (
                        <div key={i} className="flex justify-between text-slate-700">
                          <span>
                            {line.medicineName} · Batch <strong>{line.batchNumber}</strong> (Exp: {formatDate(line.expiryDateSnapshot)}) × {line.quantity}
                          </span>
                          <span className="font-medium">{formatCurrency(line.lineTotal)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-2 border-t border-slate-200">
                  <FormField label="Customer Name" required>
                    <input
                      className={inputCls}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Customer Phone">
                    <input
                      className={inputCls}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                    />
                  </FormField>
                  {hasPermission(PERMISSIONS.BILLING_DISCOUNT) && (
                    <FormField label="Discount (%)">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        className={inputCls}
                        value={discountPercent}
                        onChange={(e) => setDiscountPercent(e.target.value)}
                      />
                    </FormField>
                  )}
                  <FormField label="Payment Method">
                    <select
                      className={inputCls}
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="CARD">Card</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </FormField>
                  <FormField label="Paid Amount (leave blank for full)">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      placeholder={preview ? String(preview.grandTotal) : '0.00'}
                      className={inputCls}
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Payment Reference">
                    <input
                      className={inputCls}
                      placeholder="UPI Ref / Card Auth"
                      value={transactionReference}
                      onChange={(e) => setTransactionReference(e.target.value)}
                    />
                  </FormField>
                </div>

                {preview && (
                  <div className="border-t border-slate-200 pt-3 space-y-1 text-sm">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span>{formatCurrency(preview.subtotal)}</span>
                    </div>
                    {preview.discount > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>Discount</span>
                        <span>-{formatCurrency(preview.discount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-600">
                      <span>GST / Tax</span>
                      <span>{formatCurrency(preview.taxAmount)}</span>
                    </div>
                    <div className="pos-grand-total flex justify-between rounded-lg px-3 py-3 text-base font-semibold text-slate-900">
                      <span>Grand Total</span>
                      <span>{formatCurrency(preview.grandTotal)}</span>
                    </div>
                  </div>
                )}

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    disabled={!preview || Boolean(previewError) || confirmSaleMutation.isPending}
                    onClick={() => confirmSaleMutation.mutate()}
                    className={`${btnPrimaryCls} w-full px-5 py-2 sm:w-auto`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {confirmSaleMutation.isPending ? 'Generating Invoice...' : 'Confirm & Generate Invoice'}
                  </button>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>

      <Modal open={Boolean(overrideTarget)} onClose={() => setOverrideTarget(null)} title="Override FEFO Batch">
        <div className="space-y-4">
          <FormField label="Select Eligible Active Batch" required>
            <select
              className={inputCls}
              value={overrideForm.batchId}
              onChange={(e) => setOverrideForm({ ...overrideForm, batchId: e.target.value })}
            >
              {overrideBatches.map((b, i) => (
                <option key={b._id} value={b._id}>
                  {b.batchNumber} · Exp: {formatDate(b.expiryDate)} · Avail: {b.availableQuantity} · Price: {formatCurrency(b.sellingPrice)} {i === 0 ? '(FEFO Earliest)' : ''}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Override Reason" required>
            <input
              required
              className={inputCls}
              placeholder="e.g. Customer requested newer expiry date"
              value={overrideForm.reason}
              onChange={(e) => setOverrideForm({ ...overrideForm, reason: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setCart((prev) =>
                  prev.map((c) =>
                    c.medicineId === overrideTarget.medicineId
                      ? { ...c, overrideBatchId: null, overrideReason: '' }
                      : c
                  )
                );
                setOverrideTarget(null);
              }}
              className={btnSecondaryCls}
            >
              Reset to Auto FEFO
            </button>
            <button
              type="button"
              onClick={() => {
                if (!overrideForm.reason.trim()) {
                  toast.error('Reason is required for batch override');
                  return;
                }
                setCart((prev) =>
                  prev.map((c) =>
                    c.medicineId === overrideTarget.medicineId
                      ? { ...c, overrideBatchId: overrideForm.batchId, overrideReason: overrideForm.reason }
                      : c
                  )
                );
                setOverrideTarget(null);
              }}
              className={btnPrimaryCls}
            >
              Apply Batch Override
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
