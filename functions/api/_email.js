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
    const senderEmail = env.BREVO_SENDER_EMAIL || 'hello@tadkochhayo.com';
    const body = {
      sender: { name: 'Tadko Chhayo', email: senderEmail },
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

export function buildOrderConfirmationEmail(order, settings = {}) {
  const d = order.addressDetails || {};
  const status = order.status || 'Confirmed';
  const waNum = settings.whatsappNumber ? `+${String(settings.whatsappNumber).replace(/\D/g, '')}` : '+91 63560 95706';
  const supportEmail = settings.supportEmail || 'hello@tadkochhayo.com';
  const dateStr = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const itemRowsHtml = (order.items || []).map((i) => `
    <tr>
      <td style="padding:10px 8px;border-bottom:1px solid #ece0ce;color:#271012;">
        <strong>${escHtml(i.name)}</strong><br/>
        <span style="font-size:12px;color:#6c4d50;">Size: ${escHtml(i.size)}</span>
      </td>
      <td style="padding:10px 8px;border-bottom:1px solid #ece0ce;text-align:center;">${Number(i.qty || 1)}</td>
      <td style="padding:10px 8px;border-bottom:1px solid #ece0ce;text-align:right;">${fmtInr(i.price)}</td>
      <td style="padding:10px 8px;border-bottom:1px solid #ece0ce;text-align:right;"><strong>${fmtInr(Number(i.price) * Number(i.qty || 1))}</strong></td>
    </tr>
  `).join('');

  const html = `
  <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:640px;margin:0 auto;background:#fbf7f1;border:1.5px solid #c99239;border-radius:14px;overflow:hidden;">
    <div style="background:#55060d;padding:22px 24px;border-bottom:3px solid #c99239;color:#ffffff;">
      <div style="font-family:Georgia,serif;font-size:22px;font-weight:bold;letter-spacing:2px;color:#f4d482;">TADKO CHHAYO</div>
      <div style="font-size:12px;color:#f7e8cb;margin-top:2px;">The Art of Indian Elegance • www.tadkochhayo.com</div>
    </div>

    <div style="padding:24px;">
      <p style="margin:0 0 8px;font-size:16px;color:#271012;">Namaste <strong>${escHtml(order.customerName)}</strong>,</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#4a2b2e;">
        Thank you for shopping with <strong>Tadko Chhayo</strong>! Your order <strong>${escHtml(order.id)}</strong> is currently
        <span style="display:inline-block;padding:2px 9px;border-radius:999px;background:#7a0c16;color:#f4d482;font-weight:bold;font-size:12px;">${escHtml(status)}</span>.
        Your invoice PDF is attached with this email, and your complete order summary is below.
      </p>

      <div style="background:#ffffff;border:1px solid #e4d1b1;border-radius:10px;padding:14px 16px;margin-bottom:16px;font-size:13px;color:#271012;">
        <div style="font-weight:bold;color:#7a0c16;margin-bottom:6px;text-transform:uppercase;font-size:11px;letter-spacing:0.6px;">
          Delivery &amp; Order Details
        </div>
        <div><strong>Order ID:</strong> ${escHtml(order.id)} &nbsp;|&nbsp; <strong>Date:</strong> ${escHtml(dateStr)}</div>
        <div><strong>Payment:</strong> ${escHtml(order.paymentMethod || 'COD')}${d.orderFor === 'other' ? ' &nbsp;|&nbsp; <strong>Gift / For Someone Else</strong>' : ''}</div>
        <div style="margin-top:6px;"><strong>Recipient:</strong> ${escHtml(d.recipientName || order.customerName)}</div>
        <div><strong>Mobile:</strong> ${escHtml(order.phone)}${d.altPhone ? ` | <strong>Alternate:</strong> ${escHtml(d.altPhone)}` : ''}</div>
        <div><strong>Address:</strong> ${escHtml(order.address)}</div>
        ${d.pincode ? `<div><strong>PIN Code:</strong> ${escHtml(d.pincode)}${d.postOffice ? ` (PO: ${escHtml(d.postOffice)})` : ''}</div>` : ''}
      </div>

      <table style="width:100%;border-collapse:collapse;background:#ffffff;border:1px solid #e4d1b1;border-radius:10px;overflow:hidden;font-size:13px;">
        <thead>
          <tr style="background:#f5ebd9;color:#55060d;">
            <th style="padding:9px 8px;text-align:left;">Outfit</th>
            <th style="padding:9px 8px;text-align:center;">Qty</th>
            <th style="padding:9px 8px;text-align:right;">Rate</th>
            <th style="padding:9px 8px;text-align:right;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${itemRowsHtml}
        </tbody>
      </table>

      <div style="background:#ffffff;border:1px solid #e4d1b1;border-radius:10px;padding:12px 16px;margin-top:12px;font-size:13px;">
        <div style="display:flex;justify-content:space-between;padding:2px 0;"><span>Subtotal:</span> <strong>${fmtInr(order.subtotal)}</strong></div>
        ${Number(order.discount || 0) > 0 ? `<div style="display:flex;justify-content:space-between;padding:2px 0;color:#166534;"><span>Promo Discount:</span> <strong>-${fmtInr(order.discount)}</strong></div>` : ''}
        <div style="display:flex;justify-content:space-between;padding:2px 0;"><span>Shipping:</span> <strong>${Number(order.shipping || 0) === 0 ? 'FREE' : fmtInr(order.shipping)}</strong></div>
        <div style="border-top:1.5px solid #7a0c16;margin-top:6px;padding-top:6px;font-size:16px;font-weight:bold;color:#7a0c16;">
          Grand Total: ${fmtInr(order.total)}
        </div>
        <div style="font-size:11px;color:#6c4d50;margin-top:3px;">${escHtml(numberToWordsINR(order.total))}</div>
      </div>

      <p style="font-size:12px;color:#6c4d50;margin:16px 0 0;line-height:1.5;">
        Need help or custom sizing? Reply to ${escHtml(supportEmail)} or message us on WhatsApp: <strong>${escHtml(waNum)}</strong>.<br/>
        Track anytime by signing in at <a href="https://www.tadkochhayo.com" style="color:#7a0c16;font-weight:bold;">www.tadkochhayo.com</a>.
      </p>
    </div>
  </div>`;

  const itemsText = (order.items || [])
    .map((i) => `- ${i.name} (${i.size}) x${i.qty} = Rs. ${Number(i.price) * Number(i.qty || 1)}`)
    .join('\n');

  const text = `Namaste ${order.customerName},\n\nYour Tadko Chhayo order ${order.id} is ${status}.\n\nItems:\n${itemsText}\n\nTotal: Rs. ${order.total} (${order.paymentMethod || 'COD'})\nDelivery Address: ${order.address}\n\nYour invoice PDF is attached.\nThank you for shopping at www.tadkochhayo.com`;

  const pdfBase64 = buildInvoicePdfBase64(order, settings);

  return {
    subject: `Order ${status}: ${order.id} — Summary & Invoice PDF | Tadko Chhayo`,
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
