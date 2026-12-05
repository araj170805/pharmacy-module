import { AuditLog } from '../models/AuditLog.js';
import logger from '../config/logger.js';

export async function recordAuditLog(
  {
    clinicId,
    user = null,
    userId = null,
    userName = 'System',
    userRole = '',
    action,
    module,
    entityType = '',
    entityId = '',
    description,
    previousData = null,
    newData = null,
    req = null,
    status = 'SUCCESS',
  },
  session = null
) {
  try {
    const resolvedUserId = user?._id || userId || null;
    const resolvedUserName = user?.name || userName;
    const resolvedUserRole = user?.role || userRole;
    const ipAddress = req
      ? req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || ''
      : '';
    const userAgent = req ? req.headers['user-agent'] || '' : '';

    const doc = {
      clinicId,
      userId: resolvedUserId,
      userName: resolvedUserName,
      userRole: resolvedUserRole,
      action,
      module,
      entityType,
      entityId: entityId ? String(entityId) : '',
      description,
      previousData,
      newData,
      ipAddress,
      userAgent,
      status,
      timestamp: new Date(),
    };

    if (session) {
      await AuditLog.create([doc], { session });
    } else {
      await AuditLog.create(doc);
    }
  } catch (err) {
    logger.error(`Audit log write failed: ${err.message}`);
  }
}
