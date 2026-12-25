(function () {
  'use strict';

  const STORAGE_KEY = 'tadko_chhayo_store_v2';
  const TOKEN_KEY = 'tadko_chhayo_admin_token';
  const CUST_TOKEN_KEY = 'tadko_chhayo_customer_token';
  const CUST_USER_KEY = 'tadko_chhayo_customer_user';
  const LOCAL_CUST_KEY = 'tadko_chhayo_local_customers';

  function cloneSeed() {
    return JSON.parse(JSON.stringify(window.TADKO_SEED));
  }

  function readLocalStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seeded = cloneSeed();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
        return seeded;
      }
      const parsed = JSON.parse(raw);
      return {
        settings: Object.assign({}, window.TADKO_SEED.settings, parsed.settings || {}),
        categories: Array.isArray(parsed.categories) ? parsed.categories : cloneSeed().categories,
        products: Array.isArray(parsed.products) ? parsed.products : cloneSeed().products,
        orders: Array.isArray(parsed.orders) ? parsed.orders : []
      };
    } catch (_) {
      return cloneSeed();
    }
  }

  function writeLocalStore(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (err) {
      console.warn('Could not save to localStorage:', err);
    }
  }

  function getAuthToken() {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function setAuthToken(token) {
    try {
      if (token) sessionStorage.setItem(TOKEN_KEY, token);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch (_) {}
  }

  function getCustomerSession() {
    try {
      const token = localStorage.getItem(CUST_TOKEN_KEY) || '';
      const rawUser = localStorage.getItem(CUST_USER_KEY);
      const user = rawUser ? JSON.parse(rawUser) : null;
      return token && user ? { token, user } : null;
    } catch (_) {
      return null;
    }
  }

  function setCustomerSession(token, user) {
    try {
      if (token && user) {
        localStorage.setItem(CUST_TOKEN_KEY, token);
        localStorage.setItem(CUST_USER_KEY, JSON.stringify(user));
      } else {
        localStorage.removeItem(CUST_TOKEN_KEY);
        localStorage.removeItem(CUST_USER_KEY);
      }
    } catch (_) {}
  }

  let detectedMode = null; // 'd1' | 'local'

  async function apiFetch(path, options = {}) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    const token = options.useCustomerToken ? (getCustomerSession()?.token || '') : getAuthToken();
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }
    const fetchOpts = Object.assign({}, options, { headers });
    delete fetchOpts.useCustomerToken;

    const res = await fetch(path, fetchOpts);
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : {};
    } catch (_) {
      json = { error: text };
    }
    if (!res.ok) {
      const err = new Error((json && json.error) || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  window.TadkoAPI = {
    async getMode() {
      if (detectedMode) return detectedMode;
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (res.ok) {
          const info = await res.json();
          if (info && info.d1Connected) {
            detectedMode = 'd1';
            return 'd1';
          }
        }
      } catch (_) {}
      detectedMode = 'local';
      return 'local';
    },

    async getStoreData() {
      const mode = await this.getMode();
      if (mode === 'd1') {
        try {
          const data = await apiFetch('/api/store', { method: 'GET', cache: 'no-store' });
          return { mode: 'd1', ...data };
        } catch (err) {
          console.warn('D1 store fetch failed, falling back to local store:', err);
        }
      }
      const local = readLocalStore();
      return {
        mode: 'local',
        settings: local.settings,
        categories: local.categories,
        products: local.products
      };
    },

    // =========================================================
    // Customer Authentication (Sign Up / Sign In)
    // =========================================================
    getCustomer() {
      return getCustomerSession()?.user || null;
    },

    customerLogout() {
      setCustomerSession('', null);
    },

    async refreshCustomerProfile() {
      const mode = await this.getMode();
      if (mode === 'd1') {
        const res = await apiFetch('/api/auth', { method: 'GET', cache: 'no-store', useCustomerToken: true });
        if (res && res.user) {
          const cur = getCustomerSession();
          setCustomerSession(cur ? cur.token : '', res.user);
          return res.user;
        }
      }
      return this.getCustomer();
    },

    async updateCustomerProfile({ name, phone }) {
      const cleanName = String(name || '').trim().replace(/\s+/g, ' ');
      const cleanPhone = String(phone || '').replace(/\D/g, '');
      if (cleanName.length < 2 || !/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(cleanName)) {
        throw new Error('Full Name must contain letters/words only.');
      }
      if (!/^\d{10}$/.test(cleanPhone)) {
        throw new Error('Mobile number must be exactly 10 digits.');
      }

      const mode = await this.getMode();
      if (mode === 'd1') {
        const res = await apiFetch('/api/auth', {
          method: 'PATCH',
          useCustomerToken: true,
          body: JSON.stringify({ action: 'update_profile', name: cleanName, phone: cleanPhone })
        });
        if (res.token && res.user) setCustomerSession(res.token, res.user);
        return res.user;
      }

      const cur = getCustomerSession();
      if (!cur) throw new Error('Please sign in first.');
      const updated = { ...cur.user, name: cleanName, phone: cleanPhone };
      setCustomerSession(cur.token, updated);
      return updated;
    },

    async saveCustomerAddresses(addresses) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        const res = await apiFetch('/api/auth', {
          method: 'PATCH',
          useCustomerToken: true,
          body: JSON.stringify({ action: 'save_addresses', addresses })
        });
        const cur = getCustomerSession();
        if (cur && res.user) setCustomerSession(cur.token, res.user);
        return res.user;
      }

      const cur = getCustomerSession();
      if (!cur) throw new Error('Please sign in first.');
      const updated = { ...cur.user, savedAddresses: addresses };
      setCustomerSession(cur.token, updated);
      return updated;
    },

    async lookupPincode(pin) {
      const cleanPin = String(pin || '').replace(/\D/g, '');
      if (!/^\d{6}$/.test(cleanPin)) {
        throw new Error('Enter a valid 6-digit PIN code.');
      }
      try {
        return await apiFetch(`/api/pincode?pin=${encodeURIComponent(cleanPin)}`, { method: 'GET' });
      } catch (err) {
        // Fallback direct lookup when running offline/local preview without Worker
        if (err && (err.status === 404 || err.status === 400)) throw err;
        const res = await fetch(`https://api.postalpincode.in/pincode/${cleanPin}`);
        const data = await res.json();
        const first = Array.isArray(data) ? data[0] : null;
        if (!first || first.Status !== 'Success' || !first.PostOffice?.length) {
          throw new Error(`PIN code ${cleanPin} not found.`);
        }
        const offices = first.PostOffice.map((po) => ({
          name: String(po.Name || '').trim(),
          branchType: String(po.BranchType || '').trim(),
          deliveryStatus: String(po.DeliveryStatus || '').trim(),
          district: String(po.District || '').trim(),
          state: String(po.State || '').trim()
        }));
        return {
          ok: true,
          pincode: cleanPin,
          district: offices[0].district,
          state: offices[0].state,
          postOffices: offices
        };
      }
    },

    async sendSignupOtp({ name, email, phone, channel = 'email' }) {
      const cleanName = String(name || '').trim().replace(/\s+/g, ' ');
      const rawEmail = String(email || '').trim();
      const cleanPhone = String(phone || '').trim();
      if (cleanName.length < 2 || !/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(cleanName)) {
        throw new Error('Full Name must contain letters/words only (no numbers or symbols).');
      }
      if (!/^\d{10}$/.test(cleanPhone)) {
        throw new Error('Mobile number must be exactly 10 digits (numbers only).');
      }
      if (/[A-Z]/.test(rawEmail)) throw new Error('Email ID must be in small (lowercase) letters only.');
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(rawEmail)) {
        throw new Error('Please enter a valid lowercase Email ID (e.g. name@gmail.com).');
      }

      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/otp', {
          method: 'POST',
          body: JSON.stringify({ action: 'send', name: cleanName, email: rawEmail, phone: cleanPhone, channel })
        });
      }
      throw new Error('Email OTP delivery requires Cloudflare D1 + Email sender setup.');
    },

    async verifySignupOtp({ email, phone, otp }) {
      const rawEmail = String(email || '').trim();
      const cleanPhone = String(phone || '').trim();
      const cleanOtp = String(otp || '').trim();
      if (!/^\d{6}$/.test(cleanOtp)) throw new Error('Please enter the 6-digit OTP sent to your email.');

      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/otp', {
          method: 'POST',
          body: JSON.stringify({ action: 'verify', email: rawEmail, phone: cleanPhone, otp: cleanOtp })
        });
      }
      throw new Error('Email OTP verification requires Cloudflare D1 + Email sender setup.');
    },

    async sendLoginOtp({ identifier, channel = 'sms' }) {
      const mode = await this.getMode();
      if (mode !== 'd1') throw new Error('OTP login requires the live Cloudflare API.');
      return await apiFetch('/api/otp', { method: 'POST', body: JSON.stringify({ action: 'send_login', identifier: String(identifier || '').trim(), channel }) });
    },

    async verifyLoginOtp({ identifier, otp }) {
      const mode = await this.getMode();
      if (mode !== 'd1') throw new Error('OTP login requires the live Cloudflare API.');
      const res = await apiFetch('/api/otp', { method: 'POST', body: JSON.stringify({ action: 'verify_login', identifier: String(identifier || '').trim(), otp: String(otp || '').trim() }) });
      if (res.token && res.user) setCustomerSession(res.token, res.user);
      return res.user;
    },

    async sendResetOtp(email) {
      const rawEmail = String(email || '').trim();
      if (/[A-Z]/.test(rawEmail)) throw new Error('Email ID must be in small (lowercase) letters only.');
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(rawEmail)) {
        throw new Error('Please enter your valid registered lowercase Email ID.');
      }
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/otp', {
          method: 'POST',
          body: JSON.stringify({ action: 'send_reset', email: rawEmail })
        });
      }
      throw new Error('Password reset OTP requires live Cloudflare server.');
    },

    async verifyResetOtp({ email, otp }) {
      const rawEmail = String(email || '').trim();
      const cleanOtp = String(otp || '').trim();
      if (!/^\d{6}$/.test(cleanOtp)) throw new Error('Please enter the 6-digit OTP sent to your email.');
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/otp', {
          method: 'POST',
          body: JSON.stringify({ action: 'verify_reset', email: rawEmail, otp: cleanOtp })
        });
      }
      throw new Error('Password reset OTP verification requires live Cloudflare server.');
    },

    async resetPassword({ email, newPassword, resetToken }) {
      const rawEmail = String(email || '').trim();
      if (String(newPassword || '').length < 10) throw new Error('New password must be at least 10 characters.');
      const mode = await this.getMode();
      if (mode === 'd1') {
        const res = await apiFetch('/api/auth', {
          method: 'POST',
          body: JSON.stringify({ action: 'reset_password', email: rawEmail, newPassword, resetToken })
        });
        if (res.token && res.user) setCustomerSession(res.token, res.user);
        return res.user;
      }
      throw new Error('Password reset requires live Cloudflare server.');
    },

    async customerSignup({ name, email, phone, password, otpToken }) {
      const cleanName = String(name || '').trim().replace(/\s+/g, ' ');
      const rawEmail = String(email || '').trim();
      const cleanPhone = String(phone || '').trim();
      const pass = String(password || '');
      if (cleanName.length < 2 || !/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(cleanName)) {
        throw new Error('Full Name must contain letters/words only (no numbers or symbols).');
      }
      if (!/^\d{10}$/.test(cleanPhone)) {
        throw new Error('Mobile number must be exactly 10 digits (numbers only).');
      }
      if (/[A-Z]/.test(rawEmail)) throw new Error('Email ID must be in small (lowercase) letters only.');
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(rawEmail)) {
        throw new Error('Please enter a valid lowercase Email ID (e.g. name@gmail.com).');
      }
      if (pass.length < 10) throw new Error('Password must be at least 10 characters.');
      if (!otpToken) throw new Error('Please verify your Email OTP before creating an account.');

      const mode = await this.getMode();
      if (mode === 'd1') {
        const res = await apiFetch('/api/auth', {
          method: 'POST',
          body: JSON.stringify({ action: 'signup', name: cleanName, email: rawEmail, phone: cleanPhone, password: pass, otpToken })
        });
        setCustomerSession(res.token, res.user);
        return res.user;
      }
      throw new Error('Sign up requires Cloudflare D1 + Email OTP verification.');
    },

    async customerSignin({ email, password }) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const mode = await this.getMode();
      if (mode === 'd1') {
        const res = await apiFetch('/api/auth', {
          method: 'POST',
          body: JSON.stringify({ action: 'signin', email: cleanEmail, password })
        });
        if (res.isAdmin && res.token) {
          setAuthToken(res.token);
          return { isAdmin: true };
        }
        setCustomerSession(res.token, res.user);
        return { isAdmin: false, user: res.user };
      }

      const localId = localStorage.getItem('tadko_local_admin_id') || '';
      const localPass = localStorage.getItem('tadko_local_admin_pass') || '';
      if (localId && localPass && cleanEmail === localId.toLowerCase() && password === localPass) {
        setAuthToken('local-admin-session');
        return { isAdmin: true };
      }

      const list = JSON.parse(localStorage.getItem(LOCAL_CUST_KEY) || '[]');
      const found = list.find((u) => u.email === cleanEmail && u.password === password);
      if (!found) {
        throw new Error('Invalid Email ID or Password.');
      }
      const user = { id: found.id, name: found.name, email: found.email, phone: found.phone };
      setCustomerSession('local-cust-' + user.id, user);
      return { isAdmin: false, user };
    },

    async placeOrder(orderPayload) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/orders', {
          method: 'POST',
          useCustomerToken: true,
          body: JSON.stringify(orderPayload)
        });
      }
      const local = readLocalStore();
      const newOrder = {
        ...orderPayload,
        id: `TC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
        status: 'Pending',
        createdAt: new Date().toISOString()
      };
      local.orders.unshift(newOrder);
      writeLocalStore(local);
      return { ok: true, order: newOrder };
    },

    async getRazorpayStatus() {
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/payment/razorpay', { method: 'GET', cache: 'no-store' });
      }
      return { ok: true, configured: false, mode: 'unconfigured' };
    },

    async createRazorpayOrder(orderPayload) {
      const mode = await this.getMode();
      if (mode !== 'd1') {
        throw new Error('Online Razorpay checkout requires live Cloudflare hosting with API keys.');
      }
      return await apiFetch('/api/payment/razorpay', {
        method: 'POST',
        useCustomerToken: true,
        body: JSON.stringify({ action: 'create_order', ...orderPayload })
      });
    },

    async verifyRazorpayPayment(verifyPayload) {
      return await apiFetch('/api/payment/razorpay', {
        method: 'POST',
        useCustomerToken: true,
        body: JSON.stringify({ action: 'verify', ...verifyPayload })
      });
    },

    async subscribeStockAlert({ productId, size, email }) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/stock-alerts', {
          method: 'POST',
          body: JSON.stringify({ productId, size, email })
        });
      }
      return {
        ok: true,
        message: `Reminder saved for ${email}! We'll notify you when restocked.`
      };
    },

    async trackOrder(orderId, contact = '') {
      const cleanId = String(orderId || '').trim();
      if (!cleanId) throw new Error('Please enter your Order ID.');
      const mode = await this.getMode();
      if (mode === 'd1') {
        const qs = new URLSearchParams({ track: cleanId });
        if (contact && String(contact).trim()) qs.set('contact', String(contact).trim());
        const res = await apiFetch(`/api/orders?${qs.toString()}`, {
          method: 'GET',
          cache: 'no-store',
          useCustomerToken: true
        });
        return res.order;
      }
      const local = readLocalStore();
      const found = (local.orders || []).find((o) => String(o.id).toUpperCase() === cleanId.toUpperCase());
      if (!found) throw new Error(`No order found with ID "${cleanId}".`);
      return found;
    },

    async getProductReviews(productId) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch(`/api/reviews?productId=${encodeURIComponent(productId)}`, {
          method: 'GET',
          cache: 'no-store'
        });
      }
      try {
        const all = JSON.parse(localStorage.getItem('tadko_chhayo_local_reviews') || '[]');
        const list = all.filter((r) => Number(r.productId) === Number(productId));
        const count = list.length;
        const avgRating = count ? Number((list.reduce((s, r) => s + r.rating, 0) / count).toFixed(1)) : 0;
        return { ok: true, reviews: list, avgRating, count };
      } catch (_) {
        return { ok: true, reviews: [], avgRating: 0, count: 0 };
      }
    },

    async submitProductReview({ productId, rating, comment, photoData = '' }) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/reviews', {
          method: 'POST',
          useCustomerToken: true,
          body: JSON.stringify({ productId, rating, comment, photoData })
        });
      }
      const user = this.getCustomer();
      if (!user) throw new Error('Please sign in to submit a review.');
      const rev = {
        id: Date.now(),
        productId: Number(productId),
        customerName: user.name || 'Customer',
        rating: Number(rating),
        comment,
        photoData,
        createdAt: new Date().toISOString()
      };
      const all = JSON.parse(localStorage.getItem('tadko_chhayo_local_reviews') || '[]');
      all.unshift(rev);
      localStorage.setItem('tadko_chhayo_local_reviews', JSON.stringify(all.slice(0, 60)));
      return { ok: true, review: rev };
    },

    // =========================================================
    // Admin Authentication (Admin ID + Password)
    // =========================================================
    async adminLogin(adminId, password) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        const res = await apiFetch('/api/admin/login', {
          method: 'POST',
          body: JSON.stringify({ adminId, password })
        });
        if (res.token) setAuthToken(res.token);
        return res;
      }
      throw new Error('Admin login requires the live Cloudflare D1 backend.');
    },

    isLoggedIn() {
      return Boolean(getAuthToken());
    },

    logout() {
      setAuthToken('');
    },

    async getAdminSnapshot() {
      const mode = await this.getMode();
      if (mode === 'd1') {
        const [store, ordersRes, custRes] = await Promise.all([
          apiFetch('/api/store?includeInactive=1', { method: 'GET', cache: 'no-store' }),
          apiFetch('/api/orders', { method: 'GET', cache: 'no-store' }),
          apiFetch('/api/admin/customers', { method: 'GET', cache: 'no-store' }).catch(() => ({ customers: [] }))
        ]);
        return {
          mode: 'd1',
          settings: store.settings,
          categories: store.categories,
          products: store.products,
          orders: ordersRes.orders || [],
          customers: custRes.customers || []
        };
      }
      const local = readLocalStore();
      return { mode: 'local', ...local, customers: await this.getAdminCustomers() };
    },

    async getAdminCustomers() {
      const mode = await this.getMode();
      if (mode === 'd1') {
        const res = await apiFetch('/api/admin/customers', { method: 'GET', cache: 'no-store' });
        return res.customers || [];
      }
      try {
        const list = JSON.parse(localStorage.getItem(LOCAL_CUST_KEY) || '[]');
        return Array.isArray(list) ? list : [];
      } catch (_) {
        return [];
      }
    },

    async getMyOrders() {
      const mode = await this.getMode();
      if (mode === 'd1') {
        const res = await apiFetch('/api/orders?mine=1', {
          method: 'GET',
          cache: 'no-store',
          useCustomerToken: true
        });
        return res.orders || [];
      }
      const user = this.getCustomer();
      if (!user) return [];
      const local = readLocalStore();
      const email = String(user.email || '').toLowerCase();
      const phone10 = String(user.phone || '').replace(/\D/g, '').slice(-10);
      return (local.orders || []).filter((o) => {
        const oEmail = String(o.email || '').toLowerCase();
        const oPhone = String(o.phone || '').replace(/\D/g, '').slice(-10);
        return (email && oEmail === email) || (phone10 && oPhone === phone10);
      });
    },

    async saveProduct(product) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        const method = product.id ? 'PUT' : 'POST';
        return await apiFetch('/api/admin/products', {
          method,
          body: JSON.stringify(product)
        });
      }
      const local = readLocalStore();
      if (product.id) {
        const idx = local.products.findIndex((p) => Number(p.id) === Number(product.id));
        if (idx >= 0) {
          local.products[idx] = { ...local.products[idx], ...product };
        }
      } else {
        const nextId = local.products.reduce((m, p) => Math.max(m, Number(p.id) || 0), 100) + 1;
        local.products.unshift({ ...product, id: nextId });
      }
      writeLocalStore(local);
      return { ok: true };
    },

    async deleteProduct(id) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch(`/api/admin/products?id=${encodeURIComponent(id)}`, {
          method: 'DELETE'
        });
      }
      const local = readLocalStore();
      local.products = local.products.filter((p) => Number(p.id) !== Number(id));
      writeLocalStore(local);
      return { ok: true };
    },

    async saveCategory(category) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        const method = category.id ? 'PUT' : 'POST';
        return await apiFetch('/api/admin/categories', {
          method,
          body: JSON.stringify(category)
        });
      }
      const local = readLocalStore();
      if (category.id) {
        const idx = local.categories.findIndex((c) => Number(c.id) === Number(category.id));
        if (idx >= 0) local.categories[idx] = { ...local.categories[idx], ...category };
      } else {
        const nextId = local.categories.reduce((m, c) => Math.max(m, Number(c.id) || 0), 0) + 1;
        local.categories.push({ ...category, id: nextId });
      }
      writeLocalStore(local);
      return { ok: true };
    },

    async deleteCategory(id) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch(`/api/admin/categories?id=${encodeURIComponent(id)}`, {
          method: 'DELETE'
        });
      }
      const local = readLocalStore();
      local.categories = local.categories.filter((c) => Number(c.id) !== Number(id));
      writeLocalStore(local);
      return { ok: true };
    },

    async updateOrderStatus(id, status) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/orders', {
          method: 'PATCH',
          body: JSON.stringify({ id, status })
        });
      }
      const local = readLocalStore();
      const order = local.orders.find((o) => String(o.id) === String(id));
      if (order) order.status = status;
      writeLocalStore(local);
      return { ok: true };
    },

    async saveSettings(settings) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify(settings)
        });
      }
      const local = readLocalStore();
      local.settings = { ...local.settings, ...settings };
      writeLocalStore(local);
      return { ok: true };
    },

    exportLocalJson() {
      return JSON.stringify(readLocalStore(), null, 2);
    },

    importLocalJson(jsonString) {
      const parsed = JSON.parse(jsonString);
      if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.categories)) {
        throw new Error('Invalid store JSON backup format');
      }
      writeLocalStore(parsed);
      return true;
    },

    resetLocalDemo() {
      const fresh = cloneSeed();
      writeLocalStore(fresh);
      return fresh;
    }
  };
})();
