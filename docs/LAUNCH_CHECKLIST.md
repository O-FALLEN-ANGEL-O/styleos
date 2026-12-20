# StyleOS — Launch checklist (v1.5.0, 20 Dec 2026)

Personal-use PWA. Static files on Vercel, no accounts, no server database, no payments.
✅ done · ➖ not applicable (reason) · ⏳ open (owner, reason)

Checked against the code, a local build and the live site (`curl` headers, browser tests, Lighthouse).

## 1. Legal and trust
- ✅ Terms of use: `terms.html` (use rules, AI may be wrong, not medical advice, liability, Indian law, Mangaluru courts)
- ✅ Privacy notice: `privacy.html` (data table, where it goes, retention, rights, DPDP Act 2023 + GDPR principles, children, contact)
- ⏳ Lawyer review of terms/privacy (owner: Prajwal; template text is not legal advice). Low risk while personal-use.
- ✅ Cookies: none; no banner needed. Only an HttpOnly maintenance-bypass cookie for the owner.
- ➖ Marketing consent: no marketing, no email collection.
- ✅ Retention: on device until user deletes; caps enforced in code (ratings 20, posture 30, chat 60, looks 20).
- ✅ Deletion + export: Settings → Delete all / Export (export excludes keys and photos).
- ✅ Subprocessors listed in privacy.html: Google Gemini, Hugging Face Space, Open-Meteo, jsDelivr, Google Cloud Storage (pose + face models), Vercel.
- ⏳ DPAs: none signed (owner). Not needed for personal use; revisit before any public launch.
- ✅ `/.well-known/security.txt` (Contact, Expires 2027-12-20) + security section in privacy.html.
- ✅ Breach procedure stated (notify users + CERT-In). No server data, so exposure is per device.
- ✅ IP: own code; fonts self-hosted under OFL (`fonts/LICENSE-*.txt`); no copyrighted images.
- ✅ Licences: MediaPipe tasks-vision (Apache-2.0), @gradio/client (Apache-2.0), Archivo + Figtree (OFL). IDM-VTON is CC BY-NC-SA 4.0 → try-on is personal/non-commercial only (stated in terms).
- ➖ Payments: free, nothing sold, no affiliate links.
- ✅ Business details: Prajwal DL, Mangalore, contact@praxel.space on legal pages, Settings and every error page.
- ✅ No fake reviews or claims; prices labelled "approx", AI output labelled as estimates.
- ✅ Onboarding links Terms + Privacy before Start; 18+ stated.

## 2. Security
**Secrets/config**
- ✅ No keys in code or git history (scanned for `AIza…`, `hf_…`, `sk-…`). User keys stay in their browser only.
- ✅ Internal files not deployed: `.vercelignore` excludes docs, scripts, README, server configs.
- ✅ No source maps (`app.js.map` 403/404), no directory listing, no debug routes.
- ⚠️ Keys live in browser storage: acceptable for a single-owner phone. Phase 3: move to a proxy on Oracle server (owner).
**Auth/sessions/access control**
- ➖ No accounts, sessions, roles, records or APIs on our side. Bypass cookie is `Secure; HttpOnly; SameSite=Lax`, 24 h.
**Input/output**
- ✅ All user and AI text HTML-escaped (`esc()`); colours pass a hex allowlist; stored-XSS test seeds hostile strings in every field → no execution (`scripts/security/xss_overflow_test.py`).
- ✅ Uploads: images only (`accept=image/*`), re-encoded to JPEG ≤1024 px on device before any upload, so no raw files are forwarded.
- ➖ SQL/SSRF/path traversal: no server code (traversal probe returns 404).
**Platform**
- ✅ HTTPS forced (308) + HSTS 1 year.
- ✅ CSP header: app `default-src 'self'`, no `unsafe-eval`, no inline scripts, `wasm-unsafe-eval` only for the on-device pose model, `frame-ancestors 'none'`. Static pages: `default-src 'none'`.
- ✅ nosniff, X-Frame-Options DENY, Referrer-Policy no-referrer, Permissions-Policy (camera self only), COOP same-origin.
- ✅ CDN code pinned: `@gradio/client@2.9.0`, `@mediapipe/tasks-vision@1.3.0` (both > 2 weeks old). No npm dependencies.
- ➖ Webhooks, backups, audit log: no server data. Users back up via Export.
- ✅ Self-XSS console warning.
**AI**
- ✅ AI output is data only: rendered escaped, never executed, never triggers actions. No tool use.
- ✅ Cost: user's own free-tier key; 429 handled with a plain message.
- ✅ No action without a tap; uploads happen only on button press.
**Attack run** (`node scripts/security/attack.cjs <url>`), 20 Dec 2026, local + live:
| Attack | Result |
|---|---|
| Secret/internal files (.env, .git, vercel.json, middleware.js, scripts, docs, README, source maps) | ✅ 404 on live |
| Path traversal | ✅ 404 |
| Headers (HSTS, CSP, frame-ancestors, nosniff, XFO, Referrer, Permissions, noindex) | ✅ present on live |
| HTTP → HTTPS | ✅ 308 |
| Error pages: no outside requests, < 1.5 MB, Cloudflare tokens present | ✅ 29/29 |
| Maintenance switch: off passes; on → 503 + Retry-After; wrong key 503; right key sets HttpOnly cookie; forged cookie 503 | ✅ |
| Keys in shipped code | ✅ none |
| Stored XSS in every stored field, 13 screens | ✅ no execution, no injected elements |
| Camera features (posture, interview) | ✅ frames processed on device only; camera stops on Stop / Escape / app hidden |
➖ No accounts → IDOR, CSRF, session reuse, enumeration, lockout tests don't apply.

## 3. Performance
- ✅ Lighthouse mobile (local, no compression): Performance 93 → render-blocking Google Fonts removed (fonts self-hosted + preloaded), Accessibility 100, Best Practices 100.
- ✅ Vercel CDN with Brotli; fonts cached 1 year immutable; app shell cached by service worker.
- ✅ Heavy libraries lazy-loaded only on use (try-on client, pose model ~6 MB, face model ~4 MB).
- ✅ Colour match runs offline on a 64 px sample; the photo is discarded.
- ✅ Images resized on device; weather cached 30 min; skeleton while weather loads.
- ➖ Minify/bundle: no build step by design (Vercel compresses; app.js ~30 KB brotli).

## 4. SEO and GEO
- ➖ Private personal app: `noindex` meta + `X-Robots-Tag`, robots.txt `Disallow: /`. Lighthouse SEO 63 is only "page blocked from indexing" (intended). No sitemap, llms.txt, JSON-LD or AI-crawler rules on purpose. If made public later: add them and verify Search Console + Bing.
- ✅ Title, description, favicon, apple-touch-icon, theme colour, HTTPS, responsive.

## 5. Product readiness
- ✅ Onboarding; "look around without a key"; Settings with key test and model picker.
- ➖ Sign-up, email verification, password reset, roles: no accounts.
- ✅ Empty states that teach the next step on every screen; loader for slow AI (>1 s) with rotating status; plain-word errors via toast; offline page; success toasts.
- ✅ Data persists across reloads (localStorage + IndexedDB). ➖ Cross-device sync: by design (Export/Import instead).
- ➖ Notifications: Phase 4 (native wrapper).
- ✅ No analytics (privacy default). ⏳ Crash reporting: none (owner decision; console only).
- ✅ Responsive 360 px+: no sideways scroll on 13 screens with worst-case long text (automated).
- ✅ Tested on a real phone (owner, Android Chrome, screenshot 20 Dec).
- ✅ Helpline numbers are `tel:` links and also shown as text. Copyright year computed in Settings.
- ✅ No lorem ipsum, no dead nav.

## 5b. Errors, human verification, loading
- ✅ One generator + wording catalog: `scripts/build-errors.py` → `errors/*.html`, `errors/catalog.json`, preview `errors/index.html`.
- ✅ HTTP: 400, 401, 403, 404, 405, 408, 413, 429, 500, 502, 503, 504.
- ✅ Cloudflare: 520, 521, 522, 523, 524, 525, 526, 530, SSL; 1xxx: DNS (1000/1001/1016), blocked (1006–1012/1020), 1015, 1027, 1101, 1102.
- ✅ Every page: what happened, who can fix it, one next step, Try again where useful.
- ✅ Self-contained (inline CSS/JS, no outside requests), < 7 KB each, Cloudflare tokens (`::CLOUDFLARE_ERROR_500S_BOX::`, `::CLOUDFLARE_ERROR_1000S_BOX::`, `::RAY_ID::`, `::CAPTCHA_BOX::`).
- ✅ Human verification page: `errors/challenge.html`.
- ✅ Maintenance switch: `middleware.js` → set `MAINTENANCE=1` and `MAINTENANCE_BYPASS=<secret>` in Vercel env, redeploy; team opens `/?bypass=<secret>`.
- ✅ Motion: themed (hangers, iron, lock, rack), uneven damped timing, film grain, pointer + phone-tilt parallax, pauses in hidden tabs, still under reduced motion.
- ⏳ Hook-up (owner): Vercel serves `404.html` automatically. Cloudflare custom pages need a Pro plan and the site proxied through Cloudflare (Custom Pages → paste `https://<site>/errors/<code>.html`). Vercel has no custom 5xx page for static sites.

## 6. Accessibility
- ✅ Contrast ≥ 4.5:1 for text (dark-only theme by design), status never colour-only (text labels on scores/rain).
- ✅ Keyboard: skip link, visible focus ring, sheet and live coach trap focus and return it, Escape closes.
- ✅ Labels on inputs, `aria-live` on view + toasts + live cue, alt text, `aria-pressed` on toggles, `aria-current` on nav.
- ✅ Reduced motion stops loader, weather, error and grain animations. Touch targets ≥ 44 px. `lang="en"`.

## 7. Not "vibecoded"
- ✅ Fonts: Archivo (expanded, 800) + Figtree, self-hosted. Replaced Space Grotesk + Inter.
- ✅ Removed the 2×2 bento on Home → one "Today" list with a clear primary (look card).
- ✅ Removed sparkle "AI" icons → needle-and-thread for generate, mirror for try-on.
- ✅ Removed badge above the onboarding headline.
- ✅ No gradients, glassmorphism, orbs, emoji icons, fake testimonials or "Something went wrong" copy.
- ✅ Custom hand-drawn weather glyphs and error scenes instead of stock icons.
