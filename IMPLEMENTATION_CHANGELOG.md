# TADKO CHHAYO – Implementation Changelog

This update keeps the existing Cloudflare Workers + D1 architecture. It does not migrate the project to PHP/Laravel.

## Implemented

1. **Admin security**
   - Removed hard-coded admin password and signing-secret fallbacks.
   - Requires `TOKEN_SECRET` (32+ characters), `ADMIN_PASSWORD` (14+ characters), and an explicit `ADMIN_EMAIL` or `ADMIN_ID` secret.
   - Admin tokens now expire after 8 hours and are checked for the expected lifetime.
   - Admin login has IP and account throttling.
   - Browser-only/local admin mode is disabled because localStorage is not a secure admin credential store.
   - Admin credential checks were removed from the general customer sign-in endpoint.

2. **Customer authentication and OTP**
   - Signup can request Email OTP or SMS OTP.
   - Existing customers can sign in using OTP delivered to their registered mobile or email.
   - OTP send is throttled per IP and destination using hashed rate-limit keys in D1.
   - OTP verification retains the five-attempt limit and five-minute expiry.
   - Passwords created after this update use versioned PBKDF2-SHA256 hashes (310,000 iterations); existing 10,000-iteration hashes remain verifiable.
   - Customer password sign-in is rate-limited.

3. **Order security**
   - COD checkout now accepts only COD on this endpoint.
   - Product name, SKU, image and price are rebuilt from D1, not trusted from browser data.
   - Size, quantity, product existence and available stock are checked server-side.
   - Duplicate product/size lines are consolidated before stock validation.
   - Subtotal, configured coupon discount, shipping and final total are calculated server-side.
   - Order IDs use `crypto.randomUUID()`.
   - Razorpay continues to use its separate server-side create/verify flow.

4. **Brand categories and mobile design**
   - Consolidated categories to Ethnic Wear, Co-ord Sets and Kurtis.
   - Existing known product category slugs are migrated to the new taxonomy.
   - Updated local catalogue seed to match D1 categories.
   - Applied an ivory, champagne, espresso and dusty-rose premium theme with mobile-first refinements and reduced-motion support.
   - Added SMS/Email OTP choice to signup and an OTP login panel to sign-in.

5. **Deployment support**
   - Added security headers.
   - Updated `schema.sql` with the rate-limit table and existing optional columns.
   - Added Cloudflare secret setup and manual acceptance-test documentation.

## Important deployment requirements

Before deploying, set secrets in Cloudflare. SMS OTP requires a valid 2Factor key and approved DLT template; Email OTP requires a configured email provider. Take a D1 backup and test the migration on a preview/staging database before production.

## Not performed / still requires live testing

- No deployment was made to the user's Cloudflare account.
- No real SMS or email was sent because provider credentials are not part of the ZIP.
- No live Razorpay transaction or penetration test was performed.
- Mobile layout has static CSS/source checks only; real-device visual QA remains required.
- High-concurrency stock reservation/oversell behavior requires a staging load test and may need a transactional reservation design before a high-volume launch.
