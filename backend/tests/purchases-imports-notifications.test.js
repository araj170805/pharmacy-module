import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { setupTestEnv, clearDatabase, teardownTestEnv } from './setup.js';
import { MedicineBatch } from '../src/models/MedicineBatch.js';
import { Notification } from '../src/models/Notification.js';
import { parseMedicineLinesFromText } from '../src/services/pdfExtractionService.js';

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
    name: 'Inventory Admin',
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

describe('Purchases, Imports, Adjustments & Automated Notifications', () => {
  it('confirms purchase atomically once, prevents duplicate confirmation, and enforces adjustment reasons', async () => {
    const supplier = (
      await request(app)
        .post('/api/suppliers')
        .set('Authorization', `Bearer ${token}`)
        .send({ supplierName: 'Apollo Distributors', phone: '9888877777' })
    ).body.data;

    const med = (
      await request(app)
        .post('/api/medicines')
        .set('Authorization', `Bearer ${token}`)
        .send({
          medicineName: 'Metformin',
          dosageForm: 'Tablet',
          strength: '500mg',
          manufacturer: 'USV',
          unit: 'Tablet',
          reorderLevel: 100,
        })
    ).body.data;

    const po = (
      await request(app)
        .post('/api/purchases')
        .set('Authorization', `Bearer ${token}`)
        .send({
          supplierId: supplier._id,
          supplierInvoiceNumber: 'SUP-INV-100',
          items: [
            {
              medicineId: med._id,
              batchNumber: 'MET-2026',
              expiryDate: new Date(Date.now() + 20 * 86400000).toISOString(),
              quantity: 50,
              purchasePrice: 4,
              sellingPrice: 7,
              taxRate: 12,
            },
          ],
        })
    ).body.data;

    const confirm1 = await request(app)
      .post(`/api/purchases/${po._id}/confirm`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(confirm1.status).toBe(200);
    expect(confirm1.body.data.purchaseStatus).toBe('CONFIRMED');

    // Duplicate purchase confirmation must fail
    const confirm2 = await request(app)
      .post(`/api/purchases/${po._id}/confirm`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(confirm2.status).toBe(409);

    const batchId = confirm1.body.data.items[0].batchId;
    expect((await MedicineBatch.findById(batchId)).availableQuantity).toBe(50);

    // Adjustment without reason rejected
    const badAdj = await request(app)
      .post('/api/inventory/adjustments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        batchId,
        adjustmentType: 'DAMAGED',
        newQuantity: 45,
        reason: '',
      });
    expect(badAdj.status).toBe(400);

    // Adjustment with reason succeeds
    const goodAdj = await request(app)
      .post('/api/inventory/adjustments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        batchId,
        adjustmentType: 'MANUAL_CORRECTION',
        newQuantity: 45,
        reason: 'Physical count mismatch on shelf 2',
      });
    expect(goodAdj.status).toBe(201);

    // Notification checks create expiry & low stock alerts without duplicates
    await request(app)
      .post('/api/notifications/run-checks')
      .set('Authorization', `Bearer ${token}`);
    await request(app)
      .post('/api/notifications/run-checks')
      .set('Authorization', `Bearer ${token}`);

    const notifs = await Notification.find({});
    const keys = notifs.map((n) => n.dedupeKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(notifs.some((n) => n.type === 'EXPIRY_WARNING')).toBe(true);
    expect(notifs.some((n) => n.type === 'LOW_STOCK')).toBe(true);
  });

  it('validates CSV import preview, flags errors, allows fixing, and commits atomically', async () => {
    const tmpDir = path.resolve(process.cwd(), 'uploads/test');
    fs.mkdirSync(tmpDir, { recursive: true });
    const csvPath = path.join(tmpDir, 'sample-import.csv');
    fs.writeFileSync(
      csvPath,
      [
        'Medicine Name,Dosage Form,Strength,Manufacturer,Unit,Batch Number,Expiry Date,Quantity,Purchase Price,Selling Price',
        'Omeprazole,Capsule,20mg,Dr Reddys,Capsule,OME01,2027-12-31,100,3.5,6.0',
        'Omeprazole,Capsule,20mg,Dr Reddys,Capsule,OME02,invalid-date,50,3.5,6.0',
      ].join('\n')
    );

    const uploadRes = await request(app)
      .post('/api/imports/spreadsheet')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', csvPath);

    expect(uploadRes.status).toBe(201);
    const job = uploadRes.body.data;
    expect(job.totalRows).toBe(2);
    expect(job.validRows).toBe(1);
    expect(job.invalidRows).toBe(1);

    // Cannot confirm while invalid rows remain unfixed/unskipped
    const badConfirm = await request(app)
      .post(`/api/imports/${job._id}/confirm`)
      .set('Authorization', `Bearer ${token}`);
    expect(badConfirm.status).toBe(400);

    // Fix row 2 expiry date
    const fixedRows = job.extractedRows.map((r, idx) =>
      idx === 1 ? { ...r, expiryDate: '2028-06-30' } : r
    );
    const updateRes = await request(app)
      .put(`/api/imports/${job._id}/rows`)
      .set('Authorization', `Bearer ${token}`)
      .send({ rows: fixedRows });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.invalidRows).toBe(0);

    // Confirm atomic import
    const confirmRes = await request(app)
      .post(`/api/imports/${job._id}/confirm`)
      .set('Authorization', `Bearer ${token}`);
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe('COMPLETED');
    expect(confirmRes.body.data.importedCount).toBe(2);

    fs.unlinkSync(csvPath);
  });

  it('parses PDF text lines and flags missing fields for manual verification', () => {
    const parsed = parseMedicineLinesFromText(
      [
        'Invoice #INV-9988',
        '1. Atorvastatin 10mg B.No: ATR2026 Exp: 12/2028 50 4.50 8.00',
        '2. Unknown Syrup Missing Batch',
      ].join('\n')
    );
    expect(parsed.length).toBeGreaterThanOrEqual(1);
    expect(parsed[0].batchNumber).toBe('ATR2026');
    expect(parsed[0].expiryDate).toBe('2028-12-31');
  });
});
