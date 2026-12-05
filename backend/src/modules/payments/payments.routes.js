import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as paymentsController from './payments.controller.js';
import { recordPaymentSchema } from './payments.validators.js';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.PAYMENT_READ), paymentsController.listPayments);
router.post(
  '/',
  requirePermission(PERMISSIONS.PAYMENT_WRITE),
  validate({ body: recordPaymentSchema }),
  paymentsController.createPayment
);

export default router;
