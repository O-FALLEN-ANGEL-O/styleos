# StyleOS — Phases

## Phase 1 — UI for all + working core (this build)
- [x] PWA shell: install, offline page, service worker
- [x] Onboarding + Settings (keys, model picker, export/import/wipe)
- [x] Home dashboard
- [x] Outfit Lab with Gemini outfits, prices, shop links, save/shuffle
- [x] Wardrobe with AI tagging
- [x] Virtual try-on via HF IDM-VTON Space
- [x] Glow: face scan, palette, hairstyles + barber card, skincare checklist
- [x] Body scan: fit rules, posture score
- [x] Fit: AI weekly plan, daily checklist, streak, posture photo check
- [x] Coach chat + mood check-in + helpline guard
- [x] Animated error pages, human-verification page, loading screens

## Phase 2 — Smarter, still free (this build, v1.1.0)
- [x] Live weather (Open-Meteo, no key) on Home and fed into every outfit
- [x] Rate my fit: snap outfit → score, works, fixes, swap suggestions with shop links, history
- [x] Wishlist / shopping list from any outfit item, mark bought, total left
- [x] Live posture coach: MediaPipe Pose on device, 30 s drill, live cues, skeleton, saved score
- [x] Posture score trend chart (live + photo checks)
- [x] Progress photos timeline with first-vs-latest compare (on device only)

## Phase 2.5 — v1.2.0 (this build)
- [x] Animated weather card: hand-drawn glyphs (sun, moon, clouds, rain, storm, fog), feels-like, H/L, rain, humidity, wind, UV, sunrise/sunset
- [x] 12-hour forecast strip + local "what to wear" tip
- [x] Week planner: 7-day forecast, occasion per day, AI plans an outfit for each day (uses wardrobe)
- [x] Trip packing list: destination forecast, activities, capsule list with checkboxes + day outfits
- [x] Closet "Style it": build a full look around one item you own
- [x] Share any look as a 1080px image card (Android share sheet, or download)

## Phase 3 — v1.3–1.5 (overnight build)
- [x] Launch checklist pass: legal pages, security.txt, CSP header, 29 self-contained error pages, maintenance switch, self-hosted fonts, a11y, attack + XSS tests
- [x] Interview drill: on-device face model, random question, eye contact %, steadiness, smile, blink rate, tips, history
- [x] Live posture coach verified on a real body video (was untested)
- [x] Colour match: photo → dominant colour → palette verdict, contrast / family / neutral pairings, closet matches (offline, photo not saved)
- [x] Install-app button (Android Chrome) on Home and in Settings

## Phase 4 — Next
- Real product results with images + live prices (needs a tiny proxy on Oracle server)
- Lower-body / full-outfit try-on: blocked. CatVTON Space is down (20 Dec), Kolors has no public API. Option: self-host a try-on model on a GPU later
- MediaPipe Face Mesh hair try-on overlay

## Phase 5 — Native
- Wrap with Capacitor → Android APK
- Home Screen widget: today's look
- Local notifications: workout + skincare reminders
