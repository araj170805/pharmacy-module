import { asyncHandler } from '../../utils/asyncHandler.js';
import * as returnsService from './returns.service.js';

export const listReturns = asyncHandler(async (req, res) => {
  const data = await returnsService.listSalesReturns(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const createReturn = asyncHandler(async (req, res) => {
  const data = await returnsService.processSalesReturn(req.clinicId, req.user, req.body, req);
  res.status(201).json({ success: true, data });
});
