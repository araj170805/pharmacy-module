import { asyncHandler } from '../../utils/asyncHandler.js';
import * as purchasesService from './purchases.service.js';

export const listPurchases = asyncHandler(async (req, res) => {
  const data = await purchasesService.listPurchases(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const getPurchase = asyncHandler(async (req, res) => {
  const data = await purchasesService.getPurchaseById(req.clinicId, req.params.id);
  res.json({ success: true, data });
});

export const createPurchase = asyncHandler(async (req, res) => {
  const data = await purchasesService.createPurchase(req.clinicId, req.user, req.body, req);
  res.status(201).json({ success: true, data });
});

export const confirmPurchase = asyncHandler(async (req, res) => {
  const data = await purchasesService.confirmPurchase(
    req.clinicId,
    req.user,
    req.params.id,
    req.body,
    req
  );
  res.json({ success: true, data });
});

export const cancelPurchase = asyncHandler(async (req, res) => {
  const data = await purchasesService.cancelPurchase(
    req.clinicId,
    req.user,
    req.params.id,
    req.body.reason,
    req
  );
  res.json({ success: true, data });
});
