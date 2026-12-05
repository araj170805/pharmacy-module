import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { Card, PageHeader } from '../components/ui/Common';
import { FormField, LoadingState, inputCls, btnPrimaryCls, btnSecondaryCls } from '../components/ui/TableAndModals';

export function SettingsPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState(null);
  const [thresholdsStr, setThresholdsStr] = useState('180, 90, 60, 30, 15, 7');

  const { data, isLoading } = useQuery({
    queryKey: ['pharmacy-settings'],
    queryFn: async () => (await apiClient.get('/settings')).data.data,
  });

  useEffect(() => {
    if (data) {
      setForm(data);
      setThresholdsStr((data.expiryWarningThresholds || [180, 90, 60, 30, 15, 7]).join(', '));
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: async (payload) => apiClient.put('/settings', payload),
    onSuccess: () => {
      toast.success('Pharmacy settings saved');
      qc.invalidateQueries({ queryKey: ['pharmacy-settings'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const handleDownloadBackup = async () => {
    const res = await apiClient.get('/settings/backup', { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `pharmacy-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.URL.revokeObjectURL(url);
    toast.success('Backup archive downloaded');
  };

  if (isLoading || !form) return <LoadingState />;

  const handleSubmit = (e) => {
    e.preventDefault();
    const thresholds = thresholdsStr
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0 && n <= 730);

    saveMutation.mutate({
      pharmacyName: form.pharmacyName,
      address: form.address,
      phone: form.phone,
      email: form.email,
      gstin: form.gstin,
      drugLicenseNumber: form.drugLicenseNumber,
      currencyCode: form.currencyCode,
      currencySymbol: form.currencySymbol,
      defaultGstRate: Number(form.defaultGstRate),
      taxEnabled: Boolean(form.taxEnabled),
      taxInclusivePricing: Boolean(form.taxInclusivePricing),
      invoicePrefix: form.invoicePrefix,
      purchasePrefix: form.purchasePrefix,
      returnPrefix: form.returnPrefix,
      invoiceFooter: form.invoiceFooter,
      expiryWarningThresholds: thresholds,
      returnWindowDays: Number(form.returnWindowDays),
      allowBatchOverrideWithReason: Boolean(form.allowBatchOverrideWithReason),
      maxDiscountPercent: Number(form.maxDiscountPercent),
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="Pharmacy Settings & Backup"
        subtitle="Configure taxes, invoice formats, configurable expiry alert thresholds, and data backup"
        actions={
          <button type="button" onClick={handleDownloadBackup} className={btnSecondaryCls}>
            <Download className="h-4 w-4" /> Export Full JSON Backup
          </button>
        }
      />

      <Card title="General & Tax Configuration">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Pharmacy Name" required>
              <input
                required
                className={inputCls}
                value={form.pharmacyName || ''}
                onChange={(e) => setForm({ ...form, pharmacyName: e.target.value })}
              />
            </FormField>
            <FormField label="Phone">
              <input
                className={inputCls}
                value={form.phone || ''}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </FormField>
            <FormField label="GSTIN">
              <input
                className={inputCls}
                value={form.gstin || ''}
                onChange={(e) => setForm({ ...form, gstin: e.target.value })}
              />
            </FormField>
            <FormField label="Drug License Number">
              <input
                className={inputCls}
                value={form.drugLicenseNumber || ''}
                onChange={(e) => setForm({ ...form, drugLicenseNumber: e.target.value })}
              />
            </FormField>
            <FormField label="Currency Code">
              <input
                className={inputCls}
                value={form.currencyCode || 'INR'}
                onChange={(e) => setForm({ ...form, currencyCode: e.target.value })}
              />
            </FormField>
            <FormField label="Currency Symbol">
              <input
                className={inputCls}
                value={form.currencySymbol || '₹'}
                onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
              />
            </FormField>
            <FormField label="Default GST Rate (%)">
              <input
                type="number"
                step="0.01"
                className={inputCls}
                value={form.defaultGstRate ?? 12}
                onChange={(e) => setForm({ ...form, defaultGstRate: e.target.value })}
              />
            </FormField>
            <FormField label="Max Billing Discount (%)">
              <input
                type="number"
                step="0.5"
                className={inputCls}
                value={form.maxDiscountPercent ?? 25}
                onChange={(e) => setForm({ ...form, maxDiscountPercent: e.target.value })}
              />
            </FormField>
            <FormField label="Invoice Prefix">
              <input
                className={inputCls}
                value={form.invoicePrefix || 'INV'}
                onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
              />
            </FormField>
            <FormField label="Return Window (Days)">
              <input
                type="number"
                className={inputCls}
                value={form.returnWindowDays ?? 15}
                onChange={(e) => setForm({ ...form, returnWindowDays: e.target.value })}
              />
            </FormField>
          </div>

          <FormField label="Expiry Warning Thresholds (comma-separated days)">
            <input
              className={inputCls}
              value={thresholdsStr}
              onChange={(e) => setThresholdsStr(e.target.value)}
            />
          </FormField>

          <FormField label="Address">
            <input
              className={inputCls}
              value={form.address || ''}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </FormField>

          <FormField label="Invoice Footer">
            <input
              className={inputCls}
              value={form.invoiceFooter || ''}
              onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
            />
          </FormField>

          <div className="flex flex-wrap gap-6 pt-1 text-sm text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(form.taxEnabled)}
                onChange={(e) => setForm({ ...form, taxEnabled: e.target.checked })}
              />
              Enable Tax / GST
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(form.taxInclusivePricing)}
                onChange={(e) => setForm({ ...form, taxInclusivePricing: e.target.checked })}
              />
              Tax-Inclusive Selling Prices
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(form.allowBatchOverrideWithReason)}
                onChange={(e) => setForm({ ...form, allowBatchOverrideWithReason: e.target.checked })}
              />
              Allow Authorized Batch Override with Reason
            </label>
          </div>

          <div className="flex justify-end pt-2">
            <button type="submit" disabled={saveMutation.isPending} className={btnPrimaryCls}>
              {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}
