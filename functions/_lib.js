/* Shared helpers for the Ask Me Anything Pages Functions. */
/* The public site may be served from the is-a.dev/GitHub Pages origin while this
   API lives on Cloudflare — allow cross-origin calls (no cookies are used; the
   owner endpoint still requires the X-Admin-Password secret server-side). */
export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Password',
  'Access-Control-Max-Age': '86400',
};
export function preflight() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}

export function cleanText(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* Optional email notification (Resend). Never throws: a mail failure must
   not break the visitor flow. Set RESEND_API_KEY + NOTIFY_EMAIL to enable. */
export async function sendEmail(env, subject, text) {
  if (!env.RESEND_API_KEY || !env.NOTIFY_EMAIL) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.NOTIFY_FROM || 'Ask Ziad <onboarding@resend.dev>',
        to: [env.NOTIFY_EMAIL],
        subject,
        text,
      }),
    });
    return res.ok;
  } catch (err) {
    return false;
  }
}

export function ownerAuthorized(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const got = request.headers.get('x-admin-password') || '';
  return got.length === env.ADMIN_PASSWORD.length && got === env.ADMIN_PASSWORD;
}
