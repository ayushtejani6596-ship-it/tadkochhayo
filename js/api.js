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

    async sendSignupOtp({ name, email, phone }) {
      const cleanName = String(name || '').trim();
      const rawEmail = String(email || '').trim();
      const cleanPhone = String(phone || '').trim();
      if (cleanName.length < 2) throw new Error('Please enter your full name (min 2 letters).');
      const digits = cleanPhone.replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 13) throw new Error('Please enter a valid 10-digit mobile number.');
      if (/[A-Z]/.test(rawEmail)) throw new Error('Email ID must be in small (lowercase) letters only.');
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(rawEmail)) {
        throw new Error('Please enter a valid lowercase Email ID (e.g. name@gmail.com).');
      }

      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/otp', {
          method: 'POST',
          body: JSON.stringify({ action: 'send', name: cleanName, email: rawEmail, phone: cleanPhone })
        });
      }
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      sessionStorage.setItem('tadko_local_otp', JSON.stringify({ email: rawEmail, phone: cleanPhone, otp, exp: Date.now() + 300000 }));
      return { ok: true, channel: 'preview', liveDelivery: false, previewOtp: otp };
    },

    async verifySignupOtp({ email, phone, otp }) {
      const rawEmail = String(email || '').trim();
      const cleanPhone = String(phone || '').trim();
      const cleanOtp = String(otp || '').trim();
      if (!/^\d{6}$/.test(cleanOtp)) throw new Error('Please enter the 6-digit OTP.');

      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/otp', {
          method: 'POST',
          body: JSON.stringify({ action: 'verify', email: rawEmail, phone: cleanPhone, otp: cleanOtp })
        });
      }
      const saved = JSON.parse(sessionStorage.getItem('tadko_local_otp') || 'null');
      if (!saved || saved.email !== rawEmail || saved.exp < Date.now()) {
        throw new Error('OTP expired. Please request a new OTP.');
      }
      if (saved.otp !== cleanOtp) throw new Error('Incorrect OTP. Please try again.');
      sessionStorage.removeItem('tadko_local_otp');
      return { ok: true, otpToken: 'local-otp-ok' };
    },

    async customerSignup({ name, email, phone, password, otpToken }) {
      const cleanName = String(name || '').trim();
      const rawEmail = String(email || '').trim();
      const cleanPhone = String(phone || '').trim();
      const pass = String(password || '');
      if (cleanName.length < 2) throw new Error('Please enter your full name (min 2 letters).');
      const digits = cleanPhone.replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 13) throw new Error('Please enter a valid 10-digit mobile number.');
      if (/[A-Z]/.test(rawEmail)) throw new Error('Email ID must be in small (lowercase) letters only.');
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(rawEmail)) {
        throw new Error('Please enter a valid lowercase Email ID (e.g. name@gmail.com).');
      }
      if (pass.length < 4) throw new Error('Password must be at least 4 characters.');

      const mode = await this.getMode();
      if (mode === 'd1') {
        const res = await apiFetch('/api/auth', {
          method: 'POST',
          body: JSON.stringify({ action: 'signup', name: cleanName, email: rawEmail, phone: cleanPhone, password: pass, otpToken })
        });
        setCustomerSession(res.token, res.user);
        return res.user;
      }
      const list = JSON.parse(localStorage.getItem(LOCAL_CUST_KEY) || '[]');
      if (list.some((u) => u.email === rawEmail)) {
        throw new Error('An account with this Email ID already exists. Please Sign In.');
      }
      const user = { id: Date.now(), name: cleanName, email: rawEmail, phone: cleanPhone };
      list.push({ ...user, password: pass });
      localStorage.setItem(LOCAL_CUST_KEY, JSON.stringify(list));
      setCustomerSession('local-cust-' + user.id, user);
      return user;
    },

    async customerSignin({ email, password }) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        const res = await apiFetch('/api/auth', {
          method: 'POST',
          body: JSON.stringify({ action: 'signin', email, password })
        });
        setCustomerSession(res.token, res.user);
        return res.user;
      }
      const list = JSON.parse(localStorage.getItem(LOCAL_CUST_KEY) || '[]');
      const cleanEmail = String(email || '').trim().toLowerCase();
      const found = list.find((u) => u.email === cleanEmail && u.password === password);
      if (!found) {
        throw new Error('Invalid email or password.');
      }
      const user = { id: found.id, name: found.name, email: found.email, phone: found.phone };
      setCustomerSession('local-cust-' + user.id, user);
      return user;
    },

    async placeOrder(orderPayload) {
      const mode = await this.getMode();
      if (mode === 'd1') {
        return await apiFetch('/api/orders', {
          method: 'POST',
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
      const localId = localStorage.getItem('tadko_local_admin_id') || 'tadko_admin';
      const localPass = localStorage.getItem('tadko_local_admin_pass') || 'tadko2026';
      if (String(adminId || '').trim().toLowerCase() !== localId.toLowerCase() || password !== localPass) {
        throw new Error('Invalid Admin ID or Password');
      }
      setAuthToken('local-admin-session');
      return { ok: true, mode: 'local', token: 'local-admin-session' };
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
        const [store, ordersRes] = await Promise.all([
          apiFetch('/api/store?includeInactive=1', { method: 'GET', cache: 'no-store' }),
          apiFetch('/api/orders', { method: 'GET', cache: 'no-store' })
        ]);
        return {
          mode: 'd1',
          settings: store.settings,
          categories: store.categories,
          products: store.products,
          orders: ordersRes.orders || []
        };
      }
      const local = readLocalStore();
      return { mode: 'local', ...local };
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
