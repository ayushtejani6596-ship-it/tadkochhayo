import { json } from './_utils.js';

export async function onRequestGet({ env }) {
  return json({
    ok: true,
    d1Connected: Boolean(env && env.DB)
  });
}
