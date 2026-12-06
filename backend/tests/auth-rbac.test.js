import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { setupTestEnv, clearDatabase, teardownTestEnv } from './setup.js';
import { Clinic } from '../src/models/Clinic.js';
import { User } from '../src/models/User.js';
import { ensureClinicDefaults } from '../src/modules/auth/auth.service.js';
import { ROLES } from '../src/constants/roles.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

let app;

beforeAll(async () => {
  app = await setupTestEnv();
});

beforeEach(async () => {
  await clearDatabase();
});

afterAll(async () => {
  await teardownTestEnv();
});

describe('Authentication, RBAC & Cross-Clinic Isolation', () => {
  it('classifies wrapped MongoDB connection timeouts as service unavailable', () => {
    let response;
    const res = {
      status(statusCode) {
        this.statusCode = statusCode;
        return this;
      },
      json(body) {
        response = body;
        return this;
      },
    };

    errorHandler(
      new Error('Database operation failed', {
        cause: new Error('MongoServerSelectionError: connect ETIMEDOUT'),
      }),
      { method: 'POST', originalUrl: '/api/auth/login' },
      res,
      () => {}
    );

    expect(res.statusCode).toBe(503);
    expect(response.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(response.error.message).not.toContain('ETIMEDOUT');
    expect(response.error.stack).toBeUndefined();
  });

  it('allows both local Vite origins but rejects unconfigured origins', async () => {
    for (const origin of [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'https://pharmacy-module-eight.vercel.app',
    ]) {
      const preflight = await request(app)
        .options('/api/auth/login')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type');

      expect(preflight.status).toBe(204);
      expect(preflight.headers['access-control-allow-origin']).toBe(origin);
      expect(preflight.headers['access-control-allow-credentials']).toBe('true');
    }

    const untrustedPreflight = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://untrusted.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

    expect(untrustedPreflight.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('supports repeated login, authenticated use, logout and revoked refresh tokens', async () => {
    const clinic = await Clinic.create({ code: 'cycle-clinic', name: 'Cycle Clinic' });
    await ensureClinicDefaults(clinic._id, 'Cycle Pharmacy');
    const passwordHash = await User.hashPassword('Password123');
    await User.create({
      clinicId: clinic._id,
      name: 'Cycle Admin',
      email: 'cycle-admin@pharmacy.test',
      passwordHash,
      role: ROLES.SUPER_ADMIN,
    });

    for (let cycle = 0; cycle < 3; cycle += 1) {
      const login = await request(app).post('/api/auth/login').send({
        email: 'cycle-admin@pharmacy.test',
        password: 'Password123',
        clinicCode: 'cycle-clinic',
      });

      expect(login.status).toBe(200);
      const { accessToken, refreshToken } = login.body.data;
      expect(accessToken).toBeTruthy();
      expect(refreshToken).toBeTruthy();

      const authenticated = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(authenticated.status).toBe(200);

      const logout = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ refreshToken });
      expect(logout.status).toBe(200);

      const revokedRefresh = await request(app)
        .post('/api/auth/refresh')
        .send({ refreshToken });
      expect(revokedRefresh.status).toBe(401);
    }
  });

  it('completes initial admin setup, logs in, refreshes token, and rejects invalid credentials', async () => {
    const statusRes = await request(app).get('/api/auth/setup-status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.needsInitialSetup).toBe(true);

    const setupRes = await request(app).post('/api/auth/setup-admin').send({
      clinicCode: 'test-clinic',
      clinicName: 'Central Pharmacy Clinic',
      name: 'Dr Admin',
      email: 'admin@pharmacy.test',
      password: 'Password123',
    });
    expect(setupRes.status).toBe(201);

    // Duplicate initial setup should be blocked
    const dupSetup = await request(app).post('/api/auth/setup-admin').send({
      clinicName: 'Another',
      name: 'Hacker',
      email: 'hacker@pharmacy.test',
      password: 'Password123',
    });
    expect(dupSetup.status).toBe(409);

    // Wrong password
    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@pharmacy.test',
      password: 'WrongPassword1',
    });
    expect(badLogin.status).toBe(401);

    // Valid login
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'admin@pharmacy.test',
      password: 'Password123',
    });
    expect(loginRes.status).toBe(200);
    const { accessToken, refreshToken } = loginRes.body.data;
    expect(accessToken).toBeTruthy();
    expect(refreshToken).toBeTruthy();

    // Refresh token works
    const refreshRes = await request(app).post('/api/auth/refresh').send({ refreshToken });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();

    // Old rotated refresh token should now be rejected
    const replayRefresh = await request(app).post('/api/auth/refresh').send({ refreshToken });
    expect(replayRefresh.status).toBe(401);

    const expiredRefreshToken = jwt.sign(
      { sub: loginRes.body.data.user._id },
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: -10 }
    );
    const expiredRefresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: expiredRefreshToken });
    expect(expiredRefresh.status).toBe(401);

    // Expired access token rejected
    const expiredToken = jwt.sign(
      { sub: loginRes.body.data.user._id, clinicId: loginRes.body.data.user.clinic._id },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: -10 }
    );
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
  });

  it('enforces RBAC permissions, deactivated user block, and cross-clinic isolation', async () => {
    const clinicA = await Clinic.create({ code: 'test-clinic', name: 'Clinic A' });
    const clinicB = await Clinic.create({ code: 'clinic-b', name: 'Clinic B' });
    await ensureClinicDefaults(clinicA._id, 'Pharmacy A');
    await ensureClinicDefaults(clinicB._id, 'Pharmacy B');

    const pwHash = await User.hashPassword('Password123');
    await User.create({
      clinicId: clinicA._id,
      name: 'Admin A',
      email: 'admina@test.com',
      passwordHash: pwHash,
      role: ROLES.ADMIN,
    });
    await User.create({
      clinicId: clinicA._id,
      name: 'Viewer A',
      email: 'viewera@test.com',
      passwordHash: pwHash,
      role: ROLES.VIEWER,
    });
    await User.create({
      clinicId: clinicA._id,
      name: 'Inactive User',
      email: 'inactive@test.com',
      passwordHash: pwHash,
      role: ROLES.PHARMACIST,
      isActive: false,
    });
    await User.create({
      clinicId: clinicB._id,
      name: 'Admin B',
      email: 'adminb@test.com',
      passwordHash: pwHash,
      role: ROLES.ADMIN,
    });

    // Deactivated user login rejected
    const inactiveRes = await request(app).post('/api/auth/login').send({
      email: 'inactive@test.com',
      password: 'Password123',
      clinicCode: 'test-clinic',
    });
    expect(inactiveRes.status).toBe(403);

    const adminALogin = await request(app).post('/api/auth/login').send({
      email: 'admina@test.com',
      password: 'Password123',
      clinicCode: 'test-clinic',
    });
    const viewerALogin = await request(app).post('/api/auth/login').send({
      email: 'viewera@test.com',
      password: 'Password123',
      clinicCode: 'test-clinic',
    });
    const adminBLogin = await request(app).post('/api/auth/login').send({
      email: 'adminb@test.com',
      password: 'Password123',
      clinicCode: 'clinic-b',
    });

    const tokenAdminA = adminALogin.body.data.accessToken;
    const tokenViewerA = viewerALogin.body.data.accessToken;
    const tokenAdminB = adminBLogin.body.data.accessToken;

    // Viewer cannot create medicine
    const viewerCreate = await request(app)
      .post('/api/medicines')
      .set('Authorization', `Bearer ${tokenViewerA}`)
      .send({
        medicineName: 'Amoxicillin',
        dosageForm: 'Capsule',
        strength: '500mg',
        manufacturer: 'Cipla',
        unit: 'Capsule',
      });
    expect(viewerCreate.status).toBe(403);

    // Admin A creates medicine in Clinic A
    const medRes = await request(app)
      .post('/api/medicines')
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({
        medicineName: 'Amoxicillin',
        dosageForm: 'Capsule',
        strength: '500mg',
        manufacturer: 'Cipla',
        unit: 'Capsule',
      });
    expect(medRes.status).toBe(201);
    const medId = medRes.body.data._id;

    // Cross-read still blocked; also verify username-based login works
    const createdAdmin = await User.findOne({ clinicId: clinicA._id, email: 'admina@test.com' });
    createdAdmin.username = 'clinqo';
    createdAdmin.passwordHash = await User.hashPassword('123456');
    await createdAdmin.save();

    const usernameLogin = await request(app).post('/api/auth/login').send({
      email: 'clinqo',
      password: '123456',
      clinicCode: 'test-clinic',
    });
    expect(usernameLogin.status).toBe(200);
    expect(usernameLogin.body.data.accessToken).toBeTruthy();

    // Admin B cannot read Clinic A's medicine
    const crossRead = await request(app)
      .get(`/api/medicines/${medId}`)
      .set('Authorization', `Bearer ${tokenAdminB}`);
    expect(crossRead.status).toBe(404);
  });

  it('creates ADMIN and PHARMACIST users, enforces validation/duplicate/hash rules, and verifies login, RBAC, and clinic scoping', async () => {
    const clinicA = await Clinic.create({ code: 'test-clinic', name: 'Clinic A' });
    const clinicB = await Clinic.create({ code: 'clinic-b', name: 'Clinic B' });
    await ensureClinicDefaults(clinicA._id, 'Pharmacy A');
    await ensureClinicDefaults(clinicB._id, 'Pharmacy B');

    const pwHash = await User.hashPassword('Password123');
    await User.create({
      clinicId: clinicA._id,
      name: 'Super Admin A',
      username: 'clinqo',
      email: 'clinqo@pharmacy.local',
      passwordHash: pwHash,
      role: ROLES.SUPER_ADMIN,
    });
    await User.create({
      clinicId: clinicB._id,
      name: 'Admin B',
      email: 'adminb@test.com',
      passwordHash: pwHash,
      role: ROLES.ADMIN,
    });

    const saLogin = await request(app).post('/api/auth/login').send({
      email: 'clinqo',
      password: 'Password123',
      clinicCode: 'test-clinic',
    });
    expect(saLogin.status).toBe(200);
    const saToken = saLogin.body.data.accessToken;

    // 1. Missing required fields
    const missingRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${saToken}`)
      .send({ phone: '9950331877', role: 'ADMIN' });
    expect(missingRes.status).toBe(400);
    expect(missingRes.body.error.message).not.toBe('Invalid request body');
    expect(missingRes.body.error.details.some((d) => d.field === 'name')).toBe(true);
    expect(missingRes.body.error.details.some((d) => d.field === 'email')).toBe(true);
    expect(missingRes.body.error.details.some((d) => d.field === 'password')).toBe(true);

    // 2. Invalid email
    const badEmailRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: 'raj',
        email: 'not-an-email',
        phone: '9950331877',
        role: 'ADMIN',
        password: 'Password123',
      });
    expect(badEmailRes.status).toBe(400);
    expect(badEmailRes.body.error.details[0].field).toBe('email');

    // 3. Password missing uppercase (matches screenshot issue)
    const weakPwRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: 'raj',
        email: 'sale@gmail.com',
        phone: '9950331877',
        role: 'ADMIN',
        password: 'password123',
      });
    expect(weakPwRes.status).toBe(400);
    expect(weakPwRes.body.error.details[0].field).toBe('password');
    expect(weakPwRes.body.error.message).toContain('uppercase');

    // 4. Invalid role
    const badRoleRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: 'raj',
        email: 'sale@gmail.com',
        role: 'INVALID_ROLE',
        password: 'Password123',
      });
    expect(badRoleRes.status).toBe(400);
    expect(badRoleRes.body.error.details[0].field).toBe('role');

    // 5. Create ADMIN user successfully
    const createAdminRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: 'raj',
        email: 'sale@gmail.com',
        phone: '9950331877',
        role: 'ADMIN',
        password: 'Password123',
      });
    expect(createAdminRes.status).toBe(201);
    expect(createAdminRes.body.data.role).toBe('ADMIN');
    expect(String(createAdminRes.body.data.clinicId)).toBe(String(clinicA._id));
    expect(createAdminRes.body.data.passwordHash).toBeUndefined();

    // Verify password is hashed in DB
    const dbAdmin = await User.findById(createAdminRes.body.data._id).select('+passwordHash');
    expect(dbAdmin.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(dbAdmin.passwordHash).not.toBe('Password123');
    expect(await dbAdmin.comparePassword('Password123')).toBe(true);

    // 6. Duplicate email rejected
    const dupRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: 'raj 2',
        email: 'SALE@gmail.com',
        role: 'PHARMACIST',
        password: 'Password123',
      });
    expect(dupRes.status).toBe(409);

    // 7. Create PHARMACIST user successfully
    const createPharmRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: 'Pharmacist One',
        email: 'pharm@gmail.com',
        phone: '9876543210',
        role: 'PHARMACIST',
        password: 'Password123',
      });
    expect(createPharmRes.status).toBe(201);
    expect(createPharmRes.body.data.role).toBe('PHARMACIST');

    // 8. Newly created PHARMACIST can log in and RBAC is enforced
    const pharmLogin = await request(app).post('/api/auth/login').send({
      email: 'pharm@gmail.com',
      password: 'Password123',
      clinicCode: 'test-clinic',
    });
    expect(pharmLogin.status).toBe(200);
    const pharmToken = pharmLogin.body.data.accessToken;

    // PHARMACIST cannot access user management (USER_READ)
    const pharmUsersRead = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(pharmUsersRead.status).toBe(403);

    // PHARMACIST can create medicine in Clinic A
    const pharmMed = await request(app)
      .post('/api/medicines')
      .set('Authorization', `Bearer ${pharmToken}`)
      .send({
        medicineName: 'Ibuprofen',
        dosageForm: 'Tablet',
        strength: '400mg',
        manufacturer: 'Abbott',
        unit: 'Tablet',
      });
    expect(pharmMed.status).toBe(201);

    // 9. Cross-clinic isolation: Admin B in Clinic B cannot see Clinic A's newly created users
    const adminBLogin = await request(app).post('/api/auth/login').send({
      email: 'adminb@test.com',
      password: 'Password123',
      clinicCode: 'clinic-b',
    });
    const clinicBUsers = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminBLogin.body.data.accessToken}`);
    expect(clinicBUsers.status).toBe(200);
    expect(clinicBUsers.body.data.items.some((u) => u.email === 'sale@gmail.com')).toBe(false);
  });
});
