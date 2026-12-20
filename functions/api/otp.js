import {
  createOtpVerifiedToken,
  ensureSchemaAndSeed,
  hashPassword,
  json,
  verifyPassword
} from './_utils.js';

const LOWERCASE_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const NAME_WORDS_RE = /^[A-Za-z]+(?:\s+[A-Za-z]+)*$/;
const TEN_DIGITS_RE = /^\d{10}$/;

const OTP_EXPIRY_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const DEFAULT_OTP_TEMPLATE = 'TadkoChhayo_Signup_OTP';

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

function hasEmailProvider(env) {
  return Boolean(env.RESEND_API_KEY || env.BREVO_API_KEY || env.EMAIL_WEBHOOK_URL);
}

async function sendEmailOtp(env, { name, email, otp }) {
  const subject = `${otp} is your Tadko Chhayo verification OTP`;
  const html = buildOtpEmailHtml(name, otp);
  const text = `Namaste ${name || 'Guest'}, your Tadko Chhayo verification OTP is ${otp}. Valid for 5 minutes.`;

  if (env.RESEND_API_KEY) {
    const fromEmail = env.RESEND_FROM_EMAIL || 'Tadko Chhayo <noreply@tadkochhayo.com>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ from: fromEmail, to: [email], subject, html, text })
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Email service error (Resend): ${errBody || res.status}`);
    }
    return { ok: true, provider: 'resend' };
  }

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

  if (env.EMAIL_WEBHOOK_URL) {
    const res = await fetch(env.EMAIL_WEBHOOK_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        secret: env.EMAIL_WEBHOOK_SECRET || '',
        to: email,
        subject,
        html,
        text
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

function getTwoFactorApiKey(env) {
  return String(
    env.TWOFACTOR_API_KEY ||
      env.TWOfactor_API_KEY ||
      env.TWO_FACTOR_API_KEY ||
      env.FACTOR_API_KEY ||
      ''
  ).trim();
}

async function callTwoFactor(url) {
  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });
  const text = await response.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!response.ok || !data || data.Status !== 'Success') {
    const detail = data?.Details || text?.slice(0, 200) || '2Factor SMS service failed.';
    throw new Error(detail);
  }
  return data;
}

async function sendSmsOtp(env, phone10) {
  const apiKey = getTwoFactorApiKey(env);
  const templateName = String(env.TWOFACTOR_OTP_TEMPLATE_NAME || DEFAULT_OTP_TEMPLATE).trim();
  let endpoint = `https://2factor.in/API/V1/${encodeURIComponent(apiKey)}/SMS/${encodeURIComponent(phone10)}/AUTOGEN2`;
  if (templateName) endpoint += `/${encodeURIComponent(templateName)}`;
  const data = await callTwoFactor(endpoint);
  if (typeof data.Details !== 'string' || !data.Details.trim()) {
    throw new Error('Invalid OTP session response from 2Factor.');
  }
  return data.Details.trim();
}

async function verifySmsOtp(env, sessionId, otp) {
  const apiKey = getTwoFactorApiKey(env);
  const endpoint = `https://2factor.in/API/V1/${encodeURIComponent(apiKey)}/SMS/VERIFY/${encodeURIComponent(sessionId)}/${encodeURIComponent(otp)}`;
  const data = await callTwoFactor(endpoint);
  const details = String(data.Details || '').trim().toLowerCase();
  return data.Status === 'Success' && (details === 'otp matched' || details.includes('matched'));
}

export async function onRequestPost({ request, env }) {
  try {
    if (!env || !env.DB) return json({ error: 'D1 not bound.' }, 503);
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
    if (!TEN_DIGITS_RE.test(phone)) {
      return json({ error: 'Mobile number must be exactly 10 digits (numbers only).' }, 400);
    }

    if (action === 'send') {
      const name = String(body.name || '').trim().replace(/\s+/g, ' ');
      if (name.length < 2 || !NAME_WORDS_RE.test(name)) {
        return json({ error: 'Full Name must contain letters/words only (no numbers or symbols).' }, 400);
      }

      const existing = await env.DB.prepare('SELECT id FROM customers WHERE email = ?').bind(rawEmail).first('id');
      if (existing) {
        return json({ error: 'An account with this Email ID already exists. Please Sign In.' }, 409);
      }

      const existingPhone = await env.DB.prepare('SELECT id FROM customers WHERE phone = ? OR phone = ?').bind(phone, `+91${phone}`).first('id');
      if (existingPhone) {
        return json({ error: 'This mobile number is already registered. Please Sign In.' }, 409);
      }

      const expiresAt = Date.now() + OTP_EXPIRY_MS;

      // 1. Prefer Email OTP when an Email provider is configured
      if (hasEmailProvider(env)) {
        const otp = generate6DigitOtp();
        const { hash, salt } = await hashPassword(otp);
        try {
          await sendEmailOtp(env, { name, email: rawEmail, otp });
        } catch (err) {
          return json({ error: err.message || 'Failed to send OTP email.' }, 502);
        }

        await env.DB.prepare(`
          INSERT OR REPLACE INTO otp_verifications (email, phone, otp_hash, salt, attempts, expires_at, created_at)
          VALUES (?, ?, ?, ?, 0, ?, datetime('now'))
        `).bind(rawEmail, phone, hash, salt, expiresAt).run();

        return json({
          ok: true,
          channel: 'email',
          message: 'OTP sent to your Email ID.',
          expiresInSeconds: 300
        }, 200);
      }

      // 2. Fallback to 2Factor SMS OTP if configured
      if (getTwoFactorApiKey(env)) {
        let sessionId;
        try {
          sessionId = await sendSmsOtp(env, phone);
        } catch (error) {
          return json({ error: error.message || 'Unable to send SMS OTP.' }, 502);
        }

        await env.DB.prepare(`
          INSERT OR REPLACE INTO otp_verifications (email, phone, otp_hash, salt, attempts, expires_at, created_at)
          VALUES (?, ?, ?, ?, 0, ?, datetime('now'))
        `).bind(rawEmail, phone, sessionId, '2factor-session', expiresAt).run();

        return json({
          ok: true,
          channel: 'sms',
          message: 'OTP sent to your mobile number.',
          expiresInSeconds: 300
        }, 200);
      }

      return json({
        error: 'Email OTP sender is not connected yet. Add EMAIL_WEBHOOK_URL, RESEND_API_KEY, or BREVO_API_KEY in Cloudflare Settings -> Variables.'
      }, 503);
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
      if (String(row.phone).replace(/\D/g, '').slice(-10) !== phone) {
        return json({ error: 'Mobile number does not match the OTP session.' }, 400);
      }
      if (Number(row.expires_at) < Date.now()) {
        await env.DB.prepare('DELETE FROM otp_verifications WHERE email = ?').bind(rawEmail).run();
        return json({ error: 'OTP expired. Please request a new OTP.' }, 400);
      }
      if (Number(row.attempts || 0) >= MAX_ATTEMPTS) {
        return json({ error: 'Too many incorrect attempts. Please request a new OTP.' }, 429);
      }

      let valid = false;
      if (row.salt === '2factor-session') {
        try {
          valid = await verifySmsOtp(env, row.otp_hash, otp);
        } catch (error) {
          const message = String(error.message || '');
          if (!/mismatch|invalid otp|incorrect otp/i.test(message)) {
            return json({ error: message || 'OTP verification service unavailable.' }, 502);
          }
        }
      } else {
        valid = await verifyPassword(otp, row.salt, row.otp_hash);
      }

      if (!valid) {
        await env.DB.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE email = ?').bind(rawEmail).run();
        return json({ error: 'Incorrect OTP. Please check and try again.' }, 400);
      }

      await env.DB.prepare('DELETE FROM otp_verifications WHERE email = ?').bind(rawEmail).run();
      const otpToken = await createOtpVerifiedToken(env, rawEmail, phone);
      return json({ ok: true, otpToken }, 200);
    }

    return json({ error: 'Unknown OTP action.' }, 400);
  } catch (_) {
    return json({ error: 'Internal server error. Please try again.' }, 500);
  }
}
