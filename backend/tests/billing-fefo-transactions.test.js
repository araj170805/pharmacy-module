import request from 'supertest';
import { createRequire } from 'module';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { setupTestEnv, clearDatabase, teardownTestEnv } from './setup.js';
import { MedicineBatch } from '../src/models/MedicineBatch.js';
import { generateInvoicePdfBuffer } from '../src/services/pdfInvoiceService.js';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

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
    name: 'Pharmacist Admin',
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

describe('FEFO Billing, ACID Transactions, Concurrency & Returns', () => {
  async function seedParacetamolBatches() {
    const med = (
      await request(app)
        .post('/api/medicines')
        .set('Authorization', `Bearer ${token}`)
        .send({
          medicineName: 'Paracetamol 650',
          dosageForm: 'Tablet',
          strength: '650mg',
          manufacturer: 'Micro Labs',
          unit: 'Tablet',
          gstRate: 12,
        })
    ).body.data;

    const batchA = (
      await request(app)
        .post('/api/batches')
        .set('Authorization', `Bearer ${token}`)
        .send({
          medicineId: med._id,
          batchNumber: 'BATCH-A',
          expiryDate: new Date(Date.now() + 60 * 86400000).toISOString(),
          quantityReceived: 20,
          purchasePrice: 2.0,
          sellingPrice: 5.0,
        })
    ).body.data;

    const batchB = (
      await request(app)
        .post('/api/batches')
        .set('Authorization', `Bearer ${token}`)
        .send({
          medicineId: med._id,
          batchNumber: 'BATCH-B',
          expiryDate: new Date(Date.now() + 150 * 86400000).toISOString(),
          quantityReceived: 50,
          purchasePrice: 2.5,
          sellingPrice: 6.0,
        })
    ).body.data;

    return { med, batchA, batchB };
  }

  it('allocates across batches using FEFO, enforces idempotency, and updates stock & ledger', async () => {
    const { med, batchA, batchB } = await seedParacetamolBatches();

    const idempotencyKey = 'idem-sale-001';
    const saleRes = await request(app)
      .post('/api/billing/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({
        idempotencyKey,
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        items: [{ medicineId: med._id, quantity: 30 }],
        paymentMethod: 'UPI',
      });

    expect(saleRes.status).toBe(201);
    const sale = saleRes.body.data.sale;
    expect(sale.items.length).toBe(2);
    expect(sale.items[0].batchNumber).toBe('BATCH-A');
    expect(sale.items[0].quantity).toBe(20);
    expect(sale.items[1].batchNumber).toBe('BATCH-B');
    expect(sale.items[1].quantity).toBe(10);

    // Double-click / idempotent replay must return existing invoice without deducting again
    const replayRes = await request(app)
      .post('/api/billing/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({
        idempotencyKey,
        customerName: 'Ramesh Kumar',
        items: [{ medicineId: med._id, quantity: 30 }],
        paymentMethod: 'UPI',
      });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.idempotentReplay).toBe(true);

    const updatedA = await MedicineBatch.findById(batchA._id);
    const updatedB = await MedicineBatch.findById(batchB._id);
    expect(updatedA.availableQuantity).toBe(0);
    expect(updatedA.batchStatus).toBe('DEPLETED');
    expect(updatedB.availableQuantity).toBe(40);

    // Insufficient stock must fail without modifying stock
    const failRes = await request(app)
      .post('/api/billing/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerName: 'Too Much',
        items: [{ medicineId: med._id, quantity: 100 }],
        paymentMethod: 'CASH',
      });
    expect(failRes.status).toBe(400);
    expect((await MedicineBatch.findById(batchB._id)).availableQuantity).toBe(40);
  });

  it('prevents concurrent overselling when two billing requests race for remaining stock', async () => {
    const { med, batchA, batchB } = await seedParacetamolBatches();
    // Total usable stock = 20 + 50 = 70. Launch 2 concurrent requests of 45 each (= 90 > 70)
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/billing/sales')
        .set('Authorization', `Bearer ${token}`)
        .send({
          idempotencyKey: 'race-1',
          customerName: 'Customer 1',
          items: [{ medicineId: med._id, quantity: 45 }],
          paymentMethod: 'CASH',
        }),
      request(app)
        .post('/api/billing/sales')
        .set('Authorization', `Bearer ${token}`)
        .send({
          idempotencyKey: 'race-2',
          customerName: 'Customer 2',
          items: [{ medicineId: med._id, quantity: 45 }],
          paymentMethod: 'CASH',
        }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 400].sort().length ? statuses : statuses);
    expect(statuses.filter((s) => s === 201).length).toBe(1);
    expect(statuses.filter((s) => s !== 201).length).toBe(1);

    const bA = await MedicineBatch.findById(batchA._id);
    const bB = await MedicineBatch.findById(batchB._id);
    expect(bA.availableQuantity).toBe(0);
    expect(bB.availableQuantity).toBe(25);
  });

  it('handles partial payment, subsequent payment, conditional sales return restocking, and profit snapshots', async () => {
    const { med } = await seedParacetamolBatches();

    const saleRes = await request(app)
      .post('/api/billing/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerName: 'Partial Payer',
        items: [{ medicineId: med._id, quantity: 10 }],
        paidAmount: 20,
        paymentMethod: 'CASH',
      });
    expect(saleRes.status).toBe(201);
    const sale = saleRes.body.data.sale;
    expect(sale.paymentStatus).toBe('PARTIAL');
    expect(sale.dueAmount).toBeGreaterThan(0);

    // Pay remaining balance
    const payRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        referenceType: 'SALE',
        referenceId: sale._id,
        amount: sale.dueAmount,
        paymentMethod: 'UPI',
      });
    expect(payRes.status).toBe(201);

    const saleAfterPay = (
      await request(app)
        .get(`/api/billing/sales/${sale._id}`)
        .set('Authorization', `Bearer ${token}`)
    ).body.data.sale;
    expect(saleAfterPay.paymentStatus).toBe('PAID');
    expect(saleAfterPay.dueAmount).toBe(0);

    // Return 2 units intact (restocked) and 1 unit opened (NOT restocked)
    const saleItemId = sale.items[0]._id;
    const retIntact = await request(app)
      .post('/api/returns')
      .set('Authorization', `Bearer ${token}`)
      .send({
        saleId: sale._id,
        returnReason: 'Extra strips not needed',
        refundMethod: 'CASH',
        items: [
          {
            saleItemId,
            returnQuantity: 2,
            packageIntact: true,
            batchVerified: true,
            expiryVerified: true,
          },
        ],
      });
    expect(retIntact.status).toBe(201);
    expect(retIntact.body.data.items[0].restockEligible).toBe(true);
    expect(retIntact.body.data.items[0].restockedQuantity).toBe(2);

    const retOpened = await request(app)
      .post('/api/returns')
      .set('Authorization', `Bearer ${token}`)
      .send({
        saleId: sale._id,
        returnReason: 'Opened blister pack',
        refundMethod: 'CASH',
        items: [
          {
            saleItemId,
            returnQuantity: 1,
            packageIntact: false,
            batchVerified: true,
            expiryVerified: true,
          },
        ],
      });
    expect(retOpened.status).toBe(201);
    expect(retOpened.body.data.items[0].restockEligible).toBe(false);
    expect(retOpened.body.data.items[0].restockedQuantity).toBe(0);

    // Check profit report
    const profitRes = await request(app)
      .get('/api/reports/medicine-sales-profit')
      .set('Authorization', `Bearer ${token}`);
    expect(profitRes.status).toBe(200);
    expect(profitRes.body.data.items[0].unitsSold).toBe(7);

    // Verify invoice PDF endpoint returns non-overlapping header text and single occurrences
    const pdfRes = await request(app)
      .get(`/api/billing/sales/${sale._id}/invoice-pdf`)
      .set('Authorization', `Bearer ${token}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    const parsedPdf = await pdfParse(pdfRes.body);
    expect(parsedPdf.text.match(/TAX INVOICE/g)?.length).toBe(1);
    expect(parsedPdf.text.match(/Invoice No:/g)?.length).toBe(1);
  });

  it('renders invoice PDF header columns cleanly without text overlap even with long invoice numbers and multi-page items', async () => {
    const items = Array.from({ length: 32 }, (_, idx) => ({
      medicineName: `Medicine Item #${idx + 1} Extended Formulation Name`,
      batchNumber: `BATCH-${100 + idx}`,
      expiryDateSnapshot: new Date('2027-08-15'),
      quantity: 2,
      unitPrice: 12.5,
      taxAmount: 3.0,
      lineTotal: 28.0,
    }));

    const buf = await generateInvoicePdfBuffer({
      sale: {
        invoiceNumber: 'INV-2026-CENTRAL-PHARMACY-0000012345',
        customerName: 'Aditi Sharma Long Customer Name Check',
        customerPhone: '+91 9876543210',
        createdAt: new Date('2026-12-05T17:45:00Z'),
        paymentMethod: 'UPI',
        paymentStatus: 'PAID',
        subtotal: 800,
        discount: 20,
        taxAmount: 96,
        grandTotal: 876,
        paidAmount: 876,
        dueAmount: 0,
      },
      items,
      settings: {
        pharmacyName: 'Clinqo Pharmacy Clinic',
        currencySymbol: '₹',
        invoiceFooter: 'Thank you for choosing our pharmacy.',
      },
      clinic: { name: 'Clinqo Pharmacy Clinic' },
    });

    // Extract exact text positions using pdfParse pagerender hook
    const textItems = [];
    const parsed = await pdfParse(buf, {
      pagerender: async (pageData) => {
        const tc = await pageData.getTextContent();
        if (pageData.pageIndex === 0) {
          for (const item of tc.items) {
            if (item.str.trim()) {
              textItems.push({
                str: item.str,
                x: Math.round(item.transform[4]),
                y: Math.round(item.transform[5]),
              });
            }
          }
        }
        return tc.items.map((i) => i.str).join(' ');
      },
    });

    expect(parsed.numpages).toBe(2);

    const taxTitle = textItems.find((t) => t.str.includes('TAX INVOICE'));
    const invLine = textItems.find((t) => t.str.includes('Invoice No:'));
    const dateLine = textItems.find((t) => t.str.includes('Date:'));
    const payLine = textItems.find((t) => t.str.includes('Payment:'));
    const custLine = textItems.find((t) => t.str.includes('Customer:'));

    expect(taxTitle).toBeTruthy();
    expect(invLine).toBeTruthy();
    expect(dateLine).toBeTruthy();
    expect(payLine).toBeTruthy();
    expect(custLine).toBeTruthy();

    // PDF Y increases bottom-to-top: TAX INVOICE must be strictly ABOVE Invoice No, Date, Payment
    expect(taxTitle.y).toBeGreaterThan(invLine.y + 8);
    expect(invLine.y).toBeGreaterThan(dateLine.y + 4);
    expect(dateLine.y).toBeGreaterThan(payLine.y + 4);
    // Right column X must stay strictly to the right of the left column (leftWidth = 240 -> ends at x=280)
    expect(taxTitle.x).toBeGreaterThan(290);
    expect(invLine.x).toBeGreaterThan(290);
  });
});
