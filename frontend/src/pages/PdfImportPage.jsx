import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload, Plus, CheckCircle2, AlertTriangle } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import { btnPrimaryCls, btnSecondaryCls, inputCls } from '../components/ui/TableAndModals';

export function PdfImportPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const [job, setJob] = useState(null);
  const [rows, setRows] = useState([]);

  const uploadMutation = useMutation({
    mutationFn: async (file) => {
      const formData = new FormData();
      formData.append('file', file);
      return apiClient.post('/imports/pdf', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: (res) => {
      const data = res.data.data;
      setJob(data);
      setRows(data.extractedRows || []);
      toast.info(`PDF extracted (${data.extractionMethod}): verify highlighted fields before confirming`);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const revalidateMutation = useMutation({
    mutationFn: async () => apiClient.put(`/imports/${job._id}/rows`, { rows }),
    onSuccess: (res) => {
      setJob(res.data.data);
      setRows(res.data.data.extractedRows || []);
      toast.success('Verification updated');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const confirmMutation = useMutation({
    mutationFn: async () => apiClient.post(`/imports/${job._id}/confirm`),
    onSuccess: (res) => {
      toast.success(`PDF import committed (${res.data.data.importedCount} batches created)`);
      setJob(res.data.data);
      qc.invalidateQueries({ queryKey: ['medicines-list'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const updateCell = (idx, field, value) => {
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r))
    );
  };

  const addBlankRow = () => {
    setRows((prev) => [
      ...prev,
      {
        rowNumber: prev.length + 1,
        skip: false,
        isValid: false,
        errors: ['Fill required fields'],
        medicineName: '',
        dosageForm: 'Tablet',
        strength: '',
        manufacturer: '',
        batchNumber: '',
        expiryDate: '',
        quantity: 0,
        purchasePrice: 0,
        sellingPrice: 0,
        confidence: 'LOW',
      },
    ]);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="PDF Invoice Extraction & Verification"
        subtitle="Extracts medicine lines via PDF text parsing or OCR. Always review & verify before committing to inventory."
      />

      <Card title="1. Upload Supplier Invoice / Inventory PDF">
        <div className="flex flex-wrap items-center gap-3">
          <label className={`${btnPrimaryCls} cursor-pointer`}>
            <Upload className="h-4 w-4" />
            <span>{uploadMutation.isPending ? 'Extracting...' : 'Upload PDF File'}</span>
            <input
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadMutation.mutate(file);
                e.target.value = '';
              }}
            />
          </label>
          <span className="text-xs text-slate-500">
            Supports text-based PDFs and scanned PDFs with OCR fallback.
          </span>
        </div>
      </Card>

      {job && (
        <Card
          title={`2. Editable Extraction Preview (${job.fileName})`}
          subtitle={`Method: ${job.extractionMethod} · Valid: ${job.validRows} · Needs Review/Invalid: ${job.invalidRows}`}
          actions={
            job.status !== 'COMPLETED' && (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={addBlankRow} className={btnSecondaryCls}>
                  <Plus className="h-4 w-4" /> Add Row
                </button>
                <button
                  type="button"
                  onClick={() => revalidateMutation.mutate()}
                  disabled={revalidateMutation.isPending}
                  className={btnSecondaryCls}
                >
                  Save & Re-validate
                </button>
                <button
                  type="button"
                  onClick={() => confirmMutation.mutate()}
                  disabled={confirmMutation.isPending || job.invalidRows > 0}
                  className={btnPrimaryCls}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {confirmMutation.isPending ? 'Committing...' : 'Confirm & Add to Inventory'}
                </button>
              </div>
            )
          }
        >
          {job.status === 'COMPLETED' ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              Verified PDF data committed! {job.importedCount} batch(es) added.
            </div>
          ) : (
            <div className="space-y-4">
              {rows.some((r) => r.confidence !== 'HIGH') && (
                <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Amber/Red highlighted cells indicate low extraction confidence or missing values. Verify carefully before confirming.
                  </span>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-2 py-2 text-left">Skip</th>
                      <th className="px-2 py-2 text-left">Confidence</th>
                      <th className="px-2 py-2 text-left">Medicine</th>
                      <th className="px-2 py-2 text-left">Manufacturer</th>
                      <th className="px-2 py-2 text-left">Batch</th>
                      <th className="px-2 py-2 text-left">Expiry</th>
                      <th className="px-2 py-2 text-left">Qty</th>
                      <th className="px-2 py-2 text-left">Purchase</th>
                      <th className="px-2 py-2 text-left">Selling</th>
                      <th className="px-2 py-2 text-left">Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {rows.map((row, idx) => (
                      <tr key={idx} className={!row.isValid && !row.skip ? 'bg-amber-50/40' : ''}>
                        <td className="px-2 py-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(row.skip)}
                            onChange={() =>
                              setRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, skip: !r.skip } : r))
                              )
                            }
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <StatusBadge status={row.confidence || 'LOW'} />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            className={`${inputCls} min-w-[140px] py-1 text-xs`}
                            value={row.medicineName || ''}
                            onChange={(e) => updateCell(idx, 'medicineName', e.target.value)}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            className={`${inputCls} w-28 py-1 text-xs`}
                            value={row.manufacturer || ''}
                            onChange={(e) => updateCell(idx, 'manufacturer', e.target.value)}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            className={`${inputCls} w-24 py-1 text-xs font-mono`}
                            value={row.batchNumber || ''}
                            onChange={(e) => updateCell(idx, 'batchNumber', e.target.value)}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="date"
                            className={`${inputCls} w-32 py-1 text-xs`}
                            value={row.expiryDate || ''}
                            onChange={(e) => updateCell(idx, 'expiryDate', e.target.value)}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            className={`${inputCls} w-16 py-1 text-xs`}
                            value={row.quantity ?? ''}
                            onChange={(e) => updateCell(idx, 'quantity', e.target.value)}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            step="0.01"
                            className={`${inputCls} w-20 py-1 text-xs`}
                            value={row.purchasePrice ?? ''}
                            onChange={(e) => updateCell(idx, 'purchasePrice', e.target.value)}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            step="0.01"
                            className={`${inputCls} w-20 py-1 text-xs`}
                            value={row.sellingPrice ?? ''}
                            onChange={(e) => updateCell(idx, 'sellingPrice', e.target.value)}
                          />
                        </td>
                        <td className="px-2 py-1.5 min-w-[150px] text-rose-700">
                          {row.errors?.join('; ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {job.summary?.rawTextPreview && (
                <details className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
                  <summary className="cursor-pointer font-medium text-slate-700">
                    View Extracted Raw Text
                  </summary>
                  <pre className="mt-2 whitespace-pre-wrap text-slate-600 font-mono">
                    {job.summary.rawTextPreview}
                  </pre>
                </details>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
