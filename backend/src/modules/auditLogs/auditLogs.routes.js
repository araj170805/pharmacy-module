import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { PERMISSIONS } from '../../constants/roles.js';
import { AuditLog } from '../../models/AuditLog.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';

const router = Router();

router.use(authenticate, requirePermission(PERMISSIONS.AUDIT_READ));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query, { sortBy: 'timestamp' });
    const filter = { clinicId: req.clinicId };

    if (req.query.module) filter.module = req.query.module;
    if (req.query.action) filter.action = new RegExp(req.query.action.trim(), 'i');
    if (req.query.status) filter.status = req.query.status;
    if (req.query.userId) filter.userId = req.query.userId;
    if (req.query.search) {
      const regex = new RegExp(req.query.search.trim(), 'i');
      filter.$or = [{ description: regex }, { userName: regex }, { action: regex }];
    }
    if (req.query.startDate || req.query.endDate) {
      filter.timestamp = {};
      if (req.query.startDate) filter.timestamp.$gte = new Date(req.query.startDate);
      if (req.query.endDate) {
        const end = new Date(req.query.endDate);
        end.setHours(23, 59, 59, 999);
        filter.timestamp.$lte = end;
      }
    }

    const [items, total] = await Promise.all([
      AuditLog.find(filter).sort({ timestamp: -1 }).skip(skip).limit(limit).lean(),
      AuditLog.countDocuments(filter),
    ]);

    res.json({ success: true, data: buildPaginatedResponse(items, total, { page, limit }) });
  })
);

export default router;
