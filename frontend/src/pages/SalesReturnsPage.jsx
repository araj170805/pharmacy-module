import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import { DataTable, FormField, LoadingState, inputCls, btnPrimaryCls, btnSecondaryCls } from '../components/ui/TableAndModals';

export function SalesReturnsPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [invoiceQuery, setInvoiceQuery] = useState('');
  const [selectedSale, setSelectedSale] = useState(null);
  const [returnReason, setReturnReason] = useState('');
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [returnItems, setReturnItems] = useState([]);

  const { data: returnsRes, isLoading } = useQuery({
    queryKey: ['sales-returns-list'],
    queryFn: async () => (await apiClient.get('/returns?limit=25')).data.data,
  });

  const findInvoice = async (e) => {
    e.preventDefault();
    if (!invoiceQuery.trim()) return;
    try {
      const listRes = await apiClient.get(`/billing/sales?search=${encodeURIComponent(invoiceQuery.trim())}&limit=1`);
      const match = listRes.data.data.items?.[0];
      if (!match) {
        toast.warning('No invoice found matching that query');
        return;
      }
      const detailRes = await apiClient.get(`/billing/sales/${match._id}`);
      const sale = detailRes.data.data.sale;
      setSelectedSale(sale);
      setReturnItems(
        (sale.items || [])
          .filter((i) => i.quantity - i.returnedQuantity > 0)
          .map((i) => ({
            saleItemId: i._id,
            medicineName: i.medicineName,
            batchNumber: i.batchNumber,
            maxQty: i.quantity - i.returnedQuantity,
            selected: false,
            returnQuantity: 1,
            packageIntact: true,
            batchVerified: true,
            expiryVerified: true,
          }))
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const returnMutation = useMutation({
    mutationFn: async (payload) => apiClient.post('/returns', payload),
    onSuccess: (res) => {
      const ret = res.data.data;
      toast.success(`Return ${ret.returnNumber} processed (Refund: ${formatCurrency(ret.totalRefundAmount)})`);
      qc.invalidateQueries({ queryKey: ['sales-returns-list'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      setSelectedSale(null);
      setReturnReason('');
      setReturnItems([]);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const submitReturn = (e) => {
    e.preventDefault();
    const chosen = returnItems.filter((i) => i.selected && i.returnQuantity > 0);
    if (!chosen.length) {
      toast.error('Select at least one item to return');
      return;
    }
    returnMutation.mutate({
      saleId: selectedSale._id,
      returnReason,
      refundMethod,
      items: chosen.map((c) => ({
        saleItemId: c.saleItemId,
        returnQuantity: Number(c.returnQuantity),
        packageIntact: c.packageIntact,
        batchVerified: c.batchVerified,
        expiryVerified: c.expiryVerified,
      })),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales Returns"
        subtitle="Verify package condition, batch identity, and expiry before restocking returned items"
      />

      {hasPermission(PERMISSIONS.RETURN_PROCESS) && (
        <Card title="Process New Return">
          <form onSubmit={findInvoice} className="flex gap-2 max-w-md mb-4">
            <input
              className={inputCls}
              placeholder="Enter Invoice Number (e.g. INV-2026-000001)"
              value={invoiceQuery}
              onChange={(e) => setInvoiceQuery(e.target.value)}
            />
            <button type="submit" className={btnSecondaryCls}>Find Invoice</button>
          </form>

          {selectedSale && (
            <form onSubmit={submitReturn} className="space-y-4 border-t border-slate-200 pt-4">
              <div className="text-sm text-slate-700">
                Invoice: <strong>{selectedSale.invoiceNumber}</strong> · Customer: {selectedSale.customerName}
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-3 py-2 text-left">Return?</th>
                      <th className="px-3 py-2 text-left">Medicine / Batch</th>
                      <th className="px-3 py-2 text-left">Qty (Max)</th>
                      <th className="px-3 py-2 text-left">Package Intact</th>
                      <th className="px-3 py-2 text-left">Batch Verified</th>
                      <th className="px-3 py-2 text-left">Not Expired</th>
                      <th className="px-3 py-2 text-left">Restock Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {returnItems.map((it, idx) => {
                      const canRestock = it.packageIntact && it.batchVerified && it.expiryVerified;
                      return (
                        <tr key={it.saleItemId}>
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={it.selected}
                              onChange={(e) =>
                                setReturnItems((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, selected: e.target.checked } : x))
                                )
                              }
                            />
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-medium text-slate-900">{it.medicineName}</div>
                            <div className="text-slate-500">Batch: {it.batchNumber}</div>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min={1}
                              max={it.maxQty}
                              className={`${inputCls} w-16 py-1 text-xs`}
                              value={it.returnQuantity}
                              onChange={(e) =>
                                setReturnItems((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, returnQuantity: Number(e.target.value) } : x))
                                )
                              }
                            />
                            <span className="ml-1 text-slate-400">/ {it.maxQty}</span>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={it.packageIntact}
                              onChange={(e) =>
                                setReturnItems((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, packageIntact: e.target.checked } : x))
                                )
                              }
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={it.batchVerified}
                              onChange={(e) =>
                                setReturnItems((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, batchVerified: e.target.checked } : x))
                                )
                              }
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={it.expiryVerified}
                              onChange={(e) =>
                                setReturnItems((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, expiryVerified: e.target.checked } : x))
                                )
                              }
                            />
                          </td>
                          <td className="px-3 py-2">
                            <StatusBadge
                              status={canRestock ? 'ACTIVE' : 'WARNING'}
                              label={canRestock ? 'Eligible to Restock' : 'Refund Only (No Restock)'}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Return Reason" required>
                  <input
                    required
                    minLength={3}
                    className={inputCls}
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                  />
                </FormField>
                <FormField label="Refund Method">
                  <select className={inputCls} value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)}>
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                  </select>
                </FormField>
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSelectedSale(null)} className={btnSecondaryCls}>
                  Cancel
                </button>
                <button type="submit" disabled={returnMutation.isPending} className={btnPrimaryCls}>
                  {returnMutation.isPending ? 'Processing...' : 'Confirm Return'}
                </button>
              </div>
            </form>
          )}
        </Card>
      )}

      <Card title="Sales Return History">
        {isLoading ? (
          <LoadingState />
        ) : (
          <DataTable
            data={returnsRes?.items || []}
            emptyMessage="No sales returns recorded."
            columns={[
              { header: 'Return No', render: (r) => <span className="font-mono text-xs">{r.returnNumber}</span> },
              { header: 'Invoice No', render: (r) => r.invoiceNumber },
              { header: 'Date', render: (r) => formatDateTime(r.returnDate) },
              { header: 'Reason', render: (r) => r.returnReason },
              { header: 'Refund Amount', align: 'right', render: (r) => formatCurrency(r.totalRefundAmount) },
              { header: 'Method', render: (r) => r.refundMethod },
              { header: 'Processed By', render: (r) => r.processedBy?.name || '-' },
            ]}
          />
        )}
      </Card>
    </div>
  );
}
