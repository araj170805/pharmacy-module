import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { setupTestEnv, clearDatabase, teardownTestEnv } from './setup.js';
import { Clinic } from '../src/models/Clinic.js';
import { User } from '../src/models/User.js';
import { ensureClinicDefaults } from '../src/modules/auth/auth.service.js';
import { ROLES } from '../src/constants/roles.js';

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
});
