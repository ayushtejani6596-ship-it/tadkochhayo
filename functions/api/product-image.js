export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const id = Number(url.searchParams.get('id'));
  const fallback = 'https://www.tadkochhayo.com/assets/products/sindoor-kurta-1.jpg';

  if (!id || !env || !env.DB) {
    return Response.redirect(fallback, 302);
  }

  try {
    const img = await env.DB.prepare('SELECT image FROM products WHERE id = ?').bind(id).first('image');
    if (!img) return Response.redirect(fallback, 302);

    const trimmed = String(img).trim();
    const match = trimmed.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (match) {
      const mime = match[1];
      const binStr = atob(match[2]);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) {
        bytes[i] = binStr.charCodeAt(i);
      }
      return new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Cache-Control': 'public, max-age=86400'
        }
      });
    }

    if (/^https?:\/\//i.test(trimmed)) {
      return Response.redirect(trimmed, 302);
    }

    return Response.redirect(`https://www.tadkochhayo.com/${trimmed.replace(/^\/+/, '')}`, 302);
  } catch (_) {
    return Response.redirect(fallback, 302);
  }
}
