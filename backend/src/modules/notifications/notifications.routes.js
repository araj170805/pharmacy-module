import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { PERMISSIONS } from '../../constants/roles.js';
import { Notification } from '../../models/Notification.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';
import { NotFoundError } from '../../utils/errors.js';
import { runNotificationChecksForClinic } from '../../services/notificationService.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requirePermission(PERMISSIONS.NOTIFICATION_READ),
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { clinicId: req.clinicId };
    if (req.query.type) filter.type = req.query.type;
    if (req.query.severity) filter.severity = req.query.severity;
    if (req.query.isRead !== undefined && req.query.isRead !== '') {
      filter.isRead = req.query.isRead === 'true';
    }

    const [items, total, unreadCount] = await Promise.all([
      Notification.find(filter)
        .populate('medicineId', 'medicineName dosageForm strength')
        .populate('batchId', 'batchNumber expiryDate availableQuantity')
        .sort({ isRead: 1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ clinicId: req.clinicId, isRead: false }),
    ]);

    res.json({
      success: true,
      data: {
        ...buildPaginatedResponse(items, total, { page, limit }),
        unreadCount,
      },
    });
  })
);

router.get(
  '/unread-count',
  requirePermission(PERMISSIONS.NOTIFICATION_READ),
  asyncHandler(async (req, res) => {
    const unreadCount = await Notification.countDocuments({
      clinicId: req.clinicId,
      isRead: false,
    });
    res.json({ success: true, data: { unreadCount } });
  })
);

const markAllReadHandler = asyncHandler(async (req, res) => {
  await Notification.updateMany(
    { clinicId: req.clinicId, isRead: false },
    { $set: { isRead: true, readBy: req.user._id, readAt: new Date() } }
  );
  res.json({ success: true, message: 'All notifications marked as read' });
});

router.patch('/read-all', requirePermission(PERMISSIONS.NOTIFICATION_READ), markAllReadHandler);
router.post('/mark-all-read', requirePermission(PERMISSIONS.NOTIFICATION_READ), markAllReadHandler);

router.patch(
  '/:id/read',
  requirePermission(PERMISSIONS.NOTIFICATION_READ),
  asyncHandler(async (req, res) => {
    const updated = await Notification.findOneAndUpdate(
      { _id: req.params.id, clinicId: req.clinicId },
      { $set: { isRead: true, readBy: req.user._id, readAt: new Date() } },
      { new: true }
    );
    if (!updated) throw new NotFoundError('Notification not found');
    res.json({ success: true, data: updated });
  })
);

router.post(
  '/run-checks',
  requirePermission(PERMISSIONS.NOTIFICATION_MANAGE),
  asyncHandler(async (req, res) => {
    const result = await runNotificationChecksForClinic(req.clinicId);
    res.json({ success: true, data: result });
  })
);

export default router;
