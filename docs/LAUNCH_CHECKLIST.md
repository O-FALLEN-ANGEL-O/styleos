# StyleOS — Launch checklist (v1.2.0)

Personal-use app, not public. Status: ✅ done · ⚠️ partial · ⏳ later phase

## Legal / privacy
- ✅ Privacy notice in onboarding + Settings (Gemini + HF Space data flow, free-tier data use)
- ✅ Data on device only (localStorage + IndexedDB); export without keys; full wipe
- ✅ No analytics, no trackers, `noindex` + robots.txt Disallow
- ✅ Live camera coach runs fully on device; frames never leave the phone; camera stops on Stop, Escape or app hidden
- ✅ Progress photos never uploaded
- ✅ Weather: only city / destination name sent to Open-Meteo; cached 30 min; card hides itself if the service fails
- ✅ Body photo guidance: fitted clothes, not underwear
- ⚠️ IDM-VTON is CC BY-NC-SA: personal / non-commercial use only

## Security
- ✅ Keys never in code or repo; entered by user, stored on device
- ✅ CSP meta (no inline scripts, object-src none, base-uri self); `wasm-unsafe-eval` only for on-device pose model
- ✅ HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy (.htaccess + _headers)
- ✅ HTTPS redirect (.htaccess)
- ✅ All AI/user text HTML-escaped before render
- ⚠️ Keys sit in browser storage: fine for one owner's phone, don't share the device profile
- ⏳ Phase 2 proxy on Oracle server to hide keys

## Performance
- ✅ No framework, no build, ~60 KB app
- ✅ Images resized to ≤1024 px JPEG before upload
- ✅ Service worker app-shell cache (v2); Gradio client and MediaPipe lazy-loaded only when used
- ✅ Pose model: lite variant (~6 MB), GPU with CPU fallback; weather cached 1 h
- ✅ Fonts preconnect + display=swap

## SEO
- ✅ Intentionally not indexed (personal app). Title + description set.

## Product readiness
- ✅ Onboarding, empty states, friendly API errors (bad key, quota 429, model 404)
- ✅ Animated loading screen with rotating status for slow jobs (try-on, scans)
- ✅ Export / import backup
- ⚠️ Prices are AI estimates; shop links open real search results
- ⏳ Real product feed + images (Phase 2)

## Accessibility
- ✅ Real buttons/links/labels, aria-pressed on toggles, aria-current on nav
- ✅ Touch targets ≥ 44 px, focus-visible ring, contrast ≥ 4.5:1 on text
- ✅ prefers-reduced-motion stops loader, weather and error animations
- ✅ Dialog sheet closes on Escape / backdrop

## Error pages and verification
- ✅ Animated custom pages: 400, 401, 403, 404, 500, 502, 503 (maintenance), 504
- ✅ Cloudflare host errors: 520, 521, 522; SSL error page
- ✅ Human-verification page `errors/challenge.html` (has `::CAPTCHA_BOX::` for Cloudflare custom pages)
- ✅ Offline page
- Hook-up: Apache via `.htaccess`; Cloudflare → Custom Pages → upload URLs of `errors/*.html`

## Anti-"vibecoded" design
- ✅ No gradient washes, no emoji icons, no left-border cards
- ✅ One type pairing (Space Grotesk + Inter), one accent system (lime + lavender)
- ✅ Hand-tuned damped sway on hanger loader, not generic spinner
