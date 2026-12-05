import { asyncHandler } from '../../utils/asyncHandler.js';
import * as inventoryService from './inventory.service.js';

export const getDashboard = asyncHandler(async (req, res) => {
  const data = await inventoryService.getInventoryDashboard(req.clinicId);
  res.json({ success: true, data });
});

export const createAdjustment = asyncHandler(async (req, res) => {
  const data = await inventoryService.createStockAdjustment(
    req.clinicId,
    req.user,
    req.body,
    req
  );
  res.status(201).json({ success: true, data });
});

export const physicalVerification = asyncHandler(async (req, res) => {
  const data = await inventoryService.submitPhysicalVerification(
    req.clinicId,
    req.user,
    req.body,
    req
  );
  res.json({ success: true, data });
});

export const listAdjustments = asyncHandler(async (req, res) => {
  const data = await inventoryService.listStockAdjustments(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const listTransactions = asyncHandler(async (req, res) => {
  const data = await inventoryService.listStockTransactions(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const exportInventory = asyncHandler(async (req, res) => {
  const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
  const file = await inventoryService.exportInventoryWorkbook(req.clinicId, format);
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  res.send(Buffer.from(file.buffer));
});
