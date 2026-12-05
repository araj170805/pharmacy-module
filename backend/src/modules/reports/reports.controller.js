import { asyncHandler } from '../../utils/asyncHandler.js';
import * as reportsService from './reports.service.js';

export const inventoryValuation = asyncHandler(async (req, res) => {
  const data = await reportsService.getInventoryValuationReport(req.clinicId);
  res.json({ success: true, data });
});

export const expiryValue = asyncHandler(async (req, res) => {
  const data = await reportsService.getExpiryValueReport(req.clinicId, req.query.days);
  res.json({ success: true, data });
});

export const stockDiscrepancy = asyncHandler(async (req, res) => {
  const data = await reportsService.getStockDiscrepancyReport(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const salesReport = asyncHandler(async (req, res) => {
  const data = await reportsService.getSalesReport(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const medicineSales = asyncHandler(async (req, res) => {
  const data = await reportsService.getMedicineSalesAndProfitReport(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const supplierPurchases = asyncHandler(async (req, res) => {
  const data = await reportsService.getSupplierPurchaseReport(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const salesReturns = asyncHandler(async (req, res) => {
  const data = await reportsService.getSalesReturnReport(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const outstandingPayments = asyncHandler(async (req, res) => {
  const data = await reportsService.getOutstandingPaymentsReport(req.clinicId);
  res.json({ success: true, data });
});

export const exportPdf = asyncHandler(async (req, res) => {
  const type = req.query.type === 'sales' ? 'sales' : 'inventory';
  const buffer = await reportsService.generatePrintableReportPdf(req.clinicId, type, req.query);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${type}-report.pdf"`);
  res.send(buffer);
});

export const exportExcel = asyncHandler(async (req, res) => {
  const type = req.query.type === 'sales' ? 'sales' : 'inventory';
  const buffer = await reportsService.generateReportExcel(req.clinicId, type, req.query);
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${type}-report.xlsx"`);
  res.send(Buffer.from(buffer));
});
