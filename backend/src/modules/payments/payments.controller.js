import { asyncHandler } from '../../utils/asyncHandler.js';
import * as paymentsService from './payments.service.js';

export const listPayments = asyncHandler(async (req, res) => {
  const data = await paymentsService.listPayments(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const createPayment = asyncHandler(async (req, res) => {
  const data = await paymentsService.recordPayment(req.clinicId, req.user, req.body, req);
  res.status(201).json({ success: true, data });
});
