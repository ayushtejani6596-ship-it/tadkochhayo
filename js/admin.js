(function () {
  'use strict';

  const state = {
    mode: 'local',
    settings: {},
    categories: [],
    products: [],
    orders: [],
    customers: []
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatINR(n) {
    return '₹' + Number(n || 0).toLocaleString('en-IN');
  }

  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('admin-toast');
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
  }

  async function init() {
    const mode = await window.TadkoAPI.getMode();
    state.mode = mode;
    const modeText = mode === 'd1'
      ? 'Live Store Connected — tadkochhayo.com'
      : 'Storefront Preview Mode';
    document.getElementById('login-mode-pill').textContent = modeText;

    bindEvents();

    if (window.TadkoAPI.isLoggedIn()) {
      try {
        await loadDashboard();
        showApp();
      } catch (_) {
        window.TadkoAPI.logout();
      }
    }
  }

  function showApp() {
    document.getElementById('login-stage').hidden = true;
    document.getElementById('admin-app').hidden = false;
    document.getElementById('admin-mode-badge').textContent =
      state.mode === 'd1' ? 'Store Live' : 'Preview Mode';
  }

  async function loadDashboard() {
    const snap = await window.TadkoAPI.getAdminSnapshot();
    state.mode = snap.mode || state.mode;
    state.settings = snap.settings || {};
    state.categories = snap.categories || [];
    state.products = snap.products || [];
    state.orders = snap.orders || [];
    state.customers = snap.customers || [];

    renderOverview();
    renderProductsTable();
    renderCategoriesTable();
    renderOrdersList();
    renderCustomersTable();
    populateSettingsForm();
    populateCategoryDropdowns();
  }

  function renderOverview() {
    const inStock = state.products.filter((p) => p.availability === 'in_stock').length;
    const pendingCount = state.orders.filter((o) => o.status === 'Pending').length;
    const revenue = state.orders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + Number(o.total || 0), 0);

    document.getElementById('kpi-grid').innerHTML = `
      <div class="kpi-card"><span>Total Products</span><strong>${state.products.length}</strong></div>
      <div class="kpi-card"><span>Registered Customers</span><strong>${state.customers.length}</strong></div>
      <div class="kpi-card"><span>Ready to Ship</span><strong>${inStock}</strong></div>
      <div class="kpi-card"><span>Orders (${state.orders.length})</span><strong>${formatINR(revenue)}</strong></div>
    `;

    const banner = document.getElementById('storage-info-banner');
    const promo = state.settings.promoCode
      ? `${esc(state.settings.promoCode)} (${Number(state.settings.promoDiscountPct || 0)}% OFF)`
      : 'None active';
    const storeStatus = state.settings.comingSoonMode ? 'Coming Soon Redirect Active' : 'Public Storefront Open';
    banner.innerHTML = `
      <strong>Boutique Quick Insights</strong> — All catalog, pricing, and order changes publish immediately to <code>tadkochhayo.com</code>.
      <div class="insight-grid">
        <div class="insight-item"><span>Storefront Mode</span><strong>${storeStatus}</strong></div>
        <div class="insight-item"><span>Pending Orders</span><strong>${pendingCount} awaiting action</strong></div>
        <div class="insight-item"><span>Active Promo Code</span><strong>${promo}</strong></div>
        <div class="insight-item"><span>Free Shipping Above</span><strong>${formatINR(state.settings.freeShippingAbove || 1999)}</strong></div>
      </div>
    `;
  }

  function populateCategoryDropdowns() {
    const filterSel = document.getElementById('admin-prod-cat-filter');
    const formSel = document.getElementById('prod-cat-select');
    const prevFilter = filterSel.value;

    filterSel.innerHTML = '<option value="all">All Categories</option>' +
      state.categories.map((c) => `<option value="${esc(c.slug)}">${esc(c.name)}</option>`).join('');
    filterSel.value = prevFilter || 'all';

    formSel.innerHTML = state.categories.map((c) => `<option value="${esc(c.slug)}">${esc(c.name)}</option>`).join('');
  }

  function renderProductsTable() {
    const search = document.getElementById('admin-prod-search').value.trim().toLowerCase();
    const catFilter = document.getElementById('admin-prod-cat-filter').value;
    const tbody = document.getElementById('admin-products-tbody');

    const rows = state.products.filter((p) => {
      if (catFilter !== 'all' && p.categorySlug !== catFilter) return false;
      if (search) {
        const hay = `${p.name} ${p.sku} ${p.fabric} ${p.color}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--ink-muted);padding:24px;">No products found.</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map((p) => {
      const cat = state.categories.find((c) => c.slug === p.categorySlug);
      return `
        <tr>
          <td>
            <div class="prod-cell">
              <img src="${esc(p.image || 'assets/products/sindoor-kurta-1.jpg')}" alt="" />
              <div>
                <strong>${esc(p.name)}</strong>
                <small>${esc(p.sku)} • ${esc(p.fabric || '')} • ${esc((p.sizes || []).join(', '))}</small>
              </div>
            </div>
          </td>
          <td>${esc(cat ? cat.name : p.categorySlug)}</td>
          <td><strong>${formatINR(p.price)}</strong><br/><small style="text-decoration:line-through;color:var(--ink-muted);">${formatINR(p.mrp)}</small></td>
          <td>
            <select class="mini-btn" data-quick-avail="${esc(p.id)}">
              <option value="in_stock" ${p.availability === 'in_stock' ? 'selected' : ''}>Ready to Ship</option>
              <option value="warehouse_only" ${p.availability === 'warehouse_only' ? 'selected' : ''}>Warehouse Only</option>
              <option value="made_to_order" ${p.availability === 'made_to_order' ? 'selected' : ''}>Made to Order</option>
              <option value="out_of_stock" ${p.availability === 'out_of_stock' ? 'selected' : ''}>Out of Stock</option>
            </select>
          </td>
          <td>
            <div class="row-actions">
              <button type="button" class="mini-btn" data-edit-prod="${esc(p.id)}">Edit</button>
              <button type="button" class="mini-btn" data-dup-prod="${esc(p.id)}">Duplicate</button>
              <button type="button" class="mini-btn del" data-del-prod="${esc(p.id)}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderCategoriesTable() {
    const tbody = document.getElementById('admin-categories-tbody');
    const sorted = [...state.categories].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    tbody.innerHTML = sorted.map((c) => `
      <tr>
        <td>
          <div class="prod-cell">
            <img src="${esc(c.image || 'assets/products/sindoor-kurta-1.jpg')}" alt="" />
            <div><strong>${esc(c.name)}</strong><small>${esc(c.description || '')}</small></div>
          </div>
        </td>
        <td><code>${esc(c.slug)}</code></td>
        <td>${Number(c.sortOrder || 1)}</td>
        <td>${c.active === false ? 'Hidden' : 'Active'}</td>
        <td>
          <div class="row-actions">
            <button type="button" class="mini-btn" data-edit-cat="${esc(c.id)}">Edit</button>
            <button type="button" class="mini-btn del" data-del-cat="${esc(c.id)}">Delete</button>
          </div>
        </td>
      </tr>
    `).join('');
  }

  function toWaDigits(phone) {
    const d = String(phone || '').replace(/\D/g, '');
    if (!d) return '';
    return d.length === 10 ? `91${d}` : d;
  }

  function renderOrdersList() {
    const list = document.getElementById('admin-orders-list');
    const filterEl = document.getElementById('admin-order-status-filter');
    const statusFilter = filterEl ? filterEl.value : 'all';
    const visible = statusFilter === 'all'
      ? state.orders
      : state.orders.filter((o) => o.status === statusFilter);

    if (visible.length === 0) {
      list.innerHTML = '<div class="info-banner">No matching orders found. Customer orders placed at checkout appear here automatically.</div>';
      return;
    }

    list.innerHTML = visible.map((o) => {
      const itemsHtml = (o.items || []).map((i) =>
        `<div>• ${esc(i.name)} (${esc(i.size)}) × ${i.qty} — ${formatINR(i.price * i.qty)}</div>`
      ).join('');
      const waPhone = toWaDigits(o.phone);
      const waText = encodeURIComponent(
        `Namaste ${o.customerName}, your Tadko Chhayo order ${o.id} (${formatINR(o.total)}) is currently: ${o.status}.`
      );
      const waBtn = waPhone
        ? `<a href="https://wa.me/${esc(waPhone)}?text=${waText}" target="_blank" rel="noopener" class="wa-mini-btn">WhatsApp Customer</a>`
        : '';
      return `
        <div class="order-card">
          <div class="order-top">
            <div>
              <strong>${esc(o.id)}</strong> • ${esc(o.customerName)} (${esc(o.phone)})
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong>${formatINR(o.total)}</strong>
              <select class="mini-btn" data-order-status="${esc(o.id)}">
                ${['Pending', 'Confirmed', 'Packed', 'Shipped', 'Delivered', 'Cancelled'].map((st) =>
                  `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`
                ).join('')}
              </select>
              ${waBtn}
            </div>
          </div>
          <div class="order-items">${itemsHtml}</div>
          <div class="order-meta">Payment: ${esc(o.paymentMethod)} • Address: ${esc(o.address)}</div>
        </div>
      `;
    }).join('');
  }

  function renderCustomersTable() {
    const tbody = document.getElementById('admin-customers-tbody');
    const badge = document.getElementById('customers-count-badge');
    if (!tbody) return;
    const search = (document.getElementById('admin-customer-search')?.value || '').trim().toLowerCase();
    const rows = state.customers.filter((c) => {
      if (!search) return true;
      return `${c.name || ''} ${c.email || ''} ${c.phone || ''}`.toLowerCase().includes(search);
    });
    if (badge) badge.textContent = `${state.customers.length} Customer${state.customers.length === 1 ? '' : 's'}`;
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:24px;">No registered customers found yet.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map((c) => {
      const waPhone = toWaDigits(c.phone);
      const waText = encodeURIComponent(`Namaste ${c.name}, greetings from Tadko Chhayo Boutique!`);
      const waLink = waPhone
        ? `<a href="https://wa.me/${esc(waPhone)}?text=${waText}" target="_blank" rel="noopener" class="wa-mini-btn">WhatsApp</a>`
        : '<span style="color:var(--ink-muted);font-size:0.75rem;">—</span>';
      return `
        <tr>
          <td><strong>${esc(c.name || 'Customer')}</strong></td>
          <td>${esc(c.email || '')}</td>
          <td>${esc(c.phone || '')}</td>
          <td>${Number(c.orderCount || 0)}</td>
          <td><strong>${formatINR(c.totalSpent || 0)}</strong></td>
          <td>${waLink}</td>
        </tr>
      `;
    }).join('');
  }

  function renderProdPreviewStrip() {
    const strip = document.getElementById('prod-img-preview-strip');
    const txt = document.getElementById('prod-images-text');
    const primary = document.getElementById('prod-image-url');
    if (!strip || !txt) return;
    const lines = txt.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const list = lines.length ? lines : (primary?.value.trim() ? [primary.value.trim()] : []);
    if (!list.length) {
      strip.hidden = true;
      strip.innerHTML = '';
      return;
    }
    strip.hidden = false;
    strip.innerHTML = list.slice(0, 4).map((src, i) => `
      <div class="prod-preview-item" title="Angle ${i + 1}">
        <img src="${esc(src)}" alt="Preview angle ${i + 1}" />
      </div>
    `).join('');
  }

  function populateSettingsForm() {
    const form = document.getElementById('settings-form');
    const s = state.settings;
    form.announcementText.value = s.announcementText || '';
    form.whatsappNumber.value = s.whatsappNumber || '';
    form.supportEmail.value = s.supportEmail || '';
    form.freeShippingAbove.value = s.freeShippingAbove ?? 1999;
    form.shippingFee.value = s.shippingFee ?? 99;
    form.promoCode.value = s.promoCode || '';
    form.promoDiscountPct.value = s.promoDiscountPct ?? 10;
    form.comingSoonMode.checked = Boolean(s.comingSoonMode);
  }

  function openProductModal(product) {
    const form = document.getElementById('product-form');
    form.reset();
    document.getElementById('prod-modal-title').textContent = product ? 'Edit Product' : 'Add Product';

    if (product) {
      form.id.value = product.id;
      form.name.value = product.name || '';
      form.sku.value = product.sku || '';
      form.categorySlug.value = product.categorySlug || (state.categories[0]?.slug || 'kurtas');
      form.availability.value = product.availability || 'in_stock';
      form.price.value = product.price || 0;
      form.mrp.value = product.mrp || product.price || 0;
      form.fabric.value = product.fabric || '';
      form.occasion.value = product.occasion || '';
      form.silhouette.value = product.silhouette || '';
      form.badge.value = product.badge || '';
      form.color.value = product.color || '';
      form.colorHex.value = product.colorHex || '#9E1422';
      form.image.value = product.image || '';
      form.imagesText.value = (product.images && product.images.length ? product.images : [product.image || '']).filter(Boolean).join('\n');
      form.description.value = product.description || '';
      form.featured.checked = Boolean(product.featured);
      const sizes = product.sizes || [];
      document.querySelectorAll('#prod-size-checks input').forEach((cb) => {
        cb.checked = sizes.includes(cb.value);
      });
    } else {
      form.id.value = '';
      form.availability.value = 'in_stock';
      form.colorHex.value = '#9E1422';
      form.image.value = 'assets/products/sindoor-kurta-1.jpg';
      form.imagesText.value = '';
      document.querySelectorAll('#prod-size-checks input').forEach((cb) => {
        cb.checked = ['S', 'M', 'L', 'XL'].includes(cb.value);
      });
    }

    document.getElementById('product-modal').hidden = false;
    renderProdPreviewStrip();
  }

  function openCategoryModal(category) {
    const form = document.getElementById('category-form');
    form.reset();
    document.getElementById('cat-modal-title').textContent = category ? 'Edit Category' : 'Add Category';
    if (category) {
      form.id.value = category.id;
      form.name.value = category.name || '';
      form.slug.value = category.slug || '';
      form.description.value = category.description || '';
      form.image.value = category.image || '';
      form.sortOrder.value = category.sortOrder || 1;
      form.active.checked = category.active !== false;
    } else {
      form.id.value = '';
      form.sortOrder.value = state.categories.length + 1;
      form.active.checked = true;
      form.image.value = 'assets/products/sindoor-kurta-1.jpg';
    }
    document.getElementById('category-modal').hidden = false;
  }

  // Compress uploaded photo cleanly so it fits inside D1/localStorage easily
  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxW = 440;
          const scale = Math.min(1, maxW / img.width);
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.onerror = () => reject(new Error('Invalid image file'));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });
  }

  function switchTab(tabName) {
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.hidden = panel.id !== `tab-${tabName}`;
    });
  }

  function bindEvents() {
    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('login-error');
      errEl.hidden = true;
      const adminId = document.getElementById('admin-id').value.trim();
      const password = document.getElementById('admin-password').value;
      try {
        await window.TadkoAPI.adminLogin(adminId, password);
        await loadDashboard();
        showApp();
      } catch (err) {
        errEl.textContent = err.message || 'Login failed';
        errEl.hidden = false;
      }
    });

    document.getElementById('logout-btn').addEventListener('click', () => {
      window.TadkoAPI.logout();
      window.location.reload();
    });

    document.querySelector('.admin-nav').addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-tab');
      if (btn) switchTab(btn.dataset.tab);
    });

    document.getElementById('quick-add-prod-btn').addEventListener('click', () => {
      switchTab('products');
      openProductModal(null);
    });
    document.getElementById('add-product-btn').addEventListener('click', () => openProductModal(null));
    document.getElementById('add-category-btn').addEventListener('click', () => openCategoryModal(null));

    document.getElementById('close-prod-modal').addEventListener('click', () => {
      document.getElementById('product-modal').hidden = true;
    });
    document.getElementById('close-cat-modal').addEventListener('click', () => {
      document.getElementById('category-modal').hidden = true;
    });

    document.getElementById('admin-prod-search').addEventListener('input', renderProductsTable);
    document.getElementById('admin-prod-cat-filter').addEventListener('change', renderProductsTable);
    document.getElementById('admin-order-status-filter')?.addEventListener('change', renderOrdersList);
    document.getElementById('admin-customer-search')?.addEventListener('input', renderCustomersTable);
    document.getElementById('prod-images-text')?.addEventListener('input', renderProdPreviewStrip);
    document.getElementById('prod-image-url')?.addEventListener('input', renderProdPreviewStrip);

    // Auto-fill category slug when creating a new category
    const catForm = document.getElementById('category-form');
    catForm.name.addEventListener('input', () => {
      if (!catForm.id.value) {
        catForm.slug.value = catForm.name.value
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
      }
    });

    // Export Orders CSV
    document.getElementById('export-orders-csv-btn')?.addEventListener('click', () => {
      if (!state.orders.length) {
        toast('No orders to export yet');
        return;
      }
      const csvCell = (val) => `"${String(val == null ? '' : val).replace(/"/g, '""')}"`;
      const rows = [
        ['Order ID', 'Customer', 'Phone', 'Email', 'Status', 'Payment', 'Total', 'Items', 'Address', 'Date']
      ];
      state.orders.forEach((o) => {
        const summary = (o.items || []).map((i) => `${i.name} (${i.size}) x${i.qty}`).join('; ');
        rows.push([o.id, o.customerName, o.phone, o.email || '', o.status, o.paymentMethod, o.total, summary, o.address, o.createdAt || '']);
      });
      const csv = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tadkochhayo-orders-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Orders CSV exported');
    });

    // Product image file upload compression (supports up to 4 angles)
    document.getElementById('prod-image-file').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []).slice(0, 4);
      if (files.length === 0) return;
      try {
        const urls = await Promise.all(files.map(compressImageFile));
        document.getElementById('prod-image-url').value = urls[0];
        const existing = document.getElementById('prod-images-text').value
          .split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        const merged = files.length > 1 ? urls : [urls[0], ...existing.slice(1)];
        document.getElementById('prod-images-text').value = merged.slice(0, 4).join('\n');
        renderProdPreviewStrip();
        toast(`${urls.length} photo(s) attached & compressed`);
      } catch (err) {
        toast(err.message);
      }
    });

    // Save Product
    document.getElementById('product-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const sizes = Array.from(document.querySelectorAll('#prod-size-checks input:checked')).map((c) => c.value);
      const primaryImg = form.image.value.trim() || 'assets/products/sindoor-kurta-1.jpg';
      const extraImgs = form.imagesText.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const images = extraImgs.length ? extraImgs : [primaryImg];
      const payload = {
        id: form.id.value ? Number(form.id.value) : null,
        name: form.name.value.trim(),
        sku: form.sku.value.trim(),
        categorySlug: form.categorySlug.value,
        availability: form.availability.value,
        price: Number(form.price.value),
        mrp: Number(form.mrp.value),
        fabric: form.fabric.value.trim(),
        occasion: form.occasion.value.trim(),
        silhouette: form.silhouette.value.trim(),
        badge: form.badge.value.trim(),
        color: form.color.value.trim(),
        colorHex: form.colorHex.value,
        image: images[0],
        images,
        description: form.description.value.trim(),
        featured: form.featured.checked,
        sizes: sizes.length ? sizes : ['Free Size']
      };

      try {
        await window.TadkoAPI.saveProduct(payload);
        document.getElementById('product-modal').hidden = true;
        await loadDashboard();
        toast('Product saved!');
      } catch (err) {
        toast(err.message || 'Failed to save product');
      }
    });

    // Save Category
    document.getElementById('category-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const slug = form.slug.value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
      const payload = {
        id: form.id.value ? Number(form.id.value) : null,
        name: form.name.value.trim(),
        slug,
        description: form.description.value.trim(),
        image: form.image.value.trim() || 'assets/products/sindoor-kurta-1.jpg',
        sortOrder: Number(form.sortOrder.value || 1),
        active: form.active.checked
      };
      try {
        await window.TadkoAPI.saveCategory(payload);
        document.getElementById('category-modal').hidden = true;
        await loadDashboard();
        toast('Category saved!');
      } catch (err) {
        toast(err.message || 'Failed to save category');
      }
    });

    // Table delegations
    document.getElementById('admin-products-tbody').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-prod]');
      if (editBtn) {
        const p = state.products.find((item) => String(item.id) === String(editBtn.dataset.editProd));
        if (p) openProductModal(p);
        return;
      }
      const dupBtn = e.target.closest('[data-dup-prod]');
      if (dupBtn) {
        const p = state.products.find((item) => String(item.id) === String(dupBtn.dataset.dupProd));
        if (p) {
          openProductModal({
            ...p,
            id: '',
            name: `${p.name} (Copy)`,
            sku: `${p.sku}-COPY`
          });
          document.getElementById('prod-modal-title').textContent = 'Duplicate Product';
        }
        return;
      }
      const delBtn = e.target.closest('[data-del-prod]');
      if (delBtn && confirm('Delete this product?')) {
        try {
          await window.TadkoAPI.deleteProduct(delBtn.dataset.delProd);
          await loadDashboard();
          toast('Product deleted');
        } catch (err) {
          toast(err.message || 'Delete failed');
        }
      }
    });

    document.getElementById('admin-products-tbody').addEventListener('change', async (e) => {
      const sel = e.target.closest('[data-quick-avail]');
      if (!sel) return;
      const p = state.products.find((item) => String(item.id) === String(sel.dataset.quickAvail));
      if (!p) return;
      try {
        await window.TadkoAPI.saveProduct({ ...p, availability: sel.value });
        p.availability = sel.value;
        renderOverview();
        toast('Availability updated');
      } catch (err) {
        toast(err.message || 'Update failed');
      }
    });

    document.getElementById('admin-categories-tbody').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-cat]');
      if (editBtn) {
        const c = state.categories.find((item) => String(item.id) === String(editBtn.dataset.editCat));
        if (c) openCategoryModal(c);
        return;
      }
      const delBtn = e.target.closest('[data-del-cat]');
      if (delBtn && confirm('Delete this category?')) {
        await window.TadkoAPI.deleteCategory(delBtn.dataset.delCat);
        await loadDashboard();
        toast('Category deleted');
      }
    });

    document.getElementById('admin-orders-list').addEventListener('change', async (e) => {
      const sel = e.target.closest('[data-order-status]');
      if (!sel) return;
      try {
        await window.TadkoAPI.updateOrderStatus(sel.dataset.orderStatus, sel.value);
        const ord = state.orders.find((o) => String(o.id) === String(sel.dataset.orderStatus));
        if (ord) ord.status = sel.value;
        renderOverview();
        toast(`Order updated to ${sel.value}`);
      } catch (err) {
        toast(err.message || 'Could not update status');
      }
    });

    // Settings Save
    document.getElementById('settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const payload = {
        announcementText: form.announcementText.value.trim(),
        whatsappNumber: form.whatsappNumber.value.trim(),
        supportEmail: form.supportEmail.value.trim(),
        freeShippingAbove: Number(form.freeShippingAbove.value || 1999),
        shippingFee: Number(form.shippingFee.value || 99),
        promoCode: form.promoCode.value.trim().toUpperCase(),
        promoDiscountPct: Number(form.promoDiscountPct.value || 0),
        comingSoonMode: form.comingSoonMode.checked
      };
      await window.TadkoAPI.saveSettings(payload);
      await loadDashboard();
      toast('Store settings saved!');
    });

    // Backup Export/Import/Reset
    document.getElementById('export-json-btn').addEventListener('click', () => {
      const snapshot = {
        exportedAt: new Date().toISOString(),
        settings: state.settings,
        categories: state.categories,
        products: state.products,
        orders: state.orders
      };
      const json = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tadkochhayo-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Live catalog backup downloaded');
    });

    document.getElementById('import-json-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        window.TadkoAPI.importLocalJson(text);
        await loadDashboard();
        toast('Backup imported!');
      } catch (err) {
        toast(err.message || 'Invalid JSON file');
      }
    });

    document.getElementById('reset-demo-btn').addEventListener('click', async () => {
      if (!confirm('Reset local catalog back to default Rajwadi demo items?')) return;
      window.TadkoAPI.resetLocalDemo();
      await loadDashboard();
      toast('Demo catalog restored');
    });
  }

  init();
})();
