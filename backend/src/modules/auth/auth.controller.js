import { asyncHandler } from '../../utils/asyncHandler.js';
import { getEnv } from '../../config/env.js';
import * as authService from './auth.service.js';

function setRefreshCookie(res, refreshToken) {
  const env = getEnv();
  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.NODE_ENV === 'production' ? 'strict' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });
}

export const getSetupStatus = asyncHandler(async (_req, res) => {
  const status = await authService.checkSetupStatus();
  res.json({ success: true, data: status });
});

export const setupAdmin = asyncHandler(async (req, res) => {
  const result = await authService.setupInitialAdmin(req.body, req);
  res.status(201).json({ success: true, data: result });
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body, req);
  setRefreshCookie(res, result.refreshToken);
  res.json({
    success: true,
    data: {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: result.user,
    },
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  const result = await authService.refreshAccessToken(token, req);
  setRefreshCookie(res, result.refreshToken);
  res.json({
    success: true,
    data: {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: result.user,
    },
  });
});

export const logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  await authService.logout(req.user?._id, token, req);
  res.clearCookie('refreshToken', { path: '/api/auth' });
  res.json({ success: true, message: 'Logged out successfully' });
});

export const logoutAll = asyncHandler(async (req, res) => {
  await authService.logoutAll(req.user._id, req);
  res.clearCookie('refreshToken', { path: '/api/auth' });
  res.json({ success: true, message: 'All sessions revoked' });
});

export const me = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      ...req.user.toSafeJSON(),
      permissions: Array.from(req.permissions),
      clinic: {
        _id: req.clinic._id,
        code: req.clinic.code,
        name: req.clinic.name,
      },
    },
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user._id, req.body, req);
  res.clearCookie('refreshToken', { path: '/api/auth' });
  res.json({ success: true, message: 'Password updated. Please log in again.' });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const result = await authService.requestPasswordReset(req.body);
  res.json({ success: true, data: result });
});

export const resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPassword(req.body);
  res.json({ success: true, message: 'Password has been reset successfully' });
});
