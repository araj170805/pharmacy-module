import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Upload, CheckCircle2 } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { Card, PageHeader, StatusBadge } from '../components/ui/Common';
import { btnPrimaryCls, btnSecondaryCls, inputCls } from '../components/ui/TableAndModals';

export function SpreadsheetImportPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const [activeJob, setActiveJob] = useState(null);
  const [rows, setRows] = useState([]);

  const { data: history } = useQuery({
    queryKey: ['imports-history'],
    queryFn: async () => (await apiClient.get('/imports?limit=10')).data.data,
  });

  const downloadTemplate = async (format) => {
    const res = await apiClient.get(`/imports/template?format=${format}`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `pharmacy-import-template.${format}`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const uploadMutation = useMutation({
    mutationFn: async (file) => {
      const formData = new FormData();
      formData.append('file', file);
      return apiClient.post('/imports/spreadsheet', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: (res) => {
      const job = res.data.data;
      setActiveJob(job);
      setRows(job.extractedRows || []);
      toast.info(`Parsed ${job.totalRows} rows (${job.validRows} valid, ${job.invalidRows} invalid)`);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const revalidateMutation = useMutation({
    mutationFn: async () => apiClient.put(`/imports/${activeJob._id}/rows`, { rows }),
    onSuccess: (res) => {
      const job = res.data.data;
      setActiveJob(job);
      setRows(job.extractedRows || []);
      toast.success('Rows re-validated');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const confirmMutation = useMutation({
    mutationFn: async () => apiClient.post(`/imports/${activeJob._id}/confirm`),
    onSuccess: (res) => {
      toast.success(`Imported ${res.data.data.importedCount} batches atomically`);
      setActiveJob(res.data.data);
      qc.invalidateQueries({ queryKey: ['imports-history'] });
      qc.invalidateQueries({ queryKey: ['medicines-list'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const updateCell = (idx, field, value) => {
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r))
    );
  };

  const toggleSkip = (idx) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, skip: !r.skip } : r)));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Excel / CSV Inventory Import"
        subtitle="Upload spreadsheets, preview & fix invalid rows, and commit atomically"
        actions={
          <>
            <button type="button" onClick={() => downloadTemplate('csv')} className={btnSecondaryCls}>
              <Download className="h-4 w-4" /> Sample CSV
            </button>
            <button type="button" onClick={() => downloadTemplate('xlsx')} className={btnSecondaryCls}>
              <Download className="h-4 w-4" /> Sample Excel
            </button>
          </>
        }
      />

      <Card title="1. Upload Spreadsheet (.xlsx, .xls, .csv)">
        <div className="flex flex-wrap items-center gap-3">
          <label className={`${btnPrimaryCls} cursor-pointer`}>
            <Upload className="h-4 w-4" />
            <span>{uploadMutation.isPending ? 'Uploading...' : 'Choose Excel or CSV File'}</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadMutation.mutate(file);
                e.target.value = '';
              }}
            />
          </label>
          <span className="text-xs text-slate-500">
            No stock is added until you review and confirm below.
          </span>
        </div>
      </Card>

      {activeJob && (
        <Card
          title={`2. Preview & Validate: ${activeJob.fileName}`}
          subtitle={`Total: ${activeJob.totalRows} · Valid: ${activeJob.validRows} · Invalid: ${activeJob.invalidRows} · Duplicates: ${activeJob.duplicateRows}`}
          actions={
            activeJob.status !== 'COMPLETED' && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => revalidateMutation.mutate()}
                  disabled={revalidateMutation.isPending}
                  className={btnSecondaryCls}
                >
                  Save & Re-validate Edits
                </button>
                <button
                  type="button"
                  onClick={() => confirmMutation.mutate()}
                  disabled={confirmMutation.isPending || activeJob.invalidRows > 0}
                  className={btnPrimaryCls}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {confirmMutation.isPending ? 'Importing...' : 'Confirm Import'}
                </button>
              </div>
            )
          }
        >
          {activeJob.status === 'COMPLETED' ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              Import completed successfully! {activeJob.importedCount} batch(es) added to inventory.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-2 py-2 text-left">Skip</th>
                    <th className="px-2 py-2 text-left">Row</th>
                    <th className="px-2 py-2 text-left">Medicine</th>
                    <th className="px-2 py-2 text-left">Form / Strength</th>
                    <th className="px-2 py-2 text-left">Manufacturer</th>
                    <th className="px-2 py-2 text-left">Batch</th>
                    <th className="px-2 py-2 text-left">Expiry</th>
                    <th className="px-2 py-2 text-left">Qty</th>
                    <th className="px-2 py-2 text-left">Purchase</th>
                    <th className="px-2 py-2 text-left">Selling</th>
                    <th className="px-2 py-2 text-left">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {rows.map((row, idx) => (
                    <tr
                      key={row.rowNumber}
                      className={
                        row.skip
                          ? 'bg-slate-100 opacity-60'
                          : !row.isValid
                            ? 'bg-rose-50/60'
                            : 'bg-white'
                      }
                    >
                      <td className="px-2 py-1.5">
                        <input
                          type="checkbox"
                          checked={Boolean(row.skip)}
                          onChange={() => toggleSkip(idx)}
                        />
                      </td>
                      <td className="px-2 py-1.5 font-medium">{row.rowNumber}</td>
                      <td className="px-2 py-1.5">
                        <input
                          className={`${inputCls} min-w-[140px] py-1 text-xs`}
                          value={row.medicineName || ''}
                          onChange={(e) => updateCell(idx, 'medicineName', e.target.value)}
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="flex gap-1">
                          <input
                            className={`${inputCls} w-20 py-1 text-xs`}
                            value={row.dosageForm || ''}
                            onChange={(e) => updateCell(idx, 'dosageForm', e.target.value)}
                          />
                          <input
                            className={`${inputCls} w-16 py-1 text-xs`}
                            value={row.strength || ''}
                            onChange={(e) => updateCell(idx, 'strength', e.target.value)}
                          />
                        </div>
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
                      <td className="px-2 py-1.5 min-w-[160px]">
                        {row.isValid ? (
                          <StatusBadge status="ACTIVE" label="Valid" />
                        ) : (
                          <span className="text-rose-700 font-medium">
                            {row.errors.join('; ')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Card title="Recent Import History">
        <div className="space-y-2 text-sm">
          {(history?.items || []).map((j) => (
            <div key={j._id} className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <span className="font-medium text-slate-900">{j.fileName}</span>{' '}
                <span className="text-xs text-slate-500">({j.jobType} · {j.totalRows} rows)</span>
              </div>
              <StatusBadge status={j.status} />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
