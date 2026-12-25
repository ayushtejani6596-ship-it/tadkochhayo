function toPdfAscii(str) {
  return String(str == null ? '' : str)
    .replace(/₹/g, 'Rs. ')
    .replace(/×/g, 'x')
    .replace(/[—–]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pdfEsc(str) {
  return toPdfAscii(str).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapText(str, maxChars) {
  const clean = toPdfAscii(str);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ' ' + w;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function fmtRs(num) {
  return 'Rs. ' + Number(num || 0).toLocaleString('en-IN');
}

export function numberToWordsINR(num) {
  const n = Math.round(Number(num || 0));
  if (n <= 0) return 'Zero Rupees Only';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (v) => (v < 20 ? ones[v] : `${tens[Math.floor(v / 10)]}${v % 10 ? ' ' + ones[v % 10] : ''}`);
  const three = (v) => (v >= 100 ? `${ones[Math.floor(v / 100)]} Hundred${v % 100 ? ' ' + two(v % 100) : ''}` : two(v));
  const parts = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thou = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${two(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thou) parts.push(`${two(thou)} Thousand`);
  if (rest) parts.push(three(rest));
  return `${parts.join(' ').trim()} Rupees Only`;
}

function uint8ToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/**
 * Generates a valid single-page A4 PDF (v1.4) retail invoice as Base64.
 */
export function buildInvoicePdfBase64(order, settings = {}) {
  const cmds = [];
  const drawText = (x, y, text, { bold = false, size = 10, color = '0.12 0.06 0.07' } = {}) => {
    cmds.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${pdfEsc(text)}) Tj ET`);
  };
  const drawRect = (x, y, w, h, { fill = null, stroke = null, lineWidth = 1 } = {}) => {
    if (fill) cmds.push(`${fill} rg ${x} ${y} ${w} ${h} re f`);
    if (stroke) cmds.push(`${lineWidth} w ${stroke} RG ${x} ${y} ${w} ${h} re S`);
  };
  const drawLine = (x1, y1, x2, y2, stroke = '0.82 0.68 0.45', lineWidth = 0.8) => {
    cmds.push(`${lineWidth} w ${stroke} RG ${x1} ${y1} m ${x2} ${y2} l S`);
  };

  // Top Royal Maroon Header Banner
  drawRect(36, 738, 523, 70, { fill: '0.45 0.04 0.08' });
  drawRect(36, 735, 523, 3, { fill: '0.82 0.62 0.25' });
  drawText(52, 782, 'TADKO CHHAYO WOMEN ETHNIC WEAR', { bold: true, size: 15.5, color: '0.96 0.84 0.54' });
  drawText(52, 765, 'Royal Heritage Ethnic Apparel | www.tadkochhayo.com', { size: 8.8, color: '1 0.96 0.90' });
  drawText(52, 750, 'Email: tadkochhayo123@gmail.com | WhatsApp: +91 63560 95706', { size: 8.5, color: '0.96 0.84 0.54' });

  drawText(426, 784, 'TAX / RETAIL INVOICE', { bold: true, size: 11.5, color: '0.96 0.84 0.54' });
  drawText(426, 767, `Invoice: INV-${order.id}`, { size: 8.8, color: '1 1 1' });
  drawText(426, 753, `Order ID: ${order.id}`, { size: 8.8, color: '1 1 1' });

  const dateStr = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const d = order.addressDetails || {};
  const waNum = settings.whatsappNumber ? `+${String(settings.whatsappNumber).replace(/\D/g, '')}` : '+91 63560 95706';
  const supportEmail = settings.supportEmail || 'tadkochhayo123@gmail.com';

  // Status + Date pill bar
  drawRect(36, 710, 523, 20, { fill: '0.97 0.93 0.86', stroke: '0.84 0.72 0.52', lineWidth: 0.7 });
  drawText(46, 717, `Dispatch Date: ${dateStr}`, { bold: true, size: 8.8 });
  drawText(210, 717, `Payment: ${order.paymentMethod || 'COD'}${d.razorpayPaymentId ? ` (${d.razorpayPaymentId})` : ''}`, { bold: true, size: 8.5 });
  drawText(440, 717, `Status: ${order.status || 'Shipped'}`, { bold: true, size: 9, color: '0.45 0.04 0.08' });

  // Sold By + Deliver To Info Box
  drawRect(36, 588, 523, 114, { fill: '0.99 0.98 0.96', stroke: '0.84 0.72 0.52', lineWidth: 0.9 });
  drawRect(36, 684, 523, 18, { fill: '0.94 0.89 0.79' });
  drawLine(245, 588, 245, 702, '0.84 0.72 0.52', 0.8);

  drawText(46, 690, 'BILLED & SOLD BY', { bold: true, size: 8.5, color: '0.45 0.04 0.08' });
  drawText(46, 670, 'HARVI FASHION', { bold: true, size: 10.5, color: '0.12 0.06 0.07' });
  drawText(46, 656, 'Brand: Tadko Chhayo Women Ethnic Wear', { bold: true, size: 8.2 });
  drawText(46, 643, 'Website: www.tadkochhayo.com', { size: 8.3 });
  drawText(46, 630, `Email: ${supportEmail}`, { size: 8.3 });
  drawText(46, 617, `WhatsApp: ${waNum}`, { size: 8.3 });
  drawText(46, 603, '7-Day Return (Up to Rs. 3,000)', { size: 7.8, color: '0.42 0.30 0.31' });

  drawText(256, 690, `SHIPPED TO ${d.orderFor === 'other' ? '(GIFT / RECIPIENT)' : '(CUSTOMER)'}`, { bold: true, size: 8.5, color: '0.45 0.04 0.08' });
  drawText(256, 670, d.recipientName || order.customerName || 'Customer', { bold: true, size: 10 });

  const addrLines = wrapText(order.address || '', 50).slice(0, 4);
  let addrY = 663;
  for (const line of addrLines) {
    drawText(256, addrY, line, { size: 8.5 });
    addrY -= 12;
  }
  const mobLine = `Mob: ${order.phone || ''}${d.altPhone ? ` | Alt: ${d.altPhone}` : ''}`;
  drawText(256, Math.min(addrY, 616), mobLine, { bold: true, size: 8.5 });
  if (d.pincode) {
    drawText(256, 602, `PIN Code: ${d.pincode}${d.postOffice ? ` | PO: ${d.postOffice}` : ''}`, { bold: true, size: 8.5, color: '0.48 0.05 0.09' });
  }

  // Table Header
  let y = 562;
  drawRect(36, y, 523, 22, { fill: '0.96 0.92 0.85', stroke: '0.84 0.72 0.52', lineWidth: 0.8 });
  drawText(44, y + 7, '#', { bold: true, size: 8.5, color: '0.35 0.03 0.06' });
  drawText(66, y + 7, 'ITEM DESCRIPTION', { bold: true, size: 8.5, color: '0.35 0.03 0.06' });
  drawText(338, y + 7, 'SIZE', { bold: true, size: 8.5, color: '0.35 0.03 0.06' });
  drawText(394, y + 7, 'QTY', { bold: true, size: 8.5, color: '0.35 0.03 0.06' });
  drawText(438, y + 7, 'RATE', { bold: true, size: 8.5, color: '0.35 0.03 0.06' });
  drawText(502, y + 7, 'AMOUNT', { bold: true, size: 8.5, color: '0.35 0.03 0.06' });

  y -= 18;
  const items = Array.isArray(order.items) ? order.items : [];
  items.slice(0, 14).forEach((item, idx) => {
    const qty = Number(item.qty || 1);
    const rate = Number(item.price || 0);
    const amt = qty * rate;
    const itemName = toPdfAscii(item.name || 'Ethnic Outfit').slice(0, 46);
    drawText(44, y, String(idx + 1), { size: 9 });
    drawText(66, y, itemName, { bold: true, size: 9 });
    drawText(338, y, toPdfAscii(item.size || 'Free').slice(0, 10), { size: 9 });
    drawText(398, y, String(qty), { size: 9 });
    drawText(438, y, fmtRs(rate), { size: 9 });
    drawText(502, y, fmtRs(amt), { bold: true, size: 9 });
    drawLine(36, y - 6, 559, y - 6, '0.91 0.87 0.81', 0.6);
    y -= 22;
  });

  // Totals Section
  y = Math.min(y - 10, 440);
  if (y < 140) y = 140;

  drawText(36, y, 'Amount in Words:', { bold: true, size: 8.8, color: '0.42 0.30 0.31' });
  const wordLines = wrapText(numberToWordsINR(order.total), 45);
  wordLines.forEach((wl, idx) => drawText(36, y - 14 - idx * 12, wl, { bold: true, size: 9 }));

  drawText(380, y, 'Subtotal:', { size: 9.5 });
  drawText(488, y, fmtRs(order.subtotal), { bold: true, size: 9.5 });
  let sumY = y - 16;

  if (Number(order.discount || 0) > 0) {
    drawText(380, sumY, 'Promo Discount:', { size: 9.5, color: '0.09 0.40 0.20' });
    drawText(488, sumY, `-${fmtRs(order.discount)}`, { bold: true, size: 9.5, color: '0.09 0.40 0.20' });
    sumY -= 16;
  }

  const shipText = Number(order.shipping || 0) === 0 ? 'FREE' : fmtRs(order.shipping);
  drawText(380, sumY, 'Shipping:', { size: 9.5 });
  drawText(488, sumY, shipText, { bold: true, size: 9.5 });
  sumY -= 8;

  drawLine(380, sumY, 559, sumY, '0.48 0.05 0.09', 1.4);
  sumY -= 16;
  drawText(380, sumY, 'GRAND TOTAL:', { bold: true, size: 11, color: '0.48 0.05 0.09' });
  drawText(488, sumY, fmtRs(order.total), { bold: true, size: 11, color: '0.48 0.05 0.09' });

  // Footer
  drawLine(36, 80, 559, 80, '0.84 0.72 0.52', 0.8);
  drawText(36, 64, 'Thank you for shopping with HARVI FASHION (Tadko Chhayo Women Ethnic Wear).', { size: 8.3, color: '0.42 0.30 0.31' });
  drawText(36, 52, 'Return Policy: 7-Day Easy Return on items up to Rs. 3,000 | Care: tadkochhayo123@gmail.com', { size: 7.8, color: '0.42 0.30 0.31' });
  drawText(380, 58, 'Authorized Signatory - HARVI FASHION', { bold: true, size: 8.5, color: '0.45 0.04 0.08' });

  const streamText = cmds.join('\n');
  const enc = new TextEncoder();
  const streamBytes = enc.encode(streamText);

  const parts = [];
  const offsets = [0];
  let cursor = 0;
  const pushStr = (s) => {
    const b = enc.encode(s);
    parts.push(b);
    cursor += b.length;
  };
  const pushObj = (id, bodyStr) => {
    offsets[id] = cursor;
    pushStr(`${id} 0 obj\n${bodyStr}\nendobj\n`);
  };

  pushStr('%PDF-1.4\n');
  pushObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  pushObj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  pushObj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>');
  pushObj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  pushObj(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  offsets[6] = cursor;
  pushStr(`6 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
  parts.push(streamBytes);
  cursor += streamBytes.length;
  pushStr('\nendstream\nendobj\n');

  const xrefOffset = cursor;
  pushStr(`xref\n0 7\n0000000000 65535 f \n`);
  for (let i = 1; i <= 6; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return uint8ToBase64(out);
}
