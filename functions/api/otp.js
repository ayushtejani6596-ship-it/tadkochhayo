import {
  createCustomerToken,
  createOtpVerifiedToken,
  consumeRateLimit,
  createPasswordResetToken,
  ensureSchemaAndSeed,
  hashPassword,
  json,
  verifyPassword
} from './_utils.js';
import { hasEmailProvider, sendEmail } from './_email.js';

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

function buildOtpEmailHtml(name, otp, purpose = 'signup') {
  const line = purpose === 'reset'
    ? 'Use the 6-digit password reset OTP below to set a new password on <strong>www.tadkochhayo.com</strong>:'
    : purpose === 'login'
      ? 'Use the 6-digit login OTP below to sign in securely to <strong>www.tadkochhayo.com</strong>:'
      : 'Use the 6-digit verification OTP below to complete your sign up on <strong>www.tadkochhayo.com</strong>:';
  return `<div style="font-family:Georgia,serif;max-width:520px;margin:0 auto;padding:28px;background:#fbf7f1;border:1.5px solid #c99239;border-radius:16px;">
    <h2 style="color:#7a0c16;margin:0 0 6px;letter-spacing:1px;">TADKO CHHAYO</h2>
    <p style="color:#6c4d50;font-size:13px;margin:0 0 18px;">Women Ethnic Wear • tadkochhayo123@gmail.com</p>
    <p style="color:#271012;font-size:15px;">Namaste ${name || 'Guest'},</p>
    <p style="color:#271012;font-size:14px;line-height:1.5;">${line}</p>
    <div style="margin:20px 0;padding:16px;background:#7a0c16;color:#f4d482;text-align:center;font-size:30px;font-weight:bold;letter-spacing:8px;border-radius:12px;">
      ${otp}
    </div>
    <p style="font-size:12px;color:#6c4d50;margin:0;">This OTP is valid for 5 minutes. Do not share it with anyone.</p>
  </div>`;
}

async function sendEmailOtp(env, { name, email, otp, purpose = 'signup' }) {
  const subject = purpose === 'reset' ? `${otp} is your Tadko Chhayo password reset OTP` : purpose === 'login' ? `${otp} is your Tadko Chhayo login OTP` : `${otp} is your Tadko Chhayo verification OTP`;
  const html = buildOtpEmailHtml(name, otp, purpose);
  const text = purpose === 'reset'
    ? `Namaste ${name || 'Guest'}, your Tadko Chhayo password reset OTP is ${otp}. Valid for 5 minutes.`
    : purpose === 'login'
      ? `Namaste ${name || 'Guest'}, your Tadko Chhayo login OTP is ${otp}. Valid for 5 minutes.`
      : `Namaste ${name || 'Guest'}, your Tadko Chhayo verification OTP is ${otp}. Valid for 5 minutes.`;
  return await sendEmail(env, { to: email, name, subject, html, text });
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

    if (['send', 'send_reset', 'send_login'].includes(action)) {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const target = action === 'send_login' ? String(body.identifier || rawEmail || phone).trim().toLowerCase() : (rawEmail || phone);
      const ipLimit = await consumeRateLimit(env.DB, `otp-ip:${ip}`, 10, 60 * 60 * 1000);
      const targetLimit = await consumeRateLimit(env.DB, `otp-target:${target}`, action === 'send_reset' ? 3 : 4, 60 * 60 * 1000);
      if (!ipLimit.allowed || !targetLimit.allowed) {
        return json({ error: 'OTP request limit reached. Please wait before requesting another OTP.', retryAfterSeconds: Math.max(ipLimit.retryAfterSeconds, targetLimit.retryAfterSeconds) }, 429);
      }
    }

    if (action === 'send_login') {
      const identifier = String(body.identifier || rawEmail || phone).trim().toLowerCase();
      const channel = String(body.channel || 'sms').toLowerCase();
      const userRow = /^\d{10}$/.test(identifier)
        ? await env.DB.prepare('SELECT id, name, email, phone FROM customers WHERE phone = ? OR phone = ?').bind(identifier, `+91${identifier}`).first()
        : await env.DB.prepare('SELECT id, name, email, phone FROM customers WHERE email = ?').bind(identifier).first();
      if (!userRow) return json({ error: 'No account found. Please check your mobile number or email.' }, 404);
      const userPhone = String(userRow.phone || '').replace(/\D/g, '').slice(-10);
      if (channel === 'sms') {
        if (!/^\d{10}$/.test(userPhone) || !getTwoFactorApiKey(env)) return json({ error: 'SMS OTP is not configured. Please use Email OTP.' }, 503);
        const sessionId = await sendSmsOtp(env, userPhone);
        await env.DB.prepare(`INSERT OR REPLACE INTO otp_verifications (email, phone, otp_hash, salt, attempts, expires_at, created_at) VALUES (?, ?, ?, '2factor-session', 0, ?, datetime('now'))`)
          .bind(userRow.email, `login:${userPhone}`, sessionId, Date.now() + OTP_EXPIRY_MS).run();
        return json({ ok: true, channel: 'sms', destination: `******${userPhone.slice(-4)}`, expiresInSeconds: 300 });
      }
      if (channel === 'email') {
        if (!hasEmailProvider(env)) return json({ error: 'Email OTP service is not configured.' }, 503);
        const otp = generate6DigitOtp();
        const { hash, salt } = await hashPassword(otp);
        await sendEmailOtp(env, { name: userRow.name, email: userRow.email, otp, purpose: 'login' });
        await env.DB.prepare(`INSERT OR REPLACE INTO otp_verifications (email, phone, otp_hash, salt, attempts, expires_at, created_at) VALUES (?, ?, ?, ?, 0, ?, datetime('now'))`)
          .bind(userRow.email, `login-email:${userPhone}`, hash, salt, Date.now() + OTP_EXPIRY_MS).run();
        return json({ ok: true, channel: 'email', destination: userRow.email, expiresInSeconds: 300 });
      }
      return json({ error: 'Choose SMS or Email OTP.' }, 400);
    }

    if (action === 'verify_login') {
      const identifier = String(body.identifier || '').trim().toLowerCase();
      const email = /^\d{10}$/.test(identifier)
        ? String((await env.DB.prepare('SELECT email FROM customers WHERE phone = ? OR phone = ?').bind(identifier, `+91${identifier}`).first('email')) || '')
        : identifier;
      const otp = String(body.otp || '').trim();
      if (!email || !/^\d{6}$/.test(otp)) return json({ error: 'Enter a valid 6-digit OTP.' }, 400);
      const row = await env.DB.prepare('SELECT * FROM otp_verifications WHERE email = ?').bind(email).first();
      if (!row || !String(row.phone || '').startsWith('login')) return json({ error: 'Login OTP not found. Request a new OTP.' }, 400);
      if (Number(row.expires_at) < Date.now()) { await env.DB.prepare('DELETE FROM otp_verifications WHERE email = ?').bind(email).run(); return json({ error: 'OTP expired. Request a new OTP.' }, 400); }
      if (Number(row.attempts || 0) >= MAX_ATTEMPTS) return json({ error: 'Too many incorrect attempts. Request a new OTP.' }, 429);
      let valid = false;
      if (row.salt === '2factor-session') {
        try { valid = await verifySmsOtp(env, row.otp_hash, otp); } catch (_) { valid = false; }
      } else valid = await verifyPassword(otp, row.salt, row.otp_hash);
      if (!valid) { await env.DB.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE email = ?').bind(email).run(); return json({ error: 'Incorrect OTP.' }, 400); }
      await env.DB.prepare('DELETE FROM otp_verifications WHERE email = ?').bind(email).run();
      const userRow = await env.DB.prepare('SELECT id, name, email, phone, saved_addresses_json FROM customers WHERE email = ?').bind(email).first();
      if (!userRow) return json({ error: 'Account no longer exists.' }, 404);
      let savedAddresses = []; try { savedAddresses = JSON.parse(userRow.saved_addresses_json || '[]'); } catch (_) {}
      const user = { id: userRow.id, name: userRow.name, email: userRow.email, phone: userRow.phone, savedAddresses };
      const token = await createCustomerToken(env, user);
      return json({ ok: true, token, user });
    }

    if (/[A-Z]/.test(rawEmail)) {
      return json({ error: 'Email ID must be in small (lowercase) letters only.' }, 400);
    }
    if (!LOWERCASE_EMAIL_RE.test(rawEmail)) {
      return json({ error: 'Please enter a valid lowercase Email ID (e.g. name@gmail.com).' }, 400);
    }

    if (action === 'send_reset') {
      if (!hasEmailProvider(env)) {
        return json({ error: 'Email service is not configured yet.' }, 503);
      }
      const userRow = await env.DB.prepare('SELECT id, name, email, phone FROM customers WHERE email = ?').bind(rawEmail).first();
      if (!userRow) {
        return json({ error: 'No registered account found with this Email ID.' }, 404);
      }
      const otp = generate6DigitOtp();
      const { hash, salt } = await hashPassword(otp);
      try {
        await sendEmailOtp(env, { name: userRow.name, email: rawEmail, otp, purpose: 'reset' });
      } catch (err) {
        return json({ error: err.message || 'Failed to send reset OTP email.' }, 502);
      }
      const expiresAt = Date.now() + OTP_EXPIRY_MS;
      await env.DB.prepare(`
        INSERT OR REPLACE INTO otp_verifications (email, phone, otp_hash, salt, attempts, expires_at, created_at)
        VALUES (?, 'reset', ?, ?, 0, ?, datetime('now'))
      `).bind(rawEmail, hash, salt, expiresAt).run();
      return json({ ok: true, message: 'Password reset OTP sent to your registered Email ID.', expiresInSeconds: 300 });
    }

    if (action === 'verify_reset') {
      const otp = String(body.otp || '').trim();
      if (!/^\d{6}$/.test(otp)) {
        return json({ error: 'Please enter the 6-digit OTP.' }, 400);
      }
      const row = await env.DB.prepare(
        'SELECT email, phone, otp_hash, salt, attempts, expires_at FROM otp_verifications WHERE email = ?'
      ).bind(rawEmail).first();
      if (!row || row.phone !== 'reset') {
        return json({ error: 'No reset OTP found. Please request a new OTP.' }, 400);
      }
      if (Number(row.expires_at) < Date.now()) {
        await env.DB.prepare('DELETE FROM otp_verifications WHERE email = ?').bind(rawEmail).run();
        return json({ error: 'OTP expired. Please request a new OTP.' }, 400);
      }
      if (Number(row.attempts || 0) >= MAX_ATTEMPTS) {
        return json({ error: 'Too many incorrect attempts. Please request a new OTP.' }, 429);
      }
      const valid = await verifyPassword(otp, row.salt, row.otp_hash);
      if (!valid) {
        await env.DB.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE email = ?').bind(rawEmail).run();
        return json({ error: 'Incorrect OTP. Please check and try again.' }, 400);
      }
      await env.DB.prepare('DELETE FROM otp_verifications WHERE email = ?').bind(rawEmail).run();
      const resetToken = await createPasswordResetToken(env, rawEmail);
      return json({ ok: true, resetToken });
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

      // Customer can explicitly choose SMS or Email. Email remains the default signup channel.
      const requestedChannel = String(body.channel || 'email').toLowerCase();
      if (requestedChannel === 'email' && hasEmailProvider(env)) {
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

      if (requestedChannel === 'sms' && getTwoFactorApiKey(env)) {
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
        error: 'Selected OTP channel is not configured. Connect the email sender or SMS provider. Add EMAIL_WEBHOOK_URL, RESEND_API_KEY, or BREVO_API_KEY in Cloudflare Settings -> Variables.'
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
