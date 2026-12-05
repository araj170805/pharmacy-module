import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { Medicine } from '../../models/Medicine.js';
import { MedicineBatch } from '../../models/MedicineBatch.js';
import { Sale } from '../../models/Sale.js';
import { SaleItem } from '../../models/SaleItem.js';
import { Purchase } from '../../models/Purchase.js';
import { SalesReturn } from '../../models/SalesReturn.js';
import { StockAdjustment } from '../../models/StockAdjustment.js';
import { PharmacySettings } from '../../models/PharmacySettings.js';
import {
  BATCH_STATUS,
  DEFAULT_EXPIRY_THRESHOLDS,
  PAYMENT_STATUS,
  PURCHASE_STATUS,
} from '../../constants/pharmacy.js';

function buildDateFilter(startDate, endDate, field = 'createdAt') {
  if (!startDate && !endDate) return {};
  const range = {};
  if (startDate) range.$gte = new Date(startDate);
  if (endDate) {
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    range.$lte = end;
  }
  return { [field]: range };
}

export async function getInventoryValuationReport(clinicId) {
  const now = new Date();
  const batches = await MedicineBatch.find({
    clinicId,
    batchStatus: BATCH_STATUS.ACTIVE,
    availableQuantity: { $gt: 0 },
    expiryDate: { $gt: now },
  })
    .populate('medicineId', 'medicineName category dosageForm strength')
    .lean();

  let totalUnits = 0;
  let totalPurchaseValue = 0;
  let totalSellingValue = 0;
  const byCategoryMap = new Map();
  const byMedicineMap = new Map();

  for (const b of batches) {
    const purchaseVal = b.availableQuantity * b.purchasePrice;
    const sellingVal = b.availableQuantity * b.sellingPrice;
    totalUnits += b.availableQuantity;
    totalPurchaseValue += purchaseVal;
    totalSellingValue += sellingVal;

    const cat = b.medicineId?.category || 'Uncategorized';
    const prevCat = byCategoryMap.get(cat) || { category: cat, units: 0, purchaseValue: 0, sellingValue: 0 };
    prevCat.units += b.availableQuantity;
    prevCat.purchaseValue += purchaseVal;
    prevCat.sellingValue += sellingVal;
    byCategoryMap.set(cat, prevCat);

    const medId = String(b.medicineId?._id || b.medicineId);
    const prevMed = byMedicineMap.get(medId) || {
      medicineId: medId,
      medicineName: b.medicineId?.medicineName || 'Unknown',
      dosageForm: b.medicineId?.dosageForm || '',
      strength: b.medicineId?.strength || '',
      units: 0,
      purchaseValue: 0,
      sellingValue: 0,
    };
    prevMed.units += b.availableQuantity;
    prevMed.purchaseValue += purchaseVal;
    prevMed.sellingValue += sellingVal;
    byMedicineMap.set(medId, prevMed);
  }

  return {
    summary: {
      totalUnits,
      totalPurchaseValue: Number(totalPurchaseValue.toFixed(2)),
      totalSellingValue: Number(totalSellingValue.toFixed(2)),
      estimatedGrossMargin: Number((totalSellingValue - totalPurchaseValue).toFixed(2)),
    },
    byCategory: Array.from(byCategoryMap.values()).sort((a, b) => b.purchaseValue - a.purchaseValue),
    byMedicine: Array.from(byMedicineMap.values()).sort((a, b) => b.purchaseValue - a.purchaseValue),
  };
}

export async function getExpiryValueReport(clinicId, daysParam) {
  const now = new Date();
  const settings = await PharmacySettings.findOne({ clinicId }).lean();
  const thresholds = settings?.expiryWarningThresholds?.length
    ? settings.expiryWarningThresholds
    : DEFAULT_EXPIRY_THRESHOLDS;
  const nearDays = Number(daysParam) || Math.min(90, Math.max(...thresholds));
  const nearCutoff = new Date(now.getTime() + nearDays * 24 * 60 * 60 * 1000);

  const batches = await MedicineBatch.find({
    clinicId,
    availableQuantity: { $gt: 0 },
  })
    .populate('medicineId', 'medicineName dosageForm strength')
    .sort({ expiryDate: 1 })
    .lean();

  const expiredBatches = [];
  const nearExpiryBatches = [];
  let expiredPurchaseValue = 0;
  let nearExpiryPurchaseValue = 0;

  for (const b of batches) {
    const exp = new Date(b.expiryDate);
    const val = b.availableQuantity * b.purchasePrice;
    if (exp <= now || b.batchStatus === BATCH_STATUS.EXPIRED) {
      expiredPurchaseValue += val;
      expiredBatches.push({ ...b, stockValue: Number(val.toFixed(2)) });
    } else if (b.batchStatus === BATCH_STATUS.ACTIVE && exp <= nearCutoff) {
      nearExpiryPurchaseValue += val;
      nearExpiryBatches.push({
        ...b,
        daysLeft: Math.ceil((exp - now) / (1000 * 60 * 60 * 24)),
        stockValue: Number(val.toFixed(2)),
      });
    }
  }

  return {
    nearDays,
    expiredPurchaseValue: Number(expiredPurchaseValue.toFixed(2)),
    nearExpiryPurchaseValue: Number(nearExpiryPurchaseValue.toFixed(2)),
    expiredBatches,
    nearExpiryBatches,
  };
}

export async function getStockDiscrepancyReport(clinicId, query = {}) {
  const filter = {
    clinicId,
    ...buildDateFilter(query.startDate, query.endDate),
  };
  if (query.adjustmentType) filter.adjustmentType = query.adjustmentType;

  const adjustments = await StockAdjustment.find(filter)
    .populate('medicineId', 'medicineName dosageForm strength')
    .populate('batchId', 'batchNumber purchasePrice')
    .populate('performedBy', 'name role')
    .sort({ createdAt: -1 })
    .lean();

  let totalPositiveUnits = 0;
  let totalNegativeUnits = 0;
  let netFinancialImpact = 0;

  const rows = adjustments.map((a) => {
    const unitCost = a.batchId?.purchasePrice || 0;
    const impact = a.quantityDelta * unitCost;
    if (a.quantityDelta > 0) totalPositiveUnits += a.quantityDelta;
    else totalNegativeUnits += Math.abs(a.quantityDelta);
    netFinancialImpact += impact;
    return { ...a, financialImpact: Number(impact.toFixed(2)) };
  });

  return {
    summary: {
      totalAdjustments: rows.length,
      totalPositiveUnits,
      totalNegativeUnits,
      netFinancialImpact: Number(netFinancialImpact.toFixed(2)),
    },
    rows,
  };
}

export async function getSalesReport(clinicId, query = {}) {
  const cId = new mongoose.Types.ObjectId(clinicId);
  const dateFilter = buildDateFilter(query.startDate, query.endDate);
  const groupFormat = query.granularity === 'monthly' ? '%Y-%m' : '%Y-%m-%d';

  const [timeline, paymentMethods, totals] = await Promise.all([
    Sale.aggregate([
      { $match: { clinicId: cId, ...dateFilter } },
      {
        $group: {
          _id: { $dateToString: { format: groupFormat, date: '$createdAt' } },
          invoiceCount: { $sum: 1 },
          subtotal: { $sum: '$subtotal' },
          discount: { $sum: '$discount' },
          taxAmount: { $sum: '$taxAmount' },
          grandTotal: { $sum: '$grandTotal' },
          paidAmount: { $sum: '$paidAmount' },
          dueAmount: { $sum: '$dueAmount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Sale.aggregate([
      { $match: { clinicId: cId, ...dateFilter } },
      {
        $group: {
          _id: '$paymentMethod',
          count: { $sum: 1 },
          totalAmount: { $sum: '$grandTotal' },
          paidAmount: { $sum: '$paidAmount' },
        },
      },
    ]),
    Sale.aggregate([
      { $match: { clinicId: cId, ...dateFilter } },
      {
        $group: {
          _id: null,
          invoiceCount: { $sum: 1 },
          subtotal: { $sum: '$subtotal' },
          discount: { $sum: '$discount' },
          taxAmount: { $sum: '$taxAmount' },
          grandTotal: { $sum: '$grandTotal' },
          paidAmount: { $sum: '$paidAmount' },
          dueAmount: { $sum: '$dueAmount' },
        },
      },
    ]),
  ]);

  const summaryObj = totals[0] || {
    invoiceCount: 0,
    subtotal: 0,
    discount: 0,
    taxAmount: 0,
    grandTotal: 0,
    paidAmount: 0,
    dueAmount: 0,
  };

  return {
    summary: summaryObj,
    totals: {
      ...summaryObj,
      totalSales: summaryObj.grandTotal,
      totalTax: summaryObj.taxAmount,
      totalDiscount: summaryObj.discount,
      totalCollected: summaryObj.paidAmount,
      totalDue: summaryObj.dueAmount,
    },
    timeline,
    paymentMethods,
  };
}

export async function getMedicineSalesAndProfitReport(clinicId, query = {}) {
  const cId = new mongoose.Types.ObjectId(clinicId);
  const dateFilter = buildDateFilter(query.startDate, query.endDate);

  const rows = await SaleItem.aggregate([
    { $match: { clinicId: cId, ...dateFilter } },
    {
      $addFields: {
        netQty: { $subtract: ['$quantity', '$returnedQuantity'] },
      },
    },
    { $match: { netQty: { $gt: 0 } } },
    {
      $addFields: {
        netRevenue: {
          $multiply: [{ $divide: ['$lineTotal', '$quantity'] }, '$netQty'],
        },
        netCost: {
          $multiply: ['$purchasePriceSnapshot', '$netQty'],
        },
        netTax: {
          $multiply: [{ $divide: ['$taxAmount', '$quantity'] }, '$netQty'],
        },
      },
    },
    {
      $group: {
        _id: '$medicineId',
        medicineName: { $first: '$medicineName' },
        unitsSold: { $sum: '$netQty' },
        grossRevenue: { $sum: '$netRevenue' },
        taxCollected: { $sum: '$netTax' },
        totalCost: { $sum: '$netCost' },
      },
    },
    {
      $addFields: {
        netSalesExTax: { $subtract: ['$grossRevenue', '$taxCollected'] },
        grossProfit: {
          $subtract: [{ $subtract: ['$grossRevenue', '$taxCollected'] }, '$totalCost'],
        },
      },
    },
    {
      $addFields: {
        marginPercent: {
          $cond: [
            { $gt: ['$netSalesExTax', 0] },
            { $multiply: [{ $divide: ['$grossProfit', '$netSalesExTax'] }, 100] },
            0,
          ],
        },
      },
    },
    { $sort: { grossRevenue: -1 } },
  ]);

  const summary = rows.reduce(
    (acc, r) => {
      acc.totalUnitsSold += r.unitsSold;
      acc.totalRevenue += r.grossRevenue;
      acc.totalCost += r.totalCost;
      acc.totalProfit += r.grossProfit;
      return acc;
    },
    { totalUnitsSold: 0, totalRevenue: 0, totalCost: 0, totalProfit: 0 }
  );

  return { summary, totals: summary, rows, items: rows };
}

export async function getSupplierPurchaseReport(clinicId, query = {}) {
  const cId = new mongoose.Types.ObjectId(clinicId);
  const dateFilter = buildDateFilter(query.startDate, query.endDate, 'purchaseDate');

  const rows = await Purchase.aggregate([
    {
      $match: {
        clinicId: cId,
        purchaseStatus: PURCHASE_STATUS.CONFIRMED,
        ...dateFilter,
      },
    },
    {
      $group: {
        _id: '$supplierId',
        purchaseCount: { $sum: 1 },
        totalAmount: { $sum: '$grandTotal' },
        paidAmount: { $sum: '$paidAmount' },
        dueAmount: { $sum: '$dueAmount' },
      },
    },
    {
      $lookup: {
        from: 'suppliers',
        localField: '_id',
        foreignField: '_id',
        as: 'supplier',
      },
    },
    { $unwind: { path: '$supplier', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        supplierId: '$_id',
        supplierName: { $ifNull: ['$supplier.supplierName', 'Unknown'] },
        phone: { $ifNull: ['$supplier.phone', ''] },
        purchaseCount: 1,
        totalAmount: 1,
        paidAmount: 1,
        dueAmount: 1,
      },
    },
    { $sort: { totalAmount: -1 } },
  ]);

  return { rows };
}

export async function getSalesReturnReport(clinicId, query = {}) {
  const filter = {
    clinicId,
    ...buildDateFilter(query.startDate, query.endDate, 'returnDate'),
  };

  const returns = await SalesReturn.find(filter)
    .populate('processedBy', 'name')
    .sort({ returnDate: -1 })
    .lean();

  const summary = returns.reduce(
    (acc, ret) => {
      acc.totalReturns += 1;
      acc.totalRefundAmount += ret.totalRefundAmount;
      for (const item of ret.items) {
        acc.totalReturnedUnits += item.returnQuantity;
        acc.totalRestockedUnits += item.restockedQuantity || 0;
      }
      return acc;
    },
    { totalReturns: 0, totalRefundAmount: 0, totalReturnedUnits: 0, totalRestockedUnits: 0 }
  );

  return { summary, returns };
}

export async function getOutstandingPaymentsReport(clinicId) {
  const [outstandingSales, outstandingPurchases] = await Promise.all([
    Sale.find({
      clinicId,
      paymentStatus: { $in: [PAYMENT_STATUS.UNPAID, PAYMENT_STATUS.PARTIAL] },
      dueAmount: { $gt: 0 },
    })
      .select('invoiceNumber customerName customerPhone grandTotal paidAmount dueAmount paymentStatus createdAt')
      .sort({ createdAt: -1 })
      .lean(),
    Purchase.find({
      clinicId,
      purchaseStatus: PURCHASE_STATUS.CONFIRMED,
      paymentStatus: { $in: [PAYMENT_STATUS.UNPAID, PAYMENT_STATUS.PARTIAL] },
      dueAmount: { $gt: 0 },
    })
      .populate('supplierId', 'supplierName phone')
      .select('purchaseNumber supplierInvoiceNumber supplierId grandTotal paidAmount dueAmount paymentStatus purchaseDate dueDate')
      .sort({ dueDate: 1 })
      .lean(),
  ]);

  return {
    totalReceivable: Number(outstandingSales.reduce((s, x) => s + x.dueAmount, 0).toFixed(2)),
    totalPayable: Number(outstandingPurchases.reduce((s, x) => s + x.dueAmount, 0).toFixed(2)),
    outstandingSales,
    outstandingPurchases,
  };
}

export async function generatePrintableReportPdf(clinicId, type, query = {}) {
  const settings = await PharmacySettings.findOne({ clinicId }).lean();
  const currency = settings?.currencySymbol || 'INR ';

  return new Promise(async (resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(16).font('Helvetica-Bold').text(settings?.pharmacyName || 'Pharmacy Report');
      doc.fontSize(11).font('Helvetica').text(
        type === 'sales' ? 'Sales & Profit Summary Report' : 'Inventory Valuation Report'
      );
      doc.fontSize(8.5).fillColor('#64748B').text(`Generated: ${new Date().toLocaleString()}`);
      doc.moveDown(1);
      doc.fillColor('#0F172A');

      if (type === 'sales') {
        const report = await getSalesReport(clinicId, query);
        const medProfit = await getMedicineSalesAndProfitReport(clinicId, query);
        doc.fontSize(10).font('Helvetica-Bold').text('Sales Summary');
        doc.font('Helvetica').fontSize(9.5);
        doc.text(`Invoices: ${report.summary.invoiceCount}`);
        doc.text(`Grand Total: ${currency}${Number(report.summary.grandTotal).toFixed(2)}`);
        doc.text(`Tax Collected: ${currency}${Number(report.summary.taxAmount).toFixed(2)}`);
        doc.text(`Gross Profit: ${currency}${Number(medProfit.summary.totalProfit).toFixed(2)}`);
        doc.moveDown(1);
        doc.font('Helvetica-Bold').text('Top Medicines by Revenue');
        doc.font('Helvetica').fontSize(8.5);
        for (const row of medProfit.rows.slice(0, 30)) {
          doc.text(
            `${row.medicineName} | Qty: ${row.unitsSold} | Rev: ${currency}${row.grossRevenue.toFixed(
              2
            )} | Profit: ${currency}${row.grossProfit.toFixed(2)}`
          );
        }
      } else {
        const valuation = await getInventoryValuationReport(clinicId);
        doc.fontSize(10).font('Helvetica-Bold').text('Inventory Valuation Summary');
        doc.font('Helvetica').fontSize(9.5);
        doc.text(`Total Available Units: ${valuation.summary.totalUnits}`);
        doc.text(`Total Purchase Value: ${currency}${valuation.summary.totalPurchaseValue.toFixed(2)}`);
        doc.text(`Total Selling Value: ${currency}${valuation.summary.totalSellingValue.toFixed(2)}`);
        doc.text(`Estimated Margin: ${currency}${valuation.summary.estimatedGrossMargin.toFixed(2)}`);
        doc.moveDown(1);
        doc.font('Helvetica-Bold').text('Medicine Breakdown');
        doc.font('Helvetica').fontSize(8.5);
        for (const m of valuation.byMedicine.slice(0, 40)) {
          doc.text(
            `${m.medicineName} (${m.strength}) | Units: ${m.units} | Cost: ${currency}${m.purchaseValue.toFixed(
              2
            )} | Retail: ${currency}${m.sellingValue.toFixed(2)}`
          );
        }
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export async function generateReportExcel(clinicId, type, query = {}) {
  const workbook = new ExcelJS.Workbook();

  if (type === 'sales') {
    const medProfit = await getMedicineSalesAndProfitReport(clinicId, query);
    const sheet = workbook.addWorksheet('Medicine Sales & Profit');
    sheet.columns = [
      { header: 'Medicine', key: 'medicineName', width: 28 },
      { header: 'Units Sold', key: 'unitsSold', width: 14 },
      { header: 'Gross Revenue', key: 'grossRevenue', width: 16 },
      { header: 'Tax Collected', key: 'taxCollected', width: 16 },
      { header: 'Cost (Snapshot)', key: 'totalCost', width: 16 },
      { header: 'Gross Profit', key: 'grossProfit', width: 16 },
      { header: 'Margin %', key: 'marginPercent', width: 12 },
    ];
    for (const r of medProfit.rows) {
      sheet.addRow({
        medicineName: r.medicineName,
        unitsSold: r.unitsSold,
        grossRevenue: Number(r.grossRevenue.toFixed(2)),
        taxCollected: Number(r.taxCollected.toFixed(2)),
        totalCost: Number(r.totalCost.toFixed(2)),
        grossProfit: Number(r.grossProfit.toFixed(2)),
        marginPercent: Number(r.marginPercent.toFixed(2)),
      });
    }
  } else {
    const val = await getInventoryValuationReport(clinicId);
    const sheet = workbook.addWorksheet('Inventory Valuation');
    sheet.columns = [
      { header: 'Medicine', key: 'medicineName', width: 28 },
      { header: 'Form', key: 'dosageForm', width: 14 },
      { header: 'Strength', key: 'strength', width: 14 },
      { header: 'Available Units', key: 'units', width: 16 },
      { header: 'Purchase Value', key: 'purchaseValue', width: 18 },
      { header: 'Selling Value', key: 'sellingValue', width: 18 },
    ];
    for (const m of val.byMedicine) {
      sheet.addRow({
        medicineName: m.medicineName,
        dosageForm: m.dosageForm,
        strength: m.strength,
        units: m.units,
        purchaseValue: Number(m.purchaseValue.toFixed(2)),
        sellingValue: Number(m.sellingValue.toFixed(2)),
      });
    }
  }

  return workbook.xlsx.writeBuffer();
}
