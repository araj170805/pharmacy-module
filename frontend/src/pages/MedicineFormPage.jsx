import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { Card, PageHeader } from '../components/ui/Common';
import { FormField, LoadingState, inputCls, btnPrimaryCls, btnSecondaryCls } from '../components/ui/TableAndModals';

const medicineSchema = z.object({
  medicineName: z.string().min(2, 'Medicine name is required'),
  genericName: z.string().optional().default(''),
  brandName: z.string().optional().default(''),
  category: z.string().min(1).default('General'),
  dosageForm: z.string().min(2, 'Dosage form is required'),
  strength: z.string().optional().default(''),
  manufacturer: z.string().min(2, 'Manufacturer is required'),
  packSize: z.string().optional().default('10'),
  unit: z.string().min(1, 'Unit is required'),
  barcode: z.string().optional().default(''),
  hsnCode: z.string().optional().default(''),
  gstRate: z.coerce.number().min(0).max(100),
  reorderLevel: z.coerce.number().min(0),
  minimumStock: z.coerce.number().min(0),
  maximumStock: z.coerce.number().min(0),
  prescriptionRequired: z.boolean().default(false),
  description: z.string().optional().default(''),
});

const DOSAGE_FORMS = [
  'Tablet', 'Capsule', 'Syrup', 'Suspension', 'Injection', 'Ointment',
  'Cream', 'Gel', 'Drops', 'Inhaler', 'Powder', 'Spray', 'Solution', 'Other',
];

export function MedicineFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();

  const { data: existing, isLoading } = useQuery({
    queryKey: ['medicine-detail', id],
    queryFn: async () => (await apiClient.get(`/medicines/${id}`)).data.data,
    enabled: isEdit,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(medicineSchema),
    defaultValues: {
      category: 'General',
      dosageForm: 'Tablet',
      packSize: '10',
      unit: 'Tablet',
      gstRate: 12,
      reorderLevel: 20,
      minimumStock: 10,
      maximumStock: 1000,
      prescriptionRequired: false,
    },
  });

  useEffect(() => {
    if (existing) {
      reset({
        medicineName: existing.medicineName || '',
        genericName: existing.genericName || '',
        brandName: existing.brandName || '',
        category: existing.category || 'General',
        dosageForm: existing.dosageForm || 'Tablet',
        strength: existing.strength || '',
        manufacturer: existing.manufacturer || '',
        packSize: existing.packSize || '10',
        unit: existing.unit || 'Tablet',
        barcode: existing.barcode || '',
        hsnCode: existing.hsnCode || '',
        gstRate: existing.gstRate ?? 12,
        reorderLevel: existing.reorderLevel ?? 20,
        minimumStock: existing.minimumStock ?? 10,
        maximumStock: existing.maximumStock ?? 1000,
        prescriptionRequired: Boolean(existing.prescriptionRequired),
        description: existing.description || '',
      });
    }
  }, [existing, reset]);

  const mutation = useMutation({
    mutationFn: async (values) =>
      isEdit ? apiClient.put(`/medicines/${id}`, values) : apiClient.post('/medicines', values),
    onSuccess: (res) => {
      toast.success(isEdit ? 'Medicine updated' : 'Medicine added to catalog');
      qc.invalidateQueries({ queryKey: ['medicines-list'] });
      qc.invalidateQueries({ queryKey: ['medicine-detail', id] });
      navigate(`/medicines/${res.data.data._id}`);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  if (isEdit && isLoading) return <LoadingState />;

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title={isEdit ? 'Edit Medicine' : 'Add Medicine'}
        subtitle="Stock quantities are managed via batches and purchases—never entered directly on the catalog record."
      />

      <Card>
        <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Medicine Name" required error={errors.medicineName?.message}>
              <input className={inputCls} {...register('medicineName')} />
            </FormField>
            <FormField label="Generic / Salt Name" error={errors.genericName?.message}>
              <input className={inputCls} {...register('genericName')} />
            </FormField>
            <FormField label="Brand Name">
              <input className={inputCls} {...register('brandName')} />
            </FormField>
            <FormField label="Manufacturer" required error={errors.manufacturer?.message}>
              <input className={inputCls} {...register('manufacturer')} />
            </FormField>
            <FormField label="Dosage Form" required error={errors.dosageForm?.message}>
              <select className={inputCls} {...register('dosageForm')}>
                {DOSAGE_FORMS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Strength (e.g. 500mg, 650mg)">
              <input className={inputCls} {...register('strength')} />
            </FormField>
            <FormField label="Category">
              <input className={inputCls} {...register('category')} />
            </FormField>
            <FormField label="Unit (e.g. Tablet, Bottle, Vial)" required error={errors.unit?.message}>
              <input className={inputCls} {...register('unit')} />
            </FormField>
            <FormField label="Pack Size">
              <input className={inputCls} {...register('packSize')} />
            </FormField>
            <FormField label="Barcode">
              <input className={inputCls} {...register('barcode')} />
            </FormField>
            <FormField label="HSN Code">
              <input className={inputCls} {...register('hsnCode')} />
            </FormField>
            <FormField label="GST Rate (%)" error={errors.gstRate?.message}>
              <input type="number" step="0.01" className={inputCls} {...register('gstRate')} />
            </FormField>
            <FormField label="Reorder Level" error={errors.reorderLevel?.message}>
              <input type="number" className={inputCls} {...register('reorderLevel')} />
            </FormField>
            <FormField label="Minimum Stock" error={errors.minimumStock?.message}>
              <input type="number" className={inputCls} {...register('minimumStock')} />
            </FormField>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="rxReq"
              className="h-4 w-4 rounded border-slate-300"
              {...register('prescriptionRequired')}
            />
            <label htmlFor="rxReq" className="text-sm text-slate-700">
              Schedule / Prescription Required (RX Flag)
            </label>
          </div>

          <FormField label="Description / Storage Notes">
            <textarea rows={3} className={inputCls} {...register('description')} />
          </FormField>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => navigate(-1)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting || mutation.isPending} className={btnPrimaryCls}>
              {mutation.isPending ? 'Saving...' : isEdit ? 'Update Medicine' : 'Save Medicine'}
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}
