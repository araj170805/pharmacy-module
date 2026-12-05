import { User } from '../../models/User.js';
import { RolePermission } from '../../models/RolePermission.js';
import { ALL_PERMISSIONS, ALL_ROLES, DEFAULT_ROLE_PERMISSIONS, ROLES } from '../../constants/roles.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';
import { recordAuditLog } from '../../services/auditLogService.js';

export async function listUsers(clinicId, query) {
  const { page, limit, skip, sort } = parsePagination(query);
  const filter = { clinicId };

  if (query.search) {
    const regex = new RegExp(query.search.trim(), 'i');
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }
  if (query.role) filter.role = query.role;
  if (query.isActive !== undefined && query.isActive !== '') {
    filter.isActive = query.isActive === 'true' || query.isActive === true;
  }

  const [items, total] = await Promise.all([
    User.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    User.countDocuments(filter),
  ]);

  return buildPaginatedResponse(items, total, { page, limit });
}

export async function createUser(clinicId, actor, data, req) {
  const existing = await User.findOne({ clinicId, email: data.email });
  if (existing) {
    throw new ConflictError(`A user with email ${data.email} already exists in this clinic`);
  }

  if (data.role === ROLES.SUPER_ADMIN && actor.role !== ROLES.SUPER_ADMIN) {
    throw new ForbiddenError('Only SUPER_ADMIN can create another SUPER_ADMIN');
  }

  const passwordHash = await User.hashPassword(data.password);
  const user = await User.create({
    clinicId,
    name: data.name,
    email: data.email,
    phone: data.phone || '',
    role: data.role,
    passwordHash,
    isActive: data.isActive ?? true,
    createdBy: actor._id,
    updatedBy: actor._id,
  });

  await recordAuditLog({
    clinicId,
    user: actor,
    action: 'USER_CREATE',
    module: 'USERS',
    entityType: 'User',
    entityId: user._id,
    description: `Created user ${user.email} with role ${user.role}`,
    newData: { name: user.name, email: user.email, role: user.role, isActive: user.isActive },
    req,
  });

  return user.toSafeJSON();
}

export async function updateUser(clinicId, actor, userId, data, req) {
  const user = await User.findOne({ _id: userId, clinicId }).select('+refreshSessions');
  if (!user) throw new NotFoundError('User not found');

  if (String(user._id) === String(actor._id) && data.isActive === false) {
    throw new ForbiddenError('You cannot deactivate your own account');
  }

  if (data.role === ROLES.SUPER_ADMIN && actor.role !== ROLES.SUPER_ADMIN) {
    throw new ForbiddenError('Only SUPER_ADMIN can assign SUPER_ADMIN role');
  }

  const prev = { name: user.name, phone: user.phone, role: user.role, isActive: user.isActive };

  if (data.name !== undefined) user.name = data.name;
  if (data.phone !== undefined) user.phone = data.phone;
  if (data.role !== undefined) user.role = data.role;
  if (data.isActive !== undefined) {
    user.isActive = data.isActive;
    if (!data.isActive) {
      user.refreshSessions = [];
    }
  }
  if (data.newPassword) {
    user.passwordHash = await User.hashPassword(data.newPassword);
    user.refreshSessions = [];
  }
  user.updatedBy = actor._id;
  await user.save();

  await recordAuditLog({
    clinicId,
    user: actor,
    action: 'USER_UPDATE',
    module: 'USERS',
    entityType: 'User',
    entityId: user._id,
    description: `Updated user ${user.email}`,
    previousData: prev,
    newData: { name: user.name, phone: user.phone, role: user.role, isActive: user.isActive },
    req,
  });

  return user.toSafeJSON();
}

export async function listRolesAndPermissions(clinicId) {
  const existingDocs = await RolePermission.find({ clinicId }).lean();
  const byRole = new Map(existingDocs.map((d) => [d.role, d]));

  const roles = ALL_ROLES.map((role) => {
    const doc = byRole.get(role);
    return {
      role,
      permissions: doc?.permissions || DEFAULT_ROLE_PERMISSIONS[role] || [],
      description: doc?.description || '',
      updatedAt: doc?.updatedAt || null,
    };
  });

  return { roles, allPermissions: ALL_PERMISSIONS };
}

export async function updateRolePermissions(clinicId, actor, role, data, req) {
  if (!ALL_ROLES.includes(role)) {
    throw new NotFoundError('Role not found');
  }
  if (role === ROLES.SUPER_ADMIN) {
    throw new ForbiddenError('SUPER_ADMIN permissions cannot be restricted');
  }

  const existing = await RolePermission.findOne({ clinicId, role }).lean();
  const updated = await RolePermission.findOneAndUpdate(
    { clinicId, role },
    {
      $set: {
        permissions: data.permissions,
        ...(data.description !== undefined ? { description: data.description } : {}),
        updatedBy: actor._id,
      },
    },
    { upsert: true, new: true }
  );

  await recordAuditLog({
    clinicId,
    user: actor,
    action: 'ROLE_PERMISSIONS_UPDATE',
    module: 'ROLES',
    entityType: 'RolePermission',
    entityId: updated._id,
    description: `Updated permissions for role ${role}`,
    previousData: existing?.permissions || DEFAULT_ROLE_PERMISSIONS[role],
    newData: updated.permissions,
    req,
  });

  return updated;
}
