import { asyncHandler } from '../../utils/asyncHandler.js';
import * as medicinesService from './medicines.service.js';

export const listMedicines = asyncHandler(async (req, res) => {
  const data = await medicinesService.listMedicines(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const getFilterOptions = asyncHandler(async (req, res) => {
  const data = await medicinesService.getMedicineFilterOptions(req.clinicId);
  res.json({ success: true, data });
});

export const createMedicine = asyncHandler(async (req, res) => {
  const medicine = await medicinesService.createMedicine(req.clinicId, req.user, req.body, req);
  res.status(201).json({ success: true, data: medicine });
});

export const getMedicine = asyncHandler(async (req, res) => {
  const medicine = await medicinesService.getMedicineById(req.clinicId, req.params.id);
  res.json({ success: true, data: medicine });
});

export const updateMedicine = asyncHandler(async (req, res) => {
  const medicine = await medicinesService.updateMedicine(
    req.clinicId,
    req.user,
    req.params.id,
    req.body,
    req
  );
  res.json({ success: true, data: medicine });
});

export const setMedicineActive = asyncHandler(async (req, res) => {
  const medicine = await medicinesService.toggleMedicineActive(
    req.clinicId,
    req.user,
    req.params.id,
    req.body.isActive,
    req
  );
  res.json({ success: true, data: medicine });
});

export const lookupBarcode = asyncHandler(async (req, res) => {
  const data = await medicinesService.lookupByBarcode(req.clinicId, req.params.barcode);
  res.json({ success: true, data });
});

export const checkAvailability = asyncHandler(async (req, res) => {
  const data = await medicinesService.checkAvailability(req.clinicId, req.params.id);
  res.json({ success: true, data });
});
