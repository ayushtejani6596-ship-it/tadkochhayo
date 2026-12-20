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
    compareIds: [],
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
      footerContact.innerHTML = `tadkochhayo.com<br/>${esc(state.settings.supportEmail || 'hello@tadkochhayo.com')}<br/>WhatsApp: +${esc(waNum)}`;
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
    renderCompareBar();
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

  // =========================================================
  // Customer Sign In / Sign Up Gate
  // =========================================================
  function updateAccountUI() {
    const authGroup = document.getElementById('auth-header-group');
    const btn = document.getElementById('account-btn');
    const label = document.getElementById('account-btn-label');
    const footerLink = document.getElementById('footer-account-link');

    if (state.customer) {
      const firstName = String(state.customer.name || 'Account').split(' ')[0];
      authGroup.hidden = true;
      btn.hidden = false;
      label.textContent = `Hi, ${firstName}`;
      if (footerLink) footerLink.textContent = `My Account (${firstName})`;
    } else {
      authGroup.hidden = false;
      btn.hidden = true;
      if (footerLink) footerLink.textContent = 'Sign In / Sign Up';
    }
  }

  function openAuthModal(promptText, defaultTab = 'signin') {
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
      titleEl.textContent = 'Your Tadko Chhayo Account';
      subEl.textContent = 'Signed in for seamless shopping, saved favorites & live order tracking.';
      profileView.hidden = false;
      formsView.hidden = true;
      document.getElementById('profile-avatar').textContent = (state.customer.name || 'T')[0].toUpperCase();
      document.getElementById('profile-name').textContent = state.customer.name;
      document.getElementById('profile-email').textContent = state.customer.email;
      document.getElementById('profile-phone').textContent = state.customer.phone || '';
      loadMyOrders();
    } else {
      titleEl.textContent = 'Sign In to Shop & Save';
      subEl.textContent = promptText || 'Sign in or create a free account to add pieces to your bag or wishlist.';
      profileView.hidden = true;
      formsView.hidden = false;
      switchAuthTab(defaultTab);
    }

    openOverlay('auth-modal');
  }

  async function loadMyOrders() {
    const listEl = document.getElementById('my-orders-list');
    if (!listEl || !state.customer) return;
    listEl.innerHTML = '<p class="my-orders-empty">Loading your orders...</p>';
    try {
      const orders = await window.TadkoAPI.getMyOrders();
      if (!orders.length) {
        listEl.innerHTML = '<p class="my-orders-empty">No orders placed with this account yet.</p>';
        return;
      }
      listEl.innerHTML = orders.map((o) => {
        const cls = o.status === 'Delivered' ? 'is-delivered' : (o.status === 'Cancelled' ? 'is-cancelled' : '');
        const itemsText = (o.items || []).map((i) => `${esc(i.name)} (${esc(i.size)}) × ${i.qty}`).join(', ');
        return `
          <div class="my-order-card">
            <div class="my-order-top">
              <strong>${esc(o.id)}</strong>
              <span class="order-status-chip ${cls}">${esc(o.status)}</span>
            </div>
            <div>${itemsText}</div>
            <div style="margin-top:4px;font-weight:700;color:var(--crimson);">${formatINR(o.total)} • ${esc(o.paymentMethod || 'COD')}</div>
          </div>
        `;
      }).join('');
    } catch (_) {
      listEl.innerHTML = '<p class="my-orders-empty">Could not load order history right now.</p>';
    }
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

  function renderCompareBar() {
    const bar = document.getElementById('compare-bar');
    const label = document.getElementById('compare-count-label');
    if (!bar || !label) return;
    const count = state.compareIds.length;
    bar.hidden = count === 0;
    label.textContent = `${count} Outfit${count === 1 ? '' : 's'} Selected`;
  }

  function toggleCompare(productId) {
    const idStr = String(productId);
    if (state.compareIds.includes(idStr)) {
      state.compareIds = state.compareIds.filter((x) => x !== idStr);
    } else {
      if (state.compareIds.length >= 3) {
        showToast('You can compare up to 3 outfits at once.');
        return;
      }
      state.compareIds.push(idStr);
    }
    renderCompareBar();
    renderCatalog();
  }

  function openCompareModal() {
    const wrap = document.getElementById('compare-table-wrap');
    const list = state.compareIds
      .map((id) => state.products.find((p) => String(p.id) === String(id)))
      .filter(Boolean);
    if (!list.length) {
      showToast('Select outfits using the Compare button first.');
      return;
    }
    wrap.innerHTML = `
      <table class="compare-table">
        <thead>
          <tr>
            <th>Outfit</th>
            ${list.map((p) => `
              <td>
                <div class="compare-item-head">
                  <img src="${esc(getProductImages(p)[0])}" alt="${esc(p.name)}" />
                  <strong>${esc(p.name)}</strong>
                  <button type="button" class="mini-compare-view btn-outline-maroon" data-open-product="${esc(p.id)}" style="padding:5px 8px;font-size:0.74rem;">View Details</button>
                </div>
              </td>
            `).join('')}
          </tr>
        </thead>
        <tbody>
          <tr><th>Offer Price</th>${list.map((p) => `<td><strong>${formatINR(p.price)}</strong></td>`).join('')}</tr>
          <tr><th>Savings</th>${list.map((p) => { const d = getDiscountPct(p); return `<td>${d > 0 ? `${d}% OFF` : '—'}</td>`; }).join('')}</tr>
          <tr><th>Fabric</th>${list.map((p) => `<td>${esc(p.fabric || '—')}</td>`).join('')}</tr>
          <tr><th>Color</th>${list.map((p) => `<td>${esc(p.color || '—')}</td>`).join('')}</tr>
          <tr><th>Occasion</th>${list.map((p) => `<td>${esc(p.occasion || '—')}</td>`).join('')}</tr>
          <tr><th>Silhouette</th>${list.map((p) => `<td>${esc(p.silhouette || '—')}</td>`).join('')}</tr>
          <tr><th>Sizes</th>${list.map((p) => `<td>${esc((p.sizes || []).join(', '))}</td>`).join('')}</tr>
          <tr><th>Availability</th>${list.map((p) => `<td>${esc(AVAIL_LABELS[p.availability] || 'Ready to Ship')}</td>`).join('')}</tr>
        </tbody>
      </table>
    `;
    openOverlay('compare-modal');
  }

  function switchAuthTab(tabName) {
    document.querySelectorAll('.auth-tab').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.authTab === tabName);
    });
    document.getElementById('customer-signin-form').hidden = tabName !== 'signin';
    document.getElementById('customer-signup-form').hidden = tabName !== 'signup';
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
    } else if (action.type === 'checkout') {
      prefillCheckoutFromCustomer();
      document.getElementById('bag-items-view').hidden = true;
      document.getElementById('checkout-form').hidden = false;
      document.getElementById('checkout-total-display').textContent = formatINR(getBagTotals().total);
    }
  }

  function prefillCheckoutFromCustomer() {
    if (!state.customer) return;
    const form = document.getElementById('checkout-form');
    if (!form) return;
    if (!form.customerName.value) form.customerName.value = state.customer.name || '';
    if (!form.phone.value) form.phone.value = state.customer.phone || '';
    if (!form.email.value) form.email.value = state.customer.email || '';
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
  }

  function renderNewArrivals() {
    const grid = document.getElementById('new-arrivals-grid');
    if (!grid) return;
    const arrivals = state.products.slice(0, 5);
    grid.innerHTML = arrivals.map((p) => {
      const isWished = state.wishlist.includes(Number(p.id));
      const img = getProductImages(p)[0];
      const defaultSize = (p.sizes && p.sizes[0]) || 'M';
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
            <button type="button" class="arrival-btn" data-quick-add="${esc(p.id)}" data-size="${esc(defaultSize)}">
              ${p.availability === 'out_of_stock' ? 'View Details' : 'Add to Cart'}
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
            <div class="pc-foot-actions">
              <button type="button" class="pc-mobile-add" data-open-product="${esc(p.id)}" style="margin-top:0;flex:1;">
                ${p.availability === 'out_of_stock' ? 'View Details' : 'Select Size & Add'}
              </button>
              <button type="button" class="pc-compare-btn ${state.compareIds.includes(String(p.id)) ? 'is-selected' : ''}" data-compare-toggle="${esc(p.id)}" title="Compare up to 3 outfits">
                ${state.compareIds.includes(String(p.id)) ? '✓ Added' : 'Compare'}
              </button>
            </div>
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

  function openProductModal(id) {
    const p = state.products.find((item) => String(item.id) === String(id));
    if (!p) return;
    state.activeProduct = p;
    state.activeAngleIdx = 0;
    state.selectedSize = (p.sizes && p.sizes[0]) || 'M';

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
    sizesWrap.innerHTML = sizes.map((s) => `
      <button type="button" class="pm-size-btn ${s === state.selectedSize ? 'is-active' : ''}" data-pm-size="${esc(s)}">${esc(s)}</button>
    `).join('');

    const addBtn = document.getElementById('pm-add-bag');
    addBtn.disabled = p.availability === 'out_of_stock';
    addBtn.textContent = p.availability === 'out_of_stock' ? 'Currently Out of Stock' : 'Add to Bag';

    document.getElementById('size-guide-box').hidden = true;
    document.getElementById('pm-media-stage').classList.remove('is-zoomed');
    addRecentlyViewed(p.id);
    openOverlay('product-modal');
  }

  // =========================================================
  // Bag, Wishlist & WhatsApp
  // =========================================================
  function addToBag(productId, size) {
    const p = state.products.find((item) => String(item.id) === String(productId));
    if (!p) return;
    if (p.availability === 'out_of_stock') {
      showToast('This piece is currently out of stock.');
      return;
    }
    const chosenSize = size || (p.sizes && p.sizes[0]) || 'Free Size';
    const existing = state.bag.find((item) => String(item.productId) === String(p.id) && item.size === chosenSize);
    if (existing) {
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
    document.getElementById('bag-count').textContent = String(bagCount);
    document.getElementById('wishlist-count').textContent = String(state.wishlist.length);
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
    const compModal = document.getElementById('compare-modal');
    if (compModal) compModal.hidden = true;
    const storyModal = document.getElementById('story-modal');
    if (storyModal) storyModal.hidden = true;
    document.getElementById('wishlist-drawer').hidden = true;
    document.getElementById('bag-drawer').hidden = true;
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
    document.getElementById('compare-close')?.addEventListener('click', closeAllOverlays);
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
    document.getElementById('compare-open-btn')?.addEventListener('click', openCompareModal);
    document.getElementById('compare-clear-btn')?.addEventListener('click', () => {
      state.compareIds = [];
      renderCompareBar();
      renderCatalog();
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
      document.querySelector('.cat-nav').classList.toggle('is-open');
    });

    document.getElementById('mobile-filter-open').addEventListener('click', () => {
      openOverlay('filter-sidebar');
    });

    document.getElementById('hero-kurtas-btn').addEventListener('click', () => {
      setCategory('kurtas', true);
    });

    document.getElementById('view-all-cat-btn').addEventListener('click', () => {
      setCategory('all', true);
    });

    // Account & Auth Modal Events
    document.getElementById('header-signin-btn').addEventListener('click', () => {
      state.pendingAction = null;
      openAuthModal('Sign in with your Email ID and Password.', 'signin');
    });
    document.getElementById('header-signup-btn').addEventListener('click', () => {
      state.pendingAction = null;
      openAuthModal('Create your Tadko Chhayo account with Name, Mobile No., Email ID & Password.', 'signup');
    });
    document.getElementById('account-btn').addEventListener('click', () => {
      state.pendingAction = null;
      openAuthModal();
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

    document.querySelectorAll('.auth-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchAuthTab(btn.dataset.authTab));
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
        email: payload.email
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
      if (pass.length < 4) {
        errEl.textContent = 'Password must be at least 4 characters.';
        errEl.hidden = false;
        return;
      }

      pendingSignup = { name: cleanName, phone: cleanPhone, email: rawEmail, password: pass };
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

      const compareBtn = e.target.closest('[data-compare-toggle]');
      if (compareBtn) {
        e.stopPropagation();
        toggleCompare(compareBtn.dataset.compareToggle);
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

    document.getElementById('checkout-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.bag.length === 0) return;

      const submitBtn = document.getElementById('place-order-submit');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Placing Order...';

      const form = e.target;
      const fd = new FormData(form);
      const totals = getBagTotals();

      const payload = {
        customerName: fd.get('customerName'),
        phone: fd.get('phone'),
        email: fd.get('email') || '',
        address: fd.get('address'),
        paymentMethod: fd.get('paymentMethod') || 'COD',
        items: state.bag.map((item) => ({
          productId: item.productId,
          name: item.name,
          size: item.size,
          qty: item.qty,
          price: item.price
        })),
        subtotal: totals.subtotal,
        discount: totals.discount,
        shipping: totals.shipping,
        total: totals.total
      };

      try {
        const res = await window.TadkoAPI.placeOrder(payload);
        const orderId = (res.order && res.order.id) || `TC-${Date.now()}`;
        document.getElementById('confirmed-order-id').textContent = orderId;

        const num = (state.settings.whatsappNumber || '916356095706').replace(/\D/g, '');
        const itemsText = payload.items.map((i) => `• ${i.name} (${i.size}) x${i.qty} = ${formatINR(i.price * i.qty)}`).join('\n');
        const waText = encodeURIComponent(
          `Namaste Tadko Chhayo! New Order ${orderId}\nName: ${payload.customerName}\nPhone: ${payload.phone}\nItems:\n${itemsText}\nTotal: ${formatINR(payload.total)}\nPayment: ${payload.paymentMethod}\nAddress: ${payload.address}`
        );
        document.getElementById('confirm-wa-link').href = `https://wa.me/${num}?text=${waText}`;

        state.bag = [];
        state.appliedPromo = null;
        saveJson(BAG_KEY, []);
        updateCounts();
        form.reset();
        form.hidden = true;
        document.getElementById('order-success-view').hidden = false;
      } catch (err) {
        showToast(err.message || 'Could not place order. Please try again.');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Place Royal Order';
      }
    });

    document.getElementById('continue-shopping-btn').addEventListener('click', closeAllOverlays);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllOverlays();
    });
  }

  init();
})();
