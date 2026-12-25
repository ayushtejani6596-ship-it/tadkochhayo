import { onRequestGet as healthGet } from './functions/api/health.js';
import { onRequestGet as storeGet } from './functions/api/store.js';
import { onRequestGet as pincodeGet } from './functions/api/pincode.js';
import { onRequestGet as authGet, onRequestPost as authPost, onRequestPatch as authPatch } from './functions/api/auth.js';
import { onRequestPost as otpPost } from './functions/api/otp.js';
import {
  onRequestGet as ordersGet,
  onRequestPost as ordersPost,
  onRequestPatch as ordersPatch
} from './functions/api/orders.js';
import { onRequestPost as loginPost } from './functions/api/admin/login.js';
import {
  onRequestPost as prodPost,
  onRequestPut as prodPut,
  onRequestDelete as prodDelete
} from './functions/api/admin/products.js';
import {
  onRequestPost as catPost,
  onRequestPut as catPut,
  onRequestDelete as catDelete
} from './functions/api/admin/categories.js';
import { onRequestPut as settingsPut } from './functions/api/admin/settings.js';
import { onRequestGet as customersGet } from './functions/api/admin/customers.js';
import { onRequestGet as razorpayGet, onRequestPost as razorpayPost } from './functions/api/payment/razorpay.js';
import { onRequestGet as stockAlertsGet, onRequestPost as stockAlertsPost } from './functions/api/stock-alerts.js';
import { onRequestGet as reviewsGet, onRequestPost as reviewsPost, onRequestDelete as reviewsDelete } from './functions/api/reviews.js';
import { onRequestGet as productImageGet } from './functions/api/product-image.js';
import { json } from './functions/api/_utils.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();
    const context = { request, env, ctx };

    if (url.hostname === 'tadkochhayo.com' && !path.startsWith('/api/')) {
      url.hostname = 'www.tadkochhayo.com';
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }

    try {
      if (path === '/api/health' && method === 'GET') return await healthGet(context);
      if (path === '/api/store' && method === 'GET') return await storeGet(context);
      if (path === '/api/pincode' && method === 'GET') return await pincodeGet(context);

      if (path === '/api/auth') {
        if (method === 'GET') return await authGet(context);
        if (method === 'POST') return await authPost(context);
        if (method === 'PATCH') return await authPatch(context);
      }

      if (path === '/api/otp' && method === 'POST') return await otpPost(context);

      if (path === '/api/orders') {
        if (method === 'GET') return await ordersGet(context);
        if (method === 'POST') return await ordersPost(context);
        if (method === 'PATCH') return await ordersPatch(context);
      }

      if (path === '/api/admin/login' && method === 'POST') return await loginPost(context);

      if (path === '/api/admin/products') {
        if (method === 'POST') return await prodPost(context);
        if (method === 'PUT') return await prodPut(context);
        if (method === 'DELETE') return await prodDelete(context);
      }

      if (path === '/api/admin/categories') {
        if (method === 'POST') return await catPost(context);
        if (method === 'PUT') return await catPut(context);
        if (method === 'DELETE') return await catDelete(context);
      }

      if (path === '/api/admin/settings' && method === 'PUT') return await settingsPut(context);
      if (path === '/api/admin/customers' && method === 'GET') return await customersGet(context);

      if (path === '/api/payment/razorpay') {
        if (method === 'GET') return await razorpayGet(context);
        if (method === 'POST') return await razorpayPost(context);
      }

      if (path === '/api/stock-alerts') {
        if (method === 'GET') return await stockAlertsGet(context);
        if (method === 'POST') return await stockAlertsPost(context);
      }

      if (path === '/api/reviews') {
        if (method === 'GET') return await reviewsGet(context);
        if (method === 'POST') return await reviewsPost(context);
        if (method === 'DELETE') return await reviewsDelete(context);
      }

      if (path === '/api/product-image' && method === 'GET') {
        return await productImageGet(context);
      }

      if (path.startsWith('/api/')) {
        return json({ error: 'Not found' }, 404);
      }

      if (env && env.ASSETS) {
        return await env.ASSETS.fetch(request);
      }
      return new Response('Not found', { status: 404 });
    } catch (err) {
      console.error('Worker request failed:', err);
      return json({ error: 'Internal server error. Please try again.' }, 500);
    }
  }
};
