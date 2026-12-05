import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as suppliersController from './suppliers.controller.js';
import { createSupplierSchema, updateSupplierSchema } from './suppliers.validators.js';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.SUPPLIER_READ), suppliersController.listSuppliers);
router.get('/:id', requirePermission(PERMISSIONS.SUPPLIER_READ), suppliersController.getSupplier);
router.post(
  '/',
  requirePermission(PERMISSIONS.SUPPLIER_WRITE),
  validate({ body: createSupplierSchema }),
  suppliersController.createSupplier
);
router.put(
  '/:id',
  requirePermission(PERMISSIONS.SUPPLIER_WRITE),
  validate({ body: updateSupplierSchema }),
  suppliersController.updateSupplier
);

export default router;
