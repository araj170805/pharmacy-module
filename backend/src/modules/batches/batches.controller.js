import { asyncHandler } from '../../utils/asyncHandler.js';
import * as batchesService from './batches.service.js';

export const listBatches = asyncHandler(async (req, res) => {
  const data = await batchesService.listBatches(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const getExpirySummary = asyncHandler(async (req, res) => {
  const data = await batchesService.getExpiryManagementSummary(req.clinicId);
  res.json({ success: true, data });
});

export const getBatch = asyncHandler(async (req, res) => {
  const data = await batchesService.getBatchDetails(req.clinicId, req.params.id);
  res.json({ success: true, data });
});

export const createBatch = asyncHandler(async (req, res) => {
  const data = await batchesService.createBatch(req.clinicId, req.user, req.body, req);
  res.status(201).json({ success: true, data });
});

export const updateBatch = asyncHandler(async (req, res) => {
  const data = await batchesService.updateBatch(req.clinicId, req.user, req.params.id, req.body, req);
  res.json({ success: true, data });
});
