# Email OTP Setup (Free — Sends Real OTP to User's Entered Email)

The OTP code is **never shown on screen** — `/api/otp` sends the 6-digit OTP directly to the customer's Email ID.

Pick **any ONE** of these 3 free options and add the variable in **Cloudflare Dashboard → Compute → Workers & Pages → `tadkochhayo` → Settings → Variables and Secrets**:

---

## Option 1: Free via Your Gmail (No Domain DNS Setup Needed — 2 Minutes)
1. Go to **https://script.google.com** (signed in with your Gmail) → **New project**.
2. Paste this code:
```javascript
function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var mailOpts = {
    to: data.to,
    subject: data.subject,
    htmlBody: data.html,
    body: data.text,
    name: 'Tadko Chhayo'
  };
  if (data.attachments && data.attachments.length) {
    mailOpts.attachments = data.attachments.map(function (a) {
      return Utilities.newBlob(Utilities.base64Decode(a.content), a.type || 'application/pdf', a.filename);
    });
  }
  MailApp.sendEmail(mailOpts);
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}
```
3. Click **Deploy → New deployment**:
   - Select type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
4. Click **Deploy**, authorize Gmail, and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).
5. In **Cloudflare → `tadkochhayo` → Settings → Variables and Secrets → + Add**:
   - Name: **`EMAIL_WEBHOOK_URL`**
   - Value: *(paste that Web app URL)*
6. Click **Save / Deploy** — done! Every Sign Up OTP now goes directly to the user's email from your Gmail!

---

## Option 2: Brevo Free Tier (300 Emails / Day)
1. Sign up free at **https://www.brevo.com** and create an **API Key**.
2. Add in Cloudflare **Variables and Secrets**:
   - **`BREVO_API_KEY`** = *(your Brevo key)*
   - **`BREVO_SENDER_EMAIL`** = *(your verified sender email in Brevo)*

---

## Option 3: Resend Free Tier (3,000 Emails / Month)
1. Sign up free at **https://resend.com**, add domain **`tadkochhayo.com`** (Resend auto-adds DNS records in Cloudflare).
2. Create an API key and add in Cloudflare **Variables and Secrets**:
   - **`RESEND_API_KEY`** = *(your Resend key)*
   - **`RESEND_FROM_EMAIL`** = `Tadko Chhayo <noreply@tadkochhayo.com>`
