import PDFDocument from 'pdfkit';

function formatPdfCurrency(symbol, amount) {
  const safeSymbol = symbol === '₹' ? 'Rs. ' : symbol || 'INR ';
  return `${safeSymbol}${Number(amount || 0).toFixed(2)}`;
}

function formatPdfDate(dateVal) {
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function drawItemsHeader(doc, topY, cols) {
  doc.rect(40, topY, 515, 20).fill('#F1F5F9');
  doc.fillColor('#334155').font('Helvetica-Bold').fontSize(8.5);
  doc.text('Medicine', cols.name + 4, topY + 6, { width: 162 });
  doc.text('Batch', cols.batch, topY + 6, { width: 65 });
  doc.text('Expiry', cols.exp, topY + 6, { width: 55 });
  doc.text('Qty', cols.qty, topY + 6, { width: 32, align: 'right' });
  doc.text('Rate', cols.rate, topY + 6, { width: 50, align: 'right' });
  doc.text('Tax', cols.tax, topY + 6, { width: 45, align: 'right' });
  doc.text('Total', cols.total, topY + 6, { width: 55, align: 'right' });
}

export function generateInvoicePdfBuffer({ sale, items, settings, clinic }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const fmt = (n) => formatPdfCurrency(settings?.currencySymbol, n);

    // Header: Pharmacy / Clinic details
    doc
      .fillColor('#0F172A')
      .fontSize(18)
      .font('Helvetica-Bold')
      .text(settings?.pharmacyName || clinic?.name || 'Pharmacy', 40, 40, {
        width: 515,
        align: 'left',
      });

    doc.fontSize(9).font('Helvetica').fillColor('#475569');
    if (settings?.address || clinic?.address) {
      doc.text(settings?.address || clinic?.address, 40, doc.y + 2, { width: 515 });
    }
    const contactLine = [
      settings?.phone ? `Phone: ${settings.phone}` : '',
      settings?.email ? `Email: ${settings.email}` : '',
      settings?.gstin ? `GSTIN: ${settings.gstin}` : '',
      settings?.drugLicenseNumber ? `DL No: ${settings.drugLicenseNumber}` : '',
    ]
      .filter(Boolean)
      .join('  |  ');
    if (contactLine) {
      doc.text(contactLine, 40, doc.y + 2, { width: 515 });
    }

    const dividerY = doc.y + 10;
    doc.strokeColor('#CBD5E1').lineWidth(1).moveTo(40, dividerY).lineTo(555, dividerY).stroke();

    // Two-column Invoice Meta block (Left: Customer, Right: Tax Invoice + Invoice Meta)
    const metaTop = dividerY + 12;
    const leftX = 40;
    const leftWidth = 240;
    const rightX = 295;
    const rightWidth = 260;

    // Left Column: Customer Info
    doc.fillColor('#0F172A').fontSize(9.5).font('Helvetica-Bold');
    doc.text('BILL TO', leftX, metaTop, { width: leftWidth });
    let leftY = doc.y + 3;
    doc.font('Helvetica').fontSize(9.5).fillColor('#0F172A');
    doc.text(`Customer: ${sale.customerName || 'Walk-in Customer'}`, leftX, leftY, {
      width: leftWidth,
    });
    leftY = doc.y + 2;
    if (sale.customerPhone) {
      doc.text(`Phone: ${sale.customerPhone}`, leftX, leftY, { width: leftWidth });
      leftY = doc.y + 2;
    }

    // Right Column: TAX INVOICE title + Invoice No, Date, Payment
    doc.fillColor('#0F172A').fontSize(12).font('Helvetica-Bold');
    doc.text('TAX INVOICE', rightX, metaTop, { width: rightWidth, align: 'right' });
    let rightY = doc.y + 4;

    doc.fontSize(9.5).font('Helvetica').fillColor('#0F172A');
    doc.text(`Invoice No: ${sale.invoiceNumber}`, rightX, rightY, {
      width: rightWidth,
      align: 'right',
    });
    rightY = doc.y + 2;

    doc.text(`Date: ${formatPdfDate(sale.createdAt)}`, rightX, rightY, {
      width: rightWidth,
      align: 'right',
    });
    rightY = doc.y + 2;

    doc.text(`Payment: ${sale.paymentMethod} (${sale.paymentStatus})`, rightX, rightY, {
      width: rightWidth,
      align: 'right',
    });
    rightY = doc.y + 2;

    // Start table cleanly below whichever column is taller
    const tableTop = Math.max(leftY, rightY) + 14;
    const cols = {
      name: 40,
      batch: 210,
      exp: 280,
      qty: 340,
      rate: 380,
      tax: 440,
      total: 495,
    };

    drawItemsHeader(doc, tableTop, cols);

    let y = tableTop + 26;
    doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A');

    for (const item of items) {
      const nameHeight = doc.heightOfString(item.medicineName || '', { width: 162 });
      const rowHeight = Math.max(20, nameHeight + 8);

      if (y + rowHeight > 740) {
        doc.addPage();
        drawItemsHeader(doc, 40, cols);
        y = 66;
        doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A');
      }

      doc.text(item.medicineName || '', cols.name + 4, y, { width: 162 });
      doc.text(item.batchNumber || '', cols.batch, y, { width: 65 });
      doc.text(
        item.expiryDateSnapshot
          ? new Date(item.expiryDateSnapshot).toISOString().slice(0, 7)
          : '-',
        cols.exp,
        y,
        { width: 55 }
      );
      doc.text(String(item.quantity), cols.qty, y, { width: 32, align: 'right' });
      doc.text(fmt(item.unitPrice), cols.rate, y, { width: 50, align: 'right' });
      doc.text(fmt(item.taxAmount), cols.tax, y, { width: 45, align: 'right' });
      doc.text(fmt(item.lineTotal), cols.total, y, { width: 55, align: 'right' });

      y += rowHeight;
      doc.strokeColor('#E2E8F0').lineWidth(0.5).moveTo(40, y - 4).lineTo(555, y - 4).stroke();
    }

    if (y > 670) {
      doc.addPage();
      y = 50;
    }

    y += 10;
    const summaryLabelX = 350;
    const summaryValX = 460;
    doc.fontSize(9.5).font('Helvetica').fillColor('#0F172A');
    doc.text('Subtotal:', summaryLabelX, y, { width: 100, align: 'right' });
    doc.text(fmt(sale.subtotal), summaryValX, y, { width: 95, align: 'right' });
    y += 16;

    if (sale.discount > 0) {
      doc.text('Discount:', summaryLabelX, y, { width: 100, align: 'right' });
      doc.text(`-${fmt(sale.discount)}`, summaryValX, y, { width: 95, align: 'right' });
      y += 16;
    }

    doc.text('Tax (GST):', summaryLabelX, y, { width: 100, align: 'right' });
    doc.text(fmt(sale.taxAmount), summaryValX, y, { width: 95, align: 'right' });
    y += 18;

    doc.font('Helvetica-Bold').fontSize(11);
    doc.text('Grand Total:', summaryLabelX, y, { width: 100, align: 'right' });
    doc.text(fmt(sale.grandTotal), summaryValX, y, { width: 95, align: 'right' });
    y += 18;

    doc.font('Helvetica').fontSize(9);
    doc.text('Paid Amount:', summaryLabelX, y, { width: 100, align: 'right' });
    doc.text(fmt(sale.paidAmount), summaryValX, y, { width: 95, align: 'right' });
    y += 15;
    doc.text('Balance Due:', summaryLabelX, y, { width: 100, align: 'right' });
    doc.text(fmt(sale.dueAmount), summaryValX, y, { width: 95, align: 'right' });

    if (settings?.invoiceFooter) {
      doc.fontSize(8.5).fillColor('#64748B').text(settings.invoiceFooter, 40, y + 32, {
        align: 'center',
        width: 515,
      });
    }

    doc.end();
  });
}
