// Maintenance switch for Vercel Routing Middleware.
// Turn on: Vercel → Settings → Environment Variables → MAINTENANCE=1 (and MAINTENANCE_BYPASS=<secret>), redeploy.
// Team bypass: open /?bypass=<secret> once; a cookie lets you in for 24 h.
export const config = { matcher: ['/', '/index.html'] };

const pass = () => new Response(null, { headers: { 'x-middleware-next': '1' } });

export default async function middleware(request) {
  if (process.env.MAINTENANCE !== '1') return pass();
  const url = new URL(request.url);
  const key = process.env.MAINTENANCE_BYPASS || '';
  if (key && url.searchParams.get('bypass') === key) {
    return new Response(null, { status: 302, headers: { Location: '/', 'Set-Cookie': `so_bypass=${encodeURIComponent(key)}; Path=/; Max-Age=86400; Secure; HttpOnly; SameSite=Lax`, 'Cache-Control': 'no-store' } });
  }
  const cookie = request.headers.get('cookie') || '';
  if (key && cookie.split(/;\s*/).includes(`so_bypass=${encodeURIComponent(key)}`)) return pass();
  let body = '<!doctype html><title>Maintenance</title><p>StyleOS is down for maintenance. Back soon.</p>';
  try { const r = await fetch(new URL('/errors/503.html', url.origin)); if (r.ok) body = await r.text(); } catch {}
  return new Response(body, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '1800', 'Cache-Control': 'no-store' } });
}
