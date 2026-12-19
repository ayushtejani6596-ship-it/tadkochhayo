import {
  createOtpVerifiedToken,
  ensureSchemaAndSeed,
  json
} from './_utils.js';

const LOWERCASE_EMAIL_RE =
  /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

const OTP_EXPIRY_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const DEFAULT_OTP_TEMPLATE = 'TadkoChhayo_Signup_OTP';

// Get 2Factor API key from Cloudflare Secret / Env
function getTwoFactorApiKey(env) {
  return String(
    env.TWOFACTOR_API_KEY ||
      env.TWOfactor_API_KEY ||
      env.TWO_FACTOR_API_KEY ||
      env.FACTOR_API_KEY ||
      ''
  ).trim();
}

// Normalize Indian mobile number to 10-digit for 2Factor SMS path
function normalizePhoneNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '');

  if (digits.length === 10) {
    return '+91' + digits;
  }

  if (digits.length === 12 && digits.startsWith('91')) {
    return '+' + digits;
  }

  return null;
}

function getTenDigitPhone(normalizedPhone) {
  return String(normalizedPhone || '').replace(/\D/g, '').slice(-10);
}

// Call 2Factor SMS API
async function callTwoFactor(url) {
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json'
    }
  });

  const text = await response.text();
  let data = null;

  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }

  if (!response.ok || !data || data.Status !== 'Success') {
    const detail =
      data?.Details ||
      text?.slice(0, 200) ||
      '2Factor SMS service failed.';
    throw new Error(detail);
  }

  return data;
}

// Send Text SMS OTP through 2Factor using approved template
async function sendSmsOtp(env, normalizedPhone) {
  const apiKey = getTwoFactorApiKey(env);

  if (!apiKey) {
    throw new Error(
      '2Factor API key missing. Check Cloudflare Secrets.'
    );
  }

  const templateName = String(
    env.TWOFACTOR_OTP_TEMPLATE_NAME || DEFAULT_OTP_TEMPLATE
  ).trim();

  const phone10 = getTenDigitPhone(normalizedPhone);

  // AUTOGEN2 with approved template routes to SMS (avoids voice fallback)
  let endpoint =
    `https://2factor.in/API/V1/${encodeURIComponent(apiKey)}` +
    `/SMS/${encodeURIComponent(phone10)}/AUTOGEN2`;

  if (templateName) {
    endpoint += `/${encodeURIComponent(templateName)}`;
  }

  const data = await callTwoFactor(endpoint);

  if (
    typeof data.Details !== 'string' ||
    !data.Details.trim()
  ) {
    throw new Error('Invalid OTP session response from 2Factor.');
  }

  return data.Details.trim();
}

// Verify SMS OTP through 2Factor
async function verifySmsOtp(env, sessionId, otp) {
  const apiKey = getTwoFactorApiKey(env);

  if (!apiKey) {
    throw new Error('2Factor API key missing.');
  }

  const endpoint =
    `https://2factor.in/API/V1/${encodeURIComponent(apiKey)}` +
    `/SMS/VERIFY/${encodeURIComponent(sessionId)}` +
    `/${encodeURIComponent(otp)}`;

  const data = await callTwoFactor(endpoint);
  const details = String(data.Details || '').trim().toLowerCase();

  return (
    data.Status === 'Success' &&
    (details === 'otp matched' || details.includes('matched'))
  );
}

export async function onRequestPost({ request, env }) {
  try {
    // Check D1 database
    if (!env || !env.DB) {
      return json({ error: 'D1 database not bound.' }, 503);
    }

    await ensureSchemaAndSeed(env.DB);

    // Check 2Factor API key
    if (!getTwoFactorApiKey(env)) {
      return json({
        error: '2Factor API key is not configured in Cloudflare.'
      }, 503);
    }

    const body = await request.json().catch(() => ({}));

    const action = String(body.action || '').toLowerCase();
    const rawEmail = String(body.email || '').trim();
    const phoneInput = String(body.phone || '').trim();

    // Normalize mobile number
    const normalizedPhone = normalizePhoneNumber(phoneInput);

    // Email validation
    if (/[A-Z]/.test(rawEmail)) {
      return json({
        error: 'Email ID must be in lowercase letters only.'
      }, 400);
    }

    if (!LOWERCASE_EMAIL_RE.test(rawEmail)) {
      return json({
        error: 'Please enter a valid lowercase Email ID.'
      }, 400);
    }

    // Mobile validation
    if (!normalizedPhone) {
      return json({
        error: 'Please enter a valid 10-digit Indian mobile number.'
      }, 400);
    }

    // ==========================================
    // ACTION 1: SEND SMS OTP
    // ==========================================

    if (action === 'send') {
      const name = String(body.name || '').trim();

      if (name.length < 2) {
        return json({
          error: 'Please enter your full name (minimum 2 letters).'
        }, 400);
      }

      // Check existing customer by email
      const existing = await env.DB.prepare(
        'SELECT id FROM customers WHERE email = ?'
      ).bind(rawEmail).first('id');

      if (existing) {
        return json({
          error: 'An account with this Email ID already exists. Please Sign In.'
        }, 409);
      }

      // Check existing customer by normalized phone
      const existingPhone = await env.DB.prepare(
        'SELECT id FROM customers WHERE phone = ?'
      ).bind(normalizedPhone).first('id');

      if (existingPhone) {
        return json({
          error: 'This mobile number is already registered. Please Sign In.'
        }, 409);
      }

      // Send SMS OTP using 2Factor
      let sessionId;

      try {
        sessionId = await sendSmsOtp(env, normalizedPhone);
      } catch (error) {
        return json({
          error: error.message || 'Unable to send SMS OTP.'
        }, 502);
      }

      // Store 2Factor session ID
      const expiresAt = Date.now() + OTP_EXPIRY_MS;

      await env.DB.prepare(`
        INSERT OR REPLACE INTO otp_verifications
        (email, phone, otp_hash, salt, attempts, expires_at, created_at)
        VALUES (?, ?, ?, ?, 0, ?, datetime('now'))
      `).bind(
        rawEmail,
        normalizedPhone,
        sessionId,
        '2factor-session',
        expiresAt
      ).run();

      return json({
        ok: true,
        channel: 'sms',
        message: 'OTP sent successfully to your mobile number.',
        expiresInSeconds: 300
      }, 200);
    }

    // ==========================================
    // ACTION 2: VERIFY SMS OTP
    // ==========================================

    if (action === 'verify') {
      const otp = String(body.otp || '').trim();

      if (!/^\d{6}$/.test(otp)) {
        return json({
          error: 'Please enter the 6-digit OTP sent to your mobile.'
        }, 400);
      }

      // Find OTP session
      const row = await env.DB.prepare(`
        SELECT email, phone, otp_hash, salt, attempts, expires_at
        FROM otp_verifications
        WHERE email = ?
      `).bind(rawEmail).first();

      if (!row) {
        return json({
          error: 'No OTP found. Please click Send OTP again.'
        }, 400);
      }

      // Ensure SMS OTP session
      if (row.salt !== '2factor-session') {
        return json({
          error: 'Please request a new SMS OTP.'
        }, 400);
      }

      // Check normalized mobile number
      if (row.phone !== normalizedPhone) {
        return json({
          error: 'Mobile number does not match the OTP session.'
        }, 400);
      }

      // Check OTP expiry
      if (Number(row.expires_at) < Date.now()) {
        await env.DB.prepare(
          'DELETE FROM otp_verifications WHERE email = ?'
        ).bind(rawEmail).run();

        return json({
          error: 'OTP expired. Please request a new OTP.'
        }, 400);
      }

      // Check maximum attempts
      if (Number(row.attempts || 0) >= MAX_ATTEMPTS) {
        return json({
          error: 'Too many incorrect attempts. Please request a new OTP.'
        }, 429);
      }

      // Verify OTP with 2Factor
      let isValid = false;

      try {
        isValid = await verifySmsOtp(
          env,
          row.otp_hash,
          otp
        );
      } catch (error) {
        const message = String(error.message || '');

        if (/mismatch|invalid otp|incorrect otp/i.test(message)) {
          await env.DB.prepare(`
            UPDATE otp_verifications
            SET attempts = attempts + 1
            WHERE email = ?
          `).bind(rawEmail).run();

          return json({
            error: 'Incorrect OTP. Please check your SMS and try again.'
          }, 400);
        }

        return json({
          error: message || 'OTP verification service is temporarily unavailable.'
        }, 502);
      }

      if (!isValid) {
        await env.DB.prepare(`
          UPDATE otp_verifications
          SET attempts = attempts + 1
          WHERE email = ?
        `).bind(rawEmail).run();

        return json({
          error: 'Incorrect OTP. Please try again.'
        }, 400);
      }

      // Delete used OTP session
      await env.DB.prepare(
        'DELETE FROM otp_verifications WHERE email = ?'
      ).bind(rawEmail).run();

      // Create verified signup token
      const otpToken = await createOtpVerifiedToken(
        env,
        rawEmail,
        normalizedPhone
      );

      return json({
        ok: true,
        channel: 'sms',
        message: 'Mobile number verified successfully.',
        otpToken
      }, 200);
    }

    return json({
      error: 'Unknown OTP action.'
    }, 400);

  } catch (error) {
    return json({
      error: 'Internal server error. Please try again.'
    }, 500);
  }
}
