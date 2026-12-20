# StyleOS — v1.5.0

Personal AI stylist PWA. Static files. Runs on your phone with your own free Gemini key.

## Run it on your phone (pick one)
1. **Netlify Drop (fastest):** open app.netlify.com/drop on a laptop, drag the `styleos` folder. Open the URL on your phone.
2. **Bluehost:** upload the folder to a subdomain, e.g. `style.praxel.space` (cPanel → Subdomains, then File Manager or SFTP). `.htaccess` sets HTTPS, headers and error pages.
3. **Cloudflare Pages / GitHub Pages:** push the folder, deploy as static. `_headers` works on Cloudflare Pages and Netlify.

HTTPS is required for install + service worker.

Then on the phone in Chrome: menu → **Add to Home screen** / **Install app**.

## First run
1. Get a free key: https://aistudio.google.com/apikey
2. Paste it in onboarding. The app picks the best Flash model your key can use (change in Settings → Load).
3. Optional: Hugging Face token (huggingface.co/settings/tokens, read access) for a better try-on queue.

## Test script
- Glow → Scan face (selfie) → palette, hairstyles, barber card, skincare checklist
- Glow → Body scan (fitted clothes) → fit rules, posture score
- Style → pick Wedding → Style me → items, prices, shop links → Save look
- Style → Wardrobe → Add clothing photo → AI tags it → turn on "Use my wardrobe first" in Lab
- Try-on → your photo + shop screenshot of a shirt → Run try-on (1–3 min on free queue)
- Fit → Plan → build plan → tick moves → streak on Home
- Fit → Posture → photo → score + drills
- Fit → Coach → chat; Home → mood
- Settings → Export / Import / Delete all
- Home → animated weather card, hourly strip, wear tip, tap time to refresh
- Style → Week → set occasions → Plan my week → Open a day
- Style → Week → Pack for a trip → destination + activities → tick items
- Style → Closet → Style it on an item
- Any look → Share → Android share sheet with image card
- Style → Rate → snap outfit → score + fixes + swaps
- Style → Lab → tap ♡ Wish on items → Saved shows wishlist, tick bought
- Fit → Posture → Start live coach → allow camera → 30 s drill, live cues
- Fit → Progress → add photos → first vs latest
- Fit → Posture → Start interview drill → answer the question looking at the lens
- Glow → Colour match → photo of a shirt
- Home → Install StyleOS (when Chrome offers it)
- Visit `/anything-missing` → custom 404; `/errors/` lists every error page

## Tests
- `node scripts/security/attack.cjs [url]` — headers, secret files, error pages, maintenance switch
- `python3 scripts/security/xss_overflow_test.py [url]` — stored XSS + 360 px overflow on 13 screens
- `python3 scripts/build-errors.py` — rebuild all error pages from the catalog

## Maintenance mode
Vercel → Settings → Environment Variables: `MAINTENANCE=1`, `MAINTENANCE_BYPASS=<secret>`, then redeploy. Open `/?bypass=<secret>` to get in.

## Files
- `index.html` shell + styles · `app.js` all logic · `sw.js` offline cache
- `errors/` animated error, SSL, Cloudflare and human-check pages · `offline.html`
- `docs/REQUIREMENTS.md` · `docs/PHASES.md` · `docs/LAUNCH_CHECKLIST.md`

## Known limits
- Prices are AI estimates. Shop buttons open real search results.
- Try-on Space is public and can be busy or paused; change Space ID in Settings if it moves.
- IDM-VTON does tops best; lower body comes later.
