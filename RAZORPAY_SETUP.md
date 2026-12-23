# Razorpay Payment Gateway Setup (Tadko Chhayo)

Your store checkout and backend (`functions/api/payment/razorpay.js`) are fully built with **Razorpay Standard Checkout** (UPI, Google Pay, PhonePe, Paytm, Cards, NetBanking) and cryptographic **HMAC-SHA256** verification on Cloudflare Workers.

## Steps to Activate Online Payments:
1. Go to **https://dashboard.razorpay.com** and sign in (complete KYC using your PAN, Bank Account, and your policy pages already live at `https://www.tadkochhayo.com`).
2. In Razorpay Dashboard, open **Account & Settings → API Keys**:
   - First click **Generate Test Key** to test in Test Mode, or switch to **Live Mode** once KYC is approved and generate Live Keys.
   - Copy both:
     - **Key ID** (starts with `rzp_test_...` or `rzp_live_...`)
     - **Key Secret**
3. Open **Cloudflare Dashboard → Compute → Workers & Pages → `tadkochhayo` → Settings → Variables and Secrets → + Add**:
   - **`RAZORPAY_KEY_ID`** = *(paste your Key ID)*
   - **`RAZORPAY_KEY_SECRET`** = *(paste your Key Secret — choose Secret / Encrypt)*
4. Click **Deploy / Save**.

Done! Whenever a customer selects **Pay Online (Razorpay)** at checkout:
- Order totals are securely calculated on the server from D1.
- Customer pays via UPI / Card / NetBanking inside Razorpay popup on `www.tadkochhayo.com`.
- Payment signature is cryptographically verified, the order is automatically marked **`Confirmed`**, and the **Order Summary + Invoice PDF** is emailed to the customer!
