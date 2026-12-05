import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { getEnv } from '../../config/env.js';
import { Clinic } from '../../models/Clinic.js';
import { PharmacySettings } from '../../models/PharmacySettings.js';
import { RolePermission } from '../../models/RolePermission.js';
import { User } from '../../models/User.js';
import { ALL_ROLES, DEFAULT_ROLE_PERMISSIONS, ROLES } from '../../constants/roles.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../utils/errors.js';
import { recordAuditLog } from '../../services/auditLogService.js';

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseExpiryToMs(expiryStr) {
  const match = String(expiryStr || '7d').match(/^(\d+)([smhd])$/);
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const val = parseInt(match[1], 10);
  const unit = match[2];
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[unit];
  return val * mult;
}

export function signAccessToken(user) {
  const env = getEnv();
  return jwt.sign(
    {
      sub: String(user._id),
      clinicId: String(user.clinicId),
      role: user.role,
      email: user.email,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.ACCESS_TOKEN_EXPIRY }
  );
}

export function signRefreshToken(user) {
  const env = getEnv();
  const jti = crypto.randomBytes(16).toString('hex');
  return jwt.sign(
    {
      sub: String(user._id),
      clinicId: String(user.clinicId),
      jti,
    },
    env.JWT_REFRESH_SECRET,
    { expiresIn: env.REFRESH_TOKEN_EXPIRY }
  );
}

export async function ensureClinicDefaults(clinicId, pharmacyName) {
  await PharmacySettings.findOneAndUpdate(
    { clinicId },
    {
      $setOnInsert: {
        clinicId,
        pharmacyName: pharmacyName || 'MedCore Pharmacy',
      },
    },
    { upsert: true, new: true }
  );

  for (const role of ALL_ROLES) {
    await RolePermission.findOneAndUpdate(
      { clinicId, role },
      {
        $setOnInsert: {
          clinicId,
          role,
          permissions: DEFAULT_ROLE_PERMISSIONS[role] || [],
        },
      },
      { upsert: true }
    );
  }
}

export async function getEffectivePermissions(clinicId, role) {
  const doc = await RolePermission.findOne({ clinicId, role }).lean();
  return doc?.permissions?.length ? doc.permissions : DEFAULT_ROLE_PERMISSIONS[role] || [];
}

export async function checkSetupStatus() {
  const userCount = await User.countDocuments();
  return { needsInitialSetup: userCount === 0 };
}

export async function setupInitialAdmin(data, req) {
  const existingUsers = await User.countDocuments();
  if (existingUsers > 0) {
    throw new ConflictError('Initial setup has already been completed');
  }

  const env = getEnv();
  const clinicCode = data.clinicCode || env.CLINIC_ID || 'default-clinic';

  let clinic = await Clinic.findOne({ code: clinicCode });
  if (!clinic) {
    clinic = await Clinic.create({
      code: clinicCode,
      name: data.clinicName,
    });
  }

  await ensureClinicDefaults(clinic._id, data.pharmacyName || data.clinicName);

  const passwordHash = await User.hashPassword(data.password);
  const admin = await User.create({
    clinicId: clinic._id,
    name: data.name,
    email: data.email,
    phone: data.phone || '',
    passwordHash,
    role: ROLES.SUPER_ADMIN,
    isActive: true,
  });

  await recordAuditLog({
    clinicId: clinic._id,
    user: admin,
    action: 'INITIAL_SETUP',
    module: 'AUTH',
    entityType: 'User',
    entityId: admin._id,
    description: `Initial SUPER_ADMIN account created for ${admin.email}`,
    req,
  });

  return { clinic, user: admin.toSafeJSON() };
}

export async function login({ email, username, identifier, password, clinicCode }, req) {
  const env = getEnv();
  const loginKey = (identifier || username || email || '').trim().toLowerCase();
  let clinic = null;

  if (clinicCode) {
    clinic = await Clinic.findOne({ code: clinicCode, isActive: true });
  } else {
    clinic = await Clinic.findOne({ code: env.CLINIC_ID, isActive: true });
    if (!clinic) {
      clinic = await Clinic.findOne({ isActive: true });
    }
  }

  if (!clinic) {
    throw new UnauthorizedError('Invalid credentials');
  }

  const user = await User.findOne({
    clinicId: clinic._id,
    $or: [{ email: loginKey }, { username: loginKey }],
  }).select('+passwordHash +refreshSessions');

  if (!user) {
    await recordAuditLog({
      clinicId: clinic._id,
      userName: loginKey,
      action: 'LOGIN_FAILED',
      module: 'AUTH',
      description: `Failed login attempt for unknown identifier ${loginKey}`,
      req,
      status: 'FAILURE',
    });
    throw new UnauthorizedError('Invalid username/email or password');
  }

  if (!user.isActive) {
    await recordAuditLog({
      clinicId: clinic._id,
      user,
      action: 'LOGIN_BLOCKED',
      module: 'AUTH',
      entityType: 'User',
      entityId: user._id,
      description: `Deactivated user ${user.email} attempted login`,
      req,
      status: 'FAILURE',
    });
    throw new ForbiddenError('Account is deactivated. Contact your administrator.');
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    throw new ForbiddenError('Account temporarily locked due to multiple failed login attempts');
  }

  const passwordOk = await user.comparePassword(password);
  if (!passwordOk) {
    user.failedLoginAttempts += 1;
    if (user.failedLoginAttempts >= 5) {
      user.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
    }
    await user.save();

    await recordAuditLog({
      clinicId: clinic._id,
      user,
      action: 'LOGIN_FAILED',
      module: 'AUTH',
      entityType: 'User',
      entityId: user._id,
      description: `Invalid password for ${user.email}`,
      req,
      status: 'FAILURE',
    });
    throw new UnauthorizedError('Invalid email or password');
  }

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const refreshExpiresMs = parseExpiryToMs(env.REFRESH_TOKEN_EXPIRY);
  const now = new Date();

  const activeSessions = (user.refreshSessions || []).filter((s) => s.expiresAt > now).slice(-9);
  activeSessions.push({
    tokenHash: hashToken(refreshToken),
    userAgent: req?.headers['user-agent'] || '',
    ipAddress: req?.headers['x-forwarded-for']?.split(',')[0]?.trim() || req?.ip || '',
    expiresAt: new Date(Date.now() + refreshExpiresMs),
    createdAt: now,
  });

  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;
  user.lastLoginAt = now;
  user.lastLoginIp = req?.headers['x-forwarded-for']?.split(',')[0]?.trim() || req?.ip || '';
  user.refreshSessions = activeSessions;
  await user.save();

  const permissions = await getEffectivePermissions(clinic._id, user.role);

  await recordAuditLog({
    clinicId: clinic._id,
    user,
    action: 'LOGIN_SUCCESS',
    module: 'AUTH',
    entityType: 'User',
    entityId: user._id,
    description: `User ${user.email} logged in`,
    req,
  });

  return {
    accessToken,
    refreshToken,
    user: {
      ...user.toSafeJSON(),
      permissions,
      clinic: {
        _id: clinic._id,
        code: clinic.code,
        name: clinic.name,
      },
    },
  };
}

export async function refreshAccessToken(refreshToken, req) {
  if (!refreshToken) {
    throw new UnauthorizedError('Refresh token is required');
  }

  const env = getEnv();
  let payload;
  try {
    payload = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET);
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }

  const user = await User.findById(payload.sub).select('+refreshSessions');
  if (!user) {
    throw new UnauthorizedError('User not found');
  }
  if (!user.isActive) {
    throw new ForbiddenError('Account has been deactivated');
  }

  const tokenHash = hashToken(refreshToken);
  const now = new Date();
  const matchingSession = (user.refreshSessions || []).find(
    (s) => s.tokenHash === tokenHash && s.expiresAt > now
  );

  if (!matchingSession) {
    throw new UnauthorizedError('Refresh session is invalid or revoked');
  }

  const newAccessToken = signAccessToken(user);
  const newRefreshToken = signRefreshToken(user);
  const refreshExpiresMs = parseExpiryToMs(env.REFRESH_TOKEN_EXPIRY);

  user.refreshSessions = user.refreshSessions
    .filter((s) => s.tokenHash !== tokenHash && s.expiresAt > now)
    .concat([
      {
        tokenHash: hashToken(newRefreshToken),
        userAgent: req?.headers['user-agent'] || '',
        ipAddress: req?.headers['x-forwarded-for']?.split(',')[0]?.trim() || req?.ip || '',
        expiresAt: new Date(Date.now() + refreshExpiresMs),
        createdAt: now,
      },
    ]);
  await user.save();

  const clinic = await Clinic.findById(user.clinicId);
  const permissions = await getEffectivePermissions(user.clinicId, user.role);

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
    user: {
      ...user.toSafeJSON(),
      permissions,
      clinic: clinic
        ? { _id: clinic._id, code: clinic.code, name: clinic.name }
        : null,
    },
  };
}

export async function logout(userId, refreshToken, req) {
  if (!userId) return;
  const user = await User.findById(userId).select('+refreshSessions');
  if (!user) return;

  if (refreshToken) {
    const tokenHash = hashToken(refreshToken);
    user.refreshSessions = (user.refreshSessions || []).filter((s) => s.tokenHash !== tokenHash);
    await user.save();
  }

  await recordAuditLog({
    clinicId: user.clinicId,
    user,
    action: 'LOGOUT',
    module: 'AUTH',
    entityType: 'User',
    entityId: user._id,
    description: `User ${user.email} logged out`,
    req,
  });
}

export async function logoutAll(userId, req) {
  const user = await User.findById(userId).select('+refreshSessions');
  if (!user) throw new NotFoundError('User not found');

  user.refreshSessions = [];
  await user.save();

  await recordAuditLog({
    clinicId: user.clinicId,
    user,
    action: 'LOGOUT_ALL',
    module: 'AUTH',
    entityType: 'User',
    entityId: user._id,
    description: `All sessions revoked for ${user.email}`,
    req,
  });
}

export async function changePassword(userId, { currentPassword, newPassword }, req) {
  const user = await User.findById(userId).select('+passwordHash +refreshSessions');
  if (!user) throw new NotFoundError('User not found');

  const valid = await user.comparePassword(currentPassword);
  if (!valid) {
    throw new ValidationError('Current password is incorrect');
  }

  user.passwordHash = await User.hashPassword(newPassword);
  user.refreshSessions = [];
  await user.save();

  await recordAuditLog({
    clinicId: user.clinicId,
    user,
    action: 'CHANGE_PASSWORD',
    module: 'AUTH',
    entityType: 'User',
    entityId: user._id,
    description: `Password changed for ${user.email}`,
    req,
  });
}

export async function requestPasswordReset({ email, clinicCode }) {
  const env = getEnv();
  const isSmtpConfigured = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
  if (!isSmtpConfigured) {
    return {
      configured: false,
      message:
        'Email infrastructure (SMTP) is not configured. Contact your administrator to reset your password.',
    };
  }

  const clinic = clinicCode
    ? await Clinic.findOne({ code: clinicCode, isActive: true })
    : await Clinic.findOne({ code: env.CLINIC_ID, isActive: true });

  if (!clinic) {
    return { configured: true, message: 'If the account exists, a reset link has been sent.' };
  }

  const user = await User.findOne({ clinicId: clinic._id, email, isActive: true });
  if (user) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    user.passwordResetTokenHash = hashToken(rawToken);
    user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
  }

  return { configured: true, message: 'If the account exists, a reset link has been sent.' };
}

export async function resetPassword({ token, newPassword }) {
  const tokenHash = hashToken(token);
  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
  }).select('+passwordHash +refreshSessions');

  if (!user) {
    throw new ValidationError('Reset token is invalid or has expired');
  }

  user.passwordHash = await User.hashPassword(newPassword);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  user.refreshSessions = [];
  await user.save();
}
