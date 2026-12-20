#!/usr/bin/env node
// StyleOS attack script. Static PWA: no server, no accounts, no API routes.
// Usage: node scripts/security/attack.cjs [baseUrl]   (default http://127.0.0.1:8790)
// Run against a local build or a preview deploy. Header checks only count on Vercel (local servers send none).
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const BASE = (process.argv[2] || 'http://127.0.0.1:8790').replace(/\/$/, '');
const onVercel = !/127\.0\.0\.1|localhost/.test(BASE);
const results = [];
const ok = (name, pass, note = '') => { results.push({ name, pass, note }); };

async function get(p, opts = {}) {
  try { return await fetch(BASE + p, { redirect: 'manual', ...opts }); } catch (e) { return { status: 0, headers: new Map(), text: async () => String(e) }; }
}

(async () => {
  // 1. Secret and internal files must not be served
  for (const p of ['/.env', '/.env.local', '/.git/config', '/.git/HEAD', '/vercel.json', '/.vercelignore', '/middleware.js', '/scripts/build-errors.py', '/scripts/security/attack.cjs', '/docs/LAUNCH_CHECKLIST.md', '/README.md', '/app.js.map', '/.htaccess', '/package.json']) {
    const r = await get(p);
    const exposed = r.status === 200;
    ok(`not served: ${p}`, onVercel ? !exposed : true, onVercel ? `status ${r.status}` : 'local server serves all files; checked on Vercel only');
  }
  // 2. Path traversal
  const tr = await get('/..%2f..%2f..%2fetc%2fpasswd');
  ok('path traversal blocked', tr.status !== 200 || !(await tr.text()).includes('root:'), `status ${tr.status}`);
  // 3. Security headers (Vercel only)
  if (onVercel) {
    const r = await get('/');
    const h = (k) => r.headers.get(k) || '';
    ok('HSTS', /max-age=\d{7,}/.test(h('strict-transport-security')), h('strict-transport-security'));
    ok('CSP header with frame-ancestors none', /frame-ancestors 'none'/.test(h('content-security-policy')));
    ok('CSP has no unsafe-eval', !/'unsafe-eval'/.test(h('content-security-policy')));
    ok('CSP script-src has no unsafe-inline', !/script-src[^;]*'unsafe-inline'/.test(h('content-security-policy')));
    ok('nosniff', h('x-content-type-options') === 'nosniff');
    ok('X-Frame-Options DENY', h('x-frame-options') === 'DENY');
    ok('Referrer-Policy', !!h('referrer-policy'));
    ok('Permissions-Policy limits mic/geo', /microphone=\(\)/.test(h('permissions-policy')));
    ok('noindex header', /noindex/.test(h('x-robots-tag')));
    const http = await fetch(BASE.replace('https://', 'http://') + '/', { redirect: 'manual' }).catch(() => null);
    ok('HTTP redirects to HTTPS', !!http && [301, 302, 307, 308].includes(http.status), http ? `status ${http.status}` : 'n/a');
    const e = await get('/errors/500.html');
    ok('error pages: strict CSP (no network)', /default-src 'none'/.test(e.headers.get('content-security-policy') || ''));
  }
  // 4. security.txt
  const st = await get('/.well-known/security.txt');
  const stt = st.status === 200 ? await st.text() : '';
  ok('security.txt served with Contact + Expires', /Contact:/.test(stt) && /Expires:/.test(stt));
  const exp = (stt.match(/Expires:\s*(\S+)/) || [])[1];
  ok('security.txt not expired', !!exp && new Date(exp) > new Date(), exp || 'none');
  // 5. Static error pages: self-contained, size limit, Cloudflare tokens
  const dir = path.join(ROOT, 'errors');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const outside = html.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '').match(/(src|href)=["']https?:/g);
    ok(`errors/${f}: no outside requests`, !outside);
    ok(`errors/${f}: < 1.5 MB`, Buffer.byteLength(html) < 1.5e6);
  }
  ok('CF 5xx pages carry ::CLOUDFLARE_ERROR_500S_BOX::', ['520', '521', '522', '523', '524', '525', '526', '530'].every((c) => fs.readFileSync(path.join(dir, `${c}.html`), 'utf8').includes('::CLOUDFLARE_ERROR_500S_BOX::')));
  ok('CF 1xxx pages carry ::CLOUDFLARE_ERROR_1000S_BOX::', fs.readdirSync(dir).filter((x) => x.startsWith('cf-')).every((f) => fs.readFileSync(path.join(dir, f), 'utf8').includes('::CLOUDFLARE_ERROR_1000S_BOX::')));
  ok('challenge page carries ::CAPTCHA_BOX::', fs.readFileSync(path.join(dir, 'challenge.html'), 'utf8').includes('::CAPTCHA_BOX::'));
  // 6. No secrets in shipped code
  const shipped = ['app.js', 'index.html', 'sw.js', 'middleware.js'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  ok('no API keys in code', !/AIza[0-9A-Za-z_-]{30,}|hf_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9]{20,}/.test(shipped));
  ok('no innerHTML from AI without esc() (spot check: chat bubbles)', /bubble \$\{[^}]+\}">\$\{esc\(/.test(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8')));
  // 7. Maintenance middleware logic (unit test with fake requests)
  const mwSrc = fs.readFileSync(path.join(ROOT, 'middleware.js'), 'utf8').replace(/export const config[^\n]+\n/, '').replace('export default async function middleware', 'module.exports = async function middleware');
  const mwFile = path.join(require('os').tmpdir(), 'styleos-mw.cjs'); fs.writeFileSync(mwFile, mwSrc);
  delete require.cache[mwFile]; const mw = require(mwFile);
  const realFetch = global.fetch; global.fetch = async () => new Response('<h1>maint</h1>', { status: 200 });
  process.env.MAINTENANCE = ''; let r = await mw(new Request('https://x.test/'));
  ok('maintenance off → passes through', r.headers.get('x-middleware-next') === '1');
  process.env.MAINTENANCE = '1'; process.env.MAINTENANCE_BYPASS = 'k3y';
  r = await mw(new Request('https://x.test/'));
  ok('maintenance on → 503 + Retry-After', r.status === 503 && r.headers.get('retry-after') === '1800');
  r = await mw(new Request('https://x.test/?bypass=wrong'));
  ok('wrong bypass key → still 503', r.status === 503);
  r = await mw(new Request('https://x.test/?bypass=k3y'));
  ok('bypass key sets HttpOnly Secure cookie', r.status === 302 && /HttpOnly/.test(r.headers.get('set-cookie')) && /Secure/.test(r.headers.get('set-cookie')));
  r = await mw(new Request('https://x.test/', { headers: { cookie: 'so_bypass=k3y' } }));
  ok('bypass cookie → passes through', r.headers.get('x-middleware-next') === '1');
  r = await mw(new Request('https://x.test/', { headers: { cookie: 'so_bypass=k3yX' } }));
  ok('forged cookie → 503', r.status === 503);
  global.fetch = realFetch;

  const failed = results.filter((x) => !x.pass);
  for (const x of results) console.log(`${x.pass ? 'PASS' : 'FAIL'}  ${x.name}${x.note ? '  (' + x.note + ')' : ''}`);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
