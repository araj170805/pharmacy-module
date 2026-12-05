import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as inventoryController from './inventory.controller.js';
import {
  physicalVerificationSchema,
  stockAdjustmentSchema,
} from './inventory.validators.js';

const router = Router();

router.use(authenticate);

router.get('/dashboard', requirePermission(PERMISSIONS.INVENTORY_READ), inventoryController.getDashboard);
router.get('/adjustments', requirePermission(PERMISSIONS.INVENTORY_READ), inventoryController.listAdjustments);
router.get('/transactions', requirePermission(PERMISSIONS.STOCK_LEDGER_READ), inventoryController.listTransactions);
router.get('/export', requirePermission(PERMISSIONS.REPORT_EXPORT), inventoryController.exportInventory);

router.post(
  '/adjustments',
  requirePermission(PERMISSIONS.STOCK_ADJUST),
  validate({ body: stockAdjustmentSchema }),
  inventoryController.createAdjustment
);
router.post(
  '/physical-verification',
  requirePermission(PERMISSIONS.STOCK_ADJUST),
  validate({ body: physicalVerificationSchema }),
  inventoryController.physicalVerification
);

export default router;
