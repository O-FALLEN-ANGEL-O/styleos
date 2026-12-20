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

## Phase 3 — Next
- Real product results with images + live prices (needs a tiny proxy on Oracle server)
- Lower-body / full-outfit try-on (different try-on Space)
- MediaPipe Face Mesh hair try-on overlay
- Body-language video drill (eye contact, gestures) with live feedback

## Phase 4 — Native
- Wrap with Capacitor → Android APK
- Home Screen widget: today's look
- Local notifications: workout + skincare reminders
