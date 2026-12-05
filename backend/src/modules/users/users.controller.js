import { asyncHandler } from '../../utils/asyncHandler.js';
import * as usersService from './users.service.js';

export const listUsers = asyncHandler(async (req, res) => {
  const data = await usersService.listUsers(req.clinicId, req.query);
  res.json({ success: true, data });
});

export const createUser = asyncHandler(async (req, res) => {
  const user = await usersService.createUser(req.clinicId, req.user, req.body, req);
  res.status(201).json({ success: true, data: user });
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await usersService.updateUser(req.clinicId, req.user, req.params.id, req.body, req);
  res.json({ success: true, data: user });
});

export const listRoles = asyncHandler(async (req, res) => {
  const data = await usersService.listRolesAndPermissions(req.clinicId);
  res.json({ success: true, data });
});

export const updateRolePermissions = asyncHandler(async (req, res) => {
  const data = await usersService.updateRolePermissions(
    req.clinicId,
    req.user,
    req.params.role,
    req.body,
    req
  );
  res.json({ success: true, data });
});
