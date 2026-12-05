import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as medicinesController from './medicines.controller.js';
import { createMedicineSchema, updateMedicineSchema } from './medicines.validators.js';
import { z } from 'zod';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.MEDICINE_READ), medicinesController.listMedicines);
router.get(
  '/filters/options',
  requirePermission(PERMISSIONS.MEDICINE_READ),
  medicinesController.getFilterOptions
);
router.get(
  '/barcode/:barcode',
  requirePermission(PERMISSIONS.MEDICINE_READ),
  medicinesController.lookupBarcode
);
router.get(
  '/:id/availability',
  requirePermission(PERMISSIONS.MEDICINE_READ),
  medicinesController.checkAvailability
);
router.get('/:id', requirePermission(PERMISSIONS.MEDICINE_READ), medicinesController.getMedicine);

router.post(
  '/',
  requirePermission(PERMISSIONS.MEDICINE_WRITE),
  validate({ body: createMedicineSchema }),
  medicinesController.createMedicine
);
router.put(
  '/:id',
  requirePermission(PERMISSIONS.MEDICINE_WRITE),
  validate({ body: updateMedicineSchema }),
  medicinesController.updateMedicine
);
router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.MEDICINE_DEACTIVATE),
  validate({ body: z.object({ isActive: z.boolean() }) }),
  medicinesController.setMedicineActive
);

export default router;
