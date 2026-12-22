const PDFDocument = require('pdfkit');

function inr(amount) {
  return `INR ${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function joinAddress(snap = {}) {
  return [snap.address, snap.city, snap.state, snap.postalCode].filter(Boolean).join(', ');
}

/**
 * Stream a clean GST Tax Invoice PDF for a paid Invoice document.
 * Fonts use the built-in Helvetica family (no external font files required).
 */
function streamInvoicePdf(invoice, res) {
  const snap = invoice.companySnapshot || {};
  const legalName = process.env.BILLING_LEGAL_NAME || 'EntryMate Technologies Pvt Ltd';
  const sellerGstin = process.env.BILLING_GSTIN || '';
  const sellerAddress = process.env.BILLING_ADDRESS || 'Surat, Gujarat, India';

  const creditApplied = Number(invoice.creditApplied || 0);
  const subtotal = Number(invoice.subtotal || invoice.totalAmount || invoice.amount || 0);
  const gstRate = Number(invoice.gstRate || 0);
  const gstAmount = Number(invoice.gstAmount || 0);
  const totalAmount = Number(invoice.totalAmount || invoice.amount || subtotal + gstAmount);
  const planPrice = Number(invoice.planPrice || (subtotal + creditApplied) || totalAmount);
  const billingCycle = invoice.billingCycle || 'monthly';
  const cycleLabel = billingCycle === 'annual' ? 'Annual' : billingCycle === 'monthly' ? 'Monthly' : 'Manual';
  const planName = invoice.planName || 'Subscription plan';
  const invoiceNo = invoice.invoiceNumber || String(invoice._id);

  const doc = new PDFDocument({
    size: 'A4',
    margin: 48,
    info: {
      Title: `EntryMate Tax Invoice ${invoiceNo}`,
      Author: legalName,
      Subject: 'GST Tax Invoice',
    },
  });
  doc.pipe(res);

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const contentWidth = right - left;
  const ink = '#182230';
  const muted = '#5A6B7E';
  const line = '#D6DEE8';
  const accent = '#243B5A';

  // ---------- Seller header ----------
  doc.fillColor(accent).font('Helvetica-Bold').fontSize(18).text(legalName, left, 48);
  doc.fillColor(muted).font('Helvetica').fontSize(9);
  let sellerY = 70;
  if (sellerGstin) { doc.text(`GSTIN: ${sellerGstin}`, left, sellerY); sellerY += 13; }
  doc.text(sellerAddress, left, sellerY, { width: contentWidth * 0.55 });
  sellerY = doc.y + 4;

  doc.fillColor(accent).font('Helvetica-Bold').fontSize(20).text('TAX INVOICE', left, 48, { width: contentWidth, align: 'right' });
  doc.fillColor(muted).font('Helvetica').fontSize(9).text('Original for Recipient', left, 76, { width: contentWidth, align: 'right' });

  let y = Math.max(sellerY, 96) + 8;
  doc.moveTo(left, y).lineTo(right, y).lineWidth(1).strokeColor(line).stroke();
  y += 14;

  // ---------- Invoice meta + buyer (two columns) ----------
  const colGap = 24;
  const colWidth = (contentWidth - colGap) / 2;
  const rightCol = left + colWidth + colGap;

  doc.fillColor(accent).font('Helvetica-Bold').fontSize(10).text('INVOICE DETAILS', left, y);
  doc.fillColor(ink).font('Helvetica').fontSize(9.5);
  const gateway = invoice.paymentGateway || 'cashfree';
  const metaRows = [
    ['Invoice number', invoiceNo],
    ['Payment date', fmtDate(invoice.paidAt || invoice.updatedAt || invoice.createdAt)],
    ...(gateway === 'cashfree'
      ? [
          ['Order ID', invoice.orderId || '—'],
          ['Cashfree payment ID', invoice.cfPaymentId || '—'],
        ]
      : [['Payment method', gateway === 'manual' ? 'Manual / Offline' : 'Plan credit']]),
    ['Status', String(invoice.status || '').toUpperCase()],
  ];
  let metaY = y + 16;
  metaRows.forEach(([label, value]) => {
    doc.fillColor(muted).font('Helvetica').fontSize(8.5).text(label, left, metaY, { width: 120 });
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(9).text(String(value), left + 122, metaY, { width: colWidth - 122 });
    metaY += 15;
  });

  doc.fillColor(accent).font('Helvetica-Bold').fontSize(10).text('BILL TO', rightCol, y);
  let buyerY = y + 16;
  doc.fillColor(ink).font('Helvetica-Bold').fontSize(10).text(snap.companyName || 'Customer', rightCol, buyerY, { width: colWidth });
  buyerY = doc.y + 2;
  doc.fillColor(muted).font('Helvetica').fontSize(9);
  if (snap.email) { doc.text(snap.email, rightCol, buyerY, { width: colWidth }); buyerY = doc.y + 1; }
  const buyerAddress = joinAddress(snap);
  if (buyerAddress) { doc.text(buyerAddress, rightCol, buyerY, { width: colWidth }); buyerY = doc.y + 1; }
  doc.text(`GSTIN: ${snap.gstin || 'Unregistered'}`, rightCol, buyerY, { width: colWidth });
  buyerY = doc.y;

  y = Math.max(metaY, buyerY) + 14;

  // ---------- Line item table ----------
  const cols = [
    { key: 'item', label: 'Plan / Description', x: left + 8, width: contentWidth * 0.34 },
    { key: 'cycle', label: 'Billing Cycle', x: left + contentWidth * 0.36, width: contentWidth * 0.14 },
    { key: 'subtotal', label: 'Subtotal', x: left + contentWidth * 0.52, width: contentWidth * 0.15 },
    { key: 'gst', label: `GST (${gstRate}%)`, x: left + contentWidth * 0.68, width: contentWidth * 0.14 },
    { key: 'total', label: 'Total Paid', x: left + contentWidth * 0.83, width: contentWidth * 0.15 },
  ];

  const headerHeight = 24;
  doc.rect(left, y, contentWidth, headerHeight).fill('#F1F5F9');
  doc.fillColor(accent).font('Helvetica-Bold').fontSize(8.5);
  cols.forEach((c) => {
    const align = c.key === 'item' || c.key === 'cycle' ? 'left' : 'right';
    doc.text(c.label, c.x, y + 8, { width: c.width, align });
  });
  y += headerHeight;

  const rowHeight = 28;
  doc.rect(left, y, contentWidth, rowHeight).fill('#FFFFFF');
  doc.fillColor(ink).font('Helvetica').fontSize(9.5);
  const values = {
    item: planName,
    cycle: cycleLabel,
    subtotal: inr(subtotal),
    gst: inr(gstAmount),
    total: inr(totalAmount),
  };
  cols.forEach((c) => {
    const align = c.key === 'item' || c.key === 'cycle' ? 'left' : 'right';
    doc.text(values[c.key], c.x, y + 9, { width: c.width, align });
  });
  y += rowHeight;
  doc.moveTo(left, y).lineTo(right, y).lineWidth(0.8).strokeColor(line).stroke();
  y += 16;

  // ---------- Totals ----------
  const totalsWidth = contentWidth * 0.44;
  const totalsX = right - totalsWidth;
  const totalsRows = creditApplied > 0
    ? [
        { label: 'Plan Price', value: inr(planPrice) },
        { label: 'Less: Unused Plan Credit', value: `- ${inr(creditApplied)}`, note: invoice.creditNote || '' },
        { label: 'Net Subtotal', value: inr(subtotal) },
        { label: `GST (${gstRate}%)`, value: inr(gstAmount) },
        { label: 'Total Paid', value: inr(totalAmount) },
      ]
    : [
        { label: 'Subtotal', value: inr(subtotal) },
        { label: `GST (${gstRate}%)`, value: inr(gstAmount) },
        { label: 'Total Paid', value: inr(totalAmount) },
      ];
  totalsRows.forEach((row, idx) => {
    const isLast = idx === totalsRows.length - 1;
    if (isLast) {
      doc.rect(totalsX, y - 4, totalsWidth, 24).fill('#F1F5F9');
    }
    if (row.note) {
      doc.fillColor(muted).font('Helvetica').fontSize(7.5)
        .text(row.note, left, y + 1, { width: Math.max(0, totalsX - left - 12) });
    }
    doc.fillColor(isLast ? accent : muted).font(isLast ? 'Helvetica-Bold' : 'Helvetica').fontSize(isLast ? 10 : 8.75);
    doc.text(row.label, totalsX + 8, y, { width: totalsWidth * 0.6 });
    doc.fillColor(ink).font(isLast ? 'Helvetica-Bold' : 'Helvetica').text(row.value, totalsX + totalsWidth * 0.58, y, { width: totalsWidth * 0.42 - 8, align: 'right' });
    y += isLast ? 28 : 17;
  });

  // ---------- Footer ----------
  const footerY = Math.max(y + 18, doc.page.height - 100);
  doc.moveTo(left, footerY).lineTo(right, footerY).lineWidth(0.8).strokeColor(line).stroke();
  doc.fillColor(muted).font('Helvetica').fontSize(8);
  const paymentLine = invoice.paymentGateway === 'credit'
    ? `Payment adjusted using unused plan credit.${invoice.creditNote ? ` ${invoice.creditNote}.` : ''} Invoice ${invoiceNo}.`
    : invoice.paymentGateway === 'manual'
      ? `Payment received via manual / offline settlement. Invoice ${invoiceNo}.`
      : `Payment received via Cashfree (${invoice.paymentGateway || 'cashfree'}). Order ${invoice.orderId || '—'}${invoice.cfPaymentId ? ` · Payment ${invoice.cfPaymentId}` : ''}.`;
  doc.text(paymentLine, left, footerY + 8, { width: contentWidth });
  doc.text('This is a computer-generated GST tax invoice and does not require a physical signature.', left, footerY + 22, { width: contentWidth });
  doc.fillColor(accent).font('Helvetica-Bold').fontSize(8).text('Thank you for choosing EntryMate.', left, footerY + 38, { width: contentWidth, align: 'right' });

  doc.end();
  return doc;
}

module.exports = { streamInvoicePdf };
