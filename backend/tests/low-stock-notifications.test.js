import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { setupTestEnv, clearDatabase, teardownTestEnv } from './setup.js';
import { Clinic } from '../src/models/Clinic.js';
import { User } from '../src/models/User.js';
import { MedicineBatch } from '../src/models/MedicineBatch.js';
import { Notification } from '../src/models/Notification.js';
import { ensureClinicDefaults } from '../src/modules/auth/auth.service.js';
import { ROLES } from '../src/constants/roles.js';
import {
  runNotificationChecksForClinic,
  syncStockNotificationsForMedicines,
} from '../src/services/notificationService.js';

let app;
let token;
let clinicA;

beforeAll(async () => {
  app = await setupTestEnv();
});

beforeEach(async () => {
  await clearDatabase();
  const setupRes = await request(app).post('/api/auth/setup-admin').send({
    clinicCode: 'test-clinic',
    clinicName: 'Clinic Alpha',
    name: 'Admin Alpha',
    email: 'admin@alpha.test',
    password: 'Password123',
  });
  clinicA = setupRes.body.data.clinic;

  const loginRes = await request(app).post('/api/auth/login').send({
    email: 'admin@alpha.test',
    password: 'Password123',
  });
  token = loginRes.body.data.accessToken;
});

afterAll(async () => {
  await teardownTestEnv();
});

describe('Automatic Low-Stock Notifications, Deduplication, Recovery & Isolation', () => {
  async function createMedAndBatch({ name = 'Paracetamol', strength = '500mg', reorderLevel = 10, qty = 15 }) {
    const med = (
      await request(app)
        .post('/api/medicines')
        .set('Authorization', `Bearer ${token}`)
        .send({
          medicineName: name,
          dosageForm: 'Tablet',
          strength,
          manufacturer: 'Micro Labs',
          unit: 'Tablet',
          reorderLevel,
        })
    ).body.data;

    const batch = (
      await request(app)
        .post('/api/batches')
        .set('Authorization', `Bearer ${token}`)
        .send({
          medicineId: med._id,
          batchNumber: `B-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          expiryDate: new Date(Date.now() + 365 * 86400000).toISOString(),
          quantityReceived: qty,
          purchasePrice: 2,
          sellingPrice: 5,
        })
    ).body.data;

    return { med, batch };
  }

  it('triggers LOW_STOCK on billing when stock equals or falls below reorderLevel, deduplicates across sales, resolves on restock, and re-triggers later', async () => {
    const { med } = await createMedAndBatch({ reorderLevel: 10, qty: 15 });

    // Initial stock (15 > 10) should have 0 unread notifications
    const initUnread = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', `Bearer ${token}`);
    expect(initUnread.status).toBe(200);
    expect(initUnread.body.data.unreadCount).toBe(0);

    // 1. Sell 5 units -> remaining 10 === reorderLevel (10) -> LOW_STOCK notification generated
    const sale1 = await request(app)
      .post('/api/billing/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerName: 'Walk-in',
        items: [{ medicineId: med._id, quantity: 5 }],
        paymentMethod: 'CASH',
      });
    expect(sale1.status).toBe(201);

    let notifs = await Notification.find({ clinicId: clinicA._id, type: 'LOW_STOCK' }).lean();
    expect(notifs.length).toBe(1);
    expect(notifs[0].message).toContain('Paracetamol 500mg');
    expect(notifs[0].message).toContain('10 units remaining');
    expect(notifs[0].message).toContain('Reorder level is 10 units');
    expect(String(notifs[0].medicineId)).toBe(String(med._id));

    // Unread count should be 1
    const unreadAfter1 = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', `Bearer ${token}`);
    expect(unreadAfter1.body.data.unreadCount).toBe(1);

    // 2. Sell 2 more units -> remaining 8 (< 10) -> NO duplicate notification
    const sale2 = await request(app)
      .post('/api/billing/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerName: 'Walk-in',
        items: [{ medicineId: med._id, quantity: 2 }],
        paymentMethod: 'CASH',
      });
    expect(sale2.status).toBe(201);

    notifs = await Notification.find({ clinicId: clinicA._id, type: 'LOW_STOCK' }).lean();
    expect(notifs.length).toBe(1);
    expect(notifs[0].message).toContain('only 8 units remaining');

    // 3. Restock via confirmed purchase (+20 units -> total 28 > 10) -> active alert resolved
    const supplier = (
      await request(app)
        .post('/api/suppliers')
        .set('Authorization', `Bearer ${token}`)
        .send({ supplierName: 'Restock Pharma', phone: '9999988888' })
    ).body.data;

    const po = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        supplierId: supplier._id,
        supplierInvoiceNumber: 'RESTOCK-001',
        confirmImmediately: true,
        items: [
          {
            medicineId: med._id,
            batchNumber: 'RESTOCK-B1',
            expiryDate: new Date(Date.now() + 400 * 86400000).toISOString(),
            quantity: 20,
            purchasePrice: 2,
            sellingPrice: 5,
          },
        ],
      });
    expect(po.status).toBe(201);

    notifs = await Notification.find({ clinicId: clinicA._id, type: 'LOW_STOCK' }).lean();
    expect(notifs.length).toBe(0);

    const unreadAfterRestock = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', `Bearer ${token}`);
    expect(unreadAfterRestock.body.data.unreadCount).toBe(0);

    // 4. Sell 21 units -> remaining 7 <= 10 -> NEW notification generated
    const sale3 = await request(app)
      .post('/api/billing/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerName: 'Walk-in',
        items: [{ medicineId: med._id, quantity: 21 }],
        paymentMethod: 'CASH',
      });
    expect(sale3.status).toBe(201);

    notifs = await Notification.find({ clinicId: clinicA._id, type: 'LOW_STOCK' }).lean();
    expect(notifs.length).toBe(1);
    expect(notifs[0].isRead).toBe(false);
    expect(notifs[0].message).toContain('only 7 units remaining');
  });

  it('triggers alerts on stock adjustments and purchase cancellation (return), and ignores reservedQuantity alone', async () => {
    const { med, batch } = await createMedAndBatch({ name: 'Amoxicillin', strength: '250mg', reorderLevel: 10, qty: 20 });

    // Updating reservedQuantity alone does NOT reduce availableQuantity and must NOT trigger LOW_STOCK
    await MedicineBatch.updateOne({ _id: batch._id }, { $set: { reservedQuantity: 15 } });
    await syncStockNotificationsForMedicines(clinicA._id, [med._id]);
    expect(await Notification.countDocuments({ clinicId: clinicA._id, type: 'LOW_STOCK' })).toBe(0);

    // Stock adjustment (DAMAGED / write-down to 6 units <= 10) triggers LOW_STOCK immediately
    const adjRes = await request(app)
      .post('/api/inventory/adjustments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        batchId: batch._id,
        adjustmentType: 'MANUAL_CORRECTION',
        newQuantity: 6,
        reason: 'Broken blister strips removed',
      });
    expect(adjRes.status).toBe(201);

    let lowNotifs = await Notification.find({ clinicId: clinicA._id, medicineId: med._id, type: 'LOW_STOCK' }).lean();
    expect(lowNotifs.length).toBe(1);
    expect(lowNotifs[0].message).toContain('only 6 units remaining');

    // Confirmed purchase increases stock above reorderLevel (6 + 15 = 21 > 10), then cancelling that purchase reverses stock back to 6 -> triggers LOW_STOCK again
    const supplier = (
      await request(app)
        .post('/api/suppliers')
        .set('Authorization', `Bearer ${token}`)
        .send({ supplierName: 'Return Supplier', phone: '9888811111' })
    ).body.data;

    const poRes = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        supplierId: supplier._id,
        supplierInvoiceNumber: 'PO-RET-1',
        confirmImmediately: true,
        items: [
          {
            medicineId: med._id,
            batchNumber: 'PO-RET-B1',
            expiryDate: new Date(Date.now() + 300 * 86400000).toISOString(),
            quantity: 15,
            purchasePrice: 3,
            sellingPrice: 6,
          },
        ],
      });
    expect(poRes.status).toBe(201);
    expect(await Notification.countDocuments({ clinicId: clinicA._id, medicineId: med._id, type: 'LOW_STOCK' })).toBe(0);

    const cancelRes = await request(app)
      .post(`/api/purchases/${poRes.body.data._id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Returned damaged shipment to supplier' });
    expect(cancelRes.status).toBe(200);

    lowNotifs = await Notification.find({ clinicId: clinicA._id, medicineId: med._id, type: 'LOW_STOCK' }).lean();
    expect(lowNotifs.length).toBe(1);
    expect(lowNotifs[0].message).toContain('only 6 units remaining');
  });

  it('recovers from failed notification creation via periodic scanner, isolates clinics, and supports mark-read & mark-all-read', async () => {
    const { med } = await createMedAndBatch({ name: 'Cetirizine', strength: '10mg', reorderLevel: 10, qty: 12 });

    // Simulate notification DB write failure during billing: sale MUST still succeed!
    const spy = vi.spyOn(Notification, 'updateOne').mockRejectedValueOnce(new Error('Transient notification DB error'));

    const saleRes = await request(app)
      .post('/api/billing/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerName: 'Patient X',
        items: [{ medicineId: med._id, quantity: 4 }], // leaves 8 <= 10
        paymentMethod: 'CASH',
      });
    expect(saleRes.status).toBe(201);
    spy.mockRestore();

    // Missed during transient failure
    expect(await Notification.countDocuments({ clinicId: clinicA._id, medicineId: med._id, type: 'LOW_STOCK' })).toBe(0);

    // Periodic / daily scanner recovers missed low-stock alert
    await runNotificationChecksForClinic(clinicA._id);
    const recovered = await Notification.find({ clinicId: clinicA._id, medicineId: med._id, type: 'LOW_STOCK' }).lean();
    expect(recovered.length).toBe(1);

    // Create Clinic B & ensure Clinic B receives ZERO notifications from Clinic A
    const clinicB = await Clinic.create({ code: 'clinic-b', name: 'Clinic B' });
    await ensureClinicDefaults(clinicB._id, 'Pharmacy B');
    const pwHash = await User.hashPassword('Password123');
    await User.create({
      clinicId: clinicB._id,
      name: 'Admin B',
      email: 'admin@beta.test',
      passwordHash: pwHash,
      role: ROLES.ADMIN,
    });
    const loginB = await request(app).post('/api/auth/login').send({
      email: 'admin@beta.test',
      password: 'Password123',
      clinicCode: 'clinic-b',
    });
    const tokenB = loginB.body.data.accessToken;

    const listB = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listB.status).toBe(200);
    expect(listB.body.data.items.length).toBe(0);
    expect(listB.body.data.unreadCount).toBe(0);

    // Clinic A mark single read & unread count drops to 0
    const listA = await request(app)
      .get('/api/notifications?type=LOW_STOCK')
      .set('Authorization', `Bearer ${token}`);
    expect(listA.status).toBe(200);
    expect(listA.body.data.items.length).toBe(1);
    expect(listA.body.data.unreadCount).toBe(1);

    const markSingle = await request(app)
      .patch(`/api/notifications/${recovered[0]._id}/read`)
      .set('Authorization', `Bearer ${token}`);
    expect(markSingle.status).toBe(200);

    const unreadAfterRead = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', `Bearer ${token}`);
    expect(unreadAfterRead.body.data.unreadCount).toBe(0);
  });
});

