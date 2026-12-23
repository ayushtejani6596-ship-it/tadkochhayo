import { json } from './_utils.js';

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const pin = String(url.searchParams.get('pin') || '').replace(/\D/g, '');

  if (!/^\d{6}$/.test(pin)) {
    return json({ ok: false, error: 'Please enter a valid 6-digit Indian PIN code.' }, 400);
  }

  try {
    const upstream = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
      headers: { 'Accept': 'application/json', 'User-Agent': 'TadkoChhayoStore/1.0' }
    });
    if (!upstream.ok) {
      return json({ ok: false, error: 'Postal PIN service is temporarily unavailable.' }, 502);
    }

    const payload = await upstream.json();
    const first = Array.isArray(payload) ? payload[0] : null;
    if (!first || first.Status !== 'Success' || !Array.isArray(first.PostOffice) || first.PostOffice.length === 0) {
      return json({ ok: false, error: `PIN code ${pin} not found in India Post directory.` }, 404);
    }

    const offices = first.PostOffice.map((po) => ({
      name: String(po.Name || '').trim(),
      branchType: String(po.BranchType || '').trim(),
      deliveryStatus: String(po.DeliveryStatus || '').trim(),
      division: String(po.Division || '').trim(),
      block: String(po.Block || '').trim(),
      district: String(po.District || '').trim(),
      state: String(po.State || '').trim()
    })).filter((po) => po.name);

    const primary = offices[0];
    return json({
      ok: true,
      pincode: pin,
      district: primary.district,
      state: primary.state,
      postOffices: offices
    });
  } catch (_) {
    return json({ ok: false, error: 'Could not verify PIN code right now.' }, 502);
  }
}
