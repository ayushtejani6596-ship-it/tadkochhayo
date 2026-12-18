import {
  createOtpVerifiedToken,
  ensureSchemaAndSeed,
  hashPassword,
  json,
  verifyPassword
} from './_utils.js';

const LOWERCASE_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

function generate6DigitOtp() {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

function buildOtpEmailHtml(name, otp) {
  return `<div style="font-family:Georgia,serif;max-width:520px;margin:0 auto;padding:28px;background:#fbf7f1;border:1.5px solid #c99239;border-radius:16px;">
    <h2 style="color:#7a0c16;margin:0 0 8px;letter-spacing:1px;">TADKO CHHAYO</h2>
    <p style="color:#6c4d50;font-size:13px;margin:0 0 18px;">Royal Rajwadi Women's Ethnic Wear</p>
    <p style="color:#271012;font-size:15px;">Namaste ${name || 'Guest'},</p>
    <p style="color:#271012;font-size:14px;line-height:1.5;">Use the 6-digit verification OTP below to complete your sign up on <strong>tadkochhayo.com</strong>:</p>
    <div style="margin:20px 0;padding:16px;background:#7a0c16;color:#f4d482;text-align:center;font-size:30px;font-weight:bold;letter-spacing:8px;border-radius:12px;">
      ${otp}
    </div>
    <p style="font-size:12px;color:#6c4d50;margin:0;">This OTP is valid for 5 minutes. Do not share it with anyone.</p>
  </div>`;
}

async function sendEmailOtp(env, { name, email, otp }) {
  const subject = `${otp} is your Tadko Chhayo verification OTP`;
  const html = buildOtpEmailHtml(name, otp);
  const text = `Namaste ${name || 'Guest'}, your Tadko Chhayo verification OTP is ${otp}. Valid for 5 minutes.`;

  // 1. Resend API (free 3,000 emails/month)
  if (env.RESEND_API_KEY) {
    const fromEmail = env.RESEND_FROM_EMAIL || 'Tadko Chhayo <noreply@tadkochhayo.com>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject,
        html,
        text
      })
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Email service error (Resend): ${errBody || res.status}`);
    }
    return { ok: true, provider: 'resend' };
  }

  // 2. Brevo API (free 300 emails/day)
  if (env.BREVO_API_KEY) {
    const senderEmail = env.BREVO_SENDER_EMAIL || 'hello@tadkochhayo.com';
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': env.BREVO_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: 'Tadko Chhayo', email: senderEmail },
        to: [{ email, name: name || email }],
        subject,
        htmlContent: html,
        textContent: text
      })
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Email service error (Brevo): ${errBody || res.status}`);
    }
    return { ok: true, provider: 'brevo' };
  }

  // 3. Free Gmail Google Apps Script Webhook (zero domain DNS required)
  if (env.EMAIL_WEBHOOK_URL) {
    const res = await fetch(env.EMAIL_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: env.EMAIL_WEBHOOK_SECRET || '',
        to: email,
        subject,
        html,
        text
      })
    });
    if (!res.ok) {
      throw new Error(`Email webhook failed (${res.status})`);
    }
    return { ok: true, provider: 'gmail_webhook' };
  }

  return { ok: false };
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  await ensureSchemaAndSeed(env.DB);

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || '').toLowerCase();
  const rawEmail = String(body.email || '').trim();
  const phone = String(body.phone || '').trim();

  if (/[A-Z]/.test(rawEmail)) {
    return json({ error: 'Email ID must be in small (lowercase) letters only.' }, 400);
  }
  if (!LOWERCASE_EMAIL_RE.test(rawEmail)) {
    return json({ error: 'Please enter a valid lowercase Email ID (e.g. name@gmail.com).' }, 400);
  }
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13) {
    return json({ error: 'Please enter a valid 10-digit mobile number.' }, 400);
  }

  if (action === 'send') {
    const name = String(body.name || '').trim();
    if (name.length < 2) {
      return json({ error: 'Please enter your full name (min 2 letters).' }, 400);
    }

    const existing = await env.DB.prepare('SELECT id FROM customers WHERE email = ?').bind(rawEmail).first('id');
    if (existing) {
      return json({ error: 'An account with this Email ID already exists. Please Sign In.' }, 409);
    }

    const otp = generate6DigitOtp();
    const { hash, salt } = await hashPassword(otp);
    const expiresAt = Date.now() + 5 * 60 * 1000;

    let delivered;
    try {
      delivered = await sendEmailOtp(env, { name, email: rawEmail, otp });
    } catch (err) {
      return json({ error: err.message || 'Failed to send OTP email.' }, 502);
    }

    if (!delivered.ok) {
      return json({
        error: 'Email OTP sender is not connected yet. Add RESEND_API_KEY, BREVO_API_KEY, or EMAIL_WEBHOOK_URL in Cloudflare Settings -> Variables.'
      }, 503);
    }

    await env.DB.prepare(`
      INSERT OR REPLACE INTO otp_verifications (email, phone, otp_hash, salt, attempts, expires_at, created_at)
      VALUES (?, ?, ?, ?, 0, ?, datetime('now'))
    `).bind(rawEmail, phone, hash, salt, expiresAt).run();

    return json({
      ok: true,
      channel: 'email',
      expiresInSeconds: 300
    }, 200);
  }

  if (action === 'verify') {
    const otp = String(body.otp || '').trim();
    if (!/^\d{6}$/.test(otp)) {
      return json({ error: 'Please enter the 6-digit OTP sent to your email.' }, 400);
    }

    const row = await env.DB.prepare(
      'SELECT email, phone, otp_hash, salt, attempts, expires_at FROM otp_verifications WHERE email = ?'
    ).bind(rawEmail).first();

    if (!row) {
      return json({ error: 'No OTP found. Please click Send OTP again.' }, 400);
    }
    if (Number(row.expires_at) < Date.now()) {
      return json({ error: 'OTP expired. Please request a new OTP.' }, 400);
    }
    if (Number(row.attempts || 0) >= 5) {
      return json({ error: 'Too many wrong attempts. Please request a new OTP.' }, 429);
    }

    const valid = await verifyPassword(otp, row.salt, row.otp_hash);
    if (!valid) {
      await env.DB.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE email = ?').bind(rawEmail).run();
      return json({ error: 'Incorrect OTP. Please check your email and try again.' }, 400);
    }

    await env.DB.prepare('DELETE FROM otp_verifications WHERE email = ?').bind(rawEmail).run();
    const otpToken = await createOtpVerifiedToken(env, rawEmail, phone);
    return json({ ok: true, otpToken });
  }

  return json({ error: 'Unknown OTP action' }, 400);
}
