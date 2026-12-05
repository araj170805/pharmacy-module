import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { setupTestEnv, clearDatabase, teardownTestEnv } from './setup.js';

let app;
let token;

beforeAll(async () => {
  app = await setupTestEnv();
});

beforeEach(async () => {
  await clearDatabase();
  await request(app).post('/api/auth/setup-admin').send({
    clinicCode: 'test-clinic',
    clinicName: 'Test Pharmacy',
    name: 'Admin',
    email: 'admin@test.com',
    password: 'Password123',
  });
  const res = await request(app).post('/api/auth/login').send({
    email: 'admin@test.com',
    password: 'Password123',
  });
  token = res.body.data.accessToken;
});

afterAll(async () => {
  await teardownTestEnv();
});

describe('Medicine Master & Batch Edge Cases', () => {
  it('blocks exact duplicate medicines while allowing different strengths and dosage forms', async () => {
    const base = {
      medicineName: 'Paracetamol',
      genericName: 'Acetaminophen',
      dosageForm: 'Tablet',
      strength: '500mg',
      manufacturer: 'GSK',
      packSize: '10',
      unit: 'Tablet',
    };

    const r1 = await request(app)
      .post('/api/medicines')
      .set('Authorization', `Bearer ${token}`)
      .send(base);
    expect(r1.status).toBe(201);

    // Exact duplicate rejected
    const rDup = await request(app)
      .post('/api/medicines')
      .set('Authorization', `Bearer ${token}`)
      .send(base);
    expect(rDup.status).toBe(409);

    // Different strength allowed
    const r650 = await request(app)
      .post('/api/medicines')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...base, strength: '650mg' });
    expect(r650.status).toBe(201);

    // Different dosage form allowed
    const rSyrup = await request(app)
      .post('/api/medicines')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...base, dosageForm: 'Syrup', unit: 'Bottle' });
    expect(rSyrup.status).toBe(201);

    // Missing manufacturer rejected
    const rNoMfg = await request(app)
      .post('/api/medicines')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...base, strength: '250mg', manufacturer: '' });
    expect(rNoMfg.status).toBe(400);

    // Invalid barcode rejected
    const rBadBarcode = await request(app)
      .post('/api/medicines')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...base, strength: '100mg', barcode: '12' });
    expect(rBadBarcode.status).toBe(400);
  });

  it('validates batch constraints, prevents duplicate batches per medicine, and excludes expired/damaged stock from usable inventory', async () => {
    const med1 = (
      await request(app)
        .post('/api/medicines')
        .set('Authorization', `Bearer ${token}`)
        .send({
          medicineName: 'Azithromycin',
          dosageForm: 'Tablet',
          strength: '500mg',
          manufacturer: 'Pfizer',
          unit: 'Tablet',
        })
    ).body.data;

    const med2 = (
      await request(app)
        .post('/api/medicines')
        .set('Authorization', `Bearer ${token}`)
        .send({
          medicineName: 'Cetirizine',
          dosageForm: 'Tablet',
          strength: '10mg',
          manufacturer: 'Dr Reddys',
          unit: 'Tablet',
        })
    ).body.data;

    const futureDate = new Date(Date.now() + 180 * 86400000).toISOString();
    const pastDate = new Date(Date.now() - 10 * 86400000).toISOString();

    // Mfg after expiry rejected
    const badDates = await request(app)
      .post('/api/batches')
      .set('Authorization', `Bearer ${token}`)
      .send({
        medicineId: med1._id,
        batchNumber: 'BATCH-BAD',
        manufacturingDate: futureDate,
        expiryDate: pastDate,
        quantityReceived: 50,
        purchasePrice: 5,
        sellingPrice: 8,
      });
    expect(badDates.status).toBe(400);

    // Negative quantity rejected
    const negQty = await request(app)
      .post('/api/batches')
      .set('Authorization', `Bearer ${token}`)
      .send({
        medicineId: med1._id,
        batchNumber: 'BATCH-NEG',
        expiryDate: futureDate,
        quantityReceived: -5,
        purchasePrice: 5,
        sellingPrice: 8,
      });
    expect(negQty.status).toBe(400);

    // Valid active batch for med1
    const b1 = await request(app)
      .post('/api/batches')
      .set('Authorization', `Bearer ${token}`)
      .send({
        medicineId: med1._id,
        batchNumber: 'COMMON-01',
        expiryDate: futureDate,
        quantityReceived: 40,
        purchasePrice: 10,
        sellingPrice: 15,
      });
    expect(b1.status).toBe(201);

    // Duplicate batch under same medicine blocked
    const bDup = await request(app)
      .post('/api/batches')
      .set('Authorization', `Bearer ${token}`)
      .send({
        medicineId: med1._id,
        batchNumber: 'COMMON-01',
        expiryDate: futureDate,
        quantityReceived: 20,
        purchasePrice: 10,
        sellingPrice: 15,
      });
    expect(bDup.status).toBe(409);

    // Same batch number under DIFFERENT medicine allowed
    const bOtherMed = await request(app)
      .post('/api/batches')
      .set('Authorization', `Bearer ${token}`)
      .send({
        medicineId: med2._id,
        batchNumber: 'COMMON-01',
        expiryDate: futureDate,
        quantityReceived: 30,
        purchasePrice: 2,
        sellingPrice: 4,
      });
    expect(bOtherMed.status).toBe(201);

    // Expired batch added for med1 (e.g. historical/opening expired stock)
    const bExp = await request(app)
      .post('/api/batches')
      .set('Authorization', `Bearer ${token}`)
      .send({
        medicineId: med1._id,
        batchNumber: 'EXP-01',
        expiryDate: pastDate,
        quantityReceived: 100,
        purchasePrice: 10,
        sellingPrice: 15,
      });
    expect(bExp.status).toBe(201);
    expect(bExp.body.data.batchStatus).toBe('EXPIRED');

    // Availability must only count the 40 active units, NOT the 100 expired units
    const avail = await request(app)
      .get(`/api/medicines/${med1._id}/availability`)
      .set('Authorization', `Bearer ${token}`);
    expect(avail.status).toBe(200);
    expect(avail.body.data.totalAvailable).toBe(40);
  });
});
