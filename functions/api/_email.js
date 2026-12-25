import { buildInvoicePdfBase64, numberToWordsINR } from './_pdf.js';

function escHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtInr(num) {
  return '₹' + Number(num || 0).toLocaleString('en-IN');
}

function resolveEmailProductImage(item) {
  const img = String((item && item.image) || '').trim();
  if (/^https?:\/\//i.test(img)) return img;
  if (img && !img.startsWith('data:')) {
    return `https://www.tadkochhayo.com/${img.replace(/^\/+/, '')}`;
  }
  if (item && item.productId) {
    return `https://www.tadkochhayo.com/api/product-image?id=${encodeURIComponent(item.productId)}`;
  }
  return 'https://www.tadkochhayo.com/assets/products/sindoor-kurta-1.jpg';
}

function buildOrderItemsTableHtml(items = []) {
  const rows = (items || []).map((i, idx) => {
    const thumb = resolveEmailProductImage(i);
    return `
    <tr style="background:${idx % 2 === 1 ? '#fcf9f4' : '#ffffff'};">
      <td style="padding:10px 8px;border-bottom:1px solid #ece0ce;color:#271012;width:62px;vertical-align:middle;">
        <img src="${escHtml(thumb)}" alt="${escHtml(i.name)}" width="52" height="66" style="display:block;width:52px;height:66px;object-fit:cover;border-radius:8px;border:1px solid #e4d1b1;" />
      </td>
      <td style="padding:10px 8px;border-bottom:1px solid #ece0ce;color:#271012;vertical-align:middle;">
        <strong>${escHtml(i.name)}</strong><br/>
        <span style="font-size:12px;color:#6c4d50;">Size: ${escHtml(i.size || 'Free Size')}</span>
      </td>
      <td style="padding:10px 8px;border-bottom:1px solid #ece0ce;text-align:center;vertical-align:middle;">${Number(i.qty || 1)}</td>
      <td style="padding:10px 8px;border-bottom:1px solid #ece0ce;text-align:right;vertical-align:middle;">${fmtInr(i.price)}</td>
      <td style="padding:10px 8px;border-bottom:1px solid #ece0ce;text-align:right;vertical-align:middle;"><strong>${fmtInr(Number(i.price) * Number(i.qty || 1))}</strong></td>
    </tr>`;
  }).join('');

  return `
    <table style="width:100%;border-collapse:collapse;background:#ffffff;border:1px solid #e4d1b1;border-radius:10px;overflow:hidden;font-size:13px;">
      <thead>
        <tr style="background:#f5ebd9;color:#55060d;">
          <th style="padding:9px 8px;text-align:left;">Photo</th>
          <th style="padding:9px 8px;text-align:left;">Outfit Description</th>
          <th style="padding:9px 8px;text-align:center;">Qty</th>
          <th style="padding:9px 8px;text-align:right;">Rate</th>
          <th style="padding:9px 8px;text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>`;
}

function buildOrderAddressSummaryHtml(order, dateStr) {
  const d = order.addressDetails || {};
  return `
    <div style="background:#ffffff;border:1px solid #e4d1b1;border-radius:10px;padding:14px 16px;margin-bottom:16px;font-size:13px;color:#271012;">
      <div style="font-weight:bold;color:#7a0c16;margin-bottom:6px;text-transform:uppercase;font-size:11px;letter-spacing:0.6px;">
        Order &amp; Delivery Summary
      </div>
      <div><strong>Order ID:</strong> ${escHtml(order.id)} &nbsp;|&nbsp; <strong>Date:</strong> ${escHtml(dateStr)}</div>
      <div><strong>Payment:</strong> ${escHtml(order.paymentMethod || 'COD')}${d.razorpayPaymentId ? ` (Txn: ${escHtml(d.razorpayPaymentId)})` : ''}</div>
      <div style="margin-top:6px;"><strong>Deliver To:</strong> ${escHtml(d.recipientName || order.customerName)}${d.orderFor === 'other' ? ' (Gift / Recipient)' : ''}</div>
      <div><strong>Mobile:</strong> ${escHtml(order.phone)}${d.altPhone ? ` | <strong>Alternate:</strong> ${escHtml(d.altPhone)}` : ''}</div>
      <div><strong>Address:</strong> ${escHtml(order.address)}</div>
      ${d.pincode ? `<div><strong>PIN Code:</strong> ${escHtml(d.pincode)}${d.postOffice ? ` (Post Office: ${escHtml(d.postOffice)})` : ''}</div>` : ''}
    </div>`;
}

function buildOrderTotalsHtml(order) {
  return `
    <div style="background:#ffffff;border:1px solid #e4d1b1;border-radius:10px;padding:12px 16px;margin-top:12px;font-size:13px;">
      <div style="display:flex;justify-content:space-between;padding:2px 0;"><span>Subtotal:</span> <strong>${fmtInr(order.subtotal)}</strong></div>
      ${Number(order.discount || 0) > 0 ? `<div style="display:flex;justify-content:space-between;padding:2px 0;color:#166534;"><span>Promo Discount:</span> <strong>-${fmtInr(order.discount)}</strong></div>` : ''}
      <div style="display:flex;justify-content:space-between;padding:2px 0;"><span>Shipping:</span> <strong>${Number(order.shipping || 0) === 0 ? 'FREE' : fmtInr(order.shipping)}</strong></div>
      <div style="border-top:2px solid #7a0c16;margin-top:6px;padding-top:6px;font-size:16px;font-weight:bold;color:#7a0c16;">
        Grand Total: ${fmtInr(order.total)}
      </div>
      <div style="font-size:11px;color:#6c4d50;margin-top:3px;">${escHtml(numberToWordsINR(order.total))}</div>
    </div>`;
}

export function hasEmailProvider(env) {
  return Boolean(env && (env.RESEND_API_KEY || env.BREVO_API_KEY || env.EMAIL_WEBHOOK_URL));
}

export async function sendEmail(env, { to, name = '', subject, html, text, attachments = [] }) {
  if (!to || !hasEmailProvider(env)) return { ok: false, skipped: true };

  if (env.RESEND_API_KEY) {
    const fromEmail = env.RESEND_FROM_EMAIL || 'Tadko Chhayo <noreply@tadkochhayo.com>';
    const body = {
      from: fromEmail,
      to: [to],
      subject,
      html,
      text
    };
    if (attachments.length) {
      body.attachments = attachments.map((a) => ({
        filename: a.filename,
        content: a.content
      }));
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Email service error (Resend): ${errBody || res.status}`);
    }
    return { ok: true, provider: 'resend' };
  }

  if (env.BREVO_API_KEY) {
    const senderEmail = env.BREVO_SENDER_EMAIL || 'tadkochhayo123@gmail.com';
    const body = {
      sender: { name: 'Tadko Chhayo Women Ethnic Wear', email: senderEmail },
      to: [{ email: to, name: name || to }],
      subject,
      htmlContent: html,
      textContent: text
    };
    if (attachments.length) {
      body.attachment = attachments.map((a) => ({
        name: a.filename,
        content: a.content
      }));
    }
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': env.BREVO_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Email service error (Brevo): ${errBody || res.status}`);
    }
    return { ok: true, provider: 'brevo' };
  }

  if (env.EMAIL_WEBHOOK_URL) {
    const res = await fetch(env.EMAIL_WEBHOOK_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        secret: env.EMAIL_WEBHOOK_SECRET || '',
        to,
        subject,
        html,
        text,
        attachments
      })
    });
    const bodyText = await res.text().catch(() => '');
    if (!res.ok) {
      throw new Error(`Email webhook failed (${res.status})`);
    }
    if (bodyText && /<!doctype|<html/i.test(bodyText)) {
      throw new Error('Google Apps Script webhook returned an HTML error page. Check Web App access = Anyone and re-authorize.');
    }
    return { ok: true, provider: 'gmail_webhook' };
  }

  return { ok: false };
}

export function buildOrderSummaryEmail(order, settings = {}) {
  const status = order.status || 'Pending';
  const waNum = settings.whatsappNumber ? `+${String(settings.whatsappNumber).replace(/\D/g, '')}` : '+91 63560 95706';
  const supportEmail = settings.supportEmail || 'tadkochhayo123@gmail.com';
  const trackUrl = `https://www.tadkochhayo.com/?track=${encodeURIComponent(order.id)}`;
  const dateStr = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const html = `
  <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:650px;margin:0 auto;background:#fbf7f1;border:2px solid #c99239;border-radius:14px;overflow:hidden;">
    <div style="background:#55060d;padding:22px 24px;border-bottom:3px solid #c99239;color:#ffffff;">
      <div style="font-family:Georgia,serif;font-size:21px;font-weight:bold;letter-spacing:1.5px;color:#f4d482;">TADKO CHHAYO WOMEN ETHNIC WEAR</div>
      <div style="font-size:12px;color:#f7e8cb;margin-top:3px;">Order Summary • www.tadkochhayo.com • +91 63560 95706</div>
    </div>

    <div style="padding:24px;">
      <p style="margin:0 0 8px;font-size:16px;color:#271012;">Namaste <strong>${escHtml(order.customerName)}</strong>,</p>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.55;color:#4a2b2e;">
        Thank you for your royal order with <strong>Tadko Chhayo Women Ethnic Wear</strong>! Your order <strong>${escHtml(order.id)}</strong> is currently
        <span style="display:inline-block;padding:2px 10px;border-radius:999px;background:#7a0c16;color:#f4d482;font-weight:bold;font-size:12px;">${escHtml(status)}</span>.
        Once your parcel is shipped, we will send a separate <strong>Order Shipped + Official Bill (PDF)</strong> email.
      </p>

      ${buildOrderAddressSummaryHtml(order, dateStr)}
      ${buildOrderItemsTableHtml(order.items)}
      ${buildOrderTotalsHtml(order)}

      <div style="text-align:center;margin:20px 0 8px;">
        <a href="${escHtml(trackUrl)}" style="display:inline-block;padding:12px 26px;background:#7a0c16;color:#f4d482;text-decoration:none;border-radius:999px;font-weight:bold;font-size:14px;">
          Track Your Order Live →
        </a>
      </div>

      <p style="font-size:12px;color:#6c4d50;margin:16px 0 0;line-height:1.5;">
        Return Assurance: 7-Day Easy Return on items up to ₹3,000.<br/>
        Need help? Email <strong>${escHtml(supportEmail)}</strong> or WhatsApp <strong>${escHtml(waNum)}</strong>.
      </p>
    </div>
  </div>`;

  const itemsText = (order.items || [])
    .map((i) => `- ${i.name} (${i.size}) x${i.qty} = Rs. ${Number(i.price) * Number(i.qty || 1)}`)
    .join('\n');

  const text = `Namaste ${order.customerName},\n\nThank you for your Tadko Chhayo Women Ethnic Wear order ${order.id} (Status: ${status}).\n\nItems:\n${itemsText}\n\nTotal: Rs. ${order.total} (${order.paymentMethod || 'COD'})\nDelivery Address: ${order.address}\n\nTrack your order anytime: ${trackUrl}\nYour official Bill PDF will be emailed once shipped.\nSupport: ${supportEmail} | WhatsApp: ${waNum}`;

  return {
    subject: `Order Summary: ${order.id} (${status}) | Tadko Chhayo Women Ethnic Wear`,
    html,
    text,
    attachments: []
  };
}

export function buildOrderConfirmationEmail(order, settings = {}) {
  const status = order.status || 'Shipped';
  const waNum = settings.whatsappNumber ? `+${String(settings.whatsappNumber).replace(/\D/g, '')}` : '+91 63560 95706';
  const supportEmail = settings.supportEmail || 'tadkochhayo123@gmail.com';
  const trackUrl = `https://www.tadkochhayo.com/?track=${encodeURIComponent(order.id)}`;
  const dateStr = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const html = `
  <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:650px;margin:0 auto;background:#fbf7f1;border:2px solid #c99239;border-radius:14px;overflow:hidden;">
    <div style="background:#55060d;padding:22px 24px;border-bottom:3px solid #c99239;color:#ffffff;">
      <div style="font-family:Georgia,serif;font-size:21px;font-weight:bold;letter-spacing:1.5px;color:#f4d482;">TADKO CHHAYO WOMEN ETHNIC WEAR</div>
      <div style="font-size:12px;color:#f7e8cb;margin-top:3px;">Order ${escHtml(status)} &amp; Bill • www.tadkochhayo.com • +91 63560 95706</div>
    </div>

    <div style="padding:24px;">
      <p style="margin:0 0 8px;font-size:16px;color:#271012;">Namaste <strong>${escHtml(order.customerName)}</strong>,</p>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.55;color:#4a2b2e;">
        Great news! Your <strong>Tadko Chhayo Women Ethnic Wear</strong> order <strong>${escHtml(order.id)}</strong> has been
        <span style="display:inline-block;padding:2px 10px;border-radius:999px;background:#7a0c16;color:#f4d482;font-weight:bold;font-size:12px;">${escHtml(status)}</span>.
        Your official Retail Invoice Bill (PDF) is attached with this email, and your itemized bill summary is below.
      </p>

      <div style="background:#f5ebd9;border:1px dashed #c99239;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:13px;color:#55060d;">
        <strong>Billed By:</strong> HARVI FASHION &nbsp;|&nbsp; <strong>Invoice No:</strong> INV-${escHtml(order.id)} &nbsp;|&nbsp; <strong>Status:</strong> ${escHtml(status)}
      </div>

      ${buildOrderAddressSummaryHtml(order, dateStr)}
      ${buildOrderItemsTableHtml(order.items)}
      ${buildOrderTotalsHtml(order)}

      <div style="text-align:center;margin:20px 0 8px;">
        <a href="${escHtml(trackUrl)}" style="display:inline-block;padding:12px 26px;background:#7a0c16;color:#f4d482;text-decoration:none;border-radius:999px;font-weight:bold;font-size:14px;">
          Track Shipment Live →
        </a>
      </div>

      <p style="font-size:12px;color:#6c4d50;margin:16px 0 0;line-height:1.5;">
        Return Assurance: 7-Day Easy Return on items up to ₹3,000.<br/>
        Need help? Email <strong>${escHtml(supportEmail)}</strong> or WhatsApp <strong>${escHtml(waNum)}</strong>.<br/>
        Track anytime at <a href="${escHtml(trackUrl)}" style="color:#7a0c16;font-weight:bold;">www.tadkochhayo.com</a>.
      </p>
    </div>
  </div>`;

  const itemsText = (order.items || [])
    .map((i) => `- ${i.name} (${i.size}) x${i.qty} = Rs. ${Number(i.price) * Number(i.qty || 1)}`)
    .join('\n');

  const text = `Namaste ${order.customerName},\n\nYour Tadko Chhayo Women Ethnic Wear order ${order.id} is ${status}.\n\nItems:\n${itemsText}\n\nTotal: Rs. ${order.total} (${order.paymentMethod || 'COD'})\nDelivery Address: ${order.address}\n\nTrack your order: ${trackUrl}\nYour Invoice Bill PDF is attached.\nSupport: ${supportEmail} | WhatsApp: ${waNum}`;

  const pdfBase64 = buildInvoicePdfBase64(order, settings);

  return {
    subject: `Order ${status}: ${order.id} — Bill & Invoice PDF | Tadko Chhayo Women Ethnic Wear`,
    html,
    text,
    attachments: [
      {
        filename: `TadkoChhayo-Invoice-${order.id}.pdf`,
        type: 'application/pdf',
        content: pdfBase64
      }
    ]
  };
}

export function buildRestockAlertEmail(product, availableSizes = [], settings = {}) {
  const supportEmail = settings.supportEmail || 'tadkochhayo123@gmail.com';
  const waNum = settings.whatsappNumber ? `+${String(settings.whatsappNumber).replace(/\D/g, '')}` : '+91 63560 95706';
  const sizeStr = availableSizes.length ? availableSizes.join(', ') : 'Available Now';
  const priceStr = fmtInr(product.price);
  const imgUrl = /^https?:\/\//i.test(product.image || '')
    ? product.image
    : `https://www.tadkochhayo.com/${String(product.image || 'assets/products/sindoor-kurta-1.jpg').replace(/^\/+/, '')}`;

  const html = `
  <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:0 auto;background:#fbf7f1;border:2px solid #c99239;border-radius:14px;overflow:hidden;">
    <div style="background:#55060d;padding:20px 24px;border-bottom:3px solid #c99239;color:#fff;">
      <div style="font-family:Georgia,serif;font-size:20px;font-weight:bold;letter-spacing:1.2px;color:#f4d482;">TADKO CHHAYO WOMEN ETHNIC WEAR</div>
      <div style="font-size:12px;color:#f7e8cb;margin-top:2px;">Back in Stock Alert • www.tadkochhayo.com</div>
    </div>
    <div style="padding:24px;text-align:center;">
      <div style="display:inline-block;padding:4px 12px;border-radius:999px;background:#fef3c7;color:#9a3412;font-weight:bold;font-size:12px;margin-bottom:12px;">
        ✦ JUST RESTOCKED ✦
      </div>
      <h2 style="margin:0 0 8px;color:#55060d;font-family:Georgia,serif;font-size:22px;">${escHtml(product.name)}</h2>
      <p style="margin:0 0 16px;font-size:14px;color:#4a2b2e;">
        Good news! The ethnic piece you asked to be notified about is now back in stock at <strong>Tadko Chhayo Women Ethnic Wear</strong>.
      </p>
      <img src="${escHtml(imgUrl)}" alt="${escHtml(product.name)}" style="width:190px;height:240px;object-fit:cover;border-radius:12px;border:1.5px solid #c99239;margin-bottom:14px;" />
      <div style="font-size:18px;font-weight:bold;color:#7a0c16;margin-bottom:4px;">${escHtml(priceStr)}</div>
      <div style="font-size:13px;color:#6c4d50;margin-bottom:18px;">Available Size(s): <strong>${escHtml(sizeStr)}</strong></div>
      <a href="https://www.tadkochhayo.com/#catalog-section" style="display:inline-block;padding:12px 26px;background:#7a0c16;color:#f4d482;text-decoration:none;border-radius:999px;font-weight:bold;font-size:14px;">
        Shop Now Before It Sells Out →
      </a>
      <p style="font-size:12px;color:#6c4d50;margin:20px 0 0;">
        Questions? Email <strong>${escHtml(supportEmail)}</strong> or WhatsApp <strong>${escHtml(waNum)}</strong>.
      </p>
    </div>
  </div>`;

  const text = `Good news! "${product.name}" (${priceStr}) is back in stock at Tadko Chhayo Women Ethnic Wear in size(s): ${sizeStr}.\nShop now: https://www.tadkochhayo.com/#catalog-section`;

  return {
    subject: `Back in Stock: ${product.name} | Tadko Chhayo Women Ethnic Wear`,
    html,
    text
  };
}
