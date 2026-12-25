(function () {
  'use strict';

  const BAG_KEY = 'tadko_bag_v1';
  const WISH_KEY = 'tadko_wishlist_v1';
  const RECENT_KEY = 'tadko_recent_v1';

  const AVAIL_LABELS = {
    in_stock: 'Ready to Ship',
    warehouse_only: 'Warehouse / Boutique',
    made_to_order: 'Made to Order',
    out_of_stock: 'Out of Stock'
  };

  const state = {
    settings: window.TADKO_SEED.settings,
    categories: [],
    products: [],
    filters: {
      category: 'all',
      availability: [],
      sizes: [],
      priceRange: 'all',
      fabrics: [],
      colors: [],
      occasions: [],
      search: ''
    },
    sort: 'featured',
    bag: readJson(BAG_KEY, []),
    wishlist: readJson(WISH_KEY, []),
    recentIds: readJson(RECENT_KEY, []),
    myOrders: [],
    lastPlacedOrderId: '',
    pendingReviewPhoto: '',
    reviewTarget: null,
    appliedPromo: null,
    activeProduct: null,
    activeAngleIdx: 0,
    cardRotateTimer: null,
    selectedSize: null,
    customer: window.TadkoAPI.getCustomer(),
    pendingAction: null
  };

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatINR(num) {
    return '₹' + Number(num || 0).toLocaleString('en-IN');
  }

  function getDiscountPct(p) {
    if (!p.mrp || p.mrp <= p.price) return 0;
    return Math.round(((p.mrp - p.price) / p.mrp) * 100);
  }

  function getProductImages(p) {
    if (Array.isArray(p.images) && p.images.length) return p.images;
    return [p.image || 'assets/products/sindoor-kurta-1.jpg'];
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
  }

  // =========================================================
  // Initialization
  // =========================================================
  async function init() {
    bindEvents();
    updateCounts();
    updateAccountUI();

    try {
      const data = await window.TadkoAPI.getStoreData();
      state.settings = Object.assign({}, window.TADKO_SEED.settings, data.settings || {});
      state.categories = (data.categories || []).filter((c) => c.active !== false).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
      state.products = data.products || [];
    } catch (_) {
      state.settings = window.TADKO_SEED.settings;
      state.categories = window.TADKO_SEED.categories;
      state.products = window.TADKO_SEED.products;
    }

    const urlParams = new URLSearchParams(window.location.search);
    if (state.settings.comingSoonMode && urlParams.get('preview') !== '1') {
      window.location.replace('coming-soon.html');
      return;
    }

    const catParam = urlParams.get('category');
    if (catParam) state.filters.category = catParam;

    const annEl = document.getElementById('announcement-text');
    if (annEl && state.settings.announcementText) {
      annEl.textContent = state.settings.announcementText;
    }

    const waNum = String(state.settings.whatsappNumber || '916356095706').replace(/\D/g, '') || '916356095706';
    const topWa = document.getElementById('top-wa-link');
    if (topWa) topWa.href = `https://wa.me/${waNum}`;
    const footerContact = document.getElementById('footer-contact-info');
    if (footerContact) {
      footerContact.innerHTML = `www.tadkochhayo.com<br/>${esc(state.settings.supportEmail || 'tadkochhayo123@gmail.com')}<br/>WhatsApp: +${esc(waNum)}`;
    }
    const floatWa = document.getElementById('floating-whatsapp-btn');
    if (floatWa) {
      floatWa.href = `https://wa.me/${waNum}?text=${encodeURIComponent('Namaste Tadko Chhayo! I would like assistance with your ethnic wear collection.')}`;
    }

    document.getElementById('footer-year').textContent = String(new Date().getFullYear());

    renderNavAndCategories();
    renderNewArrivals();
    renderDynamicFilterOptions();
    renderCatalog();
    updateCounts();
    updateAccountUI();
    initHeroLiveEffects();
    startCardAngleRotation();
    renderRecentlyViewed();

    const trackParam = urlParams.get('track');
    if (trackParam) {
      openTrackOrderModal(trackParam);
    }
  }

  // =========================================================
  // Live Hero Ambience & Rotating Jharokha Showcase
  // =========================================================
  function initHeroLiveEffects() {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canvas = document.getElementById('hero-sparkles');
    if (!canvas || prefersReduced) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let particles = [];

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      canvas.width = w;
      canvas.height = h;
      particles = Array.from({ length: w < 640 ? 18 : 34 }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * 1.9 + 0.7,
        vy: -(Math.random() * 0.35 + 0.12),
        vx: (Math.random() - 0.5) * 0.22,
        phase: Math.random() * Math.PI * 2
      }));
    }

    function tick() {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.phase += 0.025;
        p.x += p.vx + Math.sin(p.phase) * 0.16;
        p.y += p.vy;
        if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
        const alpha = 0.25 + 0.4 * (0.5 + 0.5 * Math.sin(p.phase * 1.5));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 226, 152, ${alpha.toFixed(2)})`;
        ctx.fill();
      }
      requestAnimationFrame(tick);
    }

    window.addEventListener('resize', resize, { passive: true });
    resize();
    tick();
  }

  function formatStructuredAddress(d) {
    const parts = [];
    if (d.flatNo) parts.push(d.flatNo);
    if (d.societyName) parts.push(d.societyName);
    if (d.landmark) parts.push(`Near ${d.landmark}`);
    if (d.postOffice) parts.push(`PO: ${d.postOffice}`);
    const loc = [d.district, d.state].filter(Boolean).join(', ');
    if (loc || d.pincode) parts.push(`${loc}${d.pincode ? ` - ${d.pincode}` : ''}`);
    if (d.altPhone) parts.push(`Alt Mob: ${d.altPhone}`);
    if (d.orderFor === 'other') parts.push('(Order for Someone Else)');
    return parts.join(', ');
  }

  function wirePincodeLookup({ pinInput, verifyBtn, postSelect, districtInput, stateInput, statusEl }) {
    if (!pinInput || !postSelect || !statusEl) return () => {};
    let lastChecked = '';

    async function runLookup(force = false) {
      const pin = pinInput.value.replace(/\D/g, '').slice(0, 6);
      pinInput.value = pin;
      if (pin.length !== 6) {
        statusEl.className = 'pin-status-msg is-err';
        statusEl.textContent = pin.length ? 'Enter all 6 digits of PIN code.' : '';
        return false;
      }
      if (!force && pin === lastChecked && postSelect.options.length > 1) return true;
      lastChecked = pin;

      statusEl.className = 'pin-status-msg is-loading';
      statusEl.textContent = 'Verifying PIN & fetching Post Offices...';
      if (verifyBtn) verifyBtn.disabled = true;

      try {
        const res = await window.TadkoAPI.lookupPincode(pin);
        const offices = res.postOffices || [];
        const currentSelected = postSelect.dataset.prefillPo || postSelect.value;
        postSelect.innerHTML = offices.map((po) => {
          const label = po.branchType ? `${po.name} (${po.branchType})` : po.name;
          return `<option value="${esc(po.name)}">${esc(label)}</option>`;
        }).join('');
        if (currentSelected && offices.some((o) => o.name.toLowerCase() === currentSelected.toLowerCase())) {
          const exact = offices.find((o) => o.name.toLowerCase() === currentSelected.toLowerCase());
          postSelect.value = exact.name;
        }
        delete postSelect.dataset.prefillPo;

        if (districtInput && res.district) districtInput.value = res.district;
        if (stateInput && res.state) stateInput.value = res.state;
        statusEl.className = 'pin-status-msg is-ok';
        statusEl.textContent = `✓ Verified: ${res.district}, ${res.state} (${offices.length} Post Office${offices.length === 1 ? '' : 's'})`;
        return true;
      } catch (err) {
        statusEl.className = 'pin-status-msg is-err';
        statusEl.textContent = err.message || 'Invalid PIN code';
        postSelect.innerHTML = '<option value="">Invalid PIN code</option>';
        return false;
      } finally {
        if (verifyBtn) verifyBtn.disabled = false;
      }
    }

    pinInput.addEventListener('input', () => {
      const cleaned = pinInput.value.replace(/\D/g, '').slice(0, 6);
      if (pinInput.value !== cleaned) pinInput.value = cleaned;
      if (cleaned.length === 6) {
        runLookup(false);
      } else {
        lastChecked = '';
        statusEl.className = 'pin-status-msg';
        statusEl.textContent = cleaned.length ? `${cleaned.length}/6 digits entered` : '';
      }
    });

    if (verifyBtn) {
      verifyBtn.addEventListener('click', () => runLookup(true));
    }
    return runLookup;
  }

  // =========================================================
  // Customer Sign In / Sign Up Gate & Account Hub
  // =========================================================
  function updateAccountUI() {
    const authGroup = document.getElementById('auth-header-group');
    const menuWrap = document.getElementById('account-menu-wrap');
    const btn = document.getElementById('account-btn');
    const label = document.getElementById('account-btn-label');
    const footerLink = document.getElementById('footer-account-link');
    const ddName = document.getElementById('dd-user-name');
    const ddEmail = document.getElementById('dd-user-email');

    const mobAcctBtn = document.getElementById('mob-account-btn');
    if (state.customer) {
      const firstName = String(state.customer.name || 'Account').split(' ')[0];
      authGroup.hidden = true;
      if (menuWrap) menuWrap.hidden = false;
      btn.hidden = false;
      label.textContent = `Hi, ${firstName}`;
      if (ddName) ddName.textContent = state.customer.name || 'Customer';
      if (ddEmail) ddEmail.textContent = state.customer.email || '';
      if (footerLink) footerLink.textContent = `My Account (${firstName})`;
      if (mobAcctBtn) mobAcctBtn.textContent = `My Account (${firstName}) & Order History`;
    } else {
      authGroup.hidden = false;
      if (menuWrap) menuWrap.hidden = true;
      btn.hidden = true;
      const dd = document.getElementById('account-dropdown');
      if (dd) dd.hidden = true;
      if (footerLink) footerLink.textContent = 'Sign Up / Sign In';
      if (mobAcctBtn) mobAcctBtn.textContent = 'Sign Up / Sign In';
    }
  }

  function closeAccountDropdown() {
    const dd = document.getElementById('account-dropdown');
    const btn = document.getElementById('account-btn');
    if (dd) dd.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function switchHubTab(tabName) {
    document.querySelectorAll('#account-hub-tabs .hub-tab').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.hubTab === tabName);
    });
    document.querySelectorAll('.hub-panel').forEach((p) => {
      p.hidden = p.id !== `hub-panel-${tabName}`;
    });
  }

  function populateProfileForm() {
    if (!state.customer) return;
    const epName = document.getElementById('ep-name');
    const epPhone = document.getElementById('ep-phone');
    const epEmail = document.getElementById('ep-email');
    const epErr = document.getElementById('ep-error');
    if (epName) epName.value = state.customer.name || '';
    if (epPhone) epPhone.value = state.customer.phone || '';
    if (epEmail) epEmail.value = state.customer.email || '';
    if (epErr) epErr.hidden = true;
  }

  function renderSavedAddressesList() {
    const listEl = document.getElementById('saved-addresses-list');
    if (!listEl || !state.customer) return;
    const addrs = Array.isArray(state.customer.savedAddresses) ? state.customer.savedAddresses : [];
    if (!addrs.length) {
      listEl.innerHTML = '<p class="my-orders-empty">No saved addresses yet. Click "+ Add New Address" to save your delivery location.</p>';
      return;
    }
    listEl.innerHTML = addrs.map((a) => `
      <div class="saved-addr-card">
        <div class="saved-addr-top">
          <div>
            <span class="addr-label-badge">${esc(a.label || 'Home')}</span>
            <strong style="margin-left:6px;">${esc(a.recipientName || state.customer.name)}</strong>
            ${a.orderFor === 'other' ? '<small style="color:var(--crimson);"> (For Someone Else)</small>' : ''}
          </div>
          ${a.isDefault ? '<span class="addr-default-badge">Default</span>' : ''}
        </div>
        <div>${esc(formatStructuredAddress(a))}</div>
        <div style="margin-top:3px;color:var(--ink-muted);">Mobile: ${esc(a.phone)}${a.altPhone ? ` • Alt: ${esc(a.altPhone)}` : ''}</div>
        <div class="saved-addr-actions">
          <button type="button" data-edit-addr="${esc(a.id)}">Edit</button>
          ${a.isDefault ? '' : `<button type="button" data-default-addr="${esc(a.id)}">Set Default</button>`}
          <button type="button" class="is-del" data-del-addr="${esc(a.id)}">Delete</button>
        </div>
      </div>
    `).join('');
  }

  function openSavedAddressForm(addr = null) {
    const form = document.getElementById('saved-address-form');
    if (!form) return;
    form.hidden = false;
    form.reset();
    document.getElementById('sa-form-title').textContent = addr ? 'Edit Delivery Address' : 'Add Delivery Address';
    document.getElementById('sa-id').value = addr ? addr.id : '';
    document.getElementById('sa-label').value = addr ? (addr.label || 'Home') : 'Home';
    document.getElementById('sa-order-for').value = addr ? (addr.orderFor || 'self') : 'self';
    document.getElementById('sa-name').value = addr ? (addr.recipientName || '') : (state.customer?.name || '');
    document.getElementById('sa-phone').value = addr ? (addr.phone || '') : (state.customer?.phone || '');
    document.getElementById('sa-alt-phone').value = addr ? (addr.altPhone || '') : '';
    document.getElementById('sa-pincode').value = addr ? (addr.pincode || '') : '';
    document.getElementById('sa-district').value = addr ? (addr.district || '') : '';
    document.getElementById('sa-state').value = addr ? (addr.state || '') : '';
    document.getElementById('sa-flat').value = addr ? (addr.flatNo || '') : '';
    document.getElementById('sa-society').value = addr ? (addr.societyName || '') : '';
    document.getElementById('sa-landmark').value = addr ? (addr.landmark || '') : '';
    document.getElementById('sa-is-default').checked = addr ? Boolean(addr.isDefault) : true;

    const poSel = document.getElementById('sa-post-office');
    const pinStatus = document.getElementById('sa-pin-status');
    pinStatus.className = 'pin-status-msg';
    pinStatus.textContent = '';
    if (addr && addr.postOffice) {
      poSel.dataset.prefillPo = addr.postOffice;
      poSel.innerHTML = `<option value="${esc(addr.postOffice)}">${esc(addr.postOffice)}</option>`;
      if (/^\d{6}$/.test(addr.pincode || '')) {
        document.getElementById('sa-verify-pin-btn')?.click();
      }
    } else {
      poSel.innerHTML = '<option value="">Verify PIN first</option>';
    }
  }

  function openAuthModal(promptText, defaultTab = 'signin', hubTab = 'orders', focusOrderId = '') {
    const modalCard = document.getElementById('auth-modal-card');
    const profileView = document.getElementById('auth-profile-view');
    const formsView = document.getElementById('auth-forms-view');
    const titleEl = document.getElementById('auth-modal-title');
    const subEl = document.getElementById('auth-subtitle');

    document.getElementById('signin-error').hidden = true;
    document.getElementById('signup-error').hidden = true;
    const otpErr = document.getElementById('otp-error');
    if (otpErr) otpErr.hidden = true;
    const step1 = document.getElementById('signup-step-1');
    const step2 = document.getElementById('signup-step-2');
    if (step1 && step2) {
      step1.hidden = false;
      step2.hidden = true;
    }

    if (state.customer) {
      if (modalCard) modalCard.classList.add('is-account-hub');
      titleEl.textContent = 'Your Tadko Chhayo Account';
      subEl.textContent = 'Manage your orders, saved addresses, and profile.';
      profileView.hidden = false;
      formsView.hidden = true;
      document.getElementById('profile-avatar').textContent = (state.customer.name || 'T')[0].toUpperCase();
      document.getElementById('profile-name').textContent = state.customer.name;
      document.getElementById('profile-email').textContent = state.customer.email;
      document.getElementById('profile-phone').textContent = state.customer.phone || '';
      const saForm = document.getElementById('saved-address-form');
      if (saForm) saForm.hidden = true;
      updateCounts();
      switchHubTab(hubTab || 'orders');
      renderSavedAddressesList();
      populateProfileForm();
      loadMyOrders(focusOrderId);
      window.TadkoAPI.refreshCustomerProfile().then((fresh) => {
        if (fresh) {
          state.customer = fresh;
          updateAccountUI();
          renderSavedAddressesList();
          populateProfileForm();
        }
      }).catch(() => {});
    } else {
      if (modalCard) modalCard.classList.remove('is-account-hub');
      titleEl.textContent = defaultTab === 'signin' ? 'Sign In to Your Account' : (defaultTab === 'forgot' ? 'Reset Password via Email OTP' : 'Create Your Account');
      subEl.textContent = promptText || 'Create a Tadko Chhayo Women Ethnic Wear account or sign in if you already have one.';
      profileView.hidden = true;
      formsView.hidden = false;
      switchAuthTab(defaultTab || 'signup');
    }

    openOverlay('auth-modal');
  }

  function openCustomerInvoice(orderId) {
    const o = state.myOrders.find((item) => String(item.id) === String(orderId));
    if (!o) return;
    const sheet = document.getElementById('cust-invoice-sheet');
    if (!sheet) return;
    const d = o.addressDetails || {};
    const dateStr = o.createdAt ? new Date(o.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
    const rowsHtml = (o.items || []).map((i, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${esc(i.name)}</strong><br/><small>Size: ${esc(i.size)}</small></td>
        <td>${i.qty}</td>
        <td>${formatINR(i.price)}</td>
        <td><strong>${formatINR(Number(i.price) * Number(i.qty))}</strong></td>
      </tr>
    `).join('');

    sheet.innerHTML = `
      <div class="inv-sheet">
        <div class="inv-top">
          <div class="inv-brand">
            <img src="assets/logo.jpg" alt="Tadko Chhayo Women Ethnic Wear" />
            <div>
              <strong style="font-family:'Cinzel',serif;color:var(--crimson);font-size:1.05rem;">HARVI FASHION</strong>
              <div style="font-size:0.78rem;font-weight:700;color:var(--crimson-deep);">Brand: Tadko Chhayo Women Ethnic Wear</div>
              <div style="font-size:0.74rem;color:var(--ink-muted);">www.tadkochhayo.com • tadkochhayo123@gmail.com</div>
            </div>
          </div>
          <div style="text-align:right;">
            <strong>RETAIL INVOICE</strong><br/>
            <span>Order ID: <strong>${esc(o.id)}</strong></span><br/>
            <span>Date: ${esc(dateStr || 'Recent')}</span><br/>
            <span>Status: <strong>${esc(o.status)}</strong></span>
          </div>
        </div>
        <div style="margin-bottom:12px;">
          <strong style="color:var(--crimson);">Billed By:</strong> HARVI FASHION &nbsp;|&nbsp;
          <strong style="color:var(--crimson);">Deliver To:</strong> ${esc(o.customerName)}
          ${d.orderFor === 'other' ? ' <em>(Order for Someone Else)</em>' : ''}<br/>
          <span>${esc(o.address)}</span><br/>
          <span>Mobile: ${esc(o.phone)}${d.altPhone ? ` • Alternate: ${esc(d.altPhone)}` : ''}</span>
        </div>
        <table class="inv-table">
          <thead><tr><th>#</th><th>Item Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div style="max-width:260px;margin-left:auto;font-size:0.86rem;">
          <div style="display:flex;justify-content:space-between;padding:3px 0;"><span>Subtotal</span><strong>${formatINR(o.subtotal)}</strong></div>
          ${o.discount > 0 ? `<div style="display:flex;justify-content:space-between;padding:3px 0;color:#166534;"><span>Discount</span><strong>-${formatINR(o.discount)}</strong></div>` : ''}
          <div style="display:flex;justify-content:space-between;padding:3px 0;"><span>Shipping</span><strong>${o.shipping === 0 ? 'FREE' : formatINR(o.shipping)}</strong></div>
          <div style="display:flex;justify-content:space-between;padding:6px 0;border-top:2px solid var(--crimson);margin-top:4px;font-size:1rem;color:var(--crimson);"><span>Total (${esc(o.paymentMethod)})</span><strong>${formatINR(o.total)}</strong></div>
        </div>
        <div style="margin-top:14px;padding-top:10px;border-top:1px dashed var(--border-gold);font-size:0.75rem;color:var(--ink-muted);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <span>HARVI FASHION • Tadko Chhayo Women Ethnic Wear • +91 63560 95706</span>
          <span><strong>Authorized Signatory — HARVI FASHION</strong></span>
        </div>
      </div>
    `;
    openOverlay('cust-invoice-modal');
  }

  async function loadMyOrders(focusOrderId = '') {
    const listEl = document.getElementById('my-orders-list');
    const stageEl = document.getElementById('rail-tracker-stage');
    const idInput = document.getElementById('track-order-id');
    const errEl = document.getElementById('track-order-error');
    if (!listEl || !state.customer) return;
    if (errEl) errEl.hidden = true;
    listEl.innerHTML = '<p class="my-orders-empty">Loading your orders...</p>';
    try {
      const orders = await window.TadkoAPI.getMyOrders();
      state.myOrders = orders;
      if (!orders.length) {
        listEl.innerHTML = '<p class="my-orders-empty">No orders placed with this account yet.</p>';
        if (stageEl && !focusOrderId) stageEl.hidden = true;
        if (focusOrderId) {
          if (idInput) idInput.value = focusOrderId;
          runTrackOrderLookup(focusOrderId);
        }
        return;
      }
      const tracked = (focusOrderId && orders.find((o) => String(o.id).toUpperCase() === String(focusOrderId).toUpperCase())) || orders[0];
      listEl.innerHTML = orders.map((o) => {
        const cls = o.status === 'Delivered' ? 'is-delivered' : (o.status === 'Cancelled' ? 'is-cancelled' : '');
        const isTrk = tracked && String(o.id) === String(tracked.id);
        const itemsText = (o.items || []).map((i) => `${esc(i.name)} (${esc(i.size)}) × ${i.qty}`).join(', ');
        const isDelivered = o.status === 'Delivered';
        const deliveredRevRows = isDelivered
          ? `<div class="my-order-rev-list">${(o.items || []).map((i) => {
              const catP = state.products.find((p) => String(p.id) === String(i.productId));
              const img = i.image || (catP && getProductImages(catP)[0]) || 'assets/products/sindoor-kurta-1.jpg';
              return `
                <div class="my-order-rev-item">
                  <span>${esc(i.name)} (${esc(i.size || 'Free Size')})</span>
                  <button type="button" class="cust-rev-btn" data-review-prod="${esc(i.productId)}" data-rev-name="${esc(i.name)}" data-rev-img="${esc(img)}">⭐ Review Outfit</button>
                </div>
              `;
            }).join('')}</div>`
          : '';
        return `
          <div class="my-order-card ${isTrk ? 'is-tracking' : ''}" data-order-card="${esc(o.id)}">
            <div class="my-order-top">
              <strong>${esc(o.id)}</strong>
              <span class="order-status-chip ${cls}">${esc(o.status)}</span>
            </div>
            <div>${itemsText}</div>
            <div style="margin-top:3px;font-size:0.74rem;color:var(--ink-muted);">${esc(o.address)}</div>
            <div class="my-order-foot">
              <strong style="color:var(--crimson);">${formatINR(o.total)} • ${esc(o.paymentMethod || 'COD')}</strong>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <button type="button" class="cust-inv-btn" data-track-order="${esc(o.id)}">🚂 Track</button>
                ${(o.status === 'Shipped' || isDelivered)
                  ? `<button type="button" class="cust-inv-btn" data-cust-invoice="${esc(o.id)}">📄 Bill PDF</button>`
                  : '<span class="my-order-bill-wait">Bill PDF unlocks when Shipped</span>'}
              </div>
            </div>
            ${deliveredRevRows}
          </div>
        `;
      }).join('');
      if (tracked) {
        if (idInput) idInput.value = tracked.id;
        renderRailTracker(tracked);
      }
      if (focusOrderId && !orders.some((o) => String(o.id).toUpperCase() === String(focusOrderId).toUpperCase())) {
        if (idInput) idInput.value = focusOrderId;
        runTrackOrderLookup(focusOrderId);
      }
    } catch (_) {
      listEl.innerHTML = '<p class="my-orders-empty">Could not load order history right now.</p>';
    }
  }

  function renderRailTracker(order) {
    const stage = document.getElementById('rail-tracker-stage');
    const scene = document.getElementById('rail-scene');
    const fill = document.getElementById('rail-progress-fill');
    const trainEl = document.getElementById('rail-train-el');
    const cancelBanner = document.getElementById('rail-cancelled-banner');
    const pillEl = document.getElementById('rail-status-pill');
    const msgEl = document.getElementById('rail-headline-msg');
    if (!stage || !order) return;

    stage.hidden = false;
    document.getElementById('rail-order-id').textContent = order.id;
    const dt = order.createdAt
      ? new Date(order.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : '';
    document.getElementById('rail-order-date').textContent = dt ? `• Placed on ${dt}` : '';

    const steps = ['Pending', 'Confirmed', 'Packed', 'Shipped', 'Delivered'];
    const rawStatus = String(order.status || 'Pending');
    const isCancelled = rawStatus === 'Cancelled';
    const idx = steps.indexOf(rawStatus);
    const activeStep = idx >= 0 ? idx : 0;

    pillEl.textContent = rawStatus;
    pillEl.className = 'order-status-chip' + (rawStatus === 'Delivered' ? ' is-delivered' : (isCancelled ? ' is-cancelled' : ''));

    const headlines = {
      Pending: 'Your Tadko Chhayo order is received and waiting at Station 1 (Order Placed).',
      Confirmed: 'Order Confirmed! Our boutique team is preparing your ethnic outfit.',
      Packed: 'Packed with care! Steamed, folded and ready for courier pickup.',
      Shipped: 'All aboard! Your parcel is Shipped and on the way — your official Bill PDF has been emailed.',
      Delivered: 'Arrived safely! Thank you for wearing Tadko Chhayo Women Ethnic Wear.',
      Cancelled: 'Train halted at signal — this order was cancelled.'
    };
    msgEl.textContent = headlines[rawStatus] || `Current status: ${rawStatus}`;

    cancelBanner.hidden = !isCancelled;
    scene.classList.toggle('is-cancelled', isCancelled);
    scene.classList.toggle('is-delivered', rawStatus === 'Delivered');

    const pct = isCancelled ? 0 : activeStep * 25;
    // Animate train smoothly from 0% to target station
    requestAnimationFrame(() => {
      fill.style.width = `${pct}%`;
      trainEl.style.left = `${pct}%`;
    });

    document.querySelectorAll('#rail-stations .rail-station').forEach((stEl) => {
      const sIdx = Number(stEl.dataset.station);
      stEl.classList.remove('is-done', 'is-current');
      if (!isCancelled) {
        if (sIdx < activeStep) stEl.classList.add('is-done');
        else if (sIdx === activeStep) stEl.classList.add('is-current');
      }
    });

    document.querySelectorAll('#my-orders-list .my-order-card').forEach((card) => {
      card.classList.toggle('is-tracking', String(card.dataset.orderCard).toUpperCase() === String(order.id).toUpperCase());
    });

    const itemsList = document.getElementById('track-items-list');
    itemsList.innerHTML = (order.items || []).map((i) => {
      const catalogMatch = state.products.find((p) => String(p.id) === String(i.productId));
      const thumb = i.image || (catalogMatch && getProductImages(catalogMatch)[0]) || 'assets/products/sindoor-kurta-1.jpg';
      return `
        <div class="track-item-row">
          <img src="${esc(thumb)}" alt="${esc(i.name)}" />
          <div style="flex:1;min-width:0;">
            <strong style="display:block;color:var(--crimson-deep);">${esc(i.name)}</strong>
            <span style="font-size:0.75rem;color:var(--ink-muted);">Size: ${esc(i.size || 'Free Size')} • Qty: ${Number(i.qty || 1)}</span>
          </div>
          <strong style="color:var(--crimson);">${formatINR(Number(i.price) * Number(i.qty || 1))}</strong>
        </div>
      `;
    }).join('');

    const d = order.addressDetails || {};
    const sumEl = document.getElementById('track-summary-card');
    sumEl.innerHTML = `
      <h4>Delivery &amp; Payment</h4>
      <div style="margin-bottom:6px;"><strong>Recipient:</strong> ${esc(d.recipientName || order.customerName)}</div>
      <div style="margin-bottom:6px;"><strong>Address:</strong> ${esc(order.address)}</div>
      <div style="margin-bottom:6px;"><strong>Payment:</strong> ${esc(order.paymentMethod || 'COD')}${d.razorpayPaymentId ? ` (${esc(d.razorpayPaymentId)})` : ''}</div>
      <div style="border-top:1px dashed var(--border-gold);padding-top:8px;margin-top:8px;">
        <div style="display:flex;justify-content:space-between;"><span>Subtotal</span><strong>${formatINR(order.subtotal)}</strong></div>
        ${Number(order.discount || 0) > 0 ? `<div style="display:flex;justify-content:space-between;color:#166534;"><span>Discount</span><strong>-${formatINR(order.discount)}</strong></div>` : ''}
        <div style="display:flex;justify-content:space-between;"><span>Shipping</span><strong>${Number(order.shipping || 0) === 0 ? 'FREE' : formatINR(order.shipping)}</strong></div>
        <div style="display:flex;justify-content:space-between;margin-top:4px;font-size:0.95rem;color:var(--crimson);"><strong>Total</strong><strong>${formatINR(order.total)}</strong></div>
      </div>
    `;
  }

  async function runTrackOrderLookup(orderId) {
    const errEl = document.getElementById('track-order-error');
    const stage = document.getElementById('rail-tracker-stage');
    const btn = document.getElementById('track-order-submit');
    if (errEl) errEl.hidden = true;
    const cleanId = String(orderId || '').trim();
    if (!cleanId) {
      if (errEl) {
        errEl.textContent = 'Please enter your Order ID (e.g. TC-2026-1234).';
        errEl.hidden = false;
      }
      return;
    }

    const localMatch = (state.myOrders || []).find((o) => String(o.id).toUpperCase() === cleanId.toUpperCase());
    if (localMatch) {
      renderRailTracker(localMatch);
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Tracking...';
    }
    try {
      const order = await window.TadkoAPI.trackOrder(cleanId);
      renderRailTracker(order);
    } catch (err) {
      if (stage) stage.hidden = true;
      if (errEl) {
        errEl.textContent = err.message || 'Could not find tracking details.';
        errEl.hidden = false;
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Track Order';
      }
    }
  }

  function openTrackOrderModal(prefillOrderId = '') {
    if (!state.customer) {
      requireCustomerForAction(
        { type: 'track', orderId: prefillOrderId },
        'Please sign in to your account to view Order History & Track Order.'
      );
      return;
    }
    openAuthModal('', 'signin', 'orders', prefillOrderId);
  }

  function addRecentlyViewed(productId) {
    const idStr = String(productId);
    state.recentIds = [idStr, ...state.recentIds.filter((x) => String(x) !== idStr)].slice(0, 4);
    saveJson(RECENT_KEY, state.recentIds);
    renderRecentlyViewed();
  }

  function renderRecentlyViewed() {
    const sec = document.getElementById('recently-viewed-section');
    const grid = document.getElementById('recently-viewed-grid');
    if (!sec || !grid) return;
    const list = state.recentIds
      .map((id) => state.products.find((p) => String(p.id) === String(id)))
      .filter(Boolean);
    if (!list.length) {
      sec.hidden = true;
      return;
    }
    sec.hidden = false;
    grid.innerHTML = list.map((p) => `
      <div class="recent-card" data-open-product="${esc(p.id)}" role="button" tabindex="0">
        <img src="${esc(getProductImages(p)[0])}" alt="${esc(p.name)}" loading="lazy" />
        <div>
          <strong>${esc(p.name)}</strong>
          <span>${formatINR(p.price)}</span>
        </div>
      </div>
    `).join('');
  }

  function switchAuthTab(tabName) {
    const signupForm = document.getElementById('customer-signup-form');
    const signinForm = document.getElementById('customer-signin-form');
    const forgotForm = document.getElementById('customer-forgot-form');
    const titleEl = document.getElementById('auth-modal-title');
    if (signupForm) signupForm.hidden = tabName !== 'signup';
    if (signinForm) signinForm.hidden = tabName !== 'signin';
    if (forgotForm) forgotForm.hidden = tabName !== 'forgot';
    if (!state.customer && titleEl) {
      titleEl.textContent = tabName === 'signin' ? 'Sign In to Your Account' : (tabName === 'forgot' ? 'Reset Password via Email OTP' : 'Create Your Account');
    }
    const fgErr = document.getElementById('forgot-error');
    const fgResErr = document.getElementById('forgot-reset-error');
    if (fgErr) fgErr.hidden = true;
    if (fgResErr) fgResErr.hidden = true;
    if (tabName === 'forgot') {
      const f1 = document.getElementById('forgot-step-1');
      const f2 = document.getElementById('forgot-step-2');
      if (f1 && f2) { f1.hidden = false; f2.hidden = true; }
    }
  }

  function requireCustomerForAction(action, promptMessage) {
    if (state.customer) {
      executeCustomerAction(action);
      return;
    }
    state.pendingAction = action;
    openAuthModal(promptMessage || 'Please Sign In or Create an Account to continue with your selected piece.', 'signup');
  }

  function executeCustomerAction(action) {
    if (!action) return;
    if (action.type === 'addBag') {
      addToBag(action.productId, action.size);
      if (action.openBag) {
        closeAllOverlays();
        renderBagDrawer();
        openOverlay('bag-drawer');
      }
    } else if (action.type === 'wishlist') {
      toggleWishlist(action.productId);
    } else if (action.type === 'whatsapp') {
      openWhatsAppForProduct(action.productId, action.size);
    } else if (action.type === 'track') {
      openTrackOrderModal(action.orderId || '');
    } else if (action.type === 'reopenProduct') {
      openProductModal(action.productId);
    } else if (action.type === 'checkout') {
      prefillCheckoutFromCustomer();
      document.getElementById('bag-items-view').hidden = true;
      document.getElementById('checkout-form').hidden = false;
      document.getElementById('checkout-total-display').textContent = formatINR(getBagTotals().total);
    }
  }

  function updateCheckoutButtonLabel() {
    const form = document.getElementById('checkout-form');
    const submitBtn = document.getElementById('place-order-submit');
    if (!form || !submitBtn) return;
    const checkedRadio = form.querySelector('input[name="paymentMethod"]:checked');
    const method = checkedRadio ? checkedRadio.value : 'RAZORPAY';
    document.querySelectorAll('#co-payment-methods .pay-opt-card').forEach((lbl) => {
      lbl.classList.toggle('is-active', Boolean(checkedRadio && lbl.contains(checkedRadio)));
    });
    const total = getBagTotals().total;
    if (method === 'RAZORPAY') {
      submitBtn.textContent = `Pay ${formatINR(total)} via Razorpay`;
    } else {
      submitBtn.textContent = `Place Royal Order (${formatINR(total)})`;
    }
  }

  function applyAddressToCheckout(addr) {
    const form = document.getElementById('checkout-form');
    if (!form || !addr) return;
    const orderFor = addr.orderFor === 'other' ? 'other' : 'self';
    form.querySelectorAll('input[name="orderFor"]').forEach((r) => {
      r.checked = r.value === orderFor;
      r.closest('.of-pill')?.classList.toggle('is-active', r.checked);
    });
    const nameLabel = document.getElementById('co-name-label');
    if (nameLabel) nameLabel.textContent = orderFor === 'other' ? 'Recipient Full Name *' : 'Full Name *';

    form.customerName.value = addr.recipientName || state.customer?.name || '';
    form.phone.value = addr.phone || state.customer?.phone || '';
    form.altPhone.value = addr.altPhone || '';
    form.pincode.value = addr.pincode || '';
    form.district.value = addr.district || '';
    form.state.value = addr.state || '';
    form.flatNo.value = addr.flatNo || '';
    form.societyName.value = addr.societyName || '';
    form.landmark.value = addr.landmark || '';
    if (state.customer?.email && !form.email.value) form.email.value = state.customer.email;

    const poSel = document.getElementById('co-post-office');
    if (poSel && addr.postOffice) {
      poSel.dataset.prefillPo = addr.postOffice;
      poSel.innerHTML = `<option value="${esc(addr.postOffice)}">${esc(addr.postOffice)}</option>`;
      if (/^\d{6}$/.test(addr.pincode || '')) {
        document.getElementById('co-verify-pin-btn')?.click();
      }
    }
  }

  function renderCheckoutAddressPicker() {
    const wrap = document.getElementById('co-saved-picker-wrap');
    const chips = document.getElementById('co-saved-chips');
    if (!wrap || !chips) return;
    const addrs = state.customer && Array.isArray(state.customer.savedAddresses) ? state.customer.savedAddresses : [];
    if (!addrs.length) {
      wrap.hidden = true;
      chips.innerHTML = '';
      return;
    }
    wrap.hidden = false;
    chips.innerHTML = addrs.map((a, idx) => `
      <button type="button" class="co-saved-chip ${a.isDefault || idx === 0 ? 'is-selected' : ''}" data-use-saved-addr="${esc(a.id)}">
        <strong>${esc(a.label || 'Saved')}</strong> • ${esc(a.recipientName || state.customer.name)} (${esc(a.phone)})<br/>
        <span style="color:var(--ink-muted);">${esc(formatStructuredAddress(a))}</span>
      </button>
    `).join('');
  }

  function prefillCheckoutFromCustomer() {
    if (!state.customer) return;
    const form = document.getElementById('checkout-form');
    if (!form) return;
    if (!form.customerName.value) form.customerName.value = state.customer.name || '';
    if (!form.phone.value) form.phone.value = state.customer.phone || '';
    if (!form.email.value) form.email.value = state.customer.email || '';

    renderCheckoutAddressPicker();
    const addrs = Array.isArray(state.customer.savedAddresses) ? state.customer.savedAddresses : [];
    const def = addrs.find((a) => a.isDefault) || addrs[0];
    if (def && !form.pincode.value && !form.flatNo.value) {
      applyAddressToCheckout(def);
    }
    updateCheckoutButtonLabel();
  }

  // =========================================================
  // Navigation & Category Strip
  // =========================================================
  function renderNavAndCategories() {
    const nav = document.getElementById('top-category-nav');
    const strip = document.getElementById('category-cards-strip');
    const footerCats = document.getElementById('footer-cat-links');

    const tabs = [
      `<button type="button" class="cat-tab ${state.filters.category === 'all' ? 'is-active' : ''}" data-cat="all">All Collections</button>`
    ].concat(
      state.categories.map((c) => `
        <button type="button" class="cat-tab ${state.filters.category === c.slug ? 'is-active' : ''}" data-cat="${esc(c.slug)}">
          ${esc(c.name)}
        </button>
      `)
    );
    nav.innerHTML = tabs.join('');

    strip.innerHTML = state.categories.map((c) => {
      const count = state.products.filter((p) => p.categorySlug === c.slug).length;
      return `
        <button type="button" class="cat-card ${state.filters.category === c.slug ? 'is-active' : ''}" data-cat="${esc(c.slug)}">
          <span class="cat-thumb"><img src="${esc(c.image || 'assets/products/sindoor-kurta-1.jpg')}" alt="${esc(c.name)}" loading="lazy"/></span>
          <span class="cat-info">
            <span class="cat-name">${esc(c.name)}</span>
            <span class="cat-meta">${count} ${count === 1 ? 'Piece' : 'Pieces'}</span>
            <span class="cat-shop-cta">Shop Now →</span>
          </span>
        </button>
      `;
    }).join('');

    if (footerCats) {
      footerCats.innerHTML = state.categories.map((c) =>
        `<li><a href="#catalog-section" data-cat="${esc(c.slug)}">${esc(c.name)}</a></li>`
      ).join('');
    }

    const mobCats = document.getElementById('mobile-drawer-cats');
    if (mobCats) {
      mobCats.innerHTML = `<button type="button" class="mob-cat-btn" data-cat="all"><span>All Collections</span><span>→</span></button>` +
        state.categories.map((c) => `<button type="button" class="mob-cat-btn" data-cat="${esc(c.slug)}"><span>${esc(c.name)}</span><span>→</span></button>`).join('');
    }
  }

  function getSizeStock(p, size) {
    if (!p || p.availability === 'out_of_stock') return 0;
    const map = p.stockBySize;
    if (map && typeof map === 'object' && map[size] != null) {
      return Math.max(0, Number(map[size]));
    }
    return 12;
  }

  function getLowStockHint(p) {
    if (!p || p.availability === 'out_of_stock') return '';
    const sizes = p.sizes && p.sizes.length ? p.sizes : ['Free Size'];
    const stocks = sizes.map((s) => getSizeStock(p, s));
    const total = stocks.reduce((a, b) => a + b, 0);
    if (total > 0 && total <= 5) {
      return `Hurry up! Only ${total} left`;
    }
    return '';
  }

  function renderNewArrivals() {
    const grid = document.getElementById('new-arrivals-grid');
    if (!grid) return;
    const arrivals = state.products.slice(0, 4);
    grid.innerHTML = arrivals.map((p) => {
      const isWished = state.wishlist.includes(Number(p.id));
      const img = getProductImages(p)[0];
      const defaultSize = (p.sizes || []).find((s) => getSizeStock(p, s) > 0) || (p.sizes && p.sizes[0]) || 'M';
      const hurry = getLowStockHint(p);
      const revBadge = Number(p.reviewCount || 0) > 0
        ? `<div><span class="pc-rating-pill">★ ${esc(p.avgRating)} / 5 (${esc(p.reviewCount)})</span></div>`
        : '';
      return `
        <article class="arrival-card">
          <div class="arrival-media" data-open-product="${esc(p.id)}">
            <img src="${esc(img)}" alt="${esc(p.name)}" loading="lazy" />
            <button type="button" class="arrival-wish ${isWished ? 'is-wished' : ''}" data-wish="${esc(p.id)}" aria-label="Wishlist ${esc(p.name)}">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
              </svg>
            </button>
          </div>
          <div class="arrival-body">
            <div class="arrival-title" data-open-product="${esc(p.id)}">${esc(p.name)}</div>
            <div class="arrival-price">${formatINR(p.price)}</div>
            ${revBadge}
            ${hurry ? `<div class="pc-hurry-pill">${esc(hurry)}</div>` : ''}
            <button type="button" class="arrival-btn" data-open-product="${esc(p.id)}" ${p.availability === 'out_of_stock' ? '' : `data-quick-add="${esc(p.id)}" data-size="${esc(defaultSize)}"`}>
              ${p.availability === 'out_of_stock' ? 'Notify When Back in Stock' : 'Add to Cart'}
            </button>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderDynamicFilterOptions() {
    const catBox = document.getElementById('filter-categories');
    const fabBox = document.getElementById('filter-fabrics');
    const colBox = document.getElementById('filter-colors');
    const occBox = document.getElementById('filter-occasions');

    catBox.innerHTML = `
      <label class="check-opt"><input type="radio" name="catFilter" value="all" ${state.filters.category === 'all' ? 'checked' : ''} /> <span>All Categories</span></label>
    ` + state.categories.map((c) => `
      <label class="check-opt">
        <input type="radio" name="catFilter" value="${esc(c.slug)}" ${state.filters.category === c.slug ? 'checked' : ''} />
        <span>${esc(c.name)}</span>
      </label>
    `).join('');

    const fabrics = [...new Set(state.products.map((p) => p.fabric).filter(Boolean))].sort();
    fabBox.innerHTML = fabrics.map((f) => `
      <label class="check-opt">
        <input type="checkbox" value="${esc(f)}" data-filter="fabrics" ${state.filters.fabrics.includes(f) ? 'checked' : ''} />
        <span>${esc(f)}</span>
      </label>
    `).join('');

    const colorMap = new Map();
    state.products.forEach((p) => {
      if (p.color && !colorMap.has(p.color)) colorMap.set(p.color, p.colorHex || '#8a0f1c');
    });
    colBox.innerHTML = Array.from(colorMap.entries()).map(([name, hex]) => `
      <button type="button" class="color-chip ${state.filters.colors.includes(name) ? 'is-active' : ''}" data-color="${esc(name)}">
        <span class="swatch-dot" style="background:${esc(hex)}"></span>
        <span>${esc(name)}</span>
      </button>
    `).join('');

    const occasions = [...new Set(state.products.map((p) => p.occasion).filter(Boolean))].sort();
    occBox.innerHTML = occasions.map((o) => `
      <label class="check-opt">
        <input type="checkbox" value="${esc(o)}" data-filter="occasions" ${state.filters.occasions.includes(o) ? 'checked' : ''} />
        <span>${esc(o)}</span>
      </label>
    `).join('');
  }

  // =========================================================
  // Filtering, Sorting & 4-Angle Rotating Product Cards
  // =========================================================
  function getFilteredProducts() {
    const f = state.filters;
    const q = f.search.trim().toLowerCase();

    const list = state.products.filter((p) => {
      if (f.category !== 'all' && p.categorySlug !== f.category) return false;
      if (f.availability.length && !f.availability.includes(p.availability)) return false;
      if (f.sizes.length && !f.sizes.some((s) => (p.sizes || []).includes(s))) return false;
      if (f.fabrics.length && !f.fabrics.includes(p.fabric)) return false;
      if (f.colors.length && !f.colors.includes(p.color)) return false;
      if (f.occasions.length && !f.occasions.includes(p.occasion)) return false;
      if (f.priceRange !== 'all') {
        const [min, max] = f.priceRange.split('-').map(Number);
        if (p.price < min || p.price > max) return false;
      }
      if (q) {
        const hay = `${p.name} ${p.sku} ${p.fabric} ${p.color} ${p.occasion} ${p.categorySlug} ${p.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    switch (state.sort) {
      case 'price-asc':
        list.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        list.sort((a, b) => b.price - a.price);
        break;
      case 'discount':
        list.sort((a, b) => getDiscountPct(b) - getDiscountPct(a));
        break;
      case 'newest':
        list.sort((a, b) => Number(b.id) - Number(a.id));
        break;
      default:
        list.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    }
    return list;
  }

  function setCategory(slug, shouldScroll = false) {
    state.filters.category = slug || 'all';
    const mobDrawer = document.getElementById('mobile-drawer');
    if (mobDrawer && !mobDrawer.hidden) closeAllOverlays();
    renderNavAndCategories();
    const radio = document.querySelector(`input[name="catFilter"][value="${CSS.escape(state.filters.category)}"]`);
    if (radio) radio.checked = true;
    renderCatalog();
    if (shouldScroll) {
      document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
    }
  }

  function renderActiveChips() {
    const bar = document.getElementById('active-filters-bar');
    const chipsEl = document.getElementById('active-chips');
    const chips = [];

    if (state.filters.category !== 'all') {
      const cat = state.categories.find((c) => c.slug === state.filters.category);
      chips.push({ label: `Category: ${cat ? cat.name : state.filters.category}`, clear: () => setCategory('all') });
    }
    state.filters.availability.forEach((a) => {
      chips.push({
        label: AVAIL_LABELS[a] || a,
        clear: () => {
          state.filters.availability = state.filters.availability.filter((x) => x !== a);
          syncCheckboxes();
          renderCatalog();
        }
      });
    });
    state.filters.sizes.forEach((s) => {
      chips.push({
        label: `Size: ${s}`,
        clear: () => {
          state.filters.sizes = state.filters.sizes.filter((x) => x !== s);
          syncSizeChips();
          renderCatalog();
        }
      });
    });
    if (state.filters.priceRange !== 'all') {
      chips.push({
        label: `Price: ₹${state.filters.priceRange.replace('-', '–₹')}`,
        clear: () => {
          state.filters.priceRange = 'all';
          const allRadio = document.querySelector('input[name="priceRange"][value="all"]');
          if (allRadio) allRadio.checked = true;
          renderCatalog();
        }
      });
    }
    state.filters.fabrics.forEach((fb) => {
      chips.push({
        label: fb,
        clear: () => {
          state.filters.fabrics = state.filters.fabrics.filter((x) => x !== fb);
          syncCheckboxes();
          renderCatalog();
        }
      });
    });
    state.filters.colors.forEach((cl) => {
      chips.push({
        label: cl,
        clear: () => {
          state.filters.colors = state.filters.colors.filter((x) => x !== cl);
          renderDynamicFilterOptions();
          renderCatalog();
        }
      });
    });
    state.filters.occasions.forEach((oc) => {
      chips.push({
        label: oc,
        clear: () => {
          state.filters.occasions = state.filters.occasions.filter((x) => x !== oc);
          syncCheckboxes();
          renderCatalog();
        }
      });
    });
    if (state.filters.search.trim()) {
      chips.push({
        label: `"${state.filters.search.trim()}"`,
        clear: () => {
          state.filters.search = '';
          document.getElementById('search-input').value = '';
          renderCatalog();
        }
      });
    }

    if (chips.length === 0) {
      bar.hidden = true;
      chipsEl.innerHTML = '';
      return;
    }

    bar.hidden = false;
    chipsEl.innerHTML = chips.map((c, idx) => `
      <span class="filter-chip">${esc(c.label)} <button type="button" data-chip-idx="${idx}" aria-label="Remove filter">×</button></span>
    `).join('');

    chipsEl.querySelectorAll('button[data-chip-idx]').forEach((btn) => {
      btn.addEventListener('click', () => chips[Number(btn.dataset.chipIdx)].clear());
    });
  }

  function setCardAngle(card, nextIdx) {
    const slides = card.querySelectorAll('.pc-slide');
    const dots = card.querySelectorAll('.pc-angle-dot');
    if (!slides.length) return;
    const idx = ((nextIdx % slides.length) + slides.length) % slides.length;
    card.dataset.angleIdx = String(idx);
    slides.forEach((s, i) => s.classList.toggle('is-active', i === idx));
    dots.forEach((d, i) => d.classList.toggle('is-active', i === idx));
  }

  function startCardAngleRotation() {
    clearInterval(state.cardRotateTimer);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let tickStep = 0;
    state.cardRotateTimer = setInterval(() => {
      tickStep += 1;
      const cards = document.querySelectorAll('#product-grid .product-card');
      cards.forEach((card, i) => {
        if (card.dataset.paused === '1') return;
        // Stagger rotation gently across rows so page feels naturally alive
        if ((tickStep + i) % 2 !== 0) return;
        const cur = Number(card.dataset.angleIdx || 0);
        setCardAngle(card, cur + 1);
      });
    }, 1800);
  }

  function renderCatalog() {
    const items = getFilteredProducts();
    const grid = document.getElementById('product-grid');
    const empty = document.getElementById('empty-state');
    const meta = document.getElementById('results-meta');
    const heading = document.getElementById('collection-heading');
    const crumb = document.getElementById('breadcrumb-category');

    const activeCat = state.categories.find((c) => c.slug === state.filters.category);
    const catTitle = activeCat ? activeCat.name : 'All Royal Ethnic Wear';
    heading.textContent = catTitle;
    crumb.textContent = activeCat ? activeCat.name : 'All Collections';
    meta.textContent = `Showing ${items.length} of ${state.products.length} handcrafted pieces`;

    renderActiveChips();

    if (items.length === 0) {
      grid.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    grid.innerHTML = items.map((p) => {
      const disc = getDiscountPct(p);
      const isWished = state.wishlist.includes(Number(p.id));
      const sizes = (p.sizes || []).slice(0, 5);
      const availText = AVAIL_LABELS[p.availability] || 'In Stock';
      const imgs = getProductImages(p);
      const hurry = getLowStockHint(p);

      return `
        <article class="product-card" data-id="${esc(p.id)}" data-angle-idx="0">
          <div class="pc-media" data-open-product="${esc(p.id)}">
            <div class="pc-slides">
              ${imgs.map((src, idx) => `
                <img src="${esc(src)}" alt="${esc(p.name)}" class="pc-slide ${idx === 0 ? 'is-active' : ''}" loading="lazy" />
              `).join('')}
            </div>
            <div class="pc-badges">
              ${p.badge ? `<span class="pc-tag">${esc(p.badge)}</span>` : ''}
              ${disc > 0 ? `<span class="pc-off">-${disc}%</span>` : ''}
            </div>
            <button type="button" class="pc-wish-btn ${isWished ? 'is-wished' : ''}" data-wish="${esc(p.id)}" aria-label="Toggle wishlist">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
              </svg>
            </button>
            <div class="pc-quick-bar">
              <div class="pc-quick-sizes">
                ${sizes.map((s) => `<button type="button" class="pc-size-pill" data-quick-add="${esc(p.id)}" data-size="${esc(s)}">${esc(s)}</button>`).join('')}
              </div>
            </div>
            ${imgs.length > 1 ? `
              <div class="pc-angle-controls">
                <div class="pc-angle-dots">
                  ${imgs.map((_, idx) => `<button type="button" class="pc-angle-dot ${idx === 0 ? 'is-active' : ''}" data-card-angle="${idx}" aria-label="View photo ${idx + 1}"></button>`).join('')}
                </div>
              </div>
            ` : ''}
          </div>
          <div class="pc-body">
            <div class="pc-meta-row">
              <span>${esc(p.fabric || 'Ethnic')} • ${esc(p.silhouette || '')}</span>
              <span class="avail-pill avail-${esc(p.availability || 'in_stock')}">${esc(availText)}</span>
            </div>
            <h3 class="pc-title" data-open-product="${esc(p.id)}">${esc(p.name)}</h3>
            <div class="pc-price-row">
              <span class="pc-price">${formatINR(p.price)}</span>
              ${p.mrp > p.price ? `<span class="pc-mrp">${formatINR(p.mrp)}</span>` : ''}
            </div>
            ${Number(p.reviewCount || 0) > 0 ? `<div><span class="pc-rating-pill">★ ${esc(p.avgRating)} / 5 (${esc(p.reviewCount)})</span></div>` : ''}
            ${hurry ? `<div><span class="pc-hurry-pill">⚡ ${esc(hurry)}</span></div>` : ''}
            <button type="button" class="pc-mobile-add" data-open-product="${esc(p.id)}">
              ${p.availability === 'out_of_stock' ? 'Notify When Back in Stock' : 'Select Size & Add'}
            </button>
          </div>
        </article>
      `;
    }).join('');
  }

  // =========================================================
  // Product Detail Modal (4-Angle Swipe Gallery + Tap Zoom)
  // =========================================================
  function updateModalAngle(idx, animate = true) {
    if (!state.activeProduct) return;
    const imgs = getProductImages(state.activeProduct);
    const nextIdx = Math.max(0, Math.min(imgs.length - 1, idx));
    state.activeAngleIdx = nextIdx;

    const track = document.getElementById('pm-swipe-track');
    if (track) {
      track.style.transition = animate ? 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      track.style.transform = `translate3d(-${nextIdx * 100}%, 0, 0)`;
    }

    document.querySelectorAll('.pm-thumb-btn').forEach((btn, i) => {
      btn.classList.toggle('is-active', i === nextIdx);
    });
    document.querySelectorAll('.pm-swipe-dot').forEach((dot, i) => {
      dot.classList.toggle('is-active', i === nextIdx);
    });
  }

  function updateModalStockUI() {
    const p = state.activeProduct;
    if (!p) return;
    const sz = state.selectedSize;
    const stock = getSizeStock(p, sz);
    const isOos = stock <= 0 || p.availability === 'out_of_stock';
    const alertEl = document.getElementById('pm-stock-alert');
    const addBtn = document.getElementById('pm-add-bag');
    const restockBox = document.getElementById('pm-restock-box');
    const restockSub = document.getElementById('pm-restock-sub');
    const restockEmail = document.getElementById('pm-restock-email');
    const restockMsg = document.getElementById('pm-restock-msg');

    if (addBtn) {
      addBtn.disabled = isOos;
      addBtn.textContent = isOos ? `Out of Stock (${sz})` : 'Add to Bag';
    }
    if (alertEl) {
      if (isOos) {
        alertEl.hidden = false;
        alertEl.className = 'pm-stock-alert is-out';
        alertEl.textContent = `Out of stock in size ${sz} — get an email reminder below when restocked.`;
      } else if (stock <= 5) {
        alertEl.hidden = false;
        alertEl.className = 'pm-stock-alert is-hurry';
        alertEl.textContent = `⚡ Hurry up! Only ${stock} piece${stock === 1 ? '' : 's'} left in size ${sz}!`;
      } else {
        alertEl.hidden = true;
      }
    }
    if (restockBox) {
      restockBox.hidden = !isOos;
      if (isOos) {
        if (restockSub) {
          restockSub.textContent = `Enter your Email ID and we'll send a reminder as soon as size ${sz} is back in stock.`;
        }
        if (restockEmail && !restockEmail.value && state.customer?.email) {
          restockEmail.value = state.customer.email;
        }
        if (restockMsg) restockMsg.hidden = true;
      }
    }
  }

  function openProductModal(id) {
    const p = state.products.find((item) => String(item.id) === String(id));
    if (!p) return;
    state.activeProduct = p;
    state.activeAngleIdx = 0;
    const sizesList = p.sizes && p.sizes.length ? p.sizes : ['Free Size'];
    state.selectedSize = sizesList.find((s) => getSizeStock(p, s) > 0) || sizesList[0] || 'M';

    const imgs = getProductImages(p);
    const track = document.getElementById('pm-swipe-track');
    track.innerHTML = imgs.map((src) => `
      <div class="pm-swipe-slide">
        <img src="${esc(src)}" alt="${esc(p.name)}" draggable="false" />
      </div>
    `).join('');

    const dotsWrap = document.getElementById('pm-swipe-dots');
    dotsWrap.innerHTML = imgs.length > 1 ? imgs.map((_, idx) => `
      <button type="button" class="pm-swipe-dot ${idx === 0 ? 'is-active' : ''}" data-pm-thumb="${idx}" aria-label="Photo ${idx + 1}"></button>
    `).join('') : '';

    const thumbsWrap = document.getElementById('pm-thumbs');
    thumbsWrap.innerHTML = imgs.length > 1 ? imgs.map((src, idx) => `
      <button type="button" class="pm-thumb-btn ${idx === 0 ? 'is-active' : ''}" data-pm-thumb="${idx}" aria-label="View photo ${idx + 1}">
        <img src="${esc(src)}" alt="" />
      </button>
    `).join('') : '';

    document.getElementById('pm-swipe-hint').hidden = imgs.length <= 1;
    updateModalAngle(0, false);

    const badgeEl = document.getElementById('pm-badge');
    if (p.badge) {
      badgeEl.textContent = p.badge;
      badgeEl.hidden = false;
    } else {
      badgeEl.hidden = true;
    }

    document.getElementById('pm-sku').textContent = `SKU: ${p.sku || 'TC-' + p.id}`;
    const availEl = document.getElementById('pm-availability');
    availEl.textContent = AVAIL_LABELS[p.availability] || 'Ready to Ship';
    availEl.className = `avail-pill avail-${p.availability || 'in_stock'}`;

    document.getElementById('pm-title').textContent = p.name;
    document.getElementById('pm-price').textContent = formatINR(p.price);
    const mrpEl = document.getElementById('pm-mrp');
    const discEl = document.getElementById('pm-discount');
    const disc = getDiscountPct(p);
    if (p.mrp > p.price) {
      mrpEl.textContent = formatINR(p.mrp);
      discEl.textContent = `Save ${disc}%`;
    } else {
      mrpEl.textContent = '';
      discEl.textContent = '';
    }

    document.getElementById('pm-desc').textContent = p.description || '';
    document.getElementById('pm-fabric').textContent = p.fabric || 'Heritage Blend';
    document.getElementById('pm-color').textContent = p.color || 'Royal Crimson';
    document.getElementById('pm-occasion').textContent = p.occasion || 'Festive';
    document.getElementById('pm-silhouette').textContent = p.silhouette || 'Classic';

    const sizesWrap = document.getElementById('pm-sizes');
    const sizes = p.sizes && p.sizes.length ? p.sizes : ['Free Size'];
    sizesWrap.innerHTML = sizes.map((s) => {
      const qty = getSizeStock(p, s);
      return `<button type="button" class="pm-size-btn ${s === state.selectedSize ? 'is-active' : ''} ${qty <= 0 ? 'is-oos' : ''}" data-pm-size="${esc(s)}">${esc(s)}</button>`;
    }).join('');

    updateModalStockUI();

    const retNote = document.getElementById('pm-return-note');
    if (retNote) {
      if (Number(p.price || 0) <= 3000) {
        retNote.innerHTML = '✓ <strong>7-Day Easy Return &amp; Size Exchange</strong> eligible (items up to ₹3,000). <a href="refund-policy.html">View Return Policy</a>';
      } else {
        retNote.innerHTML = '✦ <strong>Couture Policy (Above ₹3,000):</strong> Exchange / replacement applicable on damaged or wrong item within 48 hrs. <a href="refund-policy.html">Read Policy</a>';
      }
    }

    document.getElementById('size-guide-box').hidden = true;
    document.getElementById('pm-media-stage').classList.remove('is-zoomed');
    addRecentlyViewed(p.id);
    openOverlay('product-modal');
    loadProductReviews(p.id);
  }

  function openReviewModal(productId, name = '', img = '') {
    if (!state.customer) {
      openAuthModal('Please sign in to review your delivered outfit.', 'signin', 'orders');
      return;
    }
    const prod = state.products.find((p) => String(p.id) === String(productId));
    const finalName = name || (prod && prod.name) || 'Tadko Chhayo Outfit';
    const finalImg = img || (prod && getProductImages(prod)[0]) || 'assets/products/sindoor-kurta-1.jpg';
    state.reviewTarget = { id: Number(productId), name: finalName, image: finalImg };
    state.pendingReviewPhoto = '';

    const imgEl = document.getElementById('rev-modal-img');
    const titleEl = document.getElementById('rev-modal-prod-name');
    if (imgEl) imgEl.src = finalImg;
    if (titleEl) titleEl.textContent = finalName;
    const revErr = document.getElementById('pm-review-error');
    if (revErr) revErr.hidden = true;
    const revComment = document.getElementById('pm-review-comment');
    if (revComment) revComment.value = '';
    const revWrap = document.getElementById('pm-review-photo-wrap');
    if (revWrap) revWrap.hidden = true;
    const revInp = document.getElementById('pm-review-photo');
    if (revInp) revInp.value = '';
    setReviewStars(5);
    openOverlay('review-modal');
  }

  function setReviewStars(val) {
    const num = Math.max(1, Math.min(5, Number(val || 5)));
    const hiddenInp = document.getElementById('pm-review-rating');
    const lbl = document.getElementById('pm-review-star-label');
    if (hiddenInp) hiddenInp.value = String(num);
    if (lbl) lbl.textContent = `${num} / 5 Star${num === 1 ? '' : 's'}`;
    document.querySelectorAll('#pm-review-stars [data-rev-star]').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.revStar) <= num);
    });
  }

  function compressReviewPhoto(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxW = 420;
          const scale = Math.min(1, maxW / img.width);
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.76));
        };
        img.onerror = () => reject(new Error('Invalid image file'));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });
  }

  async function loadProductReviews(productId) {
    const listEl = document.getElementById('pm-reviews-list');
    const avgEl = document.getElementById('pm-reviews-avg');
    const cntEl = document.getElementById('pm-reviews-count');
    const bdEl = document.getElementById('pm-reviews-breakdown');
    if (!listEl) return;
    listEl.innerHTML = '<p class="my-orders-empty">Loading reviews...</p>';
    if (bdEl) bdEl.hidden = true;
    try {
      const data = await window.TadkoAPI.getProductReviews(productId);
      const reviews = Array.isArray(data.reviews) ? data.reviews : [];
      if (avgEl) avgEl.textContent = reviews.length ? `${data.avgRating} / 5 ★` : '0 / 5 ★';
      if (cntEl) cntEl.textContent = reviews.length ? `(${reviews.length} verified review${reviews.length === 1 ? '' : 's'})` : 'No reviews yet';

      if (bdEl) {
        if (reviews.length) {
          const bd = data.breakdown || {};
          bdEl.hidden = false;
          bdEl.innerHTML = [5, 4, 3, 2, 1].map((star) => {
            const count = Number(bd[star] != null ? bd[star] : reviews.filter((r) => Math.round(r.rating) === star).length);
            const pct = reviews.length ? Math.round((count / reviews.length) * 100) : 0;
            return `
              <div class="rev-bd-row">
                <span>${star} ★</span>
                <div class="rev-bd-track"><div class="rev-bd-fill" style="width:${pct}%"></div></div>
                <span>${count}</span>
              </div>
            `;
          }).join('');
        } else {
          bdEl.hidden = true;
        }
      }

      if (!reviews.length) {
        listEl.innerHTML = '<p class="my-orders-empty">No customer reviews yet. Verified buyers can rate &amp; upload photos from Order History once delivered.</p>';
        return;
      }
      listEl.innerHTML = reviews.map((r) => {
        const stars = '★'.repeat(Math.max(1, Math.min(5, Number(r.rating || 5)))) + '☆'.repeat(Math.max(0, 5 - Number(r.rating || 5)));
        const dt = r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
        return `
          <div class="rev-card">
            <div class="rev-card-head">
              <strong>${esc(r.customerName)}</strong>
              <span>${esc(dt)}</span>
            </div>
            <div class="rev-card-stars" aria-label="${esc(r.rating)} out of 5 stars">${stars}</div>
            <div class="rev-card-body">
              <p>${esc(r.comment)}</p>
              ${r.photoData ? `<img src="${esc(r.photoData)}" alt="Customer photo" class="rev-photo-thumb" loading="lazy" />` : ''}
            </div>
          </div>
        `;
      }).join('');
    } catch (_) {
      listEl.innerHTML = '<p class="my-orders-empty">Could not load reviews right now.</p>';
    }
  }

  // =========================================================
  // Bag, Wishlist & WhatsApp
  // =========================================================
  function addToBag(productId, size) {
    const p = state.products.find((item) => String(item.id) === String(productId));
    if (!p) return;
    const chosenSize = size || (p.sizes && p.sizes[0]) || 'Free Size';
    const availStock = getSizeStock(p, chosenSize);
    if (p.availability === 'out_of_stock' || availStock <= 0) {
      showToast(`Sorry, ${p.name} (${chosenSize}) is currently out of stock.`);
      return;
    }
    const existing = state.bag.find((item) => String(item.productId) === String(p.id) && item.size === chosenSize);
    if (existing) {
      if (existing.qty + 1 > availStock) {
        showToast(`Only ${availStock} piece(s) available in size ${chosenSize}.`);
        return;
      }
      existing.qty += 1;
    } else {
      state.bag.push({
        productId: p.id,
        name: p.name,
        price: p.price,
        image: getProductImages(p)[0],
        size: chosenSize,
        qty: 1
      });
    }
    saveJson(BAG_KEY, state.bag);
    updateCounts();
    showToast(`Added ${p.name} (${chosenSize}) to bag`);
  }

  function toggleWishlist(productId) {
    const idNum = Number(productId);
    if (state.wishlist.includes(idNum)) {
      state.wishlist = state.wishlist.filter((id) => id !== idNum);
      showToast('Removed from wishlist');
    } else {
      state.wishlist.push(idNum);
      showToast('Saved to wishlist');
    }
    saveJson(WISH_KEY, state.wishlist);
    updateCounts();
    renderCatalog();
    renderNewArrivals();
    if (!document.getElementById('wishlist-drawer').hidden) renderWishlistDrawer();
  }

  function openWhatsAppForProduct(productId, size) {
    const p = state.products.find((item) => String(item.id) === String(productId));
    if (!p) return;
    const num = (state.settings.whatsappNumber || '916356095706').replace(/\D/g, '');
    const customerNote = state.customer ? `\n• Customer: ${state.customer.name} (${state.customer.phone})` : '';
    const text = encodeURIComponent(
      `Namaste Tadko Chhayo! I would like to order:\n• ${p.name} (SKU: ${p.sku})\n• Size: ${size || 'M'}\n• Price: ${formatINR(p.price)}${customerNote}\nFrom tadkochhayo.com`
    );
    window.open(`https://wa.me/${num}?text=${text}`, '_blank', 'noopener');
  }

  function updateCounts() {
    const bagCount = state.bag.reduce((sum, item) => sum + item.qty, 0);
    const wishCount = state.wishlist.length;
    document.getElementById('bag-count').textContent = String(bagCount);
    document.getElementById('wishlist-count').textContent = String(wishCount);
    const ddBag = document.getElementById('dd-bag-count');
    const ddWish = document.getElementById('dd-wish-count');
    const hubBag = document.getElementById('hub-bag-count');
    const hubWish = document.getElementById('hub-wish-count');
    const mobBag = document.getElementById('mob-bag-count');
    const mobWish = document.getElementById('mob-wish-count');
    if (ddBag) ddBag.textContent = String(bagCount);
    if (ddWish) ddWish.textContent = String(wishCount);
    if (hubBag) hubBag.textContent = String(bagCount);
    if (hubWish) hubWish.textContent = String(wishCount);
    if (mobBag) mobBag.textContent = String(bagCount);
    if (mobWish) mobWish.textContent = String(wishCount);
  }

  function renderWishlistDrawer() {
    const box = document.getElementById('wishlist-items');
    const items = state.products.filter((p) => state.wishlist.includes(Number(p.id)));
    if (items.length === 0) {
      box.innerHTML = '<p style="color:var(--ink-muted);text-align:center;padding:32px 10px;">Your wishlist is empty. Tap the heart icon on any piece you love.</p>';
      return;
    }
    box.innerHTML = items.map((p) => `
      <div class="bag-item">
        <img src="${esc(getProductImages(p)[0])}" alt="${esc(p.name)}" />
        <div>
          <div class="bag-item-title">${esc(p.name)}</div>
          <div class="bag-item-meta">${formatINR(p.price)} • ${esc(p.fabric || '')}</div>
          <div class="bag-item-actions">
            <button type="button" class="btn-outline-maroon" style="padding:5px 12px;font-size:0.76rem;" data-wish-add="${esc(p.id)}">Add to Bag</button>
            <button type="button" class="remove-link" data-wish-remove="${esc(p.id)}">Remove</button>
          </div>
        </div>
      </div>
    `).join('');
  }

  function getBagTotals() {
    const subtotal = state.bag.reduce((sum, item) => sum + item.price * item.qty, 0);
    let discount = 0;
    if (state.appliedPromo && subtotal > 0) {
      discount = Math.round((subtotal * state.appliedPromo.pct) / 100);
    }
    const afterDisc = Math.max(0, subtotal - discount);
    const freeThreshold = Number(state.settings.freeShippingAbove || 1999);
    const shipping = subtotal === 0 || afterDisc >= freeThreshold ? 0 : Number(state.settings.shippingFee || 99);
    const total = afterDisc + shipping;
    return { subtotal, discount, shipping, total };
  }

  function renderBagDrawer() {
    const itemsEl = document.getElementById('bag-items');
    const itemsView = document.getElementById('bag-items-view');
    const checkoutForm = document.getElementById('checkout-form');
    const successView = document.getElementById('order-success-view');

    itemsView.hidden = false;
    checkoutForm.hidden = true;
    successView.hidden = true;

    if (state.bag.length === 0) {
      itemsEl.innerHTML = '<p style="color:var(--ink-muted);text-align:center;padding:28px 10px;">Your royal shopping bag is empty.</p>';
      document.getElementById('promo-row').hidden = true;
      document.getElementById('bag-summary').hidden = true;
      document.getElementById('proceed-checkout-btn').hidden = true;
      return;
    }

    document.getElementById('promo-row').hidden = false;
    document.getElementById('bag-summary').hidden = false;
    document.getElementById('proceed-checkout-btn').hidden = false;

    itemsEl.innerHTML = state.bag.map((item, idx) => `
      <div class="bag-item">
        <img src="${esc(item.image)}" alt="${esc(item.name)}" />
        <div>
          <div class="bag-item-title">${esc(item.name)}</div>
          <div class="bag-item-meta">Size: ${esc(item.size)} • ${formatINR(item.price)}</div>
          <div class="bag-item-actions">
            <div class="qty-box">
              <button type="button" data-qty-delta="-1" data-bag-idx="${idx}">−</button>
              <span>${item.qty}</span>
              <button type="button" data-qty-delta="1" data-bag-idx="${idx}">+</button>
            </div>
            <button type="button" class="remove-link" data-bag-remove="${idx}">Remove</button>
          </div>
        </div>
      </div>
    `).join('');

    const totals = getBagTotals();
    document.getElementById('sum-subtotal').textContent = formatINR(totals.subtotal);
    const discRow = document.getElementById('sum-discount-row');
    if (totals.discount > 0) {
      discRow.hidden = false;
      document.getElementById('sum-discount').textContent = `-${formatINR(totals.discount)}`;
    } else {
      discRow.hidden = true;
    }
    document.getElementById('sum-shipping').textContent = totals.shipping === 0 ? 'FREE' : formatINR(totals.shipping);
    document.getElementById('sum-total').textContent = formatINR(totals.total);
    document.getElementById('checkout-total-display').textContent = formatINR(totals.total);
  }

  // =========================================================
  // Overlays & Events
  // =========================================================
  function closeAllOverlays() {
    document.getElementById('backdrop').hidden = true;
    document.getElementById('product-modal').hidden = true;
    document.getElementById('auth-modal').hidden = true;
    const storyModal = document.getElementById('story-modal');
    if (storyModal) storyModal.hidden = true;
    const invModal = document.getElementById('cust-invoice-modal');
    if (invModal) invModal.hidden = true;
    const revModal = document.getElementById('review-modal');
    if (revModal) revModal.hidden = true;
    closeAccountDropdown();
    document.getElementById('wishlist-drawer').hidden = true;
    document.getElementById('bag-drawer').hidden = true;
    const mobDrawer = document.getElementById('mobile-drawer');
    if (mobDrawer) mobDrawer.hidden = true;
    const mobBtn = document.getElementById('mobile-nav-btn');
    if (mobBtn) {
      mobBtn.classList.remove('is-open');
      mobBtn.setAttribute('aria-expanded', 'false');
    }
    document.getElementById('filter-sidebar').classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function openOverlay(id) {
    closeAllOverlays();
    document.getElementById('backdrop').hidden = false;
    const target = document.getElementById(id);
    if (target.classList.contains('filter-sidebar')) {
      target.classList.add('is-open');
    } else {
      target.hidden = false;
    }
    document.body.style.overflow = 'hidden';
  }

  function syncCheckboxes() {
    document.querySelectorAll('input[data-filter]').forEach((cb) => {
      const key = cb.dataset.filter;
      cb.checked = (state.filters[key] || []).includes(cb.value);
    });
  }

  function syncSizeChips() {
    document.querySelectorAll('.size-filter-chip').forEach((btn) => {
      btn.classList.toggle('is-active', state.filters.sizes.includes(btn.dataset.size));
    });
  }

  function resetAllFilters() {
    state.filters = {
      category: 'all',
      availability: [],
      sizes: [],
      priceRange: 'all',
      fabrics: [],
      colors: [],
      occasions: [],
      search: ''
    };
    document.getElementById('search-input').value = '';
    const allPrice = document.querySelector('input[name="priceRange"][value="all"]');
    if (allPrice) allPrice.checked = true;
    renderNavAndCategories();
    renderNewArrivals();
    renderDynamicFilterOptions();
    syncCheckboxes();
    syncSizeChips();
    renderCatalog();
  }

  function bindEvents() {
    document.getElementById('backdrop').addEventListener('click', closeAllOverlays);
    document.getElementById('pm-close').addEventListener('click', closeAllOverlays);
    document.getElementById('auth-close').addEventListener('click', closeAllOverlays);
    document.getElementById('story-close')?.addEventListener('click', closeAllOverlays);
    document.getElementById('know-more-story-btn')?.addEventListener('click', () => openOverlay('story-modal'));
    document.getElementById('story-shop-btn')?.addEventListener('click', () => {
      closeAllOverlays();
      document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
    });
    document.getElementById('explore-festive-btn')?.addEventListener('click', () => {
      resetAllFilters();
      state.filters.occasions = ['Festive'];
      syncCheckboxes();
      renderCatalog();
      document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
    });
    document.getElementById('nav-best-sellers')?.addEventListener('click', (e) => {
      e.preventDefault();
      state.sort = 'discount';
      const sortEl = document.getElementById('sort-select');
      if (sortEl) sortEl.value = 'discount';
      renderCatalog();
      document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
    });
    document.getElementById('newsletter-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('newsletter-email');
      if (!input || !input.value.trim()) return;
      showToast('Thank you for subscribing to Tadko Chhayo Royal Updates!');
      input.value = '';
    });
    document.getElementById('refresh-my-orders-btn')?.addEventListener('click', loadMyOrders);
    document.getElementById('clear-recent-btn')?.addEventListener('click', () => {
      state.recentIds = [];
      saveJson(RECENT_KEY, []);
      renderRecentlyViewed();
    });
    document.getElementById('quick-filter-pills')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-qfilter]');
      if (!btn) return;
      document.querySelectorAll('#quick-filter-pills .qf-pill').forEach((b) => b.classList.toggle('is-active', b === btn));
      const mode = btn.dataset.qfilter;
      resetAllFilters();
      if (mode === 'ready') {
        state.filters.availability = ['in_stock'];
      } else if (mode === 'under2999') {
        state.filters.priceRange = '0-2999';
        const rad = document.querySelector('input[name="priceRange"][value="0-2999"]');
        if (rad) rad.checked = true;
      } else if (mode === 'bridal') {
        state.filters.occasions = ['Wedding & Bridal'];
      } else if (mode === 'haldi') {
        state.filters.occasions = ['Haldi & Mehendi'];
      } else if (mode === 'festive') {
        state.filters.occasions = ['Festive'];
      }
      syncCheckboxes();
      renderCatalog();
    });
    document.getElementById('close-wishlist').addEventListener('click', closeAllOverlays);
    document.getElementById('close-bag').addEventListener('click', closeAllOverlays);
    document.getElementById('close-filter-btn').addEventListener('click', closeAllOverlays);
    document.getElementById('drawer-apply-btn').addEventListener('click', closeAllOverlays);

    document.getElementById('mobile-nav-btn').addEventListener('click', () => {
      const mobBtn = document.getElementById('mobile-nav-btn');
      const mobDrawer = document.getElementById('mobile-drawer');
      if (mobDrawer && !mobDrawer.hidden) {
        closeAllOverlays();
        return;
      }
      openOverlay('mobile-drawer');
      if (mobBtn) {
        mobBtn.classList.add('is-open');
        mobBtn.setAttribute('aria-expanded', 'true');
      }
    });
    document.getElementById('mobile-search-btn')?.addEventListener('click', () => {
      const box = document.getElementById('header-search-box');
      const btn = document.getElementById('mobile-search-btn');
      const inp = document.getElementById('search-input');
      if (!box) return;
      const willOpen = !box.classList.contains('is-open');
      box.classList.toggle('is-open', willOpen);
      if (btn) btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      if (willOpen && inp) setTimeout(() => inp.focus(), 60);
    });
    document.getElementById('close-mobile-drawer')?.addEventListener('click', closeAllOverlays);
    document.getElementById('mob-account-btn')?.addEventListener('click', () => {
      state.pendingAction = null;
      openAuthModal('Sign in or create a Tadko Chhayo account.', 'signup');
    });
    document.getElementById('mob-best-sellers')?.addEventListener('click', (e) => {
      e.preventDefault();
      closeAllOverlays();
      state.sort = 'discount';
      const sortEl = document.getElementById('sort-select');
      if (sortEl) sortEl.value = 'discount';
      renderCatalog();
      document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
    });
    document.querySelectorAll('[data-mob-close]').forEach((el) => {
      el.addEventListener('click', () => closeAllOverlays());
    });

    document.getElementById('mobile-filter-open').addEventListener('click', () => {
      openOverlay('filter-sidebar');
    });

    document.getElementById('hero-kurtas-btn').addEventListener('click', () => {
      setCategory('kurtis', true);
    });

    document.getElementById('view-all-cat-btn').addEventListener('click', () => {
      setCategory('all', true);
    });

    // Account & Auth Modal Events
    document.getElementById('header-signup-btn')?.addEventListener('click', () => {
      state.pendingAction = null;
      openAuthModal('Create your Tadko Chhayo Women Ethnic Wear account.', 'signup');
    });
    document.getElementById('account-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const dd = document.getElementById('account-dropdown');
      const btn = document.getElementById('account-btn');
      if (!dd) {
        openAuthModal();
        return;
      }
      const willOpen = dd.hidden;
      dd.hidden = !willOpen;
      btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#account-menu-wrap')) closeAccountDropdown();
    });

    document.getElementById('account-dropdown')?.addEventListener('click', (e) => {
      const item = e.target.closest('[data-acct-action]');
      if (!item) return;
      const act = item.dataset.acctAction;
      closeAccountDropdown();
      state.pendingAction = null;
      if (act === 'cart') {
        renderBagDrawer();
        openOverlay('bag-drawer');
      } else if (act === 'wishlist') {
        renderWishlistDrawer();
        openOverlay('wishlist-drawer');
      } else if (act === 'orders' || act === 'addresses' || act === 'profile') {
        openAuthModal('', 'signin', act);
      } else if (act === 'signout') {
        document.getElementById('customer-signout-btn')?.click();
      }
    });

    document.getElementById('hub-open-cart-btn')?.addEventListener('click', () => {
      renderBagDrawer();
      openOverlay('bag-drawer');
    });
    document.getElementById('hub-open-wish-btn')?.addEventListener('click', () => {
      renderWishlistDrawer();
      openOverlay('wishlist-drawer');
    });
    document.getElementById('mob-open-cart-btn')?.addEventListener('click', () => {
      renderBagDrawer();
      openOverlay('bag-drawer');
    });
    document.getElementById('mob-open-wish-btn')?.addEventListener('click', () => {
      renderWishlistDrawer();
      openOverlay('wishlist-drawer');
    });

    // Product Review Events (Stars, Description & Photo Upload)
    document.getElementById('pm-review-stars')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rev-star]');
      if (btn) setReviewStars(btn.dataset.revStar);
    });
    document.getElementById('pm-review-photo')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const dataUrl = await compressReviewPhoto(file);
        state.pendingReviewPhoto = dataUrl;
        const wrap = document.getElementById('pm-review-photo-wrap');
        const img = document.getElementById('pm-review-photo-preview');
        if (img) img.src = dataUrl;
        if (wrap) wrap.hidden = false;
      } catch (err) {
        showToast(err.message || 'Could not load image');
      }
    });
    document.getElementById('pm-review-photo-clear')?.addEventListener('click', () => {
      state.pendingReviewPhoto = '';
      const wrap = document.getElementById('pm-review-photo-wrap');
      const inp = document.getElementById('pm-review-photo');
      if (wrap) wrap.hidden = true;
      if (inp) inp.value = '';
    });
    document.getElementById('pm-reviews-list')?.addEventListener('click', (e) => {
      const img = e.target.closest('.rev-photo-thumb');
      if (img) img.classList.toggle('is-expanded');
    });
    document.getElementById('pm-review-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.reviewTarget || !state.reviewTarget.id) return;
      const errEl = document.getElementById('pm-review-error');
      const btn = document.getElementById('pm-review-submit');
      if (errEl) errEl.hidden = true;
      const rating = Number(document.getElementById('pm-review-rating')?.value || 5);
      const comment = String(document.getElementById('pm-review-comment')?.value || '').trim();
      if (comment.length < 3) {
        if (errEl) {
          errEl.textContent = 'Please write a short review description.';
          errEl.hidden = false;
        }
        return;
      }
      if (!state.customer) {
        openAuthModal('Please sign in to submit your review.', 'signin', 'orders');
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Submitting...';
      try {
        await window.TadkoAPI.submitProductReview({
          productId: state.reviewTarget.id,
          rating,
          comment,
          photoData: state.pendingReviewPhoto || ''
        });
        const prod = state.products.find((p) => Number(p.id) === Number(state.reviewTarget.id));
        if (prod) {
          const prevCnt = Number(prod.reviewCount || 0);
          const prevAvg = Number(prod.avgRating || 0);
          const nextCnt = prevCnt + 1;
          prod.reviewCount = nextCnt;
          prod.avgRating = Number((((prevAvg * prevCnt) + rating) / nextCnt).toFixed(1));
          renderNewArrivals();
          renderCatalog();
        }
        document.getElementById('pm-review-comment').value = '';
        state.pendingReviewPhoto = '';
        document.getElementById('pm-review-photo-wrap').hidden = true;
        document.getElementById('pm-review-photo').value = '';
        setReviewStars(5);
        closeAllOverlays();
        openAuthModal('', 'signin', 'orders');
        showToast('Thank you! Your review has been posted.');
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message || 'Could not submit review.';
          errEl.hidden = false;
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Submit Review';
      }
    });
    document.getElementById('account-hub-tabs')?.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-hub-tab]');
      if (tab) switchHubTab(tab.dataset.hubTab);
    });
    document.getElementById('cust-inv-close')?.addEventListener('click', closeAllOverlays);
    document.getElementById('cust-inv-print-btn')?.addEventListener('click', () => window.print());
    document.getElementById('my-orders-list')?.addEventListener('click', (e) => {
      const revBtn = e.target.closest('[data-review-prod]');
      if (revBtn) {
        openReviewModal(revBtn.dataset.reviewProd, revBtn.dataset.revName, revBtn.dataset.revImg);
        return;
      }
      const trkBtn = e.target.closest('[data-track-order]');
      if (trkBtn) {
        const orderId = trkBtn.dataset.trackOrder;
        const idInput = document.getElementById('track-order-id');
        if (idInput) idInput.value = orderId;
        runTrackOrderLookup(orderId);
        document.getElementById('rail-tracker-stage')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return;
      }
      const invBtn = e.target.closest('[data-cust-invoice]');
      if (invBtn) openCustomerInvoice(invBtn.dataset.custInvoice);
    });
    document.getElementById('review-modal-close')?.addEventListener('click', closeAllOverlays);

    // Embedded Track Order inside Order History + Order Success link
    document.getElementById('success-track-order-btn')?.addEventListener('click', () => {
      openTrackOrderModal(state.lastPlacedOrderId || '');
    });
    document.getElementById('track-order-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('track-order-id')?.value.trim() || '';
      runTrackOrderLookup(id);
    });

    wirePincodeLookup({
      pinInput: document.getElementById('sa-pincode'),
      verifyBtn: document.getElementById('sa-verify-pin-btn'),
      postSelect: document.getElementById('sa-post-office'),
      districtInput: document.getElementById('sa-district'),
      stateInput: document.getElementById('sa-state'),
      statusEl: document.getElementById('sa-pin-status')
    });

    wirePincodeLookup({
      pinInput: document.getElementById('co-pincode'),
      verifyBtn: document.getElementById('co-verify-pin-btn'),
      postSelect: document.getElementById('co-post-office'),
      districtInput: document.getElementById('co-district'),
      stateInput: document.getElementById('co-state'),
      statusEl: document.getElementById('co-pin-status')
    });

    document.getElementById('sa-new-btn')?.addEventListener('click', () => openSavedAddressForm(null));
    document.getElementById('sa-cancel-btn')?.addEventListener('click', () => {
      document.getElementById('saved-address-form').hidden = true;
    });
    document.getElementById('sa-order-for')?.addEventListener('change', (e) => {
      if (e.target.value === 'self' && state.customer) {
        document.getElementById('sa-name').value = state.customer.name || '';
        document.getElementById('sa-phone').value = state.customer.phone || '';
      } else if (e.target.value === 'other') {
        document.getElementById('sa-name').value = '';
        document.getElementById('sa-phone').value = '';
      }
    });

    document.getElementById('saved-addresses-list')?.addEventListener('click', async (e) => {
      if (!state.customer) return;
      const list = [...(state.customer.savedAddresses || [])];
      const editBtn = e.target.closest('[data-edit-addr]');
      if (editBtn) {
        const found = list.find((a) => String(a.id) === String(editBtn.dataset.editAddr));
        if (found) openSavedAddressForm(found);
        return;
      }
      const defBtn = e.target.closest('[data-default-addr]');
      if (defBtn) {
        const updated = list.map((a) => ({ ...a, isDefault: String(a.id) === String(defBtn.dataset.defaultAddr) }));
        try {
          state.customer = await window.TadkoAPI.saveCustomerAddresses(updated);
          renderSavedAddressesList();
          showToast('Default delivery address updated');
        } catch (err) {
          showToast(err.message || 'Could not update address');
        }
        return;
      }
      const delBtn = e.target.closest('[data-del-addr]');
      if (delBtn && confirm('Remove this saved address?')) {
        const updated = list.filter((a) => String(a.id) !== String(delBtn.dataset.delAddr));
        try {
          state.customer = await window.TadkoAPI.saveCustomerAddresses(updated);
          renderSavedAddressesList();
          showToast('Address removed');
        } catch (err) {
          showToast(err.message || 'Could not delete address');
        }
      }
    });

    document.getElementById('saved-address-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.customer) return;
      const f = e.target;
      const name = String(f.recipientName.value || '').trim().replace(/\s+/g, ' ');
      const phone = String(f.phone.value || '').replace(/\D/g, '');
      const altPhone = String(f.altPhone.value || '').replace(/\D/g, '');
      const pincode = String(f.pincode.value || '').replace(/\D/g, '');
      if (name.length < 2 || !/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(name)) {
        showToast('Recipient name must contain letters/words only.');
        return;
      }
      if (!/^\d{10}$/.test(phone)) {
        showToast('Mobile number must be 10 digits.');
        return;
      }
      if (!/^\d{10}$/.test(altPhone)) {
        showToast('Alternate mobile number (10 digits) is required.');
        return;
      }
      if (!/^\d{6}$/.test(pincode) || !f.postOffice.value || !f.flatNo.value.trim() || !f.societyName.value.trim() || !f.landmark.value.trim() || !f.district.value.trim() || !f.state.value.trim()) {
        showToast('All delivery address fields and verified PIN code are required.');
        return;
      }

      const id = f.id.value || `addr_${Date.now()}`;
      const isDefault = f.isDefault.checked;
      const newObj = {
        id,
        label: f.label.value || 'Home',
        orderFor: f.orderFor.value === 'other' ? 'other' : 'self',
        recipientName: name,
        phone,
        altPhone,
        flatNo: f.flatNo.value.trim(),
        societyName: f.societyName.value.trim(),
        landmark: f.landmark.value.trim(),
        postOffice: f.postOffice.value.trim(),
        district: f.district.value.trim(),
        state: f.state.value.trim(),
        pincode,
        isDefault
      };

      let list = [...(state.customer.savedAddresses || [])];
      if (isDefault) list = list.map((a) => ({ ...a, isDefault: false }));
      const idx = list.findIndex((a) => String(a.id) === String(id));
      if (idx >= 0) list[idx] = newObj;
      else list.unshift(newObj);

      const btn = document.getElementById('sa-save-btn');
      btn.disabled = true;
      btn.textContent = 'Saving...';
      try {
        state.customer = await window.TadkoAPI.saveCustomerAddresses(list);
        f.hidden = true;
        renderSavedAddressesList();
        showToast('Delivery address saved!');
      } catch (err) {
        showToast(err.message || 'Could not save address');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save Address';
      }
    });

    document.getElementById('edit-profile-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('ep-error');
      const btn = document.getElementById('ep-save-btn');
      errEl.hidden = true;
      const name = String(document.getElementById('ep-name').value || '').trim().replace(/\s+/g, ' ');
      const phone = String(document.getElementById('ep-phone').value || '').replace(/\D/g, '');
      if (name.length < 2 || !/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(name)) {
        errEl.textContent = 'Full Name must contain letters/words only.';
        errEl.hidden = false;
        return;
      }
      if (!/^\d{10}$/.test(phone)) {
        errEl.textContent = 'Mobile number must be exactly 10 digits.';
        errEl.hidden = false;
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Saving...';
      try {
        state.customer = await window.TadkoAPI.updateCustomerProfile({ name, phone });
        updateAccountUI();
        document.getElementById('profile-avatar').textContent = (state.customer.name || 'T')[0].toUpperCase();
        document.getElementById('profile-name').textContent = state.customer.name;
        document.getElementById('profile-phone').textContent = state.customer.phone;
        showToast('Profile updated successfully!');
      } catch (err) {
        errEl.textContent = err.message || 'Could not update profile';
        errEl.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save Profile Changes';
      }
    });

    document.getElementById('co-order-for-pills')?.addEventListener('change', (e) => {
      const radio = e.target.closest('input[name="orderFor"]');
      if (!radio) return;
      document.querySelectorAll('#co-order-for-pills .of-pill').forEach((lbl) => {
        lbl.classList.toggle('is-active', lbl.contains(radio));
      });
      const form = document.getElementById('checkout-form');
      const nameLabel = document.getElementById('co-name-label');
      if (radio.value === 'self' && state.customer) {
        if (nameLabel) nameLabel.textContent = 'Full Name *';
        form.customerName.value = state.customer.name || '';
        form.phone.value = state.customer.phone || '';
      } else {
        if (nameLabel) nameLabel.textContent = 'Recipient Full Name *';
        form.customerName.value = '';
        form.phone.value = '';
      }
    });

    document.getElementById('co-saved-chips')?.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-use-saved-addr]');
      if (!chip || !state.customer) return;
      document.querySelectorAll('#co-saved-chips .co-saved-chip').forEach((c) => c.classList.toggle('is-selected', c === chip));
      const found = (state.customer.savedAddresses || []).find((a) => String(a.id) === String(chip.dataset.useSavedAddr));
      if (found) applyAddressToCheckout(found);
    });
    document.getElementById('footer-account-link').addEventListener('click', (e) => {
      e.preventDefault();
      state.pendingAction = null;
      openAuthModal();
    });
    document.getElementById('footer-bag-link').addEventListener('click', (e) => {
      e.preventDefault();
      renderBagDrawer();
      openOverlay('bag-drawer');
    });

    document.getElementById('switch-to-signin-btn')?.addEventListener('click', () => switchAuthTab('signin'));
    document.getElementById('switch-to-signup-btn')?.addEventListener('click', () => switchAuthTab('signup'));
    document.getElementById('forgot-password-btn')?.addEventListener('click', () => switchAuthTab('forgot'));
    document.getElementById('forgot-back-signin-btn')?.addEventListener('click', () => switchAuthTab('signin'));

    let pendingResetEmail = '';
    document.getElementById('customer-forgot-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('forgot-error');
      const btn = document.getElementById('forgot-send-otp-btn');
      errEl.hidden = true;
      const email = String(document.getElementById('forgot-email-input').value || '').trim();
      btn.disabled = true;
      btn.textContent = 'Sending OTP...';
      try {
        await window.TadkoAPI.sendResetOtp(email);
        pendingResetEmail = email;
        document.getElementById('forgot-otp-status').innerHTML =
          `A 6-digit password reset OTP has been sent to <strong>${esc(email)}</strong>.`;
        document.getElementById('forgot-step-1').hidden = true;
        document.getElementById('forgot-step-2').hidden = false;
        document.getElementById('forgot-otp-input').value = '';
        document.getElementById('forgot-new-password').value = '';
      } catch (err) {
        errEl.textContent = err.message || 'Could not send reset OTP.';
        errEl.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Send Reset OTP';
      }
    });

    document.getElementById('forgot-verify-btn')?.addEventListener('click', async () => {
      const errEl = document.getElementById('forgot-reset-error');
      const btn = document.getElementById('forgot-verify-btn');
      errEl.hidden = true;
      const otp = String(document.getElementById('forgot-otp-input').value || '').trim();
      const newPassword = String(document.getElementById('forgot-new-password').value || '');
      if (!/^\d{6}$/.test(otp)) {
        errEl.textContent = 'Please enter the 6-digit OTP.';
        errEl.hidden = false;
        return;
      }
      if (newPassword.length < 10) {
        errEl.textContent = 'New password must be at least 10 characters.';
        errEl.hidden = false;
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Resetting Password...';
      try {
        const ver = await window.TadkoAPI.verifyResetOtp({ email: pendingResetEmail, otp });
        const user = await window.TadkoAPI.resetPassword({
          email: pendingResetEmail,
          newPassword,
          resetToken: ver.resetToken
        });
        state.customer = user;
        updateAccountUI();
        closeAllOverlays();
        showToast(`Password reset! Welcome back, ${user.name.split(' ')[0]}!`);
      } catch (err) {
        errEl.textContent = err.message || 'Could not reset password.';
        errEl.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Verify OTP & Reset Password';
      }
    });

    document.getElementById('show-mobile-otp-login')?.addEventListener('click', () => {
      const panel = document.getElementById('mobile-otp-login-panel');
      panel.hidden = !panel.hidden;
      document.getElementById('login-otp-error').hidden = true;
    });
    document.getElementById('login-send-otp-btn')?.addEventListener('click', async () => {
      const identifier = String(document.getElementById('login-otp-identifier').value || '').trim();
      const channel = document.getElementById('login-otp-channel').value;
      const err = document.getElementById('login-otp-error');
      const btn = document.getElementById('login-send-otp-btn');
      err.hidden = true;
      if (!identifier) { err.textContent = 'Enter your registered mobile number or email.'; err.hidden = false; return; }
      btn.disabled = true; btn.textContent = 'Sending OTP...';
      try {
        const result = await window.TadkoAPI.sendLoginOtp({ identifier, channel });
        document.getElementById('login-otp-status').textContent = `OTP sent to ${result.destination}. It expires in 5 minutes.`;
        document.getElementById('login-otp-verify-panel').hidden = false;
      } catch (error) { err.textContent = error.message || 'Could not send OTP.'; err.hidden = false; }
      finally { btn.disabled = false; btn.textContent = 'Resend / Send Login OTP'; }
    });
    document.getElementById('login-verify-otp-btn')?.addEventListener('click', async () => {
      const identifier = String(document.getElementById('login-otp-identifier').value || '').trim();
      const otp = String(document.getElementById('login-otp-code').value || '').trim();
      const err = document.getElementById('login-otp-error');
      const btn = document.getElementById('login-verify-otp-btn');
      err.hidden = true;
      if (!/^\d{6}$/.test(otp)) { err.textContent = 'Enter the 6-digit OTP.'; err.hidden = false; return; }
      btn.disabled = true; btn.textContent = 'Verifying...';
      try {
        const user = await window.TadkoAPI.verifyLoginOtp({ identifier, otp });
        state.customer = user; updateAccountUI();
        const pending = state.pendingAction; state.pendingAction = null;
        closeAllOverlays(); showToast(`Welcome back, ${user.name.split(' ')[0]}!`);
        if (pending) executeCustomerAction(pending);
      } catch (error) { err.textContent = error.message || 'OTP verification failed.'; err.hidden = false; }
      finally { btn.disabled = false; btn.textContent = 'Verify & Sign In'; }
    });

    document.getElementById('customer-signin-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('signin-error');
      const btn = document.getElementById('signin-submit-btn');
      errEl.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Signing in...';
      const fd = new FormData(e.target);
      const identifier = String(fd.get('email') || '').trim();
      const password = String(fd.get('password') || '');

      try {
        const result = await window.TadkoAPI.customerSignin({ email: identifier, password });
        if (result && result.isAdmin) {
          window.location.href = 'admin.html';
          return;
        }
        const user = result.user;
        state.customer = user;
        updateAccountUI();
        const pending = state.pendingAction;
        state.pendingAction = null;
        closeAllOverlays();
        showToast(`Welcome back, ${user.name.split(' ')[0]}!`);
        if (pending) executeCustomerAction(pending);
      } catch (err) {
        errEl.textContent = err.message || 'Invalid Email ID or Password';
        errEl.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Sign In';
      }
    });

    // Live validation on Sign Up Name (words/letters only), Mobile (exact 10 digits), and Email (lowercase only)
    const signupNameInput = document.getElementById('signup-name-input');
    const signupNameHint = document.getElementById('signup-name-hint');
    if (signupNameInput && signupNameHint) {
      signupNameInput.addEventListener('input', () => {
        const raw = signupNameInput.value;
        const cleaned = raw.replace(/[^A-Za-z\s]/g, '').replace(/\s{2,}/g, ' ');
        if (cleaned !== raw) signupNameInput.value = cleaned;
        const trimmed = cleaned.trim();
        if (!trimmed) {
          signupNameHint.className = 'field-hint';
          signupNameHint.textContent = 'Letters/words only — numbers and symbols are not allowed.';
        } else if (trimmed.length < 2) {
          signupNameHint.className = 'field-hint is-error';
          signupNameHint.textContent = 'Enter at least 2 letters.';
        } else {
          signupNameHint.className = 'field-hint is-valid';
          signupNameHint.textContent = '✓ Valid name';
        }
      });
    }

    const signupPhoneInput = document.getElementById('signup-phone-input');
    const signupPhoneHint = document.getElementById('signup-phone-hint');
    if (signupPhoneInput && signupPhoneHint) {
      signupPhoneInput.addEventListener('input', () => {
        const digitsOnly = signupPhoneInput.value.replace(/\D/g, '').slice(0, 10);
        if (signupPhoneInput.value !== digitsOnly) signupPhoneInput.value = digitsOnly;
        if (!digitsOnly) {
          signupPhoneHint.className = 'field-hint';
          signupPhoneHint.textContent = 'Enter exactly 10 digits (0-9 only).';
        } else if (digitsOnly.length < 10) {
          signupPhoneHint.className = 'field-hint is-error';
          signupPhoneHint.textContent = `${digitsOnly.length}/10 digits entered — ${10 - digitsOnly.length} more needed.`;
        } else {
          signupPhoneHint.className = 'field-hint is-valid';
          signupPhoneHint.textContent = '✓ Valid 10-digit Mobile No.';
        }
      });
    }

    const signupEmailInput = document.getElementById('signup-email-input');
    const signupEmailHint = document.getElementById('signup-email-hint');
    if (signupEmailInput && signupEmailHint) {
      signupEmailInput.addEventListener('input', () => {
        const val = signupEmailInput.value.trim();
        if (!val) {
          signupEmailHint.className = 'field-hint';
          signupEmailHint.textContent = 'Use small (lowercase) letters only, no spaces or capitals.';
        } else if (/[A-Z]/.test(val)) {
          signupEmailHint.className = 'field-hint is-error';
          signupEmailHint.textContent = 'Capital letters not allowed — please use small letters only (e.g. name@gmail.com).';
        } else if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(val)) {
          signupEmailHint.className = 'field-hint is-error';
          signupEmailHint.textContent = 'Enter a valid lowercase email ID (e.g. name@gmail.com).';
        } else {
          signupEmailHint.className = 'field-hint is-valid';
          signupEmailHint.textContent = '✓ Valid lowercase Email ID';
        }
      });
    }

    // 2-Step OTP Sign Up Flow
    let pendingSignup = null;
    let resendCountdown = null;

    function startResendCooldown() {
      const resendBtn = document.getElementById('resend-otp-btn');
      if (!resendBtn) return;
      clearInterval(resendCountdown);
      let secs = 30;
      resendBtn.disabled = true;
      resendBtn.textContent = `Resend OTP (${secs}s)`;
      resendCountdown = setInterval(() => {
        secs -= 1;
        if (secs <= 0) {
          clearInterval(resendCountdown);
          resendBtn.disabled = false;
          resendBtn.textContent = 'Resend OTP';
        } else {
          resendBtn.textContent = `Resend OTP (${secs}s)`;
        }
      }, 1000);
    }

    async function dispatchSignupOtp(payload) {
      const res = await window.TadkoAPI.sendSignupOtp({
        name: payload.name,
        phone: payload.phone,
        email: payload.email,
        channel: payload.channel || 'email'
      });
      const box = document.getElementById('otp-status-box');
      if (res && res.channel === 'sms') {
        box.innerHTML = `We have sent a 6-digit verification OTP to your Mobile No.: <strong>${esc(payload.phone)}</strong>.<br/><span style="font-size:0.76rem;opacity:0.85;">Please check your SMS messages. Valid for 5 minutes.</span>`;
      } else {
        box.innerHTML = `We have sent a 6-digit verification OTP to your Email ID: <strong>${esc(payload.email)}</strong>.<br/><span style="font-size:0.76rem;opacity:0.85;">Please check your Inbox (and Spam/Promotions folder). Valid for 5 minutes.</span>`;
      }
      document.getElementById('signup-step-1').hidden = true;
      document.getElementById('signup-step-2').hidden = false;
      document.getElementById('signup-otp-input').value = '';
      document.getElementById('otp-error').hidden = true;
      document.getElementById('signup-otp-input').focus();
      startResendCooldown();
    }

    document.getElementById('customer-signup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!document.getElementById('signup-step-2').hidden) {
        document.getElementById('verify-otp-btn').click();
        return;
      }

      const errEl = document.getElementById('signup-error');
      const btn = document.getElementById('signup-submit-btn');
      errEl.hidden = true;

      const fd = new FormData(e.target);
      const cleanName = String(fd.get('name') || '').trim().replace(/\s+/g, ' ');
      const cleanPhone = String(fd.get('phone') || '').trim();
      const rawEmail = String(fd.get('email') || '').trim();
      const pass = String(fd.get('password') || '');

      if (cleanName.length < 2 || !/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(cleanName)) {
        errEl.textContent = 'Full Name must contain letters/words only (no numbers or symbols).';
        errEl.hidden = false;
        return;
      }
      if (!/^\d{10}$/.test(cleanPhone)) {
        errEl.textContent = 'Mobile number must be exactly 10 digits (numbers only).';
        errEl.hidden = false;
        return;
      }
      if (/[A-Z]/.test(rawEmail)) {
        errEl.textContent = 'Email ID must be in small (lowercase) letters only — no capital letters.';
        errEl.hidden = false;
        return;
      }
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(rawEmail)) {
        errEl.textContent = 'Please enter a valid lowercase Email ID (e.g. meera@gmail.com).';
        errEl.hidden = false;
        return;
      }
      if (pass.length < 10) {
        errEl.textContent = 'Password must be at least 10 characters.';
        errEl.hidden = false;
        return;
      }

      pendingSignup = { name: cleanName, phone: cleanPhone, email: rawEmail, password: pass, channel: document.getElementById('signup-otp-channel')?.value || 'email' };
      btn.disabled = true;
      btn.textContent = 'Sending OTP...';
      try {
        await dispatchSignupOtp(pendingSignup);
      } catch (err) {
        errEl.textContent = err.message || 'Could not send OTP';
        errEl.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Send OTP & Continue';
      }
    });

    document.getElementById('otp-edit-btn').addEventListener('click', () => {
      clearInterval(resendCountdown);
      document.getElementById('signup-step-2').hidden = true;
      document.getElementById('signup-step-1').hidden = false;
    });

    document.getElementById('resend-otp-btn').addEventListener('click', async () => {
      if (!pendingSignup) return;
      const otpErr = document.getElementById('otp-error');
      otpErr.hidden = true;
      try {
        await dispatchSignupOtp(pendingSignup);
        showToast('New OTP sent!');
      } catch (err) {
        otpErr.textContent = err.message || 'Could not resend OTP';
        otpErr.hidden = false;
      }
    });

    const otpInput = document.getElementById('signup-otp-input');
    if (otpInput) {
      otpInput.addEventListener('input', () => {
        otpInput.value = otpInput.value.replace(/\D/g, '').slice(0, 6);
      });
    }

    document.getElementById('verify-otp-btn').addEventListener('click', async () => {
      if (!pendingSignup) return;
      const otpErr = document.getElementById('otp-error');
      const btn = document.getElementById('verify-otp-btn');
      const otp = document.getElementById('signup-otp-input').value.trim();
      otpErr.hidden = true;

      if (!/^\d{6}$/.test(otp)) {
        otpErr.textContent = 'Please enter the 6-digit OTP.';
        otpErr.hidden = false;
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Verifying...';
      try {
        const ver = await window.TadkoAPI.verifySignupOtp({
          email: pendingSignup.email,
          phone: pendingSignup.phone,
          otp
        });
        const user = await window.TadkoAPI.customerSignup({
          ...pendingSignup,
          otpToken: ver.otpToken
        });
        clearInterval(resendCountdown);
        pendingSignup = null;
        state.customer = user;
        updateAccountUI();
        const pending = state.pendingAction;
        state.pendingAction = null;
        closeAllOverlays();
        showToast(`Verified! Welcome to Tadko Chhayo, ${user.name.split(' ')[0]}!`);
        if (pending) executeCustomerAction(pending);
      } catch (err) {
        otpErr.textContent = err.message || 'OTP verification failed';
        otpErr.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Verify OTP & Create Account';
      }
    });

    document.getElementById('customer-signout-btn').addEventListener('click', () => {
      window.TadkoAPI.customerLogout();
      state.customer = null;
      updateAccountUI();
      closeAllOverlays();
      showToast('Signed out');
    });

    // Pause card auto-rotation while hovering a card
    const grid = document.getElementById('product-grid');
    grid.addEventListener('pointerenter', (e) => {
      const card = e.target.closest('.product-card');
      if (card) card.dataset.paused = '1';
    }, true);
    grid.addEventListener('pointerleave', (e) => {
      const card = e.target.closest('.product-card');
      if (card) card.dataset.paused = '0';
    }, true);

    // Curated Occasion / Craft Edit clicks + Touch Swipe on Product Cards
    let cardTouchStartX = 0;
    let cardSwipeTarget = null;
    grid.addEventListener('pointerdown', (e) => {
      cardTouchStartX = e.clientX;
      cardSwipeTarget = e.target.closest('.product-card');
    });
    grid.addEventListener('pointerup', (e) => {
      if (!cardSwipeTarget) return;
      const dx = e.clientX - cardTouchStartX;
      if (Math.abs(dx) > 36) {
        cardSwipeTarget.dataset.paused = '1';
        const cur = Number(cardSwipeTarget.dataset.angleIdx || 0);
        setCardAngle(cardSwipeTarget, dx < 0 ? cur + 1 : cur - 1);
      }
      cardSwipeTarget = null;
    });

    // Delegate clicks across cards, edits, nav, modal
    document.addEventListener('click', (e) => {
      const editOcc = e.target.closest('[data-edit-occasion]');
      if (editOcc) {
        const occ = editOcc.dataset.editOccasion;
        resetAllFilters();
        state.filters.occasions = [occ];
        syncCheckboxes();
        renderCatalog();
        document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
        return;
      }

      const editCat = e.target.closest('[data-edit-cat]');
      if (editCat) {
        setCategory(editCat.dataset.editCat, true);
        return;
      }

      const catEl = e.target.closest('[data-cat]');
      if (catEl) {
        if (catEl.tagName === 'A') e.preventDefault();
        setCategory(catEl.dataset.cat, true);
        return;
      }

      const angleDot = e.target.closest('[data-card-angle]');
      if (angleDot) {
        e.stopPropagation();
        const card = angleDot.closest('.product-card');
        if (card) {
          card.dataset.paused = '1';
          setCardAngle(card, Number(angleDot.dataset.cardAngle));
        }
        return;
      }

      const wishBtn = e.target.closest('[data-wish]');
      if (wishBtn) {
        e.stopPropagation();
        requireCustomerForAction(
          { type: 'wishlist', productId: wishBtn.dataset.wish },
          'Sign in or create an account to save pieces to your Wishlist.'
        );
        return;
      }

      const quickAdd = e.target.closest('[data-quick-add]');
      if (quickAdd) {
        e.stopPropagation();
        requireCustomerForAction(
          { type: 'addBag', productId: quickAdd.dataset.quickAdd, size: quickAdd.dataset.size, openBag: false },
          'Sign in or create a free account to add this piece to your Shopping Bag.'
        );
        return;
      }

      const openProd = e.target.closest('[data-open-product]');
      if (openProd) {
        openProductModal(openProd.dataset.openProduct);
        return;
      }

      const colorChip = e.target.closest('[data-color]');
      if (colorChip) {
        const c = colorChip.dataset.color;
        if (state.filters.colors.includes(c)) {
          state.filters.colors = state.filters.colors.filter((x) => x !== c);
        } else {
          state.filters.colors.push(c);
        }
        colorChip.classList.toggle('is-active');
        renderCatalog();
        return;
      }

      const pmSizeBtn = e.target.closest('[data-pm-size]');
      if (pmSizeBtn) {
        state.selectedSize = pmSizeBtn.dataset.pmSize;
        document.querySelectorAll('.pm-size-btn').forEach((b) => b.classList.toggle('is-active', b === pmSizeBtn));
        updateModalStockUI();
        return;
      }

      const pmThumb = e.target.closest('[data-pm-thumb]');
      if (pmThumb) {
        updateModalAngle(Number(pmThumb.dataset.pmThumb));
      }
    });

    // Product Modal Touch & Mouse Swipe + Tap Zoom (no arrow buttons)
    const mediaStage = document.getElementById('pm-media-stage');
    const swipeTrack = document.getElementById('pm-swipe-track');
    let dragActive = false;
    let dragStartX = 0;
    let dragDeltaX = 0;
    let suppressNextClick = false;

    mediaStage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      if (mediaStage.classList.contains('is-zoomed')) return;
      dragActive = true;
      suppressNextClick = false;
      dragStartX = e.clientX;
      dragDeltaX = 0;
      mediaStage.classList.add('is-dragging');
      swipeTrack.style.transition = 'none';
      if (mediaStage.setPointerCapture) {
        try { mediaStage.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });

    mediaStage.addEventListener('pointermove', (e) => {
      if (mediaStage.classList.contains('is-zoomed')) {
        const rect = mediaStage.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        const activeImg = swipeTrack.children[state.activeAngleIdx]?.querySelector('img');
        if (activeImg) activeImg.style.transformOrigin = `${x.toFixed(1)}% ${y.toFixed(1)}%`;
        return;
      }
      if (!dragActive || !state.activeProduct) return;
      dragDeltaX = e.clientX - dragStartX;
      if (Math.abs(dragDeltaX) > 8) suppressNextClick = true;
      const stageW = mediaStage.clientWidth || 360;
      const pctOffset = -(state.activeAngleIdx * 100) + (dragDeltaX / stageW) * 100;
      swipeTrack.style.transform = `translate3d(${pctOffset.toFixed(2)}%, 0, 0)`;
    });

    function finishSwipe() {
      if (!dragActive) return;
      dragActive = false;
      mediaStage.classList.remove('is-dragging');
      const imgs = state.activeProduct ? getProductImages(state.activeProduct) : [];
      if (Math.abs(dragDeltaX) > 40 && imgs.length > 1) {
        const dir = dragDeltaX < 0 ? 1 : -1;
        const targetIdx = (state.activeAngleIdx + dir + imgs.length) % imgs.length;
        updateModalAngle(targetIdx, true);
      } else {
        updateModalAngle(state.activeAngleIdx, true);
      }
      dragDeltaX = 0;
    }

    mediaStage.addEventListener('pointerup', finishSwipe);
    mediaStage.addEventListener('pointercancel', finishSwipe);
    mediaStage.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      mediaStage.classList.toggle('is-zoomed');
    });
    mediaStage.addEventListener('pointerleave', () => {
      if (!dragActive) mediaStage.classList.remove('is-zoomed');
    });

    // Sidebar filter change events
    document.getElementById('filter-groups').addEventListener('change', (e) => {
      const target = e.target;
      if (target.name === 'catFilter') {
        setCategory(target.value);
      } else if (target.name === 'priceRange') {
        state.filters.priceRange = target.value;
        renderCatalog();
      } else if (target.dataset.filter) {
        const key = target.dataset.filter;
        const checked = Array.from(document.querySelectorAll(`input[data-filter="${key}"]:checked`)).map((i) => i.value);
        state.filters[key] = checked;
        renderCatalog();
      }
    });

    document.getElementById('filter-sizes').addEventListener('click', (e) => {
      const btn = e.target.closest('.size-filter-chip');
      if (!btn) return;
      const sz = btn.dataset.size;
      if (state.filters.sizes.includes(sz)) {
        state.filters.sizes = state.filters.sizes.filter((x) => x !== sz);
      } else {
        state.filters.sizes.push(sz);
      }
      btn.classList.toggle('is-active');
      renderCatalog();
    });

    document.getElementById('sort-select').addEventListener('change', (e) => {
      state.sort = e.target.value;
      renderCatalog();
    });

    document.getElementById('search-input').addEventListener('input', (e) => {
      state.filters.search = e.target.value;
      renderCatalog();
    });

    document.getElementById('clear-all-filters').addEventListener('click', resetAllFilters);
    document.getElementById('empty-reset-btn').addEventListener('click', resetAllFilters);
    document.getElementById('drawer-reset-btn').addEventListener('click', resetAllFilters);

    // Product modal purchase buttons (protected by Customer Sign In / Sign Up)
    document.getElementById('size-guide-toggle').addEventListener('click', () => {
      const box = document.getElementById('size-guide-box');
      box.hidden = !box.hidden;
    });

    document.getElementById('pm-add-bag').addEventListener('click', () => {
      if (!state.activeProduct) return;
      requireCustomerForAction(
        { type: 'addBag', productId: state.activeProduct.id, size: state.selectedSize, openBag: true },
        'Sign in or create a free account to add this piece to your Shopping Bag.'
      );
    });

    document.getElementById('pm-whatsapp-btn').addEventListener('click', () => {
      if (!state.activeProduct) return;
      requireCustomerForAction(
        { type: 'whatsapp', productId: state.activeProduct.id, size: state.selectedSize },
        'Sign in or create an account to confirm your WhatsApp order.'
      );
    });

    // Wishlist Drawer
    document.getElementById('wishlist-btn').addEventListener('click', () => {
      renderWishlistDrawer();
      openOverlay('wishlist-drawer');
    });
    document.getElementById('footer-wishlist-link').addEventListener('click', (e) => {
      e.preventDefault();
      renderWishlistDrawer();
      openOverlay('wishlist-drawer');
    });
    document.getElementById('wishlist-items').addEventListener('click', (e) => {
      const add = e.target.closest('[data-wish-add]');
      if (add) {
        requireCustomerForAction(
          { type: 'addBag', productId: add.dataset.wishAdd, openBag: true },
          'Sign in or create an account to move items to your Shopping Bag.'
        );
        return;
      }
      const rem = e.target.closest('[data-wish-remove]');
      if (rem) toggleWishlist(rem.dataset.wishRemove);
    });

    // Bag Drawer
    document.getElementById('bag-btn').addEventListener('click', () => {
      renderBagDrawer();
      openOverlay('bag-drawer');
    });

    document.getElementById('bag-items').addEventListener('click', (e) => {
      const deltaBtn = e.target.closest('[data-qty-delta]');
      if (deltaBtn) {
        const idx = Number(deltaBtn.dataset.bagIdx);
        const delta = Number(deltaBtn.dataset.qtyDelta);
        if (state.bag[idx]) {
          state.bag[idx].qty += delta;
          if (state.bag[idx].qty <= 0) state.bag.splice(idx, 1);
          saveJson(BAG_KEY, state.bag);
          updateCounts();
          renderBagDrawer();
        }
        return;
      }
      const remBtn = e.target.closest('[data-bag-remove]');
      if (remBtn) {
        state.bag.splice(Number(remBtn.dataset.bagRemove), 1);
        saveJson(BAG_KEY, state.bag);
        updateCounts();
        renderBagDrawer();
      }
    });

    document.getElementById('apply-promo-btn').addEventListener('click', () => {
      const input = document.getElementById('promo-input').value.trim().toUpperCase();
      const msg = document.getElementById('promo-msg');
      const validCode = (state.settings.promoCode || 'RAJWADI10').toUpperCase();
      const pct = Number(state.settings.promoDiscountPct || 10);
      if (input && input === validCode) {
        state.appliedPromo = { code: validCode, pct };
        msg.style.color = '#166534';
        msg.textContent = `Applied ${validCode} (${pct}% off)`;
      } else {
        state.appliedPromo = null;
        msg.style.color = '#991b1b';
        msg.textContent = `Invalid code. Try ${validCode}`;
      }
      renderBagDrawer();
    });

    document.getElementById('proceed-checkout-btn').addEventListener('click', () => {
      requireCustomerForAction(
        { type: 'checkout' },
        'Sign in or create an account to complete your royal order.'
      );
    });

    document.getElementById('back-to-bag-btn').addEventListener('click', () => {
      document.getElementById('checkout-form').hidden = true;
      document.getElementById('bag-items-view').hidden = false;
    });

    document.getElementById('co-payment-methods')?.addEventListener('change', (e) => {
      const radio = e.target.closest('input[name="paymentMethod"]');
      if (!radio) return;
      document.querySelectorAll('#co-payment-methods .pay-opt-card').forEach((lbl) => {
        lbl.classList.toggle('is-active', lbl.contains(radio));
      });
      updateCheckoutButtonLabel();
    });

    function finalizeOrderSuccess(res, payload, meta) {
      const orderId = (res.order && res.order.id) || `TC-${Date.now()}`;
      state.lastPlacedOrderId = orderId;
      const payId = res.order && res.order.paymentId ? ` • Payment ID: ${res.order.paymentId}` : '';
      document.getElementById('confirmed-order-id').textContent = `${orderId}${payId}`;
      const noteEl = document.querySelector('#order-success-view .success-note');
      if (noteEl) {
        noteEl.textContent = res.summaryEmailSent && res.emailRecipient
          ? `Order summary (with product photos) emailed to ${res.emailRecipient}. Your Shipped confirmation & Bill PDF will follow when dispatched.`
          : 'Thank you for shopping with Tadko Chhayo Women Ethnic Wear. Your official Invoice Bill PDF will be emailed once your order is Shipped.';
      }

      if (state.customer && document.getElementById('co-save-address')?.checked) {
        const existing = [...(state.customer.savedAddresses || [])];
        const already = existing.some((a) => a.pincode === meta.pincode && a.flatNo.toLowerCase() === meta.flatNo.toLowerCase());
        if (!already) {
          const addrObj = {
            id: `addr_${Date.now()}`,
            label: meta.orderFor === 'other' ? 'Recipient' : 'Home',
            ...meta.addressDetails,
            isDefault: existing.length === 0
          };
          existing.unshift(addrObj);
          window.TadkoAPI.saveCustomerAddresses(existing).then((u) => {
            if (u) state.customer = u;
          }).catch(() => {});
        }
      }

      const num = (state.settings.whatsappNumber || '916356095706').replace(/\D/g, '');
      const itemsText = payload.items.map((i) => `• ${i.name} (${i.size}) x${i.qty} = ${formatINR(i.price * i.qty)}`).join('\n');
      const waText = encodeURIComponent(
        `Namaste Tadko Chhayo! New Order ${orderId}\nOrder For: ${meta.orderFor === 'other' ? 'Someone Else' : 'Self'}\nName: ${payload.customerName}\nPhone: ${payload.phone}${meta.altPhone ? `\nAlt Phone: ${meta.altPhone}` : ''}\nItems:\n${itemsText}\nTotal: ${formatINR(payload.total)}\nPayment: ${res.order?.paymentId ? `Razorpay Paid (${res.order.paymentId})` : payload.paymentMethod}\nAddress: ${payload.address}`
      );
      document.getElementById('confirm-wa-link').href = `https://wa.me/${num}?text=${waText}`;

      state.bag = [];
      state.appliedPromo = null;
      saveJson(BAG_KEY, []);
      updateCounts();
      meta.form.reset();
      meta.form.hidden = true;
      document.getElementById('order-success-view').hidden = false;
    }

    document.getElementById('checkout-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.bag.length === 0) return;

      const form = e.target;
      const fd = new FormData(form);
      const orderFor = String(fd.get('orderFor') || 'self');
      const customerName = String(fd.get('customerName') || '').trim().replace(/\s+/g, ' ');
      const phone = String(fd.get('phone') || '').replace(/\D/g, '');
      const altPhone = String(fd.get('altPhone') || '').replace(/\D/g, '');
      const pincode = String(fd.get('pincode') || '').replace(/\D/g, '');
      const postOffice = String(fd.get('postOffice') || '').trim();
      const district = String(fd.get('district') || '').trim();
      const stateName = String(fd.get('state') || '').trim();
      const flatNo = String(fd.get('flatNo') || '').trim();
      const societyName = String(fd.get('societyName') || '').trim();
      const landmark = String(fd.get('landmark') || '').trim();
      const emailVal = String(fd.get('email') || (state.customer?.email || '')).trim();
      const paymentMethod = String(fd.get('paymentMethod') || 'RAZORPAY');

      if (customerName.length < 2 || !/^[A-Za-z ]+$/.test(customerName)) {
        showToast('Enter a valid name (letters and spaces only).');
        return;
      }
      if (!/^\d{10}$/.test(phone)) {
        showToast('Mobile number must be exactly 10 digits.');
        return;
      }
      if (!/^\d{10}$/.test(altPhone)) {
        showToast('Alternate mobile number (10 digits) is required.');
        return;
      }
      if (!/^\d{6}$/.test(pincode) || !postOffice) {
        showToast('Please verify your 6-digit PIN code and select Post Office.');
        return;
      }
      if (!district || !stateName || !flatNo || !societyName || !landmark) {
        showToast('Please fill all delivery address fields (Flat, Society, Landmark, District, State).');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
        showToast('Please enter a valid Email ID.');
        return;
      }

      const submitBtn = document.getElementById('place-order-submit');
      submitBtn.disabled = true;
      submitBtn.textContent = paymentMethod === 'RAZORPAY' ? 'Starting Secure Payment...' : 'Placing Order...';

      const totals = getBagTotals();
      const addressDetails = {
        orderFor: orderFor === 'other' ? 'other' : 'self',
        recipientName: customerName,
        phone,
        altPhone,
        flatNo,
        societyName,
        landmark,
        postOffice,
        district,
        state: stateName,
        pincode
      };
      const fullAddress = formatStructuredAddress(addressDetails);

      const payload = {
        customerName,
        phone,
        email: fd.get('email') || (state.customer?.email || ''),
        address: fullAddress,
        addressDetails,
        promoCode: state.appliedPromo ? state.appliedPromo.code : '',
        paymentMethod,
        items: state.bag.map((item) => ({
          productId: item.productId,
          name: item.name,
          size: item.size,
          qty: item.qty,
          price: item.price,
          image: item.image
        })),
        subtotal: totals.subtotal,
        discount: totals.discount,
        shipping: totals.shipping,
        total: totals.total
      };

      const meta = { addressDetails, pincode, flatNo, orderFor, altPhone, form };

      if (paymentMethod === 'RAZORPAY') {
        try {
          if (typeof window.Razorpay !== 'function') {
            throw new Error('Razorpay payment window is still loading. Please try again in a moment.');
          }
          const rzpInit = await window.TadkoAPI.createRazorpayOrder(payload);
          const options = {
            key: rzpInit.keyId,
            amount: rzpInit.amount,
            currency: rzpInit.currency || 'INR',
            name: 'Tadko Chhayo',
            description: `Royal Order ${rzpInit.receipt}`,
            image: 'https://www.tadkochhayo.com/assets/favicon.png',
            order_id: rzpInit.razorpayOrderId,
            prefill: {
              name: customerName,
              email: payload.email || '',
              contact: phone
            },
            theme: { color: '#7a0c16' },
            handler: async (rzpResponse) => {
              submitBtn.disabled = true;
              submitBtn.textContent = 'Verifying Payment...';
              try {
                const verRes = await window.TadkoAPI.verifyRazorpayPayment({
                  razorpay_order_id: rzpResponse.razorpay_order_id,
                  razorpay_payment_id: rzpResponse.razorpay_payment_id,
                  razorpay_signature: rzpResponse.razorpay_signature,
                  orderPayloadToken: rzpInit.orderPayloadToken
                });
                finalizeOrderSuccess(verRes, payload, meta);
                showToast('Payment verified & Order confirmed!');
              } catch (verErr) {
                showToast(verErr.message || 'Payment verification error. Contact support if debited.');
              } finally {
                submitBtn.disabled = false;
                updateCheckoutButtonLabel();
              }
            },
            modal: {
              ondismiss: () => {
                submitBtn.disabled = false;
                updateCheckoutButtonLabel();
                showToast('Payment cancelled. You can retry or pick Cash on Delivery.');
              }
            }
          };

          const rzp = new window.Razorpay(options);
          rzp.on('payment.failed', (failResp) => {
            submitBtn.disabled = false;
            updateCheckoutButtonLabel();
            const desc = failResp?.error?.description || 'Payment failed. Please try again or use COD.';
            showToast(desc);
          });
          rzp.open();
          return;
        } catch (err) {
          showToast(err.message || 'Could not start Razorpay checkout.');
          submitBtn.disabled = false;
          updateCheckoutButtonLabel();
          return;
        }
      }

      try {
        const res = await window.TadkoAPI.placeOrder(payload);
        finalizeOrderSuccess(res, payload, meta);
      } catch (err) {
        showToast(err.message || 'Could not place order. Please try again.');
      } finally {
        submitBtn.disabled = false;
        updateCheckoutButtonLabel();
      }
    });

    document.getElementById('pm-restock-btn')?.addEventListener('click', async () => {
      if (!state.activeProduct) return;
      const emailEl = document.getElementById('pm-restock-email');
      const msgEl = document.getElementById('pm-restock-msg');
      const btn = document.getElementById('pm-restock-btn');
      const email = String(emailEl?.value || '').trim();
      if (msgEl) msgEl.hidden = true;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        if (msgEl) {
          msgEl.className = 'pm-restock-msg is-err';
          msgEl.textContent = 'Please enter a valid Email ID.';
          msgEl.hidden = false;
        }
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Saving...';
      try {
        const res = await window.TadkoAPI.subscribeStockAlert({
          productId: state.activeProduct.id,
          size: state.selectedSize,
          email
        });
        if (msgEl) {
          msgEl.className = 'pm-restock-msg is-ok';
          msgEl.textContent = `✓ ${res.message || 'Reminder saved! We will email you when back in stock.'}`;
          msgEl.hidden = false;
        }
        showToast('Restock email reminder set!');
      } catch (err) {
        if (msgEl) {
          msgEl.className = 'pm-restock-msg is-err';
          msgEl.textContent = err.message || 'Could not save reminder.';
          msgEl.hidden = false;
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Notify Me';
      }
    });

    document.getElementById('continue-shopping-btn').addEventListener('click', closeAllOverlays);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllOverlays();
    });
  }

  init();
})();
