import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as billingController from './billing.controller.js';
import { createSaleSchema, previewFefoSchema } from './billing.validators.js';

const router = Router();

router.use(authenticate);

router.post(
  '/preview-fefo',
  requirePermission(PERMISSIONS.BILLING_CREATE),
  validate({ body: previewFefoSchema }),
  billingController.previewFefo
);
router.post(
  '/sales',
  requirePermission(PERMISSIONS.BILLING_CREATE),
  validate({ body: createSaleSchema }),
  billingController.createSale
);
router.get('/sales', requirePermission(PERMISSIONS.BILLING_READ), billingController.listSales);
router.get('/sales/:id', requirePermission(PERMISSIONS.BILLING_READ), billingController.getSale);
router.get(
  '/sales/:id/invoice-pdf',
  requirePermission(PERMISSIONS.BILLING_READ),
  billingController.downloadInvoicePdf
);

export default router;
