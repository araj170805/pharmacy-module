import { asyncHandler } from '../../utils/asyncHandler.js';
import * as suppliersService from './suppliers.service.js';

export const listSuppliers = asyncHandler(async (req, res) => {
  const data = await suppliersService.listSuppliers(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const createSupplier = asyncHandler(async (req, res) => {
  const data = await suppliersService.createSupplier(req.clinicId, req.user, req.body, req);
  res.status(201).json({ success: true, data });
});

export const getSupplier = asyncHandler(async (req, res) => {
  const data = await suppliersService.getSupplierDetails(req.clinicId, req.params.id);
  res.json({ success: true, data });
});

export const updateSupplier = asyncHandler(async (req, res) => {
  const data = await suppliersService.updateSupplier(
    req.clinicId,
    req.user,
    req.params.id,
    req.body,
    req
  );
  res.json({ success: true, data });
});
