import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { uploadPdf, uploadSpreadsheet } from '../../middleware/upload.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as importsController from './imports.controller.js';

const router = Router();

router.use(authenticate);

router.get('/template', requirePermission(PERMISSIONS.IMPORT_READ), importsController.downloadTemplate);
router.get('/', requirePermission(PERMISSIONS.IMPORT_READ), importsController.listImportJobs);
router.get('/:id', requirePermission(PERMISSIONS.IMPORT_READ), importsController.getImportJob);

router.post(
  '/spreadsheet',
  requirePermission(PERMISSIONS.IMPORT_EXECUTE),
  uploadSpreadsheet,
  importsController.uploadSpreadsheet
);
router.post(
  '/pdf',
  requirePermission(PERMISSIONS.IMPORT_EXECUTE),
  uploadPdf,
  importsController.uploadPdf
);
router.put(
  '/:id/rows',
  requirePermission(PERMISSIONS.IMPORT_EXECUTE),
  importsController.updateImportRows
);
router.post(
  '/:id/confirm',
  requirePermission(PERMISSIONS.IMPORT_EXECUTE),
  importsController.confirmImport
);

export default router;
