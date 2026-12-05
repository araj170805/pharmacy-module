import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as purchasesController from './purchases.controller.js';
import { cancelPurchaseSchema, createPurchaseSchema } from './purchases.validators.js';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.PURCHASE_READ), purchasesController.listPurchases);
router.get('/:id', requirePermission(PERMISSIONS.PURCHASE_READ), purchasesController.getPurchase);
router.post(
  '/',
  requirePermission(PERMISSIONS.PURCHASE_WRITE),
  validate({ body: createPurchaseSchema }),
  purchasesController.createPurchase
);
router.post(
  '/:id/confirm',
  requirePermission(PERMISSIONS.PURCHASE_CONFIRM),
  purchasesController.confirmPurchase
);
router.post(
  '/:id/cancel',
  requirePermission(PERMISSIONS.PURCHASE_WRITE),
  validate({ body: cancelPurchaseSchema }),
  purchasesController.cancelPurchase
);

export default router;
