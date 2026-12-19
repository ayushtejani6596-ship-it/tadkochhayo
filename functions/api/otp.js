
import {
  createOtpVerifiedToken,
  ensureSchemaAndSeed,
  json
} from './_utils.js';

const LOWERCASE_EMAIL_RE =
  /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

const OTP_EXPIRY_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

// Get 2Factor API key from Cloudflare Secret
function getTwoFactorApiKey(env) {
  return (
    env.TWOfactor_API_KEY ||
    env.TWOFACTOR_API_KEY ||
    env.TWO_FACTOR_API_KEY ||
    ''
  );
}

// Convert Indian mobile number to international format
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

// Call 2Factor SMS API
async function callTwoFactor(url) {
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json'
    }
  });

  const data = await response.json().catch(() => null);

  if (!response.ok || !data || data.Status !== 'Success') {
    throw new Error(
      data?.Details || '2Factor SMS service failed.'
    );
  }

  return data;
}

// Send OTP through 2Factor
async function sendSmsOtp(env, phone) {
  const apiKey = getTwoFactorApiKey(env);

  if (!apiKey) {
    throw new Error(
      '2Factor API key missing. Check Cloudflare Secrets.'
    );
  }

  const templateName = String(
    env.TWOFACTOR_OTP_TEMPLATE_NAME || ''
  ).trim();

  let endpoint =
    `https://2factor.in/API/V1/${encodeURIComponent(apiKey)}` +
    `/SMS/${encodeURIComponent(phone)}/AUTOGEN`;

  // Add template name only if configured and approved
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

  return data.Details;
}

// Verify OTP through 2Factor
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

  return (
    data.Status === 'Success' &&
    String(data.Details).trim().toLowerCase() === 'otp matched'
  );
}

export async function onRequestPost({ request, env }) {
  try {
    // Check Cloudflare D1 database
    if (!env || !env.DB) {
      return json({ error: 'D1 database not bound.' }, 503);
    }

    await ensureSchemaAndSeed(env.DB);

    // Check API key
    if (!getTwoFactorApiKey(env)) {
      return json({
        error: '2Factor API key is not configured in Cloudflare.'
      }, 503);
    }

    const body = await request.json().catch(() => ({}));

    const action = String(body.action || '').toLowerCase();
    const rawEmail = String(body.email || '').trim();
    const phoneInput = String(body.phone || '').trim();
   const phone = phoneInput;
    const normalizedPhone = normalizePhoneNumber(phone);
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

      // Check existing customer
      const existing = await env.DB.prepare(
        'SELECT id FROM customers WHERE email = ?'
      ).bind(rawEmail).first('id');

      if (existing) {
        return json({
          error: 'An account with this Email ID already exists. Please Sign In.'
        }, 409);
      }

      // Check existing mobile number
      const existingPhone = await env.DB.prepare(
        'SELECT id FROM customers WHERE phone = ?'
      ).bind(phone).first('id');

      if (existingPhone) {
        return json({
          error: 'This mobile number is already registered. Please Sign In.'
        }, 409);
      }

      // Send SMS OTP
      let sessionId;

      try {
        sessionId = await sendSmsOtp(env, normalizedPhone);
      } catch (error) {
        return json({
          error: error.message || 'Unable to send SMS OTP.'
        }, 502);
      }

      // Store 2Factor session ID in existing OTP table.
      // No OTP value is stored in the database.
      const expiresAt = Date.now() + OTP_EXPIRY_MS;

      await env.DB.prepare(`
        INSERT OR REPLACE INTO otp_verifications
        (email, phone, otp_hash, salt, attempts, expires_at, created_at)
        VALUES (?, ?, ?, ?, 0, ?, datetime('now'))
      `).bind(
        rawEmail,
        phone,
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

      // Prevent verification of old Email OTP sessions
      if (row.salt !== '2factor-session') {
        return json({
          error: 'Please request a new SMS OTP.'
        }, 400);
      }

      // Check mobile number
      if (row.phone !== phone) {
        return json({
          error: 'Mobile number does not match the OTP session.'
        }, 400);
      }

      // Check expiry
      if (Number(row.expires_at) < Date.now()) {
        await env.DB.prepare(
          'DELETE FROM otp_verifications WHERE email = ?'
        ).bind(rawEmail).run();

        return json({
          error: 'OTP expired. Please request a new OTP.'
        }, 400);
      }

      // Check attempts
      if (Number(row.attempts || 0) >= MAX_ATTEMPTS) {
        return json({
          error: 'Too many incorrect attempts. Please request a new OTP.'
        }, 429);
      }

      // Verify with 2Factor server
      let isValid = false;

      try {
        isValid = await verifySmsOtp(
          env,
          row.otp_hash,
          otp
        );
      } catch (error) {
        const message = String(error.message || '');

        // Count incorrect OTP attempts
        if (
          /mismatch|invalid otp|incorrect otp/i.test(message)
        ) {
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
          error: 'OTP verification service is temporarily unavailable.'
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
        phone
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

      
    
