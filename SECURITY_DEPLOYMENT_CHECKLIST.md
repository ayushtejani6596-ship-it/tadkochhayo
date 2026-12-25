# TADKO CHHAYO – Security & Deployment Checklist

## Mandatory Cloudflare secrets (Production and Preview separately)

- `TOKEN_SECRET`: at least 32 random characters (`openssl rand -base64 48`).
- `ADMIN_EMAIL`: dedicated admin email.
- `ADMIN_PASSWORD`: unique 14+ character password.
- `TWOFACTOR_API_KEY`: SMS provider API key.
- `TWOFACTOR_OTP_TEMPLATE_NAME`: approved DLT template name.
- Email provider credentials supported by `functions/api/_email.js`.
- `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` only when online payments are enabled.

Never put secrets in Git, frontend JavaScript, `wrangler.toml`, screenshots, or customer-visible responses. Rotate any credential previously committed or shared.

## Database / migration

The Worker creates `otp_rate_limits` and migrates old product categories to `ethnic-wear`, `coord-sets`, and `kurtis` during `ensureSchemaAndSeed`. Before deploying to production, take a D1 backup/export. Test the migration on a D1 preview/staging database first.

## Manual acceptance tests

1. Admin login rejects missing secrets, weak passwords, and repeated attempts; correct credentials create an 8-hour token.
2. Old customer password hashes still authenticate; newly created passwords use the v2 PBKDF2 format.
3. Signup Email OTP and SMS OTP each send and verify; expired and 6th incorrect attempts are rejected.
4. Login OTP works by registered mobile and registered email using both SMS and Email delivery.
5. OTP send endpoints enforce per-IP and per-destination limits; wait window expiry and resend cooldown are verified.
6. COD request with tampered item price/subtotal/discount/shipping/total stores only D1-derived values.
7. COD request for unknown product, invalid size, invalid quantity, or insufficient stock is rejected.
8. Razorpay create/verify flow is tested with test keys; production keys are enabled only after successful test payments.
9. Mobile viewport tests at 360px, 390px, 430px, tablet, and desktop; verify menu, product cards, cart, forms, and checkout.
10. Verify Cloudflare WAF, SSL, backups, D1 restore procedure, and Worker logs.

## Deployment

- Backup D1 and retain the previous deployment.
- Set all secrets and verify the `DB` binding.
- Deploy with Wrangler or the connected Cloudflare Git integration.
- Confirm `/api/health`, storefront, `/api/store`, admin login, OTP delivery, COD checkout, and payment test.
- Do not consider the release production-ready until the manual acceptance tests above pass.

## Important limitations

This repository change does not run a live penetration test, test actual SMS/email provider credentials, execute a real payment, or deploy to your Cloudflare account. D1-backed rate limiting is application-level throttling; enable Cloudflare WAF/rate-limiting rules as an additional edge layer.
