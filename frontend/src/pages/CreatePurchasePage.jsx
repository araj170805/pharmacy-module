import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { formatCurrency } from '../utils/formatters';
import { Card, PageHeader } from '../components/ui/Common';
import { FormField, inputCls, btnPrimaryCls, btnSecondaryCls } from '../components/ui/TableAndModals';

const BLANK_LINE = {
  medicineId: '',
  batchNumber: '',
  manufacturingDate: '',
  expiryDate: '',
  quantity: 1,
  freeQuantity: 0,
  purchasePrice: 0,
  sellingPrice: 0,
  taxRate: 12,
};

export function CreatePurchasePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();

  const [supplierId, setSupplierId] = useState('');
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [discount, setDiscount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('BANK_TRANSFER');
  const [items, setItems] = useState([{ ...BLANK_LINE }]);

  const { data: suppliersRes } = useQuery({
    queryKey: ['suppliers-all'],
    queryFn: async () => (await apiClient.get('/suppliers?limit=100&isActive=true')).data.data,
  });

  const { data: medsRes } = useQuery({
    queryKey: ['medicines-all'],
    queryFn: async () => (await apiClient.get('/medicines?limit=100&status=active')).data.data,
  });

  const mutation = useMutation({
    mutationFn: async (confirmImmediately) =>
      apiClient.post('/purchases', {
        supplierId,
        supplierInvoiceNumber,
        purchaseDate,
        dueDate: dueDate || null,
        discount: Number(discount || 0),
        paidAmount: Number(paidAmount || 0),
        paymentMethod,
        confirmImmediately,
        items: items.map((i) => ({
          ...i,
          quantity: Number(i.quantity),
          freeQuantity: Number(i.freeQuantity || 0),
          purchasePrice: Number(i.purchasePrice),
          sellingPrice: Number(i.sellingPrice),
          taxRate: Number(i.taxRate || 0),
          manufacturingDate: i.manufacturingDate || null,
        })),
      }),
    onSuccess: (_res, confirmImmediately) => {
      toast.success(confirmImmediately ? 'Purchase confirmed and stock added' : 'Purchase draft saved');
      qc.invalidateQueries({ queryKey: ['purchases-list'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      navigate('/purchases');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const updateLine = (idx, field, val) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it)));
  };

  const estimatedTotal = items.reduce((sum, it) => {
    const base = Number(it.quantity || 0) * Number(it.purchasePrice || 0);
    const tax = base * (Number(it.taxRate || 0) / 100);
    return sum + base + tax;
  }, 0) - Number(discount || 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Purchase Order"
        subtitle="Enter supplier invoice line items with batch numbers, expiry dates, and pricing"
      />

      <Card title="Supplier & Invoice Details">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <FormField label="Supplier" required>
            <select
              required
              className={inputCls}
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
            >
              <option value="">-- Select Supplier --</option>
              {(suppliersRes?.items || []).map((s) => (
                <option key={s._id} value={s._id}>{s.supplierName}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Supplier Invoice No" required>
            <input
              required
              className={inputCls}
              value={supplierInvoiceNumber}
              onChange={(e) => setSupplierInvoiceNumber(e.target.value)}
            />
          </FormField>
          <FormField label="Purchase Date" required>
            <input
              type="date"
              className={inputCls}
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
            />
          </FormField>
          <FormField label="Due Date">
            <input
              type="date"
              className={inputCls}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </FormField>
        </div>
      </Card>

      <Card
        title="Line Items"
        actions={
          <button
            type="button"
            onClick={() => setItems([...items, { ...BLANK_LINE }])}
            className={btnSecondaryCls}
          >
            <Plus className="h-4 w-4" /> Add Item
          </button>
        }
      >
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-2 py-2 text-left">Medicine</th>
                <th className="px-2 py-2 text-left">Batch No</th>
                <th className="px-2 py-2 text-left">Expiry Date</th>
                <th className="px-2 py-2 text-left">Qty</th>
                <th className="px-2 py-2 text-left">Free</th>
                <th className="px-2 py-2 text-left">Cost Price</th>
                <th className="px-2 py-2 text-left">Sell Price</th>
                <th className="px-2 py-2 text-left">GST %</th>
                <th className="px-2 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.map((item, idx) => (
                <tr key={idx}>
                  <td className="px-2 py-2">
                    <select
                      className={`${inputCls} min-w-[180px] text-xs`}
                      value={item.medicineId}
                      onChange={(e) => {
                        const mId = e.target.value;
                        const med = (medsRes?.items || []).find((m) => m._id === mId);
                        updateLine(idx, 'medicineId', mId);
                        if (med) updateLine(idx, 'taxRate', med.gstRate ?? 12);
                      }}
                    >
                      <option value="">-- Select Medicine --</option>
                      {(medsRes?.items || []).map((m) => (
                        <option key={m._id} value={m._id}>
                          {m.medicineName} ({m.dosageForm} {m.strength})
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={`${inputCls} w-28 font-mono text-xs`}
                      value={item.batchNumber}
                      onChange={(e) => updateLine(idx, 'batchNumber', e.target.value)}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="date"
                      className={`${inputCls} w-36 text-xs`}
                      value={item.expiryDate}
                      onChange={(e) => updateLine(idx, 'expiryDate', e.target.value)}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min={1}
                      className={`${inputCls} w-16 text-xs`}
                      value={item.quantity}
                      onChange={(e) => updateLine(idx, 'quantity', e.target.value)}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min={0}
                      className={`${inputCls} w-14 text-xs`}
                      value={item.freeQuantity}
                      onChange={(e) => updateLine(idx, 'freeQuantity', e.target.value)}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className={`${inputCls} w-20 text-xs`}
                      value={item.purchasePrice}
                      onChange={(e) => updateLine(idx, 'purchasePrice', e.target.value)}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className={`${inputCls} w-20 text-xs`}
                      value={item.sellingPrice}
                      onChange={(e) => updateLine(idx, 'sellingPrice', e.target.value)}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      className={`${inputCls} w-16 text-xs`}
                      value={item.taxRate}
                      onChange={(e) => updateLine(idx, 'taxRate', e.target.value)}
                    />
                  </td>
                  <td className="px-2 py-2">
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems(items.filter((_, i) => i !== idx))}
                        className="text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-4 border-t border-slate-200 pt-4">
          <FormField label="Invoice Discount">
            <input
              type="number"
              min={0}
              step="0.01"
              className={inputCls}
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
            />
          </FormField>
          <FormField label="Initial Paid Amount">
            <input
              type="number"
              min={0}
              step="0.01"
              className={inputCls}
              value={paidAmount}
              onChange={(e) => setPaidAmount(e.target.value)}
            />
          </FormField>
          <FormField label="Payment Method">
            <select className={inputCls} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="UPI">UPI</option>
              <option value="CASH">Cash</option>
              <option value="CARD">Card</option>
            </select>
          </FormField>
          <div className="flex flex-col justify-end text-right">
            <span className="text-xs text-slate-500">Estimated Total</span>
            <span className="text-lg font-semibold text-slate-900">
              {formatCurrency(Math.max(0, estimatedTotal))}
            </span>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={() => navigate('/purchases')} className={btnSecondaryCls}>
            Cancel
          </button>
          <button
            type="button"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate(false)}
            className={btnSecondaryCls}
          >
            Save as Draft
          </button>
          <button
            type="button"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate(true)}
            className={btnPrimaryCls}
          >
            Save & Confirm Stock
          </button>
        </div>
      </Card>
    </div>
  );
}
