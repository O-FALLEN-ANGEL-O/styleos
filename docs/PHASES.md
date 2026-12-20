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

## Phase 2 — Better data
- Real product results with images + live prices (affiliate APIs or a tiny proxy on Oracle server)
- Lower-body / full-outfit try-on (needs a different try-on model)
- Weather API for auto occasion + fabric choice
- Progress photos timeline (on device)

## Phase 3 — Live camera
- MediaPipe Pose live posture coach (on device, no upload)
- MediaPipe Face Mesh hair try-on overlay
- Body-language video drill with live feedback

## Phase 4 — Native
- Wrap with Capacitor → Android APK
- Home Screen widget: today's look
- Local notifications: workout + skincare reminders
