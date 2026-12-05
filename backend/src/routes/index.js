import { Router } from 'express';
import authRoutes from '../modules/auth/auth.routes.js';
import usersRoutes from '../modules/users/users.routes.js';
import settingsRoutes from '../modules/settings/settings.routes.js';
import medicinesRoutes from '../modules/medicines/medicines.routes.js';
import batchesRoutes from '../modules/batches/batches.routes.js';
import inventoryRoutes from '../modules/inventory/inventory.routes.js';
import suppliersRoutes from '../modules/suppliers/suppliers.routes.js';
import purchasesRoutes from '../modules/purchases/purchases.routes.js';
import billingRoutes from '../modules/billing/billing.routes.js';
import paymentsRoutes from '../modules/payments/payments.routes.js';
import returnsRoutes from '../modules/returns/returns.routes.js';
import importsRoutes from '../modules/imports/imports.routes.js';
import notificationsRoutes from '../modules/notifications/notifications.routes.js';
import reportsRoutes from '../modules/reports/reports.routes.js';
import auditLogsRoutes from '../modules/auditLogs/auditLogs.routes.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({
    success: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/settings', settingsRoutes);
router.use('/medicines', medicinesRoutes);
router.use('/batches', batchesRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/suppliers', suppliersRoutes);
router.use('/purchases', purchasesRoutes);
router.use('/billing', billingRoutes);
router.use('/payments', paymentsRoutes);
router.use('/returns', returnsRoutes);
router.use('/imports', importsRoutes);
router.use('/notifications', notificationsRoutes);
router.use('/reports', reportsRoutes);
router.use('/audit-logs', auditLogsRoutes);

export default router;
