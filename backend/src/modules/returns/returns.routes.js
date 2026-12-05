import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as returnsController from './returns.controller.js';
import { createSalesReturnSchema } from './returns.validators.js';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.RETURN_READ), returnsController.listReturns);
router.post(
  '/',
  requirePermission(PERMISSIONS.RETURN_PROCESS),
  validate({ body: createSalesReturnSchema }),
  returnsController.createReturn
);

export default router;
