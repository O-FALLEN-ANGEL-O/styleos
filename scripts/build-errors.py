#!/usr/bin/env python3
"""Build every StyleOS error, maintenance, offline and human-check page from one catalog.

Each page is self-contained (inline CSS + JS, no outside requests) so it still works when the
app, the CDN or the fonts are down. Run:  python3 scripts/build-errors.py
"""
import html, json, os, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'errors'

# who: you | us | wait | admin   art: drop | lock | iron | sway | rack
CATALOG = [
    # code, slug, title, message, who, action, art
    ('400', '400', 'Seam came loose', 'The request was stitched together wrong, so the server could not read it.', 'you', 'back', 'sway'),
    ('401', '401', 'Fitting room is locked', 'You need to sign in before you can see this.', 'you', 'home', 'lock'),
    ('403', '403', 'Staff only', 'You do not have access to this rack.', 'admin', 'home', 'lock'),
    ('404', '404', 'Not on the rack', 'This page slipped off its hanger. The link may be old or mistyped.', 'you', 'home', 'drop'),
    ('405', '405', 'Wrong door', 'That action is not allowed here.', 'you', 'back', 'sway'),
    ('408', '408', 'You took a while', 'The connection went quiet before the request finished. Check your signal and try again.', 'you', 'retry', 'iron'),
    ('413', '413', 'Too big for the bag', 'That upload is larger than allowed. Use a smaller photo (under 10 MB).', 'you', 'back', 'rack'),
    ('429', '429', 'Slow down a little', 'Too many requests in a short time. Wait a minute, then try again.', 'wait', 'retry', 'rack'),
    ('500', '500', 'Torn at the seam', 'Something broke on our side. It is not you.', 'us', 'retry', 'sway'),
    ('502', '502', 'Delivery mix-up', 'A server passed back a bad reply. This usually clears in a minute.', 'wait', 'retry', 'sway'),
    ('503', '503', 'Pressing new stock', 'StyleOS is down for maintenance. Your saved data on this phone is safe.', 'wait', 'retry', 'iron'),
    ('504', '504', 'The tailor is slow today', 'The server took too long to answer.', 'wait', 'retry', 'iron'),
    # Cloudflare host errors
    ('520', '520', 'Host sent nonsense', 'Cloudflare reached the server, but its reply made no sense.', 'us', 'retry', 'drop'),
    ('521', '521', 'Shop is shut', 'The server refused the connection. It may be restarting.', 'wait', 'retry', 'drop'),
    ('522', '522', 'No answer at the door', 'Cloudflare could not connect to the server in time.', 'wait', 'retry', 'iron'),
    ('523', '523', 'Shop moved, no address', 'Cloudflare cannot find a route to the server.', 'us', 'retry', 'drop'),
    ('524', '524', 'Still stitching', 'The server connected but took over 100 seconds to finish.', 'wait', 'retry', 'iron'),
    ('525', '525', 'Lock handshake failed', 'The secure (SSL) handshake between Cloudflare and the server failed.', 'us', 'retry', 'lock'),
    ('526', '526', 'Lock certificate is wrong', 'The server SSL certificate is invalid or expired.', 'us', 'retry', 'lock'),
    ('530', '530', 'Front desk is closed', 'Cloudflare could not reach the origin. Usually a DNS or tunnel problem on our side.', 'us', 'retry', 'drop'),
    ('SSL', 'ssl', 'Lock needs re-stitching', 'The secure connection failed. The certificate may be expired, or your clock may be wrong.', 'you', 'retry', 'lock'),
    # Cloudflare 1xxx
    ('DNS', 'cf-1000-dns', 'Address book error', 'DNS for this site is set up wrong (Cloudflare 1000, 1001 or 1016).', 'us', 'retry', 'drop'),
    ('BLOCKED', 'cf-1006-blocked', 'Access blocked', 'A security rule blocked your network or country (Cloudflare 1006 to 1012, 1020). If this is a mistake, email us.', 'admin', 'contact', 'lock'),
    ('1015', 'cf-1015-rate', 'Rate limited', 'Too many requests from your network. Wait a few minutes.', 'wait', 'retry', 'rack'),
    ('1027', 'cf-1027-limit', 'Daily limit reached', 'This site hit its free plan limit for today. Back tomorrow.', 'wait', 'home', 'rack'),
    ('1101', 'cf-1101-worker', 'Worker tripped', 'A Cloudflare Worker crashed while handling your request.', 'us', 'retry', 'sway'),
    ('1102', 'cf-1102-worker', 'Worker ran out of room', 'A Cloudflare Worker used too much CPU or memory.', 'us', 'retry', 'sway'),
    # app states
    ('OFFLINE', 'offline', 'No signal', 'You are offline. StyleOS opens from cache, but AI, weather and try-on need internet.', 'you', 'retry', 'iron'),
]
CF_500 = {'520', '521', '522', '523', '524', '525', '526', '530'}
CF_1000 = {'DNS', 'BLOCKED', '1015', '1027', '1101', '1102'}
WHO = {'you': 'You can fix this', 'us': 'We need to fix this', 'wait': 'Give it a moment', 'admin': 'Only the owner can change this'}
CONTACT = 'contact@praxel.space'

HANGER = '<path d="M45 2c-5 0-7 3-7 6s3 5 7 7v4L6 46c-3 2-2 6 2 6h74c4 0 5-4 2-6L45 19" stroke="{c}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
ART = {
    'sway': f'<div class="rail"></div><svg class="h a" width="76" height="60" viewBox="0 0 90 70">{HANGER.format(c="#C6F432")}</svg><svg class="h b" width="76" height="60" viewBox="0 0 90 70">{HANGER.format(c="#B8A7FF")}</svg>',
    'drop': f'<div class="rail"></div><svg class="h c" width="76" height="60" viewBox="0 0 90 70">{HANGER.format(c="#C6F432")}</svg><svg class="floor" width="200" height="8"><path d="M4 4h192" stroke="#3a3a42" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 9"/></svg>',
    'iron': '<div class="rail low"></div><svg class="iron" width="84" height="36" viewBox="0 0 84 36" fill="none"><path d="M6 30h72c0-15-11-24-28-24H27C14 6 6 17 6 30z" stroke="#C6F432" stroke-width="3" stroke-linejoin="round"/><path d="M31 6V2h19" stroke="#B8A7FF" stroke-width="3" stroke-linecap="round"/><circle class="steam" cx="20" cy="2" r="2.4" fill="#A8A8B0"/></svg><svg class="seam" width="210" height="10"><path class="dash" d="M2 5h206" stroke="#B8A7FF" stroke-width="2.4" stroke-linecap="round"/></svg>',
    'lock': '<svg class="lock" width="86" height="106" viewBox="0 0 86 106" fill="none"><rect x="10" y="46" width="66" height="52" rx="14" stroke="#C6F432" stroke-width="3.5"/><path class="shackle" d="M26 46V31a17 17 0 0 1 34 0v15" stroke="#B8A7FF" stroke-width="3.5" stroke-linecap="round"/><path class="dash" d="M26 72h34" stroke="#F2F2F0" stroke-width="3" stroke-linecap="round"/></svg>',
    'rack': '<div class="rail"></div>' + ''.join(f'<svg class="h r r{i}" width="50" height="40" viewBox="0 0 90 70" style="left:{38 + i * 28}px">{HANGER.format(c="#C6F432" if i % 2 == 0 else "#B8A7FF")}</svg>' for i in range(5)),
}

CSS = """
:root{color-scheme:dark;--bg:#0E0E10;--ink:#F2F2F0;--mut:#A8A8B0;--lime:#C6F432;--lav:#B8A7FF}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%}
body{min-height:100dvh;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;overflow:hidden}
body::after{content:"";position:fixed;inset:-50%;pointer-events:none;opacity:.07;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E");animation:grain 1.2s steps(4) infinite}
main{max-width:380px;display:flex;flex-direction:column;align-items:center;gap:12px;position:relative;z-index:1}
.scene{position:relative;width:230px;height:156px;transform:translate(calc(var(--px,0)*10px),calc(var(--py,0)*6px));transition:transform .5s cubic-bezier(.2,.7,.3,1)}
.code{font-weight:700;font-size:12px;letter-spacing:2px;color:var(--lime);border:1px solid #2A2A30;border-radius:12px;padding:5px 11px}
h1{font:800 30px/1.1 system-ui,-apple-system,sans-serif;margin:0;letter-spacing:-.5px;font-stretch:112%}
p{margin:0;color:var(--mut)}
.who{font-size:13px;color:var(--ink);background:#1C1C20;border-radius:12px;padding:6px 12px}
.act{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:4px}
.btn{min-height:46px;border-radius:23px;border:1px solid #2A2A30;background:#18181C;color:var(--ink);font:600 15px system-ui,sans-serif;text-decoration:none;display:inline-flex;align-items:center;padding:0 20px;cursor:pointer}
.btn.p{background:var(--lime);border-color:var(--lime);color:#0E0E10}
.btn:focus-visible{outline:2px solid var(--lime);outline-offset:3px}
.meta{font-size:12px;color:#7d7d86}
.cf{width:100%;font-size:13px;color:var(--mut)}
.rail{position:absolute;left:12px;right:12px;top:18px;height:4px;border-radius:2px;background:#3a3a42}
.rail.low{top:118px}
.h{position:absolute;top:20px;transform-origin:50% 2px}
.h.a{left:36px;animation:sway 3.1s cubic-bezier(.45,.05,.4,1) infinite}
.h.b{left:120px;animation:sway 2.7s cubic-bezier(.45,.05,.4,1) -1.1s infinite}
.h.c{left:78px;animation:drop 2.6s cubic-bezier(.3,.7,.3,1) infinite}
.h.r{top:20px;animation:jostle 1.7s ease-in-out infinite}
.r1{animation-delay:-.3s!important}.r2{animation-delay:-.9s!important}.r3{animation-delay:-.5s!important}.r4{animation-delay:-1.3s!important}
.floor{position:absolute;left:15px;bottom:0}
.iron{position:absolute;left:24px;top:84px;animation:press 3s ease-in-out infinite}
.steam{animation:steam 3s ease-out infinite}
.seam{position:absolute;left:10px;top:124px}
.lock{position:absolute;left:72px;top:18px;animation:wob 3.4s ease-in-out infinite;transform-origin:50% 100%}
.shackle{animation:shk 3.4s ease-in-out infinite}
.dash{stroke-dasharray:6 6;animation:sew 1.25s linear infinite}
@keyframes sway{0%{transform:rotate(8deg)}20%{transform:rotate(-6deg)}38%{transform:rotate(4.5deg)}55%{transform:rotate(-2.5deg)}72%{transform:rotate(1.2deg)}86%,100%{transform:rotate(8deg)}}
@keyframes drop{0%,14%{transform:translateY(0) rotate(0);opacity:1}34%{transform:translateY(58px) rotate(19deg)}40%{transform:translateY(52px) rotate(24deg)}58%{transform:translateY(60px) rotate(26deg);opacity:0}62%{transform:translateY(-14px);opacity:0}82%,100%{transform:translateY(0);opacity:1}}
@keyframes jostle{0%,100%{transform:rotate(-5deg) translateX(0)}50%{transform:rotate(6deg) translateX(2px)}}
@keyframes press{0%,100%{transform:translateX(0)}44%{transform:translateX(112px)}52%{transform:translateX(106px)}}
@keyframes steam{0%,30%{transform:translate(0,0);opacity:0}45%{opacity:.8}80%{transform:translate(-4px,-16px);opacity:0}100%{opacity:0}}
@keyframes wob{0%,100%{transform:rotate(0)}8%{transform:rotate(-3deg)}14%{transform:rotate(2.5deg)}20%{transform:rotate(0)}}
@keyframes shk{0%,100%{transform:translateY(0)}8%{transform:translateY(-3px)}20%{transform:translateY(0)}}
@keyframes sew{to{stroke-dashoffset:-24}}
@keyframes grain{0%{transform:translate(0,0)}25%{transform:translate(-3%,2%)}50%{transform:translate(2%,-3%)}75%{transform:translate(-2%,-1%)}100%{transform:translate(1%,3%)}}
.paused *,.paused::after{animation-play-state:paused!important}
@media (prefers-reduced-motion:reduce){*,*::before,*::after,body::after{animation:none!important;transition:none!important}.scene{transform:none!important}}
"""

JS = """(()=>{const d=document.documentElement,b=document.body,s=document.querySelector('.scene');
const rm=matchMedia('(prefers-reduced-motion: reduce)');
document.addEventListener('visibilitychange',()=>b.classList.toggle('paused',document.hidden));
const set=(x,y)=>{if(rm.matches||!s)return;s.style.setProperty('--px',Math.max(-1,Math.min(1,x)).toFixed(3));s.style.setProperty('--py',Math.max(-1,Math.min(1,y)).toFixed(3));};
addEventListener('pointermove',e=>set(e.clientX/innerWidth*2-1,e.clientY/innerHeight*2-1),{passive:true});
addEventListener('deviceorientation',e=>{if(e.gamma!=null)set(e.gamma/30,(e.beta-45)/30);},{passive:true});
document.querySelectorAll('[data-retry]').forEach(el=>el.addEventListener('click',()=>location.reload()));
document.querySelectorAll('[data-back]').forEach(el=>el.addEventListener('click',()=>history.length>1?history.back():location.assign('/')));})();"""


def page(code, slug, title, msg, who, action, art):
    e = html.escape
    buttons = {
        'retry': '<button class="btn p" type="button" data-retry>Try again</button><a class="btn" href="/">Home</a>',
        'home': '<a class="btn p" href="/">Back to StyleOS</a>',
        'back': '<button class="btn p" type="button" data-back>Go back</button><a class="btn" href="/">Home</a>',
        'contact': f'<a class="btn p" href="mailto:{CONTACT}">Email {CONTACT}</a>',
    }[action]
    extra = ''
    if code in CF_500:
        extra = '<div class="cf">::CLOUDFLARE_ERROR_500S_BOX::</div><span class="meta">Ray ID ::RAY_ID::</span>'
    elif code in CF_1000:
        extra = '<div class="cf">::CLOUDFLARE_ERROR_1000S_BOX::</div><span class="meta">Ray ID ::RAY_ID::</span>'
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#0E0E10"><title>{e(code)} · {e(title)} · StyleOS</title><style>{CSS}</style></head>
<body><main><div class="scene" aria-hidden="true">{ART[art]}</div><span class="code">{e(code)}</span><h1>{e(title)}</h1><p>{e(msg)}</p><span class="who">{WHO[who]}</span><div class="act">{buttons}</div>{extra}<span class="meta">Need help? {CONTACT}</span></main><script>{JS}</script></body></html>
"""


def main():
    OUT.mkdir(exist_ok=True)
    for f in OUT.glob('*.html'):
        f.unlink()
    css_old = OUT / 'errors.css'
    if css_old.exists():
        css_old.unlink()
    rows = []
    for c in CATALOG:
        h = page(*c)
        stripped = h.replace('http://www.w3.org/2000/svg', '')
        assert 'http://' not in stripped and 'https://' not in stripped, c
        assert len(h.encode()) < 1_500_000
        (OUT / f'{c[1]}.html').write_text(h)
        rows.append(f'<li><a href="/errors/{c[1]}.html"><b>{html.escape(c[0])}</b> {html.escape(c[2])}</a></li>')
    (ROOT / '404.html').write_text(page(*CATALOG[3]))
    (ROOT / 'offline.html').write_text(page(*[c for c in CATALOG if c[1] == 'offline'][0]).replace('href="/"', 'href="./"'))
    # human verification page for Cloudflare custom pages (Managed Challenge / Interactive Challenge)
    ch = page('CHECK', 'challenge', 'Quick human check', 'One tap to show you are a person, then you go straight in.', 'you', 'home', 'sway')
    ch = ch.replace('<div class="act"><a class="btn p" href="/">Back to StyleOS</a></div>', '<div class="cf">::CAPTCHA_BOX::</div><span class="meta">Ray ID ::RAY_ID::</span>')
    (OUT / 'challenge.html').write_text(ch)
    rows.append('<li><a href="/errors/challenge.html"><b>CHECK</b> Human verification</a></li>')
    (OUT / 'index.html').write_text(f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Error pages · StyleOS</title>
<style>body{{margin:0;background:#0E0E10;color:#F2F2F0;font:16px/1.5 system-ui,sans-serif;padding:24px}}h1{{font-size:24px}}ul{{list-style:none;padding:0;display:grid;gap:8px;max-width:520px}}a{{display:block;padding:12px 14px;border-radius:14px;background:#18181C;color:#F2F2F0;text-decoration:none}}b{{color:#C6F432;display:inline-block;min-width:72px}}</style></head>
<body><h1>StyleOS error pages ({len(rows)})</h1><ul>{''.join(rows)}</ul></body></html>
""")
    (OUT / 'catalog.json').write_text(json.dumps([dict(code=c[0], slug=c[1], title=c[2], message=c[3], who=c[4]) for c in CATALOG], indent=1))
    print(f'built {len(rows)} pages + 404.html + offline.html')


if __name__ == '__main__':
    main()
