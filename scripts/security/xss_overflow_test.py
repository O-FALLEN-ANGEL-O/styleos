#!/usr/bin/env python3
"""Stored-XSS and 360px overflow test. Seeds hostile strings into every stored field, then opens
every screen at 360px wide. Fails on any dialog, injected element, script error or sideways scroll.
Usage: python3 scripts/security/xss_overflow_test.py [baseUrl]   (needs: pip install playwright)"""
import json, sys
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8790').rstrip('/')
X = '"><img src=x onerror="window.__pwn=1"><svg onload="window.__pwn=1">'
LONG = 'Supercalifragilisticexpialidocious-unbreakable-garment-name-' * 2
item = {"category": X, "name": X + LONG, "color_name": X, "hex": "red;background:url(javascript:alert(1))", "price_inr": "1e9<script>", "query": X, "from_wardrobe": False}
look = {"id": 1, "occasion": X, "title": X + LONG, "why": X, "items": [item, dict(item, from_wardrobe=True)], "tips": [X]}
state = {
  "settings": {"name": X, "gender": "Men", "city": X, "budget": 5000, "style": "Minimal", "key": "", "model": "", "hfToken": "", "space": "yisol/IDM-VTON"},
  "profile": {"face": {"face_shape": X, "skin_tone": X, "skin_undertone": X, "palette": [{"name": X, "hex": X}], "avoid_colors": [X], "hair_type": X,
     "hairstyles": [{"name": X, "sides": X, "top": X, "fringe_or_part": X, "product": X, "why": X}], "beard": X, "skincare": [X], "grooming_score": X, "grooming_tips": [X]},
     "body": {"body_shape": X, "build_note": X, "posture_score": 70, "posture_issues": [X], "fit_rules": [X], "best_cuts": [X], "avoid": [X], "drills": [X]}},
  "looks": [look], "saved": [look], "wardrobe": [], "tryons": [],
  "plan": {"title": X, "weekly": [{"day": d, "focus": X, "minutes": X, "moves": [{"name": X, "sets": X}]} for d in ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]], "notes": [X]},
  "checks": {}, "skin": {}, "moods": {}, "chat": [{"role": "user", "text": X}, {"role": "model", "text": X + LONG}],
  "posture": [{"date": X, "score": 60, "observations": [X], "drills": [X]}, {"date": X, "score": 70, "live": True, "observations": [X], "drills": [X]}],
  "rates": [], "wishlist": [{"id": 1, "name": X, "category": X, "hex": X, "price_inr": 10, "query": X, "done": False}], "progress": [],
  "weather": {"city": X, "place": X, "at": 9e15, "now": {"t": 30, "feels": 33, "rh": 70, "code": 61, "wind": 10, "day": True},
     "today": {"max": 31, "min": 24, "rain": 60, "uv": 9, "sunrise": X, "sunset": X}, "hours": [{"h": "11", "t": 30, "rain": 50, "code": 61, "day": True}] * 12,
     "days": [{"date": "2026-12-2%d" % i, "code": 3, "max": 30, "min": 24, "rain": 40} for i in range(7)]},
  "week": {"at": "x", "days": [{"date": "2026-12-21", "occasion": X, "title": X, "items": [item], "tip": X}]}, "weekOcc": {},
  "pack": {"dest": X, "days": X, "wx": X, "capsule_note": X, "items": [{"group": X, "name": X, "qty": X, "done": False}], "outfits": [{"day": X, "look": X}]},
  "onboarded": True}
views = [('home', None), ('style', 'lab'), ('style', 'week'), ('style', 'rate'), ('style', 'wardrobe'), ('style', 'saved'), ('tryon', None), ('glow', None),
         ('fit', 'plan'), ('fit', 'posture'), ('fit', 'progress'), ('fit', 'coach'), ('settings', None)]
fails = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = br.new_page(viewport={'width': 360, 'height': 780})
    pg.on('dialog', lambda d: (fails.append('DIALOG ' + d.message), d.dismiss()))
    pg.on('pageerror', lambda e: fails.append('PAGEERROR ' + str(e)))
    pg.route('https://**', lambda r, q: r.abort())
    pg.goto(BASE + '/')
    pg.evaluate("s => localStorage.setItem('styleos.v1', s)", json.dumps(state))
    for v, seg in views:
        pg.goto(f'{BASE}/?t={v}{seg}#{v}'); pg.wait_for_timeout(250)
        if seg:
            btn = pg.query_selector(f'[data-act=seg][data-v={seg}], [data-act=fitSeg][data-v={seg}]')
            if btn: btn.click(); pg.wait_for_timeout(200)
        if pg.evaluate('!!window.__pwn'): fails.append(f'XSS executed on {v}/{seg}')
        if pg.evaluate("document.querySelectorAll('#view img[src=\"x\"], #view svg[onload]').length"): fails.append(f'Injected element on {v}/{seg}')
        sw = pg.evaluate('document.documentElement.scrollWidth')
        if sw > 362: fails.append(f'Horizontal overflow {sw}px on {v}/{seg}')
    br.close()
print('\n'.join(fails) if fails else f'PASS: {len(views)} screens, no XSS, no overflow at 360px')
sys.exit(1 if fails else 0)
