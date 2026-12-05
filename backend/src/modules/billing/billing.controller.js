import { asyncHandler } from '../../utils/asyncHandler.js';
import * as billingService from './billing.service.js';

export const previewFefo = asyncHandler(async (req, res) => {
  const data = await billingService.previewFefoBilling(req.clinicId, req.body);
  res.json({ success: true, data });
});

export const createSale = asyncHandler(async (req, res) => {
  const data = await billingService.createSale(
    req.clinicId,
    req.user,
    req.permissions,
    req.body,
    req
  );
  res.status(data.idempotentReplay ? 200 : 201).json({ success: true, data });
});

export const listSales = asyncHandler(async (req, res) => {
  const data = await billingService.listSales(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const getSale = asyncHandler(async (req, res) => {
  const data = await billingService.getSaleDetails(req.clinicId, req.params.id);
  res.json({ success: true, data });
});

export const downloadInvoicePdf = asyncHandler(async (req, res) => {
  const { buffer, invoiceNumber } = await billingService.buildInvoicePdf(
    req.clinicId,
    req.params.id
  );
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${invoiceNumber}.pdf"`);
  res.send(buffer);
});
