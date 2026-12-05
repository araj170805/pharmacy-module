import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as batchesController from './batches.controller.js';
import { createBatchSchema, updateBatchSchema } from './batches.validators.js';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.BATCH_READ), batchesController.listBatches);
router.get(
  '/expiry-summary',
  requirePermission(PERMISSIONS.BATCH_READ),
  batchesController.getExpirySummary
);
router.get('/:id', requirePermission(PERMISSIONS.BATCH_READ), batchesController.getBatch);
router.post(
  '/',
  requirePermission(PERMISSIONS.BATCH_WRITE),
  validate({ body: createBatchSchema }),
  batchesController.createBatch
);
router.patch(
  '/:id',
  requirePermission(PERMISSIONS.BATCH_WRITE),
  validate({ body: updateBatchSchema }),
  batchesController.updateBatch
);

export default router;
