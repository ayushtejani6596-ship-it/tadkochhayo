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

async function deliverOtp(env, { name, phone, email, otp }) {
  const cleanDigits = phone.replace(/\D/g, '');
  const phoneWithCC = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;

  // 1. Meta WhatsApp Cloud API (if configured in Cloudflare Secrets)
  if (env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID) {
    const templateName = env.WHATSAPP_OTP_TEMPLATE || 'hello_world';
    const res = await fetch(`https://graph.facebook.com/v21.0/${env.WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: phoneWithCC,
        type: 'template',
        template: {
          name: templateName,
          language: { code: 'en' },
          components: templateName === 'hello_world'
            ? []
            : [{ type: 'body', parameters: [{ type: 'text', text: otp }] }]
        }
      })
    });
    if (res.ok) return { channel: 'whatsapp', live: true };
  }

  // 2. Fast2SMS (if configured in Cloudflare Secrets)
  if (env.FAST2SMS_API_KEY && cleanDigits.length >= 10) {
    const tenDigit = cleanDigits.slice(-10);
    const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: env.FAST2SMS_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        route: 'otp',
        variables_values: otp,
        numbers: tenDigit
      })
    });
    if (res.ok) return { channel: 'sms', live: true };
  }

  // 3. Resend Email OTP (free tier available, if RESEND_API_KEY is configured)
  if (env.RESEND_API_KEY) {
    const fromEmail = env.RESEND_FROM_EMAIL || 'Tadko Chhayo <onboarding@resend.dev>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject: `${otp} is your Tadko Chhayo verification OTP`,
        html: `<div style="font-family:Georgia,serif;padding:24px;background:#fbf7f1;border:1px solid #c99239;border-radius:12px;">
          <h2 style="color:#7a0c16;margin-top:0;">Tadko Chhayo</h2>
          <p>Namaste ${name || 'Guest'},</p>
          <p>Your 6-digit verification OTP to complete sign up is:</p>
          <p style="font-size:28px;font-weight:bold;letter-spacing:6px;color:#7a0c16;">${otp}</p>
          <p style="font-size:12px;color:#6c4d50;">This OTP expires in 5 minutes.</p>
        </div>`
      })
    });
    if (res.ok) return { channel: 'email', live: true };
  }

  // Fallback when no SMS/WhatsApp/Email gateway key is set in Cloudflare yet
  return { channel: 'preview', live: false };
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
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes

    await env.DB.prepare(`
      INSERT OR REPLACE INTO otp_verifications (email, phone, otp_hash, salt, attempts, expires_at, created_at)
      VALUES (?, ?, ?, ?, 0, ?, datetime('now'))
    `).bind(rawEmail, phone, hash, salt, expiresAt).run();

    const delivery = await deliverOtp(env, { name, phone, email: rawEmail, otp });
    const resp = {
      ok: true,
      channel: delivery.channel,
      liveDelivery: delivery.live,
      expiresInSeconds: 300
    };
    if (!delivery.live) {
      resp.previewOtp = otp;
    }
    return json(resp, 200);
  }

  if (action === 'verify') {
    const otp = String(body.otp || '').trim();
    if (!/^\d{6}$/.test(otp)) {
      return json({ error: 'Please enter the 6-digit OTP.' }, 400);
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
      return json({ error: 'Incorrect OTP. Please check and try again.' }, 400);
    }

    await env.DB.prepare('DELETE FROM otp_verifications WHERE email = ?').bind(rawEmail).run();
    const otpToken = await createOtpVerifiedToken(env, rawEmail, phone);
    return json({ ok: true, otpToken });
  }

  return json({ error: 'Unknown OTP action' }, 400);
}
