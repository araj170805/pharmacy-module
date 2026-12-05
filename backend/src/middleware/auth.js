import jwt from 'jsonwebtoken';
import { getEnv } from '../config/env.js';
import { User } from '../models/User.js';
import { Clinic } from '../models/Clinic.js';
import { RolePermission } from '../models/RolePermission.js';
import { DEFAULT_ROLE_PERMISSIONS, ROLES } from '../constants/roles.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    let token = '';
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    }

    if (!token) {
      return next(new UnauthorizedError('Authentication token is required'));
    }

    const env = getEnv();
    let payload;
    try {
      payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return next(new UnauthorizedError('Access token has expired'));
      }
      return next(new UnauthorizedError('Invalid access token'));
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      return next(new UnauthorizedError('User account no longer exists'));
    }
    if (!user.isActive) {
      return next(new ForbiddenError('User account has been deactivated'));
    }

    if (String(user.clinicId) !== String(payload.clinicId)) {
      return next(new UnauthorizedError('Clinic token mismatch'));
    }

    const clinic = await Clinic.findById(user.clinicId);
    if (!clinic || !clinic.isActive) {
      return next(new ForbiddenError('Associated clinic is inactive or not found'));
    }

    const rolePermDoc = await RolePermission.findOne({
      clinicId: user.clinicId,
      role: user.role,
    }).lean();

    const effectivePermissions = rolePermDoc?.permissions?.length
      ? rolePermDoc.permissions
      : DEFAULT_ROLE_PERMISSIONS[user.role] || [];

    req.user = user;
    req.clinic = clinic;
    req.clinicId = user.clinicId;
    req.permissions = new Set(effectivePermissions);
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requirePermission(...requiredPermissions) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (req.user.role === ROLES.SUPER_ADMIN) {
      return next();
    }
    const hasAll = requiredPermissions.every((perm) => req.permissions.has(perm));
    if (!hasAll) {
      return next(
        new ForbiddenError(
          `Missing required permission: ${requiredPermissions.join(', ')}`
        )
      );
    }
    return next();
  };
}

export function requireAnyPermission(...permissions) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (req.user.role === ROLES.SUPER_ADMIN) {
      return next();
    }
    const hasAny = permissions.some((perm) => req.permissions.has(perm));
    if (!hasAny) {
      return next(
        new ForbiddenError(
          `Requires one of permissions: ${permissions.join(', ')}`
        )
      );
    }
    return next();
  };
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new ForbiddenError('Insufficient role privileges'));
    }
    return next();
  };
}
