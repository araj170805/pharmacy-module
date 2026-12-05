import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as settingsController from './settings.controller.js';
import { updateSettingsSchema } from './settings.validators.js';

const router = Router();

router.use(authenticate);

router.get('/', settingsController.getSettings);
router.put(
  '/',
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  validate({ body: updateSettingsSchema }),
  settingsController.updateSettings
);
router.get(
  '/backup',
  requirePermission(PERMISSIONS.BACKUP_MANAGE),
  settingsController.exportBackup
);
router.post(
  '/restore',
  requirePermission(PERMISSIONS.BACKUP_MANAGE),
  settingsController.restoreBackup
);

export default router;
