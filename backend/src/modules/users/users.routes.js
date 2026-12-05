import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '../../constants/roles.js';
import * as usersController from './users.controller.js';
import {
  createUserSchema,
  updateRolePermissionsSchema,
  updateUserSchema,
} from './users.validators.js';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.USER_READ), usersController.listUsers);
router.post(
  '/',
  requirePermission(PERMISSIONS.USER_MANAGE),
  validate({ body: createUserSchema }),
  usersController.createUser
);
router.patch(
  '/:id',
  requirePermission(PERMISSIONS.USER_MANAGE),
  validate({ body: updateUserSchema }),
  usersController.updateUser
);

router.get('/roles/matrix', requirePermission(PERMISSIONS.ROLE_MANAGE), usersController.listRoles);
router.put(
  '/roles/:role',
  requirePermission(PERMISSIONS.ROLE_MANAGE),
  validate({ body: updateRolePermissionsSchema }),
  usersController.updateRolePermissions
);

export default router;
