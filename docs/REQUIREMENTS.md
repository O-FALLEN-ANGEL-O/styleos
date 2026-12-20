# StyleOS — Requirements

Personal-use AI stylist app. Runs on phone. Free to run. User's own API keys, stored on device only.

## 1. Platform
- R1.1 Runs on Android phone, installable to home screen (PWA). Works in any modern mobile browser.
- R1.2 No paid server. Static files only (host on Bluehost, Cloudflare Pages, Netlify or GitHub Pages).
- R1.3 API keys entered in Settings, kept in phone storage only. Never in code or repo.
- R1.4 Free AI: Google Gemini API free tier (text + vision). Model picked from the key's model list.
- R1.5 Free try-on: public Hugging Face Space (IDM-VTON) via Gradio client. Optional HF token for better queue.

## 2. Profile and onboarding
- R2.1 Name, gender, city, budget, style preference.
- R2.2 Privacy note: photos sent to Gemini (Google) and the HF Space for analysis.
- R2.3 Export / import / wipe all data.

## 3. Outfit Lab (core)
- R3.1 Occasions: Office, Casual, Outdoor, Riding, Wedding, Party, Gym, Travel, Indoor.
- R3.2 Full outfit: top, bottom, shoes, jewellery, watch, belt, eyewear, riding gear when riding.
- R3.3 Colour hex per item, approx price in INR, total.
- R3.4 Shop links per item: Amazon, Flipkart, Myntra, Google Shopping search.
- R3.5 Uses skin-tone palette, body fit rules, budget, city weather, extra notes.
- R3.6 Option to build from own wardrobe first.
- R3.7 Save looks, shuffle / regenerate.

## 4. Wardrobe
- R4.1 Photo of own clothes → AI tags (category, colour, style, occasions).
- R4.2 Grid view, delete, send item to try-on.

## 5. Virtual try-on
- R5.1 User full-body photo (fitted clothes) stored on device.
- R5.2 Garment image from upload (shop screenshot) or wardrobe.
- R5.3 Try-on result on user photo; save, download, delete.
- R5.4 Animated loading screen for slow jobs.

## 6. Face and hair (Glow)
- R6.1 Selfie scan: face shape, skin undertone, colour palette, colours to avoid.
- R6.2 3 hairstyles with barber spec card (sides, top, fringe/part, product).
- R6.3 Beard advice, skincare routine as daily checklist.
- R6.4 Grooming score with tips (progress, not looks).

## 7. Body and fitness (Fit)
- R7.1 Body scan (fitted clothes, not underwear): body shape, posture score, fit rules, best cuts.
- R7.2 Weekly workout plan from goal, place, minutes, days. Daily checklist, streak.
- R7.3 Posture / body-language photo check with drills.

## 8. Coach (mind talk)
- R8.1 Chat coach: confidence, interviews, dates, body language, style questions.
- R8.2 Not a therapist. Distress words → show Tele-MANAS 14416 helpline.
- R8.3 Daily mood check-in.

## 9. Home
- R9.1 Today's look, glow score, posture score, workout today, mood, coach shortcut.

## 10. Safety and quality
- R10.1 No beauty or weight scoring. Scores are progress-based with fixes.
- R10.2 No extreme diet advice.
- R10.3 Launch checklist (docs/LAUNCH_CHECKLIST.md): security headers, CSP, a11y, performance, animated error pages, human-verification page, loading screens.
- R10.4 Dark UI, bento cards, pill nav, touch targets ≥ 44 px.
