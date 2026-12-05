import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as reportsController from './reports.controller.js';

const router = Router();

router.use(authenticate);

router.get(
  '/inventory-valuation',
  requirePermission(PERMISSIONS.REPORT_READ),
  reportsController.inventoryValuation
);
router.get(
  '/expiry-value',
  requirePermission(PERMISSIONS.REPORT_READ),
  reportsController.expiryValue
);
router.get(
  '/stock-discrepancy',
  requirePermission(PERMISSIONS.REPORT_READ),
  reportsController.stockDiscrepancy
);
router.get('/sales', requirePermission(PERMISSIONS.REPORT_READ), reportsController.salesReport);
router.get('/sales-summary', requirePermission(PERMISSIONS.REPORT_READ), reportsController.salesReport);
router.get(
  '/medicine-sales',
  requirePermission(PERMISSIONS.REPORT_READ),
  reportsController.medicineSales
);
router.get(
  '/medicine-sales-profit',
  requirePermission(PERMISSIONS.REPORT_READ),
  reportsController.medicineSales
);
router.get(
  '/supplier-purchases',
  requirePermission(PERMISSIONS.REPORT_READ),
  reportsController.supplierPurchases
);
router.get(
  '/sales-returns',
  requirePermission(PERMISSIONS.REPORT_READ),
  reportsController.salesReturns
);
router.get(
  '/outstanding-payments',
  requirePermission(PERMISSIONS.REPORT_READ),
  reportsController.outstandingPayments
);
router.get(
  '/export-pdf',
  requirePermission(PERMISSIONS.REPORT_EXPORT),
  reportsController.exportPdf
);
router.get(
  '/export-excel',
  requirePermission(PERMISSIONS.REPORT_EXPORT),
  reportsController.exportExcel
);

export default router;
