// StyleOS. Vanilla ES module, no build step.
// Keys live in localStorage on this device only. Images live in IndexedDB.

const VERSION = '1.5.0';
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const POSE_MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const G = 'https://generativelanguage.googleapis.com/v1beta';
const GRADIO = 'https://cdn.jsdelivr.net/npm/@gradio/client@2.9.0/dist/index.min.js';
const KEY = 'styleos.v1';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toLocaleDateString('en-CA');
const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const hex = (h) => (/^#[0-9a-f]{3,8}$/i.test(String(h || '')) ? h : '#777777');
const clamp = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

/* ---------- state ---------- */
const DEFAULTS = {
  settings: { name: '', gender: 'Men', city: 'Mangalore', budget: 5000, style: 'Smart casual', key: '', model: '', hfToken: '', space: 'yisol/IDM-VTON' },
  profile: { face: null, body: null },
  looks: [], saved: [], wardrobe: [], tryons: [],
  plan: null, checks: {}, skin: {}, moods: {}, chat: [], posture: [],
  rates: [], wishlist: [], progress: [], weather: null, drills: [], colors: [],
  week: null, weekOcc: {}, pack: null,
  onboarded: false
};
const clone = (o) => JSON.parse(JSON.stringify(o));
function merge(a, b) {
  for (const k in b) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}
function load() {
  try { const raw = localStorage.getItem(KEY); return raw ? merge(clone(DEFAULTS), JSON.parse(raw)) : clone(DEFAULTS); }
  catch { return clone(DEFAULTS); }
}
let S = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch { toast('Storage full. Export, then clear old data in Settings.'); }
}
const UI = { anchor: null, packActs: ['Casual'], seg: 'lab', occ: 'Office', notes: '', useWardrobe: false, garmKey: null, garmDesc: '', fitSeg: 'plan', hair: 0, lookIdx: 0, crisis: false };

/* ---------- IndexedDB for images ---------- */
const idb = (() => {
  let dbp;
  const open = () => (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('styleos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('blobs');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('blobs', mode);
      const rq = fn(t.objectStore('blobs'));
      t.oncomplete = () => res(rq?.result);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    put: (k, v) => tx('readwrite', (s) => s.put(v, k)),
    get: (k) => tx('readonly', (s) => s.get(k)),
    del: (k) => tx('readwrite', (s) => s.delete(k)),
    clear: () => tx('readwrite', (s) => s.clear())
  };
})();
const urls = new Map();
async function blobUrl(k) {
  if (urls.has(k)) return urls.get(k);
  const b = await idb.get(k);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  urls.set(k, u);
  return u;
}
async function hydrate() {
  for (const el of document.querySelectorAll('[data-blob]')) {
    const u = await blobUrl(el.dataset.blob);
    if (!u) continue;
    if (el.tagName === 'A') el.href = u; else el.src = u;
  }
}

/* ---------- images ---------- */
function pickFile() {
  return new Promise((res) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/*';
    i.onchange = () => res(i.files[0] || null);
    i.click();
  });
}
async function toJpeg(file, max = 1024) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
}
const b64 = (b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(b); });

/* ---------- Gemini ---------- */
async function apiErr(r) {
  let msg = '';
  try { msg = (await r.json()).error?.message || ''; } catch {}
  if (r.status === 429) return new Error('Free quota hit. Wait a minute, then retry.');
  if (r.status === 400 && /api key/i.test(msg)) return new Error('API key not valid. Check Settings.');
  if (r.status === 403) return new Error('Key not allowed for Gemini API. Check Settings.');
  if (r.status === 404) { S.settings.model = ''; save(); return new Error('Model not found. Retry or pick one in Settings.'); }
  return new Error(msg || `Error ${r.status}`);
}
async function listModels() {
  const r = await fetch(`${G}/models?pageSize=200`, { headers: { 'x-goog-api-key': S.settings.key } });
  if (!r.ok) throw await apiErr(r);
  const j = await r.json();
  return (j.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace('models/', ''))
    .filter((m) => /gemini/.test(m) && !/(image|tts|audio|live|embedding|robotics|computer)/.test(m));
}
function pickModel(ms) {
  const flash = ms.filter((m) => /flash/.test(m) && !/lite/.test(m));
  const stable = flash.filter((m) => !/(preview|exp)/.test(m));
  const ver = (m) => parseFloat((m.match(/gemini-(\d+(\.\d+)?)/) || [])[1] || 0);
  const sort = (a) => [...a].sort((x, y) => ver(y) - ver(x));
  return sort(stable)[0] || sort(flash)[0] || ms[0] || '';
}
async function gemini({ prompt, images = [], json = true, system, history }) {
  if (!S.settings.key) { location.hash = 'settings'; throw new Error('Add your Gemini API key in Settings first.'); }
  if (!S.settings.model) { S.settings.model = pickModel(await listModels()); save(); }
  const parts = [];
  for (const b of images) parts.push({ inline_data: { mime_type: 'image/jpeg', data: await b64(b) } });
  parts.push({ text: prompt });
  const body = {
    contents: [...(history || []), { role: 'user', parts }],
    generationConfig: json ? { responseMimeType: 'application/json', temperature: 0.7 } : { temperature: 0.8 }
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  const r = await fetch(`${G}/models/${encodeURIComponent(S.settings.model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': S.settings.key },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw await apiErr(r);
  const j = await r.json();
  const txt = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!txt) throw new Error(j.promptFeedback?.blockReason ? 'Blocked by safety filter. Try another photo.' : 'Empty reply. Try again.');
  if (!json) return txt;
  try { return JSON.parse(txt); }
  catch {
    const m = txt.match(/[\[{][\s\S]*[\]}]/);
    if (m) { try { return JSON.parse(m[0]); } catch {} }
    throw new Error('Could not read AI reply. Try again.');
  }
}
function profileText() {
  const s = S.settings, f = S.profile.face, b = S.profile.body;
  return [
    `${s.gender}, lives in ${s.city} (India), style: ${s.style}, budget per outfit: ₹${s.budget}`,
    f && `Face: ${f.face_shape}; skin undertone ${f.skin_undertone}; best colours: ${(f.palette || []).map((p) => p.name).join(', ')}; avoid: ${(f.avoid_colors || []).join(', ')}`,
    b && `Body: ${b.body_shape}; fit rules: ${(b.fit_rules || []).join('; ')}; best cuts: ${(b.best_cuts || []).join(', ')}`
  ].filter(Boolean).join('\n');
}

/* ---------- weather (Open-Meteo, free, no key) ---------- */
const WX = (c) => (c === 0 ? 'Clear' : c <= 2 ? 'Partly cloudy' : c === 3 ? 'Cloudy' : c <= 48 ? 'Foggy' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Cold' : c <= 82 ? 'Showers' : 'Thunderstorm');
const wxKind = (c, day = true) => (c === 0 ? (day ? 'sun' : 'moon') : c <= 2 ? (day ? 'partly' : 'partlyN') : c === 3 ? 'cloud' : c <= 48 ? 'fog' : c <= 67 || (c >= 80 && c <= 82) ? 'rain' : c <= 77 ? 'cloud' : 'storm');
const wxText = () => {
  const w = S.weather; if (!w?.now) return '';
  const nextRain = Math.max(w.today.rain, ...w.hours.map((h) => h.rain));
  return `${w.now.t}°C (feels ${w.now.feels}°C), ${WX(w.now.code)}, humidity ${w.now.rh}%, today ${w.today.min}–${w.today.max}°C, rain chance ${nextRain}%, UV ${w.today.uv}`;
};
async function geocode(name) {
  const city = String(name || '').split(',')[0].trim(); if (!city) return null;
  const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=10`)).json();
  const rs = g.results || [];
  const byPop = (a, b) => (b.population || 0) - (a.population || 0);
  return rs.filter((r) => r.country_code === 'IN').sort(byPop)[0] || [...rs].sort(byPop)[0] || null;
}
async function fetchForecast(name) {
  const p = await geocode(name); if (!p) return null;
  const q = 'current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day'
    + '&hourly=temperature_2m,precipitation_probability,weather_code,is_day'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset'
    + '&timezone=auto&forecast_days=7';
  const f = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&${q}`)).json();
  if (!f.current || !f.daily) return null;
  const R = Math.round, H = f.hourly, D = f.daily;
  let i0 = H.time.findIndex((t) => t >= f.current.time.slice(0, 13)); if (i0 < 0) i0 = 0;
  const hours = H.time.slice(i0 + 1, i0 + 13).map((t, k) => ({ h: t.slice(11, 13), t: R(H.temperature_2m[i0 + 1 + k]), rain: H.precipitation_probability[i0 + 1 + k] ?? 0, code: H.weather_code[i0 + 1 + k], day: !!H.is_day[i0 + 1 + k] }));
  const days = D.time.map((d, k) => ({ date: d, code: D.weather_code[k], max: R(D.temperature_2m_max[k]), min: R(D.temperature_2m_min[k]), rain: D.precipitation_probability_max[k] ?? 0 }));
  return {
    city: name, place: p.name, at: Date.now(),
    now: { t: R(f.current.temperature_2m), feels: R(f.current.apparent_temperature), rh: R(f.current.relative_humidity_2m), code: f.current.weather_code, wind: R(f.current.wind_speed_10m), day: !!f.current.is_day },
    today: { max: days[0].max, min: days[0].min, rain: days[0].rain, uv: R(D.uv_index_max?.[0] ?? 0), sunrise: (D.sunrise?.[0] || '').slice(11, 16), sunset: (D.sunset?.[0] || '').slice(11, 16) },
    hours, days
  };
}
async function getWeather(force) {
  const w = S.weather;
  if (!force && w?.now && Date.now() - w.at < 30 * 60e3 && w.city === S.settings.city) return false;
  try { const f = await fetchForecast(S.settings.city); if (!f) { UI.wxFail = true; return !w; } S.weather = f; UI.wxFail = false; save(); return true; }
  catch { UI.wxFail = true; return !w; }
}
function wearTip(w) {
  const t = w.now.feels, rain = Math.max(w.today.rain, ...w.hours.slice(0, 8).map((h) => h.rain));
  let tip = rain >= 50 ? 'Rain likely: quick-dry fabric, dark bottoms, no suede, carry an umbrella'
    : t >= 33 ? 'Hot: linen or cotton, light colours, loose fit, breathable shoes'
    : t >= 27 && w.now.rh >= 70 ? 'Humid: breathable cotton, skip polyester, light sneakers'
    : t >= 22 ? 'Mild: tee or shirt, light layer for the evening'
    : 'Cool: add an overshirt or light jacket';
  if (w.today.uv >= 8) tip += '. UV high: sunglasses + SPF';
  return tip;
}
// Hand-drawn weather glyphs. Motion is slow and uneven on purpose so it reads as weather, not a spinner.
function wxIcon(kind, size = 64, anim = true) {
  const a = anim ? ' wxa' : '';
  const sun = (cx, cy, r) => `<g class="wx-sun${a}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="#FFD23F"/><g class="wx-rays" stroke="#FFD23F" stroke-width="2.4" stroke-linecap="round">${[0, 45, 90, 135, 180, 225, 270, 315].map((d) => { const rad = d * Math.PI / 180, r1 = r + 4, r2 = r + 8.5; return `<line x1="${(cx + Math.cos(rad) * r1).toFixed(1)}" y1="${(cy + Math.sin(rad) * r1).toFixed(1)}" x2="${(cx + Math.cos(rad) * r2).toFixed(1)}" y2="${(cy + Math.sin(rad) * r2).toFixed(1)}"/>`; }).join('')}</g></g>`;
  const moon = (cx, cy) => `<g class="wx-moon${a}"><path d="M${cx + 6} ${cy - 11}a12 12 0 1 0 8 19 10 10 0 0 1-8-19z" fill="#E9E4FF"/><circle class="wx-star" cx="${cx - 10}" cy="${cy - 10}" r="1.4" fill="#F2F2F0"/><circle class="wx-star s2" cx="${cx + 12}" cy="${cy + 10}" r="1.1" fill="#F2F2F0"/></g>`;
  const cloud = (dx, dy, fill, cls = '') => `<path class="wx-cloud${a} ${cls}" transform="translate(${dx} ${dy})" d="M14 36h20.5a8 8 0 0 0 .8-16 11 11 0 0 0-21.2 2.3A7 7 0 0 0 14 36z" fill="${fill}"/>`;
  const drops = `<g stroke="#5BE3FF" stroke-width="2.4" stroke-linecap="round">${[[17, 0], [25, 1], [33, 2]].map(([x, i]) => `<line class="wx-drop${a} d${i}" x1="${x}" y1="39" x2="${x - 2}" y2="44"/>`).join('')}</g>`;
  const body = {
    sun: sun(24, 24, 8.5),
    moon: moon(22, 24),
    partly: sun(18, 18, 7) + cloud(4, 6, '#F2F2F0'),
    partlyN: moon(16, 18) + cloud(4, 6, '#D9D9DE'),
    cloud: cloud(-4, -2, '#8B8B94', 'back') + cloud(2, 4, '#F2F2F0'),
    fog: cloud(0, -4, '#B9B9C0') + `<g stroke="#A8A8B0" stroke-width="2.4" stroke-linecap="round"><line class="wx-fog${a}" x1="10" y1="38" x2="34" y2="38"/><line class="wx-fog${a} f2" x1="15" y1="43" x2="39" y2="43"/></g>`,
    rain: cloud(0, -4, '#D9D9DE') + drops,
    storm: cloud(0, -5, '#9C9CA6') + `<path class="wx-bolt${a}" d="M25 30l-6 9h5l-3 8 9-11h-5l3-6z" fill="#FFD23F"/>` + drops
  }[kind] || '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true" style="overflow:visible">${body}</svg>`;
}

/* ---------- prompts ---------- */
const P = {
  face: () => `You are a professional men's and women's grooming stylist. Look at this selfie. Return JSON only:
{"face_shape":"","skin_tone":"","skin_undertone":"warm|cool|neutral","palette":[{"name":"","hex":"#RRGGBB"}],"avoid_colors":[""],"hair_type":"","hairstyles":[{"name":"","sides":"","top":"","fringe_or_part":"","product":"","why":""}],"beard":"","skincare":["",""],"grooming_score":0,"grooming_tips":[""]}
Rules: 6 palette colours, 3 hairstyles with exact barber terms (fade numbers, inches), 3-4 skincare steps for a humid Indian city. grooming_score 0-100 rates grooming only (hair neatness, skin care, beard upkeep), never attractiveness. Be kind and specific. Person is ${S.settings.gender}.`,
  body: () => `You are a tailor and posture coach. Photo shows a person in fitted clothes. Return JSON only:
{"body_shape":"","build_note":"","posture_score":0,"posture_issues":[""],"fit_rules":[""],"best_cuts":[""],"avoid":[""],"drills":[""]}
Rules: no weight, beauty or body-shaming words. body_shape in tailoring terms (e.g. rectangle, inverted triangle). posture_score 0-100 for standing posture only. 4 fit rules, 4 best cuts, 3 avoid, 3 posture drills. Person is ${S.settings.gender}.`,
  outfit: (occ, notes, wardrobe) => `Build one complete outfit for occasion: ${occ}.
Profile:
${profileText()}
${wardrobe ? `Prefer these items the user owns (mark from_wardrobe true when used):\n${wardrobe}` : ''}
Weather today: ${wxText() || 'humid coastal, warm'}.\nExtra notes: ${notes || 'none'}.${UI.anchor ? `\nBuild the outfit AROUND this item the user owns (include it, from_wardrobe true): ${UI.anchor}` : ''}
Include every piece: top, bottom, footwear, and the right accessories (jewellery, watch, belt, eyewear, bag). For Riding include helmet, jacket, gloves, boots. For Wedding include Indian or Indo-western options and jewellery. Choose fabrics and layers for that weather (rain → quick-dry, dark bottoms, no suede).
Prices: realistic Indian online prices (Amazon.in, Flipkart, Myntra) in INR, total within budget where possible.
Return JSON only:
{"title":"","why":"","items":[{"category":"","name":"","color_name":"","hex":"#RRGGBB","price_inr":0,"query":"search words for shopping site","from_wardrobe":false}],"tips":["",""]}`,
  tag: () => `Tag this clothing item for a digital wardrobe. Return JSON only:
{"category":"Shirt|T-shirt|Kurta|Jacket|Pants|Jeans|Shorts|Shoes|Watch|Jewellery|Belt|Eyewear|Bag|Other","name":"short name","color_name":"","hex":"#RRGGBB","style":"","occasions":[""]}`,
  plan: (f) => `Make a weekly workout plan. Goal: ${f.goal}. Place: ${f.place}. Minutes per session: ${f.minutes}. Training days: ${f.days}. Person: ${S.settings.gender}.
Safe, beginner-friendly progression, no extreme diets. Rest days included to make 7 days.
Return JSON only: {"title":"","weekly":[{"day":"Mon","focus":"","minutes":0,"moves":[{"name":"","sets":""}]}],"notes":[""]}
Days Mon to Sun in order. Rest days have focus "Rest" and moves like light walk or stretching.`,
  rate: (occ) => `You are a personal stylist. Rate the outfit in this photo for occasion: ${occ}.
Profile:
${profileText()}
Weather: ${wxText() || 'warm, humid'}.
Judge only clothes: colour harmony, fit, proportions, footwear, accessories, occasion match, weather match. Never judge face or body.
Return JSON only: {"score":0,"verdict":"one line","works":["",""],"fix":["",""],"swaps":[{"item":"what to buy or swap","query":"shopping search words"}]}
score 0-100. 2-3 works, 2-3 fixes, 1-3 swaps.`,
  week: (lines, wardrobe) => `Plan one outfit per day for this week.
Profile:
${profileText()}
Days (occasion; forecast):
${lines}
${wardrobe ? `Use items the user owns where they fit (mark from_wardrobe true), repeat good pieces smartly:\n${wardrobe}` : 'Suggest pieces to buy only where needed.'}
Match fabric to each day's weather. Keep the week varied but cohesive.
Return JSON only: {"days":[{"date":"YYYY-MM-DD","occasion":"","title":"","items":[{"category":"","name":"","color_name":"","hex":"#RRGGBB","price_inr":0,"query":"","from_wardrobe":false}],"tip":""}]}`,
  pack: (dest, days, acts, wx) => `Make a packing list for a ${days}-day trip to ${dest}. Activities: ${acts.join(', ')}.
Forecast there: ${wx || 'unknown, assume warm'}.
Profile:
${profileText()}
Mix-and-match capsule: fewest clothes for the most outfits. Include grooming, toiletries, tech, documents, and riding gear if Ride.
Return JSON only: {"capsule_note":"","items":[{"group":"Clothes|Shoes|Accessories|Grooming|Toiletries|Tech|Documents|Other","name":"","qty":1}],"outfits":[{"day":1,"look":"short outfit description"}]}`,
  posture: () => `You are a body-language and posture coach. Look at this photo of a person standing or sitting. Return JSON only:
{"score":0,"observations":[""],"drills":[""]}
score 0-100 for posture and open body language only. 3 observations, 3 short drills. Kind, specific, no looks judgement.`
};
const COACH_SYS = `You are StyleOS Coach: a warm, direct personal stylist and confidence coach for one user in India.
Help with style, grooming, confidence, interviews, dates, public speaking and body language. Give short, practical answers (under 120 words) with steps.
You are not a therapist or doctor. If the user mentions self-harm, suicide or crisis, respond with care, encourage reaching out now to Tele-MANAS 14416 (India, free, 24x7) or emergency 112, and a trusted person.
Never shame bodies or looks. No extreme diets.`;
const CRISIS = /(suicid|kill myself|end my life|self[- ]?harm|want to die|no reason to live|hurt myself)/i;

/* ---------- ui helpers ---------- */
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3800);
}
const TIPS = ['Matching colours to your undertone…', 'Checking fit rules…', 'Threading the needle…', 'Pressing the collar…', 'Free queues can take a minute.'];
let tipT;
function busy(msg, sub) {
  const o = $('#loader');
  o.querySelector('.l-msg').textContent = msg;
  const subEl = o.querySelector('.l-sub');
  let i = 0; subEl.textContent = sub || TIPS[0];
  clearInterval(tipT);
  tipT = setInterval(() => { i = (i + 1) % TIPS.length; subEl.textContent = sub ? `${sub} · ${TIPS[i]}` : TIPS[i]; }, 3200);
  o.hidden = false;
}
function idle() { clearInterval(tipT); $('#loader').hidden = true; }
async function run(msg, fn, sub) {
  busy(msg, sub);
  try { return await fn(); }
  catch (e) { console.error(e); toast(e?.message || String(e)); }
  finally { idle(); }
}
let lastFocus = null;
function sheet(html) {
  const s = $('#sheet'); lastFocus = document.activeElement;
  s.firstElementChild.innerHTML = html; s.hidden = false; hydrate();
  s.querySelector('button, a, input, select')?.focus();
}
function closeSheet() { $('#sheet').hidden = true; lastFocus?.focus?.(); }
function trapFocus(e) {
  const box = !$('#live').hidden ? $('#live') : !$('#sheet').hidden ? $('#sheet') : null;
  if (!box || e.key !== 'Tab') return;
  const f = [...box.querySelectorAll('button, a[href], input, select, textarea')].filter((x) => !x.disabled && x.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}
document.addEventListener('keydown', trapFocus);

const I = (d, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  hanger: '<path d="M12 7a2 2 0 1 1 2-2M12 7v2l-9 7a1 1 0 0 0 .6 1.8h16.8a1 1 0 0 0 .6-1.8l-9-7"/>',
  spark: '<path d="M4 20L16.5 7.5"/><ellipse cx="18.5" cy="5.5" rx="1.6" ry="2.6" transform="rotate(45 18.5 5.5)"/><path d="M17.5 6.5c3 2 3.5 6 .5 8.5s-7 2-8.5 5"/>',
  mirror: '<rect x="6" y="2.5" width="12" height="16" rx="6"/><path d="M12 18.5V22M8.5 22h7M9.5 7.5l2-1.5"/>',
  face: '<circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01M8.5 15a4 4 0 0 0 7 0"/>',
  dumb: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  dl: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'
};
const TABS = [['home', 'Home', IC.home], ['style', 'Style', IC.hanger], ['tryon', 'Try-on', IC.mirror], ['glow', 'Glow', IC.face], ['fit', 'Fit', IC.dumb]];
const navHTML = (t) => TABS.map(([id, label, ic]) => `<a href="#${id}" class="${t === id ? 'on' : ''}" ${t === id ? 'aria-current="page"' : ''}>${I(ic)}${label}</a>`).join('');
const shopLinks = (q, extra = '') => {
  const e = encodeURIComponent(q);
  return `<div class="shop"><a href="https://www.amazon.in/s?k=${e}" target="_blank" rel="noopener noreferrer">Amazon</a><a href="https://www.flipkart.com/search?q=${e}" target="_blank" rel="noopener noreferrer">Flipkart</a><a href="https://www.myntra.com/${encodeURIComponent(q.trim().toLowerCase().replace(/\s+/g, '-'))}" target="_blank" rel="noopener noreferrer">Myntra</a><a href="https://www.google.com/search?tbm=shop&q=${e}" target="_blank" rel="noopener noreferrer">Google</a>${extra}</div>`;
};
const OCC = ['Office', 'Casual', 'Outdoor', 'Riding', 'Wedding', 'Party', 'Gym', 'Travel', 'Indoor'];
const lookTotal = (l) => (l.items || []).reduce((s, i) => s + (i.from_wardrobe ? 0 : Number(i.price_inr) || 0), 0);
const streak = () => {
  let n = 0; const d = new Date();
  for (;;) {
    const k = d.toLocaleDateString('en-CA');
    if (Object.values(S.checks[k] || {}).some(Boolean)) { n++; d.setDate(d.getDate() - 1); } else break;
  }
  return n;
};
const todayPlan = () => {
  if (!S.plan?.weekly?.length) return null;
  const day = new Date().toLocaleDateString('en-US', { weekday: 'short' });
  return S.plan.weekly.find((d) => String(d.day).slice(0, 3).toLowerCase() === day.toLowerCase()) || S.plan.weekly[0];
};
const scoreBar = (label, v, color) => `<div class="row"><span style="width:96px;font-size:13px">${esc(label)}</span><span class="bar"><span style="width:${clamp(v)}%;background:${color}"></span></span><span style="width:30px;text-align:right;font-weight:600;font-size:13px">${clamp(v)}</span></div>`;
const list = (arr) => (arr || []).map((x) => `<li>${esc(x)}</li>`).join('');

/* ---------- colour matcher (offline) ---------- */
const NAMED = [['Black', '#111111'], ['Charcoal', '#36454F'], ['Grey', '#8E8E93'], ['White', '#F7F7F5'], ['Cream', '#EFE6D2'], ['Beige', '#D9C3A0'], ['Camel', '#C19A6B'], ['Tan', '#A0673A'], ['Brown', '#5C3A21'], ['Navy', '#1F2F4F'], ['Royal blue', '#2D5BD8'], ['Sky blue', '#9CC3E6'], ['Teal', '#1E7A7A'], ['Mint', '#A8E6CF'], ['Olive', '#6B7A3A'], ['Forest green', '#1F4D2B'], ['Sage', '#9CAF88'], ['Mustard', '#D1A23A'], ['Yellow', '#F2D541'], ['Orange', '#E8772E'], ['Rust', '#B5562B'], ['Red', '#C62E2E'], ['Maroon', '#6E1F2A'], ['Burgundy', '#7D2236'], ['Pink', '#F2A7BB'], ['Coral', '#F27D6B'], ['Lavender', '#B8A7FF'], ['Purple', '#6A3D9A'], ['Denim', '#3D5A80'], ['Khaki', '#B5A77A'], ['Ivory', '#FFFFF0'], ['Gold', '#D4AF37'], ['Silver', '#C0C0C8']];
const NEUTRALS = ['White', 'Navy', 'Beige', 'Grey', 'Charcoal', 'Black', 'Denim'];
const h2rgb = (h) => { h = hex(h).slice(1); if (h.length === 3) h = [...h].map((c) => c + c).join(''); const n = parseInt(h.slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgb2hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
function rgb2hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; if (mx === mn) return [0, 0, l]; const d = mx - mn, s2 = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, s2, l]; }
function hsl2hex(h, s2, l) { h = ((h % 360) + 360) % 360 / 360; const q = l < 0.5 ? l * (1 + s2) : l + s2 - l * s2, p = 2 * l - q; const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return s2 === 0 ? rgb2hex(l * 255, l * 255, l * 255) : rgb2hex(f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255); }
function rgb2lab(r, g, b) { const t = (c) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; }; const [R, G, B] = [t(r), t(g), t(b)]; const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883; const f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116); return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]; }
const dE = (a, b) => { const A = rgb2lab(...h2rgb(a)), B = rgb2lab(...h2rgb(b)); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
const nameOf = (h) => NAMED.reduce((best, n) => (dE(h, n[1]) < dE(h, best[1]) ? n : best), NAMED[0])[0];
async function dominantColor(blob) {
  const bmp = await createImageBitmap(blob); const c = document.createElement('canvas'); c.width = c.height = 64;
  const side = Math.min(bmp.width, bmp.height) * 0.5;
  c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 64, 64);
  const d = c.getContext('2d').getImageData(0, 0, 64, 64).data, px = [];
  for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
  let cs = [px[0], px[1365], px[2730], px[4095]].map((p) => [...p]);
  for (let it = 0; it < 8; it++) {
    const sum = cs.map(() => [0, 0, 0, 0]);
    for (const p of px) { let bi = 0, bd = 1e9; cs.forEach((q, k) => { const dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (dd < bd) { bd = dd; bi = k; } }); const s3 = sum[bi]; s3[0] += p[0]; s3[1] += p[1]; s3[2] += p[2]; s3[3]++; }
    cs = cs.map((q, k) => (sum[k][3] ? [sum[k][0] / sum[k][3], sum[k][1] / sum[k][3], sum[k][2] / sum[k][3], sum[k][3]] : [...q, 0]));
  }
  cs.sort((a, b) => b[3] - a[3]);
  return rgb2hex(cs[0][0], cs[0][1], cs[0][2]);
}
function colorAdvice(hx) {
  const [h, s2, l] = rgb2hsl(...h2rgb(hx)), nm = nameOf(hx), f = S.profile.face;
  let verdict = 'Neutral-friendly: works with most palettes.', fit = 'ok';
  if (f?.palette?.length) {
    const near = Math.min(...f.palette.map((p) => dE(hx, hex(p.hex))));
    const avoid = (f.avoid_colors || []).some((a) => String(a).toLowerCase().includes(nm.toLowerCase().split(' ').pop()));
    if (avoid) { verdict = `${nm} is on your avoid list. Keep it away from your face (use it in trousers or shoes).`; fit = 'bad'; }
    else if (near < 18) { verdict = `${nm} is in your palette. Wear it near your face.`; fit = 'great'; }
    else if (near < 32) { verdict = `${nm} is close to your palette. Good choice.`; fit = 'good'; }
    else { verdict = `${nm} is outside your palette. Pair it with one of your colours near the face.`; fit = 'meh'; }
  }
  const isNeutral = s2 < 0.18 || NEUTRALS.includes(nm);
  const pairs = isNeutral
    ? [['Your palette', ...(f?.palette || []).slice(0, 3).map((p) => [p.name, hex(p.hex)])], ['Neutrals', ...NEUTRALS.filter((n) => n !== nm).slice(0, 3).map((n) => [n, NAMED.find((x) => x[0] === n)[1]])]]
    : [['Contrast', [nameOf(hsl2hex(h + 180, Math.min(s2, 0.55), 0.45)), hsl2hex(h + 180, Math.min(s2, 0.55), 0.45)]], ['Same family', [nameOf(hsl2hex(h + 28, s2, Math.min(0.75, l + 0.12))), hsl2hex(h + 28, s2, Math.min(0.75, l + 0.12))], [nameOf(hsl2hex(h - 28, s2, Math.max(0.2, l - 0.12))), hsl2hex(h - 28, s2, Math.max(0.2, l - 0.12))]], ['Safe neutrals', ...['White', 'Navy', 'Beige'].filter((n) => n !== nm).map((n) => [n, NAMED.find((x) => x[0] === n)[1]])]];
  const closet = S.wardrobe.filter((w) => { const wh = hex(w.hex), [wh2, ws] = rgb2hsl(...h2rgb(wh)); if (ws < 0.18 || NEUTRALS.includes(nameOf(wh))) return true; const dh = Math.abs(((wh2 - h + 540) % 360) - 180); return dh < 35 || dh > 150; }).slice(0, 4).map((w) => w.name);
  return { hex: hx, name: nm, verdict, fit, pairs, closet, date: today() };
}

/* ---------- install prompt ---------- */
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (['', '#home', '#settings'].includes(location.hash)) render(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast('StyleOS installed'); render(); });
const standalone = () => matchMedia('(display-mode: standalone)').matches;

/* ---------- views ---------- */
const V = {};

V.onboard = () => `
  <div class="col" style="gap:6px;margin-top:8px">
    <h1>Welcome to StyleOS</h1>
    <p class="muted" style="margin:0">Your personal stylist. Outfits with prices, try-on on your photo, hair, fitness and a coach.</p>
  </div>
  <form class="card" data-form="onboard">
    <div class="field"><label for="ob-name">Your name</label><input class="input" id="ob-name" name="name" autocomplete="given-name" value="${esc(S.settings.name)}" required></div>
    <div class="grid2">
      <div class="field"><label for="ob-gender">Dress for</label><select class="input" id="ob-gender" name="gender">${['Men', 'Women', 'Unisex'].map((g) => `<option ${S.settings.gender === g ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
      <div class="field"><label for="ob-city">City</label><input class="input" id="ob-city" name="city" value="${esc(S.settings.city)}"></div>
    </div>
    <div class="field"><label for="ob-key">Gemini API key (free)</label><input class="input" id="ob-key" name="key" type="password" autocomplete="off" spellcheck="false" value="${esc(S.settings.key)}" placeholder="Paste key"></div>
    <p class="muted" style="margin:0">Get a free key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">aistudio.google.com/apikey</a>. It stays on this phone only.</p>
    <p class="small muted" style="margin:0">Photos you scan go to Google Gemini; try-on photos go to a public Hugging Face Space. On the free tier Google may use inputs to improve its products. For adults 18+. Use fitted clothes, not underwear. By starting you agree to the <a href="terms.html">Terms</a> and <a href="privacy.html">Privacy</a> notice.</p>
    <button class="btn primary" type="submit">Start</button>
    <button class="btn" type="button" data-act="skipOnboard">Look around without a key</button>
  </form>`;

V.home = () => {
  const s = S.settings, l = S.looks[0], f = S.profile.face, b = S.profile.body;
  const tp = todayPlan();
  const posture = S.posture[0]?.score ?? b?.posture_score;
  const mood = S.moods[today()];
  const hello = new Date().getHours() < 12 ? 'Morning' : new Date().getHours() < 17 ? 'Afternoon' : 'Evening';
  return `
  <div class="row between">
    <div><div class="muted">${esc(new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }))} · ${esc(s.city)}</div><h1>${hello}${s.name ? ', ' + esc(s.name) : ''}</h1></div>
    <a href="#settings" class="btn sm" aria-label="Settings" style="width:44px;height:44px;padding:0;border-radius:22px">${I(IC.gear)}</a>
  </div>
  ${V.wxCard()}
  ${l ? `
  <section class="card hero" aria-label="Latest look">
    <div class="row between"><span class="eyebrow">Latest look · ${esc(l.occasion)}</span><span class="badge dark">${l.items.length} pieces</span></div>
    <h2 style="font-size:24px;line-height:1.15">${esc(l.title)}</h2>
    <div class="row">${l.items.slice(0, 5).map((i) => `<span class="sw" style="background:${hex(i.hex)}" title="${esc(i.color_name)}"></span>`).join('')}<span style="margin-left:auto;font-weight:600">≈ ${inr(lookTotal(l))}</span></div>
    <div class="row"><a href="#tryon" class="btn dark flex1">Try it on me</a><a href="#style" class="btn ghost-dark flex1">Open</a></div>
  </section>` : `
  <section class="card hero"><span class="eyebrow">Today's look</span><h2 style="font-size:24px">Get your first outfit</h2><p style="margin:0;font-size:14px">Pick an occasion, get a full look with prices and shop links.</p><a href="#style" class="btn dark">Open Outfit Lab</a></section>`}
  <section class="card today" aria-label="Today">
    <div class="row between"><h2>Today</h2><span class="small muted">${mood ? `Feeling ${esc(mood.toLowerCase())}` : 'How do you feel?'}</span></div>
    <div class="row" style="gap:6px" role="group" aria-label="Mood">${['Low', 'Okay', 'Good'].map((m) => `<button class="chip ${mood === m ? 'on' : ''}" style="flex:1;padding:0" data-act="mood" data-v="${m}" aria-pressed="${mood === m}">${m}</button>`).join('')}</div>
    <a class="trow" href="#glow"><span class="tl">Grooming</span><span class="tv">${f ? `<b>${clamp(f.grooming_score)}</b><span class="muted"> · ${esc(f.face_shape)} face</span>` : '<span class="lk">Scan face</span>'}</span></a>
    <a class="trow" href="#fit" data-act="openPosture"><span class="tl">Posture</span><span class="tv">${posture != null ? `<span class="bar" style="width:84px;flex:none"><span style="width:${clamp(posture)}%;background:var(--lav)"></span></span><b>${clamp(posture)}</b>` : '<span class="lk">Start live coach</span>'}</span></a>
    <a class="trow" href="#fit" data-act="openPlan"><span class="tl">Workout</span><span class="tv">${tp ? `<b>${esc(tp.focus)}</b><span class="muted"> · ${esc(tp.minutes)} min · ${streak()}-day streak</span>` : '<span class="lk">Make a plan</span>'}</span></a>
  </section>
  <section class="card" style="padding:4px 14px" aria-label="Shortcuts">
    <a href="#style" data-act="openRate" class="srow">
      <span class="sic" style="background:var(--lime)">${I(IC.cam)}</span>
      <span class="col" style="gap:2px;flex:1;min-width:0"><b style="font-size:14px">Rate my fit</b><span class="small muted">${S.rates[0] ? `Last ${clamp(S.rates[0].score)} · ${esc(S.rates[0].verdict)}` : 'Snap what you wear, get a score and fixes'}</span></span>
    </a>
    ${installEvt && !standalone() ? `<button class="srow" style="width:100%;background:none;border:none;border-bottom:1px solid var(--line2);text-align:left;padding:0" data-act="install"><span class="sic" style="background:var(--text)">${I(IC.dl)}</span><span class="col" style="gap:2px;flex:1"><b style="font-size:14px">Install StyleOS</b><span class="small muted">Full screen, home-screen icon, works offline</span></span></button>` : ''}
    <a href="#fit" data-act="openCoach" class="srow">
      <span class="sic" style="background:var(--lav)">${I(IC.chat)}</span>
      <span class="col" style="gap:2px;flex:1;min-width:0"><b style="font-size:14px">Talk to your coach</b><span class="small muted">Confidence, interviews, body language</span></span>
    </a>
  </a>`;
};

const hr = (h) => { const n = Number(h); return n === 0 ? '12 AM' : n < 12 ? `${n} AM` : n === 12 ? '12 PM' : `${n - 12} PM`; };
V.wxCard = () => {
  const w = S.weather;
  if (!w?.now && UI.wxFail) return '';
  if (!w?.now) return `<section class="card wx" aria-label="Weather loading"><div class="row" style="gap:14px"><div class="wx-skel"></div><div class="col" style="gap:6px;flex:1"><div class="wx-skel line"></div><div class="wx-skel line short"></div></div></div></section>`;
  const n = w.now, rain = Math.max(w.today.rain, ...w.hours.slice(0, 8).map((h) => h.rain));
  const upd = new Date(w.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return `
  <section class="card wx" aria-label="Weather in ${esc(w.place || w.city)}">
    <div class="row" style="gap:12px;align-items:center">
      <div class="wx-ic">${wxIcon(wxKind(n.code, n.day), 68)}</div>
      <div class="col" style="gap:2px;flex:1;min-width:0">
        <div class="row" style="gap:8px;align-items:baseline"><span class="wx-t">${n.t}°</span><span class="wx-c">${WX(n.code)}</span></div>
        <span class="small muted">Feels ${n.feels}° · H ${w.today.max}° L ${w.today.min}°</span>
      </div>
      <div class="wx-stats" aria-label="Details">
        <span><b>${rain}%</b> rain</span><span><b>${n.rh}%</b> humid</span><span><b>${n.wind}</b> km/h</span>
      </div>
    </div>
    <div class="wx-tip">${I(IC.hanger, 18)}<span>${esc(wearTip(w))}</span></div>
    <div class="wx-hours" role="list" aria-label="Next hours">${w.hours.map((h) => `<div class="wx-h" role="listitem"><span class="small muted">${hr(h.h)}</span>${wxIcon(wxKind(h.code, h.day), 28, false)}<b>${h.t}°</b><span class="wx-r">${h.rain >= 20 ? h.rain + '%' : ''}</span></div>`).join('')}</div>
    <div class="row between small muted"><span>Sunrise ${esc(w.today.sunrise)} · Sunset ${esc(w.today.sunset)} · UV ${w.today.uv}</span><button class="wx-ref" data-act="wxRefresh" aria-label="Refresh weather, updated ${esc(upd)}">${esc(upd)} ↻</button></div>
  </section>`;
};

V.style = () => `
  <div class="row between"><h1>Outfit Lab</h1><span class="badge">Budget ${inr(S.settings.budget)}</span></div>
  <div class="seg" role="tablist">${[['lab', 'Lab'], ['week', 'Week'], ['rate', 'Rate'], ['wardrobe', 'Closet'], ['saved', 'Saved']].map(([k, l]) => `<button role="tab" aria-selected="${UI.seg === k}" class="${UI.seg === k ? 'on' : ''}" data-act="seg" data-v="${k}">${l}</button>`).join('')}</div>
  ${UI.seg === 'lab' ? V.lab() : UI.seg === 'rate' ? V.rate() : UI.seg === 'week' ? V.week() : UI.seg === 'wardrobe' ? V.wardrobe() : V.saved()}`;

V.lookCard = (l, idx, savedMode) => `
  <section class="card">
    <div class="row between"><h2>${esc(l.title)}</h2><span class="badge lime">${esc(l.occasion)}</span></div>
    <span class="muted">${esc(l.why)}</span>
    <div>${(l.items || []).map((i) => `
      <div class="item">
        <span class="tile" style="background:${hex(i.hex)}"></span>
        <div style="flex:1;min-width:0">
          <div class="row between"><b style="font-size:14px">${esc(i.name)}</b><b style="font-size:14px">${i.from_wardrobe ? '<span class="badge">Yours</span>' : inr(i.price_inr)}</b></div>
          <div class="small muted">${esc([i.category, i.color_name].filter(Boolean).join(' · '))}</div>
          ${i.from_wardrobe ? '' : shopLinks(i.query || i.name, `<button class="wish ${S.wishlist.some((w) => w.name === i.name) ? 'on' : ''}" data-act="wish" data-src="${savedMode ? 'saved' : 'look'}" data-l="${savedMode ? idx : 0}" data-i="${(l.items || []).indexOf(i)}" aria-label="Add ${esc(i.name)} to wishlist" aria-pressed="${S.wishlist.some((w) => w.name === i.name)}">♡ Wish</button>`)}
        </div>
      </div>`).join('')}</div>
    <div class="row between" style="border-top:1px solid var(--line2);padding-top:10px"><span class="muted">Total · approx prices</span><span style="font-family:var(--fd);font-size:22px;font-weight:700">${inr(lookTotal(l))}</span></div>
    ${(l.tips || []).length ? `<ul class="muted" style="margin:0;padding-left:18px">${list(l.tips)}</ul>` : ''}
    <div class="row">
      ${savedMode ? `<button class="btn sm danger" data-act="delSaved" data-i="${idx}">${I(IC.trash, 16)} Remove</button>` : `<button class="btn sm" data-act="saveLook">${S.saved.some((x) => x.id === l.id) ? 'Saved ✓' : 'Save look'}</button>`}
      <button class="btn sm" data-act="shareLook" data-src="${savedMode ? 'saved' : 'look'}" data-l="${savedMode ? idx : 0}">Share</button>
      <a href="#tryon" class="btn sm primary flex1">Try on me</a>
    </div>
  </section>`;

V.lab = () => `
  <div class="chips" role="group" aria-label="Occasion">${OCC.map((o) => `<button class="chip ${UI.occ === o ? 'on' : ''}" aria-pressed="${UI.occ === o}" data-act="occ" data-v="${o}">${o}</button>`).join('')}</div>
  <div class="field"><label for="notes">Notes (colour, event, mood)</label><input class="input" id="notes" data-bind="notes" value="${esc(UI.notes)}" placeholder="e.g. navy, evening reception, no black"></div>
  <label class="row" style="min-height:44px"><input type="checkbox" data-bind="useWardrobe" ${UI.useWardrobe ? 'checked' : ''} style="width:22px;height:22px;accent-color:#C6F432"> <span>Use my wardrobe first (${S.wardrobe.length} items)</span></label>
  <button class="btn primary" data-act="genLook">${I(IC.spark)} Style me for ${esc(UI.occ)}</button>
  ${S.looks[0] ? V.lookCard(S.looks[0]) : `<div class="empty"><span class="muted">No look yet. Tap the button above.</span></div>`}`;

const DAYDEF = (d) => { const wd = new Date(d + 'T12:00').getDay(); return wd === 0 ? 'Indoor' : wd === 6 ? 'Casual' : 'Office'; };
V.week = () => {
  const w = S.weather;
  const days = w?.days || [];
  const plan = S.week && S.week.days?.length ? S.week : null;
  const PACT = ['Casual', 'Beach', 'Business', 'Wedding', 'Trek', 'Ride', 'Nightlife'];
  return `
  <section class="card">
    <div class="row between"><h2>Week planner</h2><span class="badge">${days.length ? '7-day forecast' : 'Forecast loading'}</span></div>
    ${days.length ? `<div class="wk">${days.map((d) => { const occ = S.weekOcc[d.date] || DAYDEF(d.date); return `
      <div class="wk-d">
        <span class="small" style="font-weight:600">${esc(new Date(d.date + 'T12:00').toLocaleDateString('en-IN', { weekday: 'short' }))}</span>
        ${wxIcon(wxKind(d.code, true), 30, false)}
        <span class="small">${d.max}°<span class="muted"> ${d.min}°</span></span>
        <span class="wx-r">${d.rain >= 30 ? d.rain + '%' : ''}</span>
        <label class="sr" for="occ-${d.date}">Occasion ${esc(d.date)}</label>
        <select class="wk-s" id="occ-${d.date}" data-act-change="weekOcc" data-d="${d.date}">${OCC.map((o) => `<option ${o === occ ? 'selected' : ''}>${o}</option>`).join('')}</select>
      </div>`; }).join('')}</div>
    <button class="btn primary" data-act="planWeek">${I(IC.spark)} Plan my week</button>` : `<p class="muted" style="margin:0">Weather is needed for the planner. Check your city in Settings.</p>`}
  </section>
  ${plan ? plan.days.map((d, i) => `
  <section class="card" style="gap:8px">
    <div class="row between"><span class="label">${esc(new Date(d.date + 'T12:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' }))} · ${esc(d.occasion)}</span><button class="btn sm" data-act="useDay" data-i="${i}">Open</button></div>
    <b style="font-size:16px">${esc(d.title)}</b>
    <div class="row" style="flex-wrap:wrap;gap:6px">${(d.items || []).map((it) => `<span class="wk-it"><span class="dot" style="background:${hex(it.hex)}"></span>${esc(it.name)}${it.from_wardrobe ? ' ·&nbsp;yours' : ''}</span>`).join('')}</div>
    ${d.tip ? `<span class="small muted">${esc(d.tip)}</span>` : ''}
  </section>`).join('') : ''}
  <section class="card">
    <h2>Pack for a trip</h2>
    <form class="col" data-form="pack" style="gap:10px">
      <div class="grid2">
        <div class="field"><label for="pk-dest">Destination</label><input class="input" id="pk-dest" name="dest" required placeholder="e.g. Goa" data-bind="packDest" value="${esc(UI.packDest ?? S.pack?.dest ?? '')}"></div>
        <div class="field"><label for="pk-days">Days</label><input class="input" id="pk-days" name="days" type="number" inputmode="numeric" min="1" max="21" data-bind="packDays" value="${esc(UI.packDays ?? S.pack?.days ?? 3)}"></div>
      </div>
      <div class="chips" role="group" aria-label="Activities">${PACT.map((a) => `<button type="button" class="chip lime ${UI.packActs.includes(a) ? 'on' : ''}" aria-pressed="${UI.packActs.includes(a)}" data-act="packAct" data-v="${a}">${a}</button>`).join('')}</div>
      <button class="btn primary" type="submit">${I(IC.spark)} Make packing list</button>
    </form>
  </section>
  ${S.pack?.items?.length ? (() => {
    const groups = [...new Set(S.pack.items.map((x) => x.group || 'Other'))];
    const done = S.pack.items.filter((x) => x.done).length;
    return `<section class="card">
      <div class="row between"><b>${esc(S.pack.dest)} · ${esc(S.pack.days)} days</b><span class="badge lime">${done}/${S.pack.items.length} packed</span></div>
      ${S.pack.wx ? `<span class="small muted">${esc(S.pack.wx)}</span>` : ''}
      ${S.pack.capsule_note ? `<span class="small">${esc(S.pack.capsule_note)}</span>` : ''}
      ${groups.map((g) => `<span class="label" style="margin-top:4px">${esc(g)}</span><div>${S.pack.items.map((x, i) => (x.group || 'Other') !== g ? '' : `<button class="check" data-act="packTick" data-i="${i}" aria-pressed="${!!x.done}"><span class="box ${x.done ? 'on' : ''}">${x.done ? I(IC.check, 14) : ''}</span><span class="flex1" style="${x.done ? 'text-decoration:line-through;opacity:.6' : ''}">${esc(x.name)}</span><span class="muted">×${esc(x.qty || 1)}</span></button>`).join('')}</div>`).join('')}
      ${(S.pack.outfits || []).length ? `<span class="label" style="margin-top:4px">Outfits</span><ul class="small" style="margin:0;padding-left:18px">${S.pack.outfits.map((o) => `<li><b>Day ${esc(o.day)}:</b> ${esc(o.look)}</li>`).join('')}</ul>` : ''}
      <button class="btn sm danger" data-act="packClear" style="align-self:flex-start">Clear list</button>
    </section>`;
  })() : ''}`;
};

V.wardrobe = () => `
  <button class="btn primary" data-act="addItem">${I(IC.plus)} Add clothing photo</button>
  ${S.wardrobe.length ? `<div class="gallery">${S.wardrobe.map((w, i) => `
    <div class="g"><img data-blob="${esc(w.key)}" alt="${esc(w.name)}">
      <div style="position:absolute;left:8px;top:8px" class="badge">${esc(w.category)}</div>
      <div class="ga"><button class="btn sm primary flex1" data-act="styleIt" data-i="${i}">Style it</button><button class="btn sm" data-act="garmFromW" data-i="${i}">Try</button><button class="btn sm" aria-label="Delete ${esc(w.name)}" data-act="delItem" data-i="${i}">${I(IC.trash, 16)}</button></div>
    </div>`).join('')}</div>` : `<div class="empty"><span class="muted">Photograph your clothes. AI tags them, and Outfit Lab can mix them in.</span></div>`}`;

V.saved = () => {
  const open = S.wishlist.filter((w) => !w.done);
  const wish = S.wishlist.length ? `
  <section class="card">
    <div class="row between"><h2>Wishlist</h2><span class="badge lime">${inr(open.reduce((s, w) => s + (Number(w.price_inr) || 0), 0))} left</span></div>
    <div>${S.wishlist.map((w, i) => `
      <div class="item">
        <button class="box ${w.done ? 'on' : ''}" style="background:${w.done ? 'var(--lime)' : 'transparent'}" data-act="wishDone" data-i="${i}" aria-label="Mark ${esc(w.name)} bought" aria-pressed="${!!w.done}">${w.done ? I(IC.check, 14) : ''}</button>
        <span class="tile" style="background:${hex(w.hex)};width:32px;height:32px;border-radius:10px"></span>
        <div style="flex:1;min-width:0;${w.done ? 'opacity:.55' : ''}">
          <div class="row between"><b style="font-size:14px">${esc(w.name)}</b><b style="font-size:14px">${inr(w.price_inr)}</b></div>
          ${w.done ? '<span class="small muted">Bought</span>' : shopLinks(w.query || w.name, `<button class="wish" data-act="wishDel" data-i="${i}" aria-label="Remove ${esc(w.name)}">Remove</button>`)}
        </div>
      </div>`).join('')}</div>
  </section>` : '';
  const looks = S.saved.length ? S.saved.map((l, i) => V.lookCard(l, i, true)).join('') : `<div class="empty"><span class="muted">Saved looks show here. Tap ♡ Wish on any item to build a shopping list.</span></div>`;
  return wish + looks;
};

V.rate = () => {
  const r = S.rates[0];
  return `
  <div class="chips" role="group" aria-label="Occasion">${OCC.map((o) => `<button class="chip ${UI.occ === o ? 'on' : ''}" aria-pressed="${UI.occ === o}" data-act="occ" data-v="${o}">${o}</button>`).join('')}</div>
  <button class="btn primary" data-act="rateFit">${I(IC.cam)} Snap outfit for ${esc(UI.occ)}</button>
  <p class="small muted" style="margin:0">Full-length mirror selfie works best. Scores the clothes, not you.</p>
  ${r ? `
  <section class="card">
    <div class="row" style="gap:14px;align-items:flex-start">
      <img data-blob="${esc(r.key)}" alt="Rated outfit" style="width:96px;aspect-ratio:3/4;object-fit:cover;border-radius:16px;background:#22222A;flex:none">
      <div class="col" style="gap:6px;flex:1">
        <span class="label">${esc(r.occasion)} · ${esc(r.date)}</span>
        <span class="big">${clamp(r.score)}</span>
        <span class="bar"><span style="width:${clamp(r.score)}%;background:${r.score >= 75 ? 'var(--lime)' : r.score >= 55 ? 'var(--lav)' : 'var(--warn)'}"></span></span>
        <b style="font-size:14px">${esc(r.verdict)}</b>
      </div>
    </div>
    <span class="label">Works</span><ul class="small" style="margin:0;padding-left:18px">${list(r.works)}</ul>
    <span class="label">Fix</span><ul class="small" style="margin:0;padding-left:18px">${list(r.fix)}</ul>
    ${(r.swaps || []).map((x) => `<div class="item"><div style="flex:1"><b style="font-size:14px">${esc(x.item)}</b>${shopLinks(x.query || x.item)}</div></div>`).join('')}
  </section>` : `<div class="empty"><span class="muted">No ratings yet.</span></div>`}
  ${S.rates.length > 1 ? `<h3>History</h3><div class="row" style="overflow-x:auto;gap:8px;padding-bottom:4px">${S.rates.slice(1, 12).map((x) => `<div class="col" style="gap:4px;align-items:center;flex:none"><img data-blob="${esc(x.key)}" alt="Past outfit" style="width:64px;height:84px;object-fit:cover;border-radius:12px;background:#22222A"><span class="small">${clamp(x.score)}</span></div>`).join('')}</div>` : ''}`;
};

V.tryon = () => `
  <div class="row between"><h1>Try-on</h1><span class="badge">Free HF Space</span></div>
  <div class="grid2">
    <div class="col">
      <span class="label">You (full body)</span>
      <button class="photo" style="aspect-ratio:3/4;border:none;padding:0" data-act="pickPerson" aria-label="Choose your photo"><img data-blob="person" alt=""><span style="position:absolute">${I(IC.cam)}</span></button>
    </div>
    <div class="col">
      <span class="label">Garment (top)</span>
      <button class="photo" style="aspect-ratio:3/4;border:none;padding:0" data-act="pickGarm" aria-label="Choose garment image">${UI.garmKey ? `<img data-blob="${esc(UI.garmKey)}" alt="">` : `<span>${I(IC.plus)}</span>`}</button>
    </div>
  </div>
  ${S.wardrobe.length ? `<button class="btn sm" data-act="garmSheet">Pick from wardrobe</button>` : ''}
  <div class="field"><label for="gdesc">Garment description</label><input class="input" id="gdesc" data-bind="garmDesc" value="${esc(UI.garmDesc)}" placeholder="e.g. sky blue oxford shirt"></div>
  <p class="small muted" style="margin:0">Works best for tops: shirts, tees, kurtas, jackets. Use a screenshot from a shop page as the garment. Your photo: plain wall, fitted clothes, arms down.</p>
  <button class="btn primary" data-act="tryOn">${I(IC.spark)} Run try-on</button>
  ${S.tryons.length ? `<h3>Results</h3><div class="gallery">${S.tryons.map((k, i) => `
    <div class="g"><img data-blob="${esc(k)}" alt="Try-on result ${i + 1}">
      <div class="ga"><a class="btn sm primary flex1" data-blob="${esc(k)}" download="styleos-tryon-${i + 1}.png">${I(IC.dl, 16)} Save</a><button class="btn sm" aria-label="Delete result" data-act="delTry" data-i="${i}">${I(IC.trash, 16)}</button></div>
    </div>`).join('')}</div>` : ''}`;

V.glow = () => {
  const f = S.profile.face, b = S.profile.body;
  const h = f?.hairstyles?.[UI.hair];
  const sk = S.skin[today()] || {};
  return `
  <h1>Face &amp; Hair</h1>
  ${f ? `
  <section class="card" style="flex-direction:row;align-items:center;gap:14px">
    <img data-blob="selfie" alt="Your selfie" style="width:84px;height:104px;object-fit:cover;border-radius:18px;background:#22222A;flex:none">
    <div class="col" style="gap:4px;flex:1"><span class="label">Face shape</span><span style="font-family:var(--fd);font-size:24px;font-weight:700">${esc(f.face_shape)}</span><span class="small muted">${esc(f.skin_tone)} · ${esc(f.skin_undertone)} undertone · ${esc(f.hair_type)}</span><button class="btn sm" style="align-self:flex-start" data-act="scanFace">Rescan</button></div>
  </section>
  <section class="card"><span class="label">Your colours</span><div class="row" style="flex-wrap:wrap">${(f.palette || []).map((p) => `<span class="col" style="align-items:center;gap:4px;width:48px"><span class="sw" style="background:${hex(p.hex)};border-color:var(--line)"></span><span class="small muted" style="text-align:center;font-size:10px">${esc(p.name)}</span></span>`).join('')}</div>${(f.avoid_colors || []).length ? `<span class="small muted">Avoid: ${esc(f.avoid_colors.join(', '))}</span>` : ''}</section>
  <div class="chips">${(f.hairstyles || []).map((x, i) => `<button class="chip lime ${UI.hair === i ? 'on' : ''}" aria-pressed="${UI.hair === i}" data-act="hair" data-i="${i}">${esc(x.name)}</button>`).join('')}</div>
  ${h ? `<section class="card light"><div class="row between"><span class="eyebrow">Barber card</span><span class="badge dark">Show at salon</span></div><h2 style="font-size:24px">${esc(h.name)}</h2>
    <div class="grid2">${[['Sides', h.sides], ['Top', h.top], ['Fringe / part', h.fringe_or_part], ['Product', h.product]].map(([k, v]) => `<div style="background:#E4E4DF;border-radius:14px;padding:9px 10px"><div class="small" style="color:#4A4A52">${k}</div><b style="font-size:14px">${esc(v)}</b></div>`).join('')}</div>
    <span class="small" style="color:#33333a">${esc(h.why)}</span></section>` : ''}
  <section class="card"><div class="row between"><b>Skin &amp; grooming today</b><span class="badge lime">Score ${clamp(f.grooming_score)}</span></div>
    <div>${(f.skincare || []).map((t, i) => `<button class="check" data-act="skin" data-i="${i}" aria-pressed="${!!sk[i]}"><span class="box ${sk[i] ? 'on' : ''}">${sk[i] ? I(IC.check, 14) : ''}</span>${esc(t)}</button>`).join('')}</div>
    ${f.beard ? `<span class="small muted"><b style="color:var(--text)">Beard:</b> ${esc(f.beard)}</span>` : ''}
    ${(f.grooming_tips || []).length ? `<ul class="small muted" style="margin:0;padding-left:18px">${list(f.grooming_tips)}</ul>` : ''}
  </section>` : `
  <div class="empty"><span style="color:var(--lime)">${I(IC.face, 40)}</span><b>Scan your face</b><span class="muted">Selfie in daylight, hair off forehead. Get face shape, colours, 3 hairstyles and a skin routine.</span><button class="btn primary" data-act="scanFace">${I(IC.cam)} Take or choose selfie</button></div>`}
  <section class="card">
    <div class="row between"><h2>Colour match</h2><span class="badge">Offline</span></div>
    <span class="muted">Photo of a shirt, fabric or anything in a shop. Find its colour, check it against your palette, see what pairs with it. The photo is not saved.</span>
    <button class="btn primary" data-act="colorCheck">${I(IC.cam)} Check a colour</button>
    ${S.colors[0] ? (() => { const c = S.colors[0]; return `
    <div class="row" style="gap:12px;border-top:1px solid var(--line2);padding-top:12px">
      <span style="width:64px;height:64px;border-radius:18px;background:${hex(c.hex)};flex:none;border:1px solid var(--line)"></span>
      <div class="col" style="gap:2px;flex:1"><b style="font-size:17px">${esc(c.name)}</b><span class="small muted">${esc(c.hex)}</span><span class="badge ${c.fit === 'great' || c.fit === 'good' ? 'lime' : ''}" style="align-self:flex-start;${c.fit === 'bad' ? 'background:var(--warn)' : ''}">${{ great: 'Your colour', good: 'Close match', meh: 'Pair carefully', bad: 'Avoid near face', ok: 'Neutral' }[c.fit] || 'Checked'}</span></div>
    </div>
    <span class="small">${esc(c.verdict)}</span>
    ${c.pairs.map(([label, ...xs]) => xs.length ? `<span class="label">${esc(label)}</span><div class="row" style="flex-wrap:wrap;gap:6px">${xs.map(([n, h]) => `<span class="wk-it"><span class="dot" style="background:${hex(h)}"></span>${esc(n)}</span>`).join('')}</div>` : '').join('')}
    ${c.closet.length ? `<span class="label">From your closet</span><span class="small">${esc(c.closet.join(', '))}</span>` : ''}
    ${S.colors.length > 1 ? `<div class="row" style="gap:6px;flex-wrap:wrap">${S.colors.slice(1, 9).map((x) => `<span class="dot" title="${esc(x.name)}" style="width:22px;height:22px;border-radius:8px;background:${hex(x.hex)}"></span>`).join('')}</div>` : ''}`; })() : ''}
  </section>
  <h2 style="margin-top:6px">Body &amp; fit</h2>
  ${b ? `
  <section class="card"><div class="row between"><b>${esc(b.body_shape)}</b><button class="btn sm" data-act="scanBody">Rescan</button></div>
    <span class="small muted">${esc(b.build_note)}</span>
    ${scoreBar('Posture', b.posture_score, 'var(--lav)')}
    <span class="label">Fit rules</span><ul class="small" style="margin:0;padding-left:18px">${list(b.fit_rules)}</ul>
    <span class="label">Best cuts</span><div class="chips">${(b.best_cuts || []).map((c) => `<span class="badge lime">${esc(c)}</span>`).join('')}</div>
    <span class="label">Skip</span><div class="chips">${(b.avoid || []).map((c) => `<span class="badge">${esc(c)}</span>`).join('')}</div>
  </section>` : `
  <div class="empty"><b>Body scan</b><span class="muted">Full-body photo in fitted t-shirt and shorts or track pants. Not underwear. Gives fit rules and posture score.</span><button class="btn primary" data-act="scanBody">${I(IC.cam)} Choose photo</button></div>`}`;
};

V.fit = () => `
  <h1>Fit &amp; Coach</h1>
  <div class="seg" role="tablist">${[['plan', 'Plan'], ['posture', 'Posture'], ['progress', 'Progress'], ['coach', 'Coach']].map(([k, l]) => `<button role="tab" aria-selected="${UI.fitSeg === k}" class="${UI.fitSeg === k ? 'on' : ''}" data-act="fitSeg" data-v="${k}">${l}</button>`).join('')}</div>
  ${UI.fitSeg === 'plan' ? V.plan() : UI.fitSeg === 'posture' ? V.posture() : UI.fitSeg === 'progress' ? V.progress() : V.coach()}`;

V.plan = () => {
  if (!S.plan) return `
  <form class="card" data-form="plan">
    <b>Make my weekly plan</b>
    <div class="field"><label for="pg">Goal</label><select class="input" id="pg" name="goal">${['Build muscle', 'Lose fat', 'Stay fit', 'Better posture', 'Stamina for riding'].map((g) => `<option>${g}</option>`).join('')}</select></div>
    <div class="grid3">
      <div class="field"><label for="pp">Place</label><select class="input" id="pp" name="place"><option>Home</option><option>Gym</option></select></div>
      <div class="field"><label for="pm">Minutes</label><select class="input" id="pm" name="minutes"><option>20</option><option selected>30</option><option>45</option><option>60</option></select></div>
      <div class="field"><label for="pd">Days</label><select class="input" id="pd" name="days"><option>3</option><option selected>4</option><option>5</option></select></div>
    </div>
    <button class="btn primary" type="submit">${I(IC.spark)} Build plan</button>
  </form>`;
  const tp = todayPlan();
  const ck = S.checks[today()] || {};
  const done = Object.values(ck).filter(Boolean).length;
  return `
  <section class="card">
    <div class="row between"><b>${esc(S.plan.title || 'Your week')}</b><span class="badge lime">Streak ${streak()}</span></div>
    <div class="row" style="gap:6px;overflow-x:auto">${S.plan.weekly.map((d) => `<span class="badge ${d === tp ? 'lime' : ''}" style="${d === tp ? '' : 'background:#2A2A30;color:var(--text)'}">${esc(String(d.day).slice(0, 3))}</span>`).join('')}</div>
  </section>
  ${tp ? `<section class="card">
    <div class="row between"><b>Today · ${esc(tp.focus)}</b><span class="small" style="color:var(--lime);font-weight:600">${done}/${tp.moves.length} done</span></div>
    <div>${tp.moves.map((m, i) => `<button class="check" data-act="move" data-i="${i}" aria-pressed="${!!ck[i]}"><span class="box ${ck[i] ? 'on' : ''}">${ck[i] ? I(IC.check, 14) : ''}</span><span class="flex1">${esc(m.name)}</span><span class="muted">${esc(m.sets)}</span></button>`).join('')}</div>
  </section>` : ''}
  ${(S.plan.notes || []).length ? `<ul class="small muted" style="margin:0;padding-left:18px">${list(S.plan.notes)}</ul>` : ''}
  <button class="btn sm danger" data-act="resetPlan" style="align-self:flex-start">New plan</button>`;
};

V.posture = () => `
  <section class="card hero">
    <span class="eyebrow">Live coach · on-device</span>
    <h2 style="font-size:22px">30-second posture drill</h2>
    <p style="margin:0;font-size:14px">Prop the phone at chest height, step back till shoulders and hips show. Camera stays on your phone, nothing is uploaded.</p>
    <button class="btn dark" data-act="liveStart">${I(IC.cam)} Start live coach</button>
  </section>
  <section class="card">
    <div class="row between"><b>Interview drill · 60 s</b><span class="badge">On-device</span></div>
    <span class="muted">A random interview question appears. Answer out loud. It tracks eye contact, steadiness, smile and blink rate.</span>
    <button class="btn primary" data-act="interviewStart">${I(IC.chat)} Start interview drill</button>
    ${S.drills[0] ? (() => { const d = S.drills[0]; return `
    <div class="col" style="gap:8px;border-top:1px solid var(--line2);padding-top:10px">
      <div class="row between"><span class="label">${esc(d.date)} · "${esc(d.q)}"</span><span class="badge lime">Score ${clamp(d.score)}</span></div>
      ${scoreBar('Eye contact', d.eye, 'var(--lime)')}${scoreBar('Steadiness', d.steady, 'var(--lav)')}${scoreBar('Smile', Math.min(100, d.smile * 2), 'var(--cyan)')}
      <span class="small muted">Blinks: ${esc(d.bpm)} per minute${d.bpm > 25 ? ' (a bit fast)' : ''}</span>
      <ul class="small" style="margin:0;padding-left:18px">${list(d.tips)}</ul>
    </div>`; })() : ''}
  </section>
  <div class="card"><b>Photo check (AI)</b><span class="muted">Upload a standing photo. Gemini gives a score and 3 drills.</span><button class="btn" data-act="postureCheck">${I(IC.cam)} Choose photo</button></div>
  ${S.posture.length > 1 ? `<section class="card"><span class="label">Score trend</span><div class="row" style="align-items:flex-end;gap:6px;height:80px">${S.posture.slice(0, 14).reverse().map((p) => `<span title="${esc(p.date)}: ${clamp(p.score)}" style="flex:1;height:${Math.max(6, clamp(p.score) * 0.8)}px;background:${p.live ? 'var(--lime)' : 'var(--lav)'};border-radius:4px"></span>`).join('')}</div><span class="small muted">Lime: live drill · Lavender: photo check</span></section>` : ''}
  ${S.posture.length ? S.posture.slice(0, 5).map((p, i) => `
  <section class="card">
    <div class="row between"><span class="label">${esc(p.date)}</span><span class="badge ${i === 0 ? 'lime' : ''}">Score ${clamp(p.score)}</span></div>
    ${i === 0 ? `<span class="label">Seen</span><ul class="small" style="margin:0;padding-left:18px">${list(p.observations)}</ul><span class="label">Drills</span><ul class="small" style="margin:0;padding-left:18px">${list(p.drills)}</ul>` : ''}
  </section>`).join('') : ''}`;

V.progress = () => {
  const p = S.progress, first = p[p.length - 1], last = p[0];
  return `
  <div class="card"><b>Progress photos</b><span class="muted">Same spot, same light, fitted clothes. Stored only on this phone, never uploaded.</span><button class="btn primary" data-act="addProgress">${I(IC.plus)} Add today's photo</button></div>
  ${p.length >= 2 ? `<section class="card"><span class="label">First vs latest · ${((d) => `${d} day${d === 1 ? '' : 's'}`)(Math.max(1, Math.round((new Date(last.date) - new Date(first.date)) / 864e5)))}</span>
    <div class="grid2"><div class="col"><img data-blob="${esc(first.key)}" alt="First progress photo" style="width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:16px;background:#22222A"><span class="small muted">${esc(first.date)}</span></div><div class="col"><img data-blob="${esc(last.key)}" alt="Latest progress photo" style="width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:16px;background:#22222A"><span class="small muted">${esc(last.date)}</span></div></div></section>` : ''}
  ${p.length ? `<div class="gallery">${p.map((x, i) => `<div class="g"><img data-blob="${esc(x.key)}" alt="Progress ${esc(x.date)}"><div style="position:absolute;left:8px;top:8px" class="badge">${esc(x.date)}</div><div class="ga"><button class="btn sm" style="margin-left:auto" aria-label="Delete photo ${esc(x.date)}" data-act="delProgress" data-i="${i}">${I(IC.trash, 16)}</button></div></div>`).join('')}</div>` : `<div class="empty"><span class="muted">Your timeline starts with one photo.</span></div>`}`;
};

V.coach = () => `
  <section class="card" style="gap:10px">
    ${UI.crisis ? `<div class="help" role="alert"><b>You don't have to go through this alone.</b><br>Call Tele-MANAS <a href="tel:14416">14416</a> (free, 24x7) or emergency <a href="tel:112">112</a>, and reach out to someone you trust now.</div>` : ''}
    ${S.chat.length ? '' : `<div class="bubble ai">Hi${S.settings.name ? ' ' + esc(S.settings.name) : ''}. I'm your coach for style, confidence and body language. What's coming up?</div>`}
    ${S.chat.slice(-30).map((m) => `<div class="bubble ${m.role === 'user' ? 'me' : 'ai'}">${esc(m.text.replace(/\*\*/g, ''))}</div>`).join('')}
    <div class="chips">${['Interview tips', 'Confidence before a date', 'Body-language drill', 'What to wear tonight'].map((q) => `<button class="chip" data-act="quick" data-v="${q}">${q}</button>`).join('')}</div>
    <form class="row" data-form="chat"><label for="msg" class="sr">Message coach</label><input class="input" id="msg" name="msg" autocomplete="off" placeholder="Talk to coach…"><button class="btn primary" type="submit">Send</button></form>
    ${S.chat.length ? `<button class="btn sm" data-act="clearChat" style="align-self:flex-start">Clear chat</button>` : ''}
  </section>`;

V.settings = () => {
  const s = S.settings;
  return `
  <div class="row"><a href="#home" class="btn sm" aria-label="Back" style="width:44px;height:44px;padding:0;border-radius:22px">${I(IC.back)}</a><h1>Settings</h1></div>
  <form class="card" data-form="settings">
    <b>Profile</b>
    <div class="field"><label for="s-name">Name</label><input class="input" id="s-name" name="name" value="${esc(s.name)}"></div>
    <div class="grid2">
      <div class="field"><label for="s-gender">Dress for</label><select class="input" id="s-gender" name="gender">${['Men', 'Women', 'Unisex'].map((g) => `<option ${s.gender === g ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
      <div class="field"><label for="s-city">City</label><input class="input" id="s-city" name="city" value="${esc(s.city)}"></div>
    </div>
    <div class="grid2">
      <div class="field"><label for="s-budget">Budget per outfit (₹)</label><input class="input" id="s-budget" name="budget" type="number" inputmode="numeric" min="500" step="500" value="${esc(s.budget)}"></div>
      <div class="field"><label for="s-style">Style</label><select class="input" id="s-style" name="style">${['Smart casual', 'Minimal', 'Streetwear', 'Classic', 'Ethnic', 'Sporty', 'Rugged'].map((g) => `<option ${s.style === g ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
    </div>
    <b style="margin-top:6px">AI keys (stored on this phone only)</b>
    <div class="field"><label for="s-key">Gemini API key</label><input class="input" id="s-key" name="key" type="password" autocomplete="off" spellcheck="false" value="${esc(s.key)}"></div>
    <div class="field"><label for="s-model">Gemini model</label><div class="row"><select class="input flex1" id="s-model" name="model"><option value="">Auto (best Flash)</option>${s.model ? `<option selected>${esc(s.model)}</option>` : ''}</select><button class="btn sm" type="button" data-act="loadModels">Load</button></div></div>
    <div class="field"><label for="s-hf">Hugging Face token (optional, try-on queue)</label><input class="input" id="s-hf" name="hfToken" type="password" autocomplete="off" spellcheck="false" value="${esc(s.hfToken)}"></div>
    <div class="field"><label for="s-space">Try-on Space</label><input class="input" id="s-space" name="space" value="${esc(s.space)}" spellcheck="false"></div>
    <button class="btn primary" type="submit">Save</button>
    <button class="btn" type="button" data-act="testKey">Test Gemini key</button>
  </form>
  <section class="card">
    <b>Your data</b>
    <span class="small muted">Everything stays on this phone. Photos are sent to Gemini (Google) and the try-on Space only when you run a scan or try-on. Free-tier Gemini inputs may be used by Google to improve products.</span>
    <div class="row"><button class="btn sm flex1" data-act="export">Export</button><button class="btn sm flex1" data-act="import">Import</button></div>
    <button class="btn sm danger" data-act="wipe">Delete all data on this phone</button>
    ${installEvt && !standalone() ? '<button class="btn sm" data-act="install">Install StyleOS app</button>' : standalone() ? '<span class="small muted">Installed as an app ✓</span>' : '<span class="small muted">To install: Chrome menu → Add to Home screen</span>'}
  </section>
  <p class="small muted" style="text-align:center"><a href="privacy.html">Privacy</a> · <a href="terms.html">Terms</a> · <a href="mailto:contact@praxel.space">contact@praxel.space</a><br>StyleOS ${VERSION} · © ${new Date().getFullYear()} Prajwal DL</p>`;
};

/* ---------- render ---------- */
function render() {
  let t = location.hash.slice(1) || 'home';
  if (!S.onboarded) t = 'onboard';
  if (!V[t] || ['lab', 'wardrobe', 'saved', 'plan', 'posture', 'coach', 'lookCard', 'rate', 'progress', 'week', 'wxCard'].includes(t)) t = 'home';
  $('#view').innerHTML = V[t]();
  $('#nav').innerHTML = t === 'onboard' ? '' : navHTML(t);
  $('#nav').hidden = t === 'onboard';
  document.title = `StyleOS · ${t[0].toUpperCase() + t.slice(1)}`;
  hydrate();
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

/* ---------- actions ---------- */
async function addPhoto(storeKey, max = 1024) {
  const f = await pickFile();
  if (!f) return null;
  const jpg = await toJpeg(f, max);
  await idb.put(storeKey, jpg);
  if (urls.has(storeKey)) { URL.revokeObjectURL(urls.get(storeKey)); urls.delete(storeKey); }
  return jpg;
}

const A = {
  skipOnboard() { S.onboarded = true; save(); location.hash = 'home'; render(); getWeather().then((ch) => ch && render()); },
  mood(el) { S.moods[today()] = el.dataset.v; save(); render(); toast(el.dataset.v === 'Low' ? 'Thanks for sharing. Coach is here if you want to talk.' : 'Logged.'); },
  openCoach() { UI.fitSeg = 'coach'; },
  openPosture() { UI.fitSeg = 'posture'; },
  openPlan() { UI.fitSeg = 'plan'; },
  openRate() { UI.seg = 'rate'; },
  async wxRefresh() { await run('Updating weather…', async () => { if (!(await getWeather(true))) throw new Error('Weather unavailable right now. Try later.'); render(); }); },
  async planWeek() {
    const days = S.weather?.days; if (!days?.length) return toast('No forecast yet.');
    await run('Planning your week…', async () => {
      const lines = days.map((d) => `${d.date} (${new Date(d.date + 'T12:00').toLocaleDateString('en-US', { weekday: 'short' })}): ${S.weekOcc[d.date] || DAYDEF(d.date)}; ${d.min}–${d.max}°C, ${WX(d.code)}, rain ${d.rain}%`).join('\n');
      const ward = S.wardrobe.length ? S.wardrobe.map((x) => `- ${x.category}: ${x.name} (${x.color_name})`).join('\n') : '';
      const r = await gemini({ prompt: P.week(lines, ward) });
      if (!Array.isArray(r.days) || !r.days.length) throw new Error('No plan returned. Try again.');
      r.days.forEach((d) => (d.items = Array.isArray(d.items) ? d.items : []));
      S.week = { at: today(), days: r.days }; save(); render();
    });
  },
  useDay(el) {
    const d = S.week?.days?.[Number(el.dataset.i)]; if (!d) return;
    S.looks.unshift({ id: Date.now(), occasion: d.occasion, title: d.title, why: d.tip || '', items: d.items, tips: [] });
    S.looks = S.looks.slice(0, 20); UI.seg = 'lab'; save(); render(); window.scrollTo(0, 0);
  },
  packAct(el) {
    const v = el.dataset.v, i = UI.packActs.indexOf(v);
    if (i >= 0) UI.packActs.splice(i, 1); else UI.packActs.push(v);
    if (!UI.packActs.length) UI.packActs.push('Casual');
    document.querySelectorAll('[data-act=packAct]').forEach((b) => { const on = UI.packActs.includes(b.dataset.v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  },
  packTick(el) { const x = S.pack?.items?.[Number(el.dataset.i)]; if (x) { x.done = !x.done; save(); render(); } },
  packClear() { if (confirm('Clear packing list?')) { S.pack = null; save(); render(); } },
  styleIt(el) {
    const w = S.wardrobe[Number(el.dataset.i)]; if (!w) return;
    UI.anchor = `${w.color_name} ${w.name} (${w.category})`.trim();
    UI.seg = 'lab'; render(); A.genLook();
  },
  async shareLook(el) {
    const l = el.dataset.src === 'saved' ? S.saved[Number(el.dataset.l)] : S.looks[0];
    if (!l) return;
    await run('Making your card…', async () => {
      const blob = await lookCardImage(l);
      const file = new File([blob], `styleos-${(l.title || 'look').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: l.title, text: `${l.title} · StyleOS` }); } catch (e) { if (e.name !== 'AbortError') throw e; }
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
        toast('Card saved to downloads');
      }
    });
  },
  async rateFit() {
    const key = 'rate_' + Date.now();
    const img = await addPhoto(key, 1024);
    if (!img) return;
    await run('Rating your fit…', async () => {
      try {
        const r = await gemini({ prompt: P.rate(UI.occ), images: [img] });
        S.rates.unshift({ key, date: today(), occasion: UI.occ, score: r.score, verdict: r.verdict || '', works: r.works || [], fix: r.fix || [], swaps: r.swaps || [] });
        const old = S.rates.splice(20); old.forEach((x) => idb.del(x.key));
        save(); render();
      } catch (e) { idb.del(key); throw e; }
    });
  },
  wish(el) {
    const l = el.dataset.src === 'saved' ? S.saved[Number(el.dataset.l)] : S.looks[0];
    const it = l?.items?.[Number(el.dataset.i)]; if (!it) return;
    const at = S.wishlist.findIndex((w) => w.name === it.name);
    if (at >= 0) { S.wishlist.splice(at, 1); toast('Removed from wishlist'); }
    else { S.wishlist.unshift({ id: Date.now(), name: it.name, category: it.category, hex: it.hex, price_inr: it.price_inr, query: it.query || it.name, done: false }); toast('Added to wishlist'); }
    save(); render();
  },
  wishDone(el) { const w = S.wishlist[Number(el.dataset.i)]; if (w) { w.done = !w.done; save(); render(); } },
  wishDel(el) { S.wishlist.splice(Number(el.dataset.i), 1); save(); render(); },
  async addProgress() {
    const key = 'prog_' + Date.now();
    if (!(await addPhoto(key, 1200))) return;
    S.progress.unshift({ key, date: today() }); save(); render(); toast('Saved on this phone');
  },
  async delProgress(el) {
    const i = Number(el.dataset.i), x = S.progress[i];
    if (!x || !confirm(`Delete photo from ${x.date}?`)) return;
    await idb.del(x.key); S.progress.splice(i, 1); save(); render();
  },
  liveStart() { startLive('posture'); },
  async install() { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch {} installEvt = null; render(); },
  async colorCheck() {
    const f = await pickFile(); if (!f) return;
    await run('Reading the colour…', async () => {
      const hx = await dominantColor(await toJpeg(f, 512));
      S.colors.unshift(colorAdvice(hx)); S.colors = S.colors.slice(0, 12); save(); render();
    });
  },
  interviewStart() { startLive('interview'); },
  liveStop() { finishLive(true); },
  seg(el) { UI.seg = el.dataset.v; render(); },
  fitSeg(el) { UI.fitSeg = el.dataset.v; render(); },
  occ(el) { UI.occ = el.dataset.v; render(); },
  hair(el) { UI.hair = Number(el.dataset.i); render(); },
  async genLook() {
    await run(`Styling ${UI.occ}…`, async () => {
      const w = UI.useWardrobe && S.wardrobe.length ? S.wardrobe.map((x) => `- ${x.category}: ${x.name} (${x.color_name})`).join('\n') : '';
      const r = await gemini({ prompt: P.outfit(UI.occ, UI.notes, w) });
      if (!Array.isArray(r.items) || !r.items.length) throw new Error('No outfit returned. Try again.');
      S.looks.unshift({ id: Date.now(), occasion: UI.occ, title: r.title || UI.occ, why: r.why || '', items: r.items, tips: r.tips || [] });
      S.looks = S.looks.slice(0, 20);
      UI.garmDesc = (r.items.find((i) => /shirt|tee|t-shirt|kurta|top|jacket/i.test(i.category)) || r.items[0]).name;
      save(); render();
    });
    UI.anchor = null;
  },
  saveLook() {
    const l = S.looks[0]; if (!l) return;
    if (!S.saved.some((x) => x.id === l.id)) { S.saved.unshift(l); save(); toast('Look saved'); }
    render();
  },
  delSaved(el) { S.saved.splice(Number(el.dataset.i), 1); save(); render(); },
  async addItem() {
    const key = 'w_' + Date.now();
    const img = await addPhoto(key, 900);
    if (!img) return;
    await run('Tagging your item…', async () => {
      let t = { category: 'Other', name: 'Item', color_name: '', hex: '#777777', style: '', occasions: [] };
      try { t = { ...t, ...(await gemini({ prompt: P.tag(), images: [img] })) }; }
      catch (e) { toast('Saved without AI tags: ' + e.message); }
      S.wardrobe.unshift({ key, ...t });
      save(); render();
    });
  },
  async delItem(el) {
    const i = Number(el.dataset.i), w = S.wardrobe[i];
    if (!w || !confirm(`Delete ${w.name}?`)) return;
    await idb.del(w.key); S.wardrobe.splice(i, 1); save(); render();
  },
  garmFromW(el) {
    const w = S.wardrobe[Number(el.dataset.i)]; if (!w) return;
    UI.garmKey = w.key; UI.garmDesc = `${w.color_name} ${w.name}`.trim();
    closeSheet(); location.hash = 'tryon'; render();
  },
  garmSheet() {
    sheet(`<div class="row between"><h2>Pick garment</h2><button class="btn sm" data-act="closeSheet">Close</button></div>
      <div class="gallery">${S.wardrobe.map((w, i) => `<button class="g" style="border:none;padding:0" data-act="garmFromW" data-i="${i}" aria-label="${esc(w.name)}"><img data-blob="${esc(w.key)}" alt=""></button>`).join('')}</div>`);
  },
  closeSheet,
  async pickPerson() { if (await addPhoto('person', 1024)) { toast('Photo saved on this phone'); render(); } },
  async pickGarm() {
    const key = 'g_' + Date.now();
    if (await addPhoto(key, 1024)) { if (UI.garmKey?.startsWith('g_')) idb.del(UI.garmKey); UI.garmKey = key; render(); }
  },
  async tryOn() {
    await run('Stitching your look…', async () => {
      const person = await idb.get('person');
      if (!person) throw new Error('Add your full-body photo first.');
      const garm = UI.garmKey ? await idb.get(UI.garmKey) : null;
      if (!garm) throw new Error('Add a garment image first.');
      const { Client, handle_file } = await import(GRADIO);
      const app = await Client.connect(S.settings.space || 'yisol/IDM-VTON', S.settings.hfToken ? { token: S.settings.hfToken } : {});
      const res = await app.predict('/tryon', {
        dict: { background: handle_file(person), layers: [], composite: null },
        garm_img: handle_file(garm),
        garment_des: UI.garmDesc || 'shirt',
        is_checked: true, is_checked_crop: false, denoise_steps: 30, seed: 42
      });
      const out = Array.isArray(res.data) ? res.data[0] : res.data;
      const url = typeof out === 'string' ? out : out?.url;
      if (!url) throw new Error('Try-on returned no image. Space may be busy, retry later.');
      const blob = await (await fetch(url)).blob();
      const k = 'tryon_' + Date.now();
      await idb.put(k, blob);
      S.tryons.unshift(k); save(); render(); toast('Try-on ready');
    }, 'Free GPU queue, can take 1–3 min');
  },
  async delTry(el) {
    const i = Number(el.dataset.i); const k = S.tryons[i];
    if (!confirm('Delete this result?')) return;
    await idb.del(k); S.tryons.splice(i, 1); save(); render();
  },
  async scanFace() {
    const img = await addPhoto('selfie', 900);
    if (!img) return;
    await run('Reading your face shape…', async () => {
      S.profile.face = await gemini({ prompt: P.face(), images: [img] });
      UI.hair = 0; save(); render();
    });
  },
  async scanBody() {
    const img = await addPhoto('bodyscan', 1024);
    if (!img) return;
    await run('Measuring fit…', async () => {
      S.profile.body = await gemini({ prompt: P.body(), images: [img] });
      save(); render();
    });
  },
  skin(el) {
    const d = (S.skin[today()] ||= {}); const i = el.dataset.i; d[i] = !d[i]; save(); render();
  },
  move(el) {
    const d = (S.checks[today()] ||= {}); const i = el.dataset.i; d[i] = !d[i]; save(); render();
  },
  resetPlan() { if (confirm('Replace your plan?')) { S.plan = null; save(); render(); } },
  async postureCheck() {
    const img = await addPhoto('posture', 900);
    if (!img) return;
    await run('Checking posture…', async () => {
      const r = await gemini({ prompt: P.posture(), images: [img] });
      S.posture.unshift({ date: today(), score: r.score, observations: r.observations || [], drills: r.drills || [] });
      S.posture = S.posture.slice(0, 30); save(); render();
    });
  },
  quick(el) { coachSend(el.dataset.v); },
  clearChat() { S.chat = []; UI.crisis = false; save(); render(); },
  async loadModels() {
    const keyIn = $('#s-key'); if (keyIn) S.settings.key = keyIn.value.trim();
    await run('Loading models…', async () => {
      const ms = await listModels();
      const sel = $('#s-model');
      sel.innerHTML = `<option value="">Auto (${esc(pickModel(ms))})</option>` + ms.map((m) => `<option ${m === S.settings.model ? 'selected' : ''}>${esc(m)}</option>`).join('');
      toast(`${ms.length} models found`);
    });
  },
  async testKey() {
    const keyIn = $('#s-key'); if (keyIn) { S.settings.key = keyIn.value.trim(); save(); }
    await run('Testing key…', async () => {
      const r = await gemini({ prompt: 'Reply with JSON {"ok":true}' });
      toast(r.ok ? `Key works · ${S.settings.model}` : 'Key replied, but oddly');
    });
  },
  export() {
    const b = new Blob([JSON.stringify({ ...S, settings: { ...S.settings, key: '', hfToken: '' } }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `styleos-backup-${today()}.json`; a.click();
    toast('Exported (keys and photos not included)');
  },
  async import() {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json';
    i.onchange = async () => {
      try {
        const data = JSON.parse(await i.files[0].text());
        const keep = { key: S.settings.key, hfToken: S.settings.hfToken };
        S = merge(clone(DEFAULTS), data); Object.assign(S.settings, keep); S.onboarded = true;
        save(); render(); toast('Imported');
      } catch { toast('Not a StyleOS backup file'); }
    };
    i.click();
  },
  async wipe() {
    if (!confirm('Delete all StyleOS data and photos on this phone? This cannot be undone.')) return;
    localStorage.removeItem(KEY); await idb.clear(); urls.clear();
    S = clone(DEFAULTS); location.hash = ''; render(); toast('All data deleted');
  }
};

/* ---------- share card ---------- */
async function lookCardImage(l) {
  try { await document.fonts.load('800 64px Archivo'); await document.fonts.load('600 32px Figtree'); } catch {}
  const items = (l.items || []).slice(0, 7);
  const W = 1080, H = Math.max(1080, 430 + items.length * 120 + 230), c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const SG = 'Archivo, system-ui, sans-serif', IN = 'Figtree, system-ui, sans-serif';
  x.fillStyle = '#0E0E10'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#C6F432'; x.beginPath(); x.roundRect(64, 64, W - 128, 300, 48); x.fill();
  x.fillStyle = '#0E0E10'; x.font = `600 30px ${IN}`; x.fillText(String(l.occasion || 'Look').toUpperCase(), 112, 140);
  x.font = `700 72px ${SG}`;
  const words = String(l.title || '').split(/\s+/); let line = '', y = 230;
  for (const wd of words) { if (x.measureText(line + wd).width > W - 224 && line) { x.fillText(line.trim(), 112, y); line = ''; y += 80; if (y > 320) break; } line += wd + ' '; }
  if (y <= 320) x.fillText(line.trim(), 112, y);
  let iy = 430;
  for (const it of items) {
    x.fillStyle = hex(it.hex); x.beginPath(); x.roundRect(64, iy, 96, 96, 24); x.fill();
    x.fillStyle = '#F2F2F0'; x.font = `600 38px ${IN}`; x.fillText(String(it.name).slice(0, 30), 190, iy + 44);
    x.fillStyle = '#A8A8B0'; x.font = `400 28px ${IN}`; x.fillText([it.category, it.color_name].filter(Boolean).join(' · ').slice(0, 40), 190, iy + 84);
    x.fillStyle = '#F2F2F0'; x.font = `600 34px ${IN}`; x.textAlign = 'right'; x.fillText(it.from_wardrobe ? 'Owned' : inr(it.price_inr), W - 64, iy + 58); x.textAlign = 'left';
    iy += 120;
  }
  x.strokeStyle = '#2A2A30'; x.lineWidth = 2; x.beginPath(); x.moveTo(64, H - 170); x.lineTo(W - 64, H - 170); x.stroke();
  x.fillStyle = '#A8A8B0'; x.font = `400 30px ${IN}`; x.fillText('Total · approx', 64, H - 100);
  x.fillStyle = '#F2F2F0'; x.font = `700 56px ${SG}`; x.textAlign = 'right'; x.fillText(inr(lookTotal(l)), W - 64, H - 92); x.textAlign = 'left';
  x.fillStyle = '#B8A7FF'; x.font = `700 28px ${SG}`; x.fillText('StyleOS', 64, H - 40);
  return new Promise((r) => c.toBlob(r, 'image/png'));
}

/* ---------- live posture coach (MediaPipe Pose, on-device) ---------- */
let live = null;
const CUES = {
  shoulders: 'Level your shoulders',
  head: 'Keep your head straight',
  neck: 'Lift your chest, chin back',
  lean: 'Center your weight',
  hips: 'Even out your hips'
};
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28], [7, 8]];
function liveUI(msg) { $('#live-cue').textContent = msg; }
const QUESTIONS = ['Tell me about yourself.', 'Why do you want this role?', 'Describe a problem you solved at work.', 'What is your biggest strength?', 'Tell me about a time you handled an angry customer.', 'Where do you see yourself in three years?', 'Why should we hire you?', 'Explain DNS to someone who is not technical.', 'What is one weakness you are working on?', 'Describe a project you are proud of.'];
async function startLive(mode = 'posture') {
  if (!navigator.mediaDevices?.getUserMedia) { toast('Camera not supported in this browser.'); return; }
  lastFocus = document.activeElement; $('#live').hidden = false; $('#live [data-act=liveStop]').focus(); liveUI('Starting camera…'); $('#live-score').textContent = '--';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    const v = $('#live-v'); v.srcObject = stream; await v.play();
    live = { mode, stream, lm: null, scores: [], issues: {}, ema: null, start: 0, raf: 0, last: -1, dur: mode === 'interview' ? 60 : 30,
      f: { frames: 0, eye: 0, smile: 0, blinks: 0, blinkOn: false, nose: [] } };
    $('#live-label').textContent = mode === 'interview' ? 'Eye contact' : 'Posture';
    $('#live-q').hidden = mode !== 'interview';
    if (mode === 'interview') $('#live-q').textContent = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
    liveUI(mode === 'interview' ? 'Loading face model (first time ~4 MB)…' : 'Loading pose model (first time ~6 MB)…');
    const V = await import(`${MP}/vision_bundle.mjs`);
    const fs = await V.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    const Task = mode === 'interview' ? V.FaceLandmarker : V.PoseLandmarker;
    const opts = (delegate) => mode === 'interview'
      ? { baseOptions: { modelAssetPath: FACE_MODEL, delegate }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true }
      : { baseOptions: { modelAssetPath: POSE_MODEL, delegate }, runningMode: 'VIDEO', numPoses: 1 };
    let lm;
    try { lm = await Task.createFromOptions(fs, opts('GPU')); } catch { lm = await Task.createFromOptions(fs, opts('CPU')); }
    if (!live) { lm.close(); return; }
    live.lm = lm; live.start = performance.now();
    liveUI(mode === 'interview' ? 'Answer out loud. Look at the lens.' : 'Stand tall. Go.');
    liveLoop();
  } catch (e) {
    console.error(e);
    stopLive();
    toast(e?.name === 'NotAllowedError' ? 'Camera blocked. Allow camera for this site in Chrome settings.' : 'Live coach failed: ' + (e?.message || e));
  }
}
function postureFrom(L, w, h) {
  const ok = (i) => L[i] && (L[i].visibility ?? 1) > 0.5;
  if (!ok(11) || !ok(12) || !ok(0)) return null;
  const P = (i) => ({ x: L[i].x * w, y: L[i].y * h });
  const ang = (a, b) => { const d = Math.abs(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI); return Math.min(d, Math.abs(180 - d)); };
  const ls = P(11), rs = P(12), nose = P(0);
  const shW = Math.hypot(rs.x - ls.x, rs.y - ls.y) || 1;
  const mid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const pen = { shoulders: Math.min(30, ang(ls, rs) * 4) };
  if (ok(7) && ok(8)) pen.head = Math.min(20, ang(P(7), P(8)) * 3);
  const neck = (mid.y - nose.y) / shW;
  pen.neck = neck < 0.45 ? Math.min(30, (0.45 - neck) * 160) : 0;
  pen.lean = Math.min(15, Math.max(0, Math.abs(nose.x - mid.x) / shW - 0.12) * 80);
  if (ok(23) && ok(24)) pen.hips = Math.min(15, ang(P(23), P(24)) * 3);
  const score = Math.max(0, 100 - Object.values(pen).reduce((a, b) => a + b, 0));
  const worst = Object.entries(pen).sort((a, b) => b[1] - a[1])[0];
  return { score, worst: worst[1] > 4 ? worst[0] : null };
}
function liveDraw(c, v, L, good) {
  const w = (c.width = v.videoWidth), h = (c.height = v.videoHeight);
  const x = c.getContext('2d'); x.clearRect(0, 0, w, h);
  if (!L) return;
  x.lineWidth = Math.max(3, w / 160); x.lineCap = 'round';
  x.strokeStyle = good ? '#C6F432' : '#FF8A5B'; x.fillStyle = '#F2F2F0';
  for (const [a, b] of BONES) {
    if ((L[a].visibility ?? 1) < 0.5 || (L[b].visibility ?? 1) < 0.5) continue;
    x.beginPath(); x.moveTo(L[a].x * w, L[a].y * h); x.lineTo(L[b].x * w, L[b].y * h); x.stroke();
  }
  for (const i of [0, 7, 8, 11, 12, 23, 24]) {
    if ((L[i].visibility ?? 1) < 0.5) continue;
    x.beginPath(); x.arc(L[i].x * w, L[i].y * h, x.lineWidth * 1.4, 0, 7); x.fill();
  }
}
function liveLoop() {
  if (!live?.lm) return;
  const v = $('#live-v'), now = performance.now();
  if (v.readyState >= 2 && v.currentTime !== live.last) {
    live.last = v.currentTime;
    const r = live.lm.detectForVideo(v, now);
    if (live.mode === 'interview') faceFrame(r, v);
    else {
    const L = r.landmarks?.[0];
    const p = L ? postureFrom(L, v.videoWidth, v.videoHeight) : null;
    if (p) {
      live.ema = live.ema == null ? p.score : live.ema * 0.85 + p.score * 0.15;
      live.scores.push(p.score);
      if (p.worst) live.issues[p.worst] = (live.issues[p.worst] || 0) + 1;
      $('#live-score').textContent = Math.round(live.ema);
      liveUI(p.worst ? CUES[p.worst] : 'Great posture. Hold it.');
    } else liveUI('Step back so head and shoulders are in frame');
    liveDraw($('#live-c'), v, L, p && live.ema >= 75);
    }
  }
  const left = Math.max(0, live.dur - Math.floor((now - live.start) / 1000));
  $('#live-t').textContent = `${left}s`;
  if (left === 0) return finishLive();
  live.raf = requestAnimationFrame(liveLoop);
}
const bs = (r, name) => r.faceBlendshapes?.[0]?.categories?.find((c) => c.categoryName === name)?.score ?? 0;
function faceFrame(r, v) {
  const L = r.faceLandmarks?.[0], f = live.f, c = $('#live-c');
  const w = (c.width = v.videoWidth), h = (c.height = v.videoHeight), x = c.getContext('2d');
  x.clearRect(0, 0, w, h);
  if (!L) { liveUI('Move so your face is in the frame'); return; }
  f.frames++;
  const fw = Math.hypot((L[454].x - L[234].x) * w, (L[454].y - L[234].y) * h) || 1;
  const yaw = ((L[1].x - (L[234].x + L[454].x) / 2) * w) / fw;
  const pitch = ((L[1].y - (L[10].y + L[152].y) / 2) * h) / fw;
  const gazeAway = Math.max(bs(r, 'eyeLookOutLeft'), bs(r, 'eyeLookOutRight'), bs(r, 'eyeLookInLeft'), bs(r, 'eyeLookInRight'), bs(r, 'eyeLookUpLeft'), bs(r, 'eyeLookDownLeft'));
  const contact = Math.abs(yaw) < 0.09 && pitch > -0.12 && pitch < 0.16 && gazeAway < 0.55;
  const smile = (bs(r, 'mouthSmileLeft') + bs(r, 'mouthSmileRight')) / 2;
  const blink = (bs(r, 'eyeBlinkLeft') + bs(r, 'eyeBlinkRight')) / 2 > 0.5;
  if (blink && !f.blinkOn) f.blinks++;
  f.blinkOn = blink;
  if (contact) f.eye++;
  if (smile > 0.3) f.smile++;
  f.nose.push([L[1].x * w / fw, L[1].y * h / fw]); if (f.nose.length > 90) f.nose.shift();
  const pct = Math.round((f.eye / f.frames) * 100);
  live.ema = live.ema == null ? pct : live.ema * 0.9 + pct * 0.1;
  $('#live-score').textContent = `${Math.round(live.ema)}%`;
  const sd = (() => { const n = f.nose; if (n.length < 20) return 0; const mx = n.reduce((a, p) => a + p[0], 0) / n.length, my = n.reduce((a, p) => a + p[1], 0) / n.length; return Math.sqrt(n.reduce((a, p) => a + (p[0] - mx) ** 2 + (p[1] - my) ** 2, 0) / n.length); })();
  liveUI(!contact ? 'Look at the lens, not the screen' : sd > 0.08 ? 'Keep your head steady' : smile < 0.12 && f.frames % 240 < 120 ? 'Relax your face, small smile' : 'Good. Keep going.');
  x.fillStyle = contact ? '#C6F432' : '#FF8A5B';
  for (const i of [33, 133, 159, 145, 362, 263, 386, 374, 1, 61, 291, 13, 14]) { x.beginPath(); x.arc(L[i].x * w, L[i].y * h, Math.max(2.5, w / 220), 0, 7); x.fill(); }
}
function finishInterview(sec) {
  const f = live.f, n = Math.max(1, f.frames);
  const eye = Math.round((f.eye / n) * 100), smile = Math.round((f.smile / n) * 100);
  const bpm = Math.round(f.blinks / (sec / 60));
  const steady = (() => { const ns = f.nose; if (ns.length < 20) return 70; const mx = ns.reduce((a, p) => a + p[0], 0) / ns.length, my = ns.reduce((a, p) => a + p[1], 0) / ns.length; const sd = Math.sqrt(ns.reduce((a, p) => a + (p[0] - mx) ** 2 + (p[1] - my) ** 2, 0) / ns.length); return clamp(100 - sd * 600); })();
  const smileScore = clamp(smile >= 15 && smile <= 70 ? 100 : smile < 15 ? 40 + smile * 4 : 100 - (smile - 70) * 2);
  const blinkScore = clamp(bpm <= 25 ? 100 : 100 - (bpm - 25) * 4);
  const score = Math.round(eye * 0.45 + steady * 0.2 + smileScore * 0.2 + blinkScore * 0.15);
  const tips = [];
  if (eye < 60) tips.push('Look at the camera lens when you finish a sentence; put a sticker next to it.');
  if (steady < 60) tips.push('Plant both feet and rest your hands; nod slowly instead of moving your head a lot.');
  if (smile < 15) tips.push('Start and end answers with a small smile. It reads as confident.');
  if (bpm > 25) tips.push('Fast blinking shows nerves. Breathe out slowly before answering.');
  if (!tips.length) tips.push('Strong presence. Next: try a harder question and keep the same calm.');
  return { date: today(), q: $('#live-q').textContent, score, eye, steady, smile, bpm, tips };
}
function stopLive() {
  if (live) {
    cancelAnimationFrame(live.raf);
    live.stream?.getTracks().forEach((t) => t.stop());
    try { live.lm?.close(); } catch {}
  }
  live = null;
  const v = $('#live-v'); if (v) v.srcObject = null;
  if (!$('#live').hidden) { $('#live').hidden = true; lastFocus?.focus?.(); }
}
function finishLive(early) {
  if (!live) return stopLive();
  if (live.mode === 'interview') {
    const sec = (performance.now() - live.start) / 1000, enough = live.f.frames >= 40 && sec >= 10;
    const res = enough ? finishInterview(sec) : null;
    stopLive();
    if (!res) { if (!early) toast('Not enough face frames. Face the camera and retry.'); return; }
    S.drills.unshift(res); S.drills = S.drills.slice(0, 30); save(); render();
    toast(`Drill done · score ${res.score}`); return;
  }
  const sc = live.scores, issues = Object.entries(live.issues).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  stopLive();
  if (sc.length < 20) { if (!early) toast('Not enough frames. Step back and retry.'); return; }
  const avg = sc.reduce((a, b) => a + b, 0) / sc.length;
  const drills = { shoulders: 'Shoulder shrug-and-drop 10x, then mirror check', head: 'Ear-to-shoulder stretch 30 s each side', neck: 'Chin tucks 3x10 against a wall', lean: 'Stand on both feet, weight on mid-foot, 60 s', hips: 'Glute bridges 2x12' };
  S.posture.unshift({ date: today(), score: Math.round(avg), live: true, observations: issues.length ? issues.slice(0, 3).map((k) => `Often: ${CUES[k].toLowerCase()}`) : ['Steady, balanced posture'], drills: issues.length ? issues.slice(0, 3).map((k) => drills[k]) : ['Keep it up: 30 s wall stand daily'] });
  S.posture = S.posture.slice(0, 30); save(); render();
  toast(`Live drill done · score ${Math.round(avg)}`);
}

async function coachSend(text) {
  text = String(text || '').trim(); if (!text) return;
  if (CRISIS.test(text)) UI.crisis = true;
  S.chat.push({ role: 'user', text }); save(); render();
  await run('Coach is thinking…', async () => {
    const history = S.chat.slice(-13, -1).map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }));
    const reply = await gemini({ prompt: text, json: false, system: `${COACH_SYS}\nUser profile:\n${profileText()}`, history });
    S.chat.push({ role: 'model', text: reply }); S.chat = S.chat.slice(-60); save(); render();
    const m = $('#msg'); m?.scrollIntoView({ block: 'end' });
  });
}

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && A[el.dataset.act]) {
    if (el.tagName === 'BUTTON') e.preventDefault();
    A[el.dataset.act](el);
  }
  if (e.target.id === 'sheet') closeSheet();
});
document.addEventListener('input', (e) => {
  const b = e.target.dataset?.bind; if (!b) return;
  UI[b] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
});
document.addEventListener('change', (e) => {
  const b = e.target.dataset?.bind; if (b && e.target.type === 'checkbox') UI[b] = e.target.checked;
  if (e.target.dataset?.actChange === 'weekOcc') { S.weekOcc[e.target.dataset.d] = e.target.value; save(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#live').hidden) finishLive(true); else if (!$('#sheet').hidden) closeSheet();
});
document.addEventListener('visibilitychange', () => { if (document.hidden && live) finishLive(true); });
document.addEventListener('submit', async (e) => {
  const form = e.target.closest('[data-form]'); if (!form) return;
  e.preventDefault();
  const d = Object.fromEntries(new FormData(form));
  const kind = form.dataset.form;
  if (kind === 'onboard') {
    Object.assign(S.settings, { name: d.name.trim(), gender: d.gender, city: d.city.trim() || 'Mangalore', key: d.key.trim() });
    S.onboarded = true; save();
    if (S.settings.key) {
      await run('Checking your key…', async () => { S.settings.model = pickModel(await listModels()); save(); toast(`Ready · ${S.settings.model}`); });
    }
    location.hash = 'home'; render();
    getWeather().then((ch) => ch && render());
  } else if (kind === 'settings') {
    Object.assign(S.settings, {
      name: d.name.trim(), gender: d.gender, city: d.city.trim(), budget: Math.max(500, Number(d.budget) || 5000), style: d.style,
      key: d.key.trim(), model: d.model, hfToken: d.hfToken.trim(), space: d.space.trim() || 'yisol/IDM-VTON'
    });
    save(); toast('Saved'); render();
    if (S.weather?.city !== S.settings.city) getWeather(true).then((ch) => ch && render());
  } else if (kind === 'plan') {
    await run('Building your week…', async () => {
      const r = await gemini({ prompt: P.plan(d) });
      if (!Array.isArray(r.weekly) || !r.weekly.length) throw new Error('No plan returned. Try again.');
      r.weekly.forEach((x) => (x.moves = Array.isArray(x.moves) ? x.moves : []));
      S.plan = r; save(); render();
    });
  } else if (kind === 'pack') {
    const dest = d.dest.trim(), days = Math.min(21, Math.max(1, Number(d.days) || 3));
    if (!dest) return;
    await run(`Packing for ${dest}…`, async () => {
      let wx = '';
      try {
        const f = await fetchForecast(dest);
        if (f) { const ds = f.days.slice(0, Math.min(days, 7)); wx = `${f.place}: ${Math.min(...ds.map((x) => x.min))}–${Math.max(...ds.map((x) => x.max))}°C, rain up to ${Math.max(...ds.map((x) => x.rain))}%, mostly ${WX(ds[0].code).toLowerCase()}`; }
      } catch {}
      const r = await gemini({ prompt: P.pack(dest, days, UI.packActs, wx) });
      if (!Array.isArray(r.items) || !r.items.length) throw new Error('No list returned. Try again.');
      S.pack = { dest, days, wx, capsule_note: r.capsule_note || '', items: r.items.map((x) => ({ ...x, done: false })), outfits: r.outfits || [] };
      save(); render();
    });
  } else if (kind === 'chat') {
    const t = d.msg; form.reset(); coachSend(t);
  }
});

/* ---------- boot ---------- */
console.log('%cStop!', 'color:#FF8A5B;font:700 28px system-ui');
console.log('%cIf someone told you to paste code here, it can steal your API keys and photos. Close this panel.', 'font:16px system-ui');
render();
if (S.weather && !S.weather.now) S.weather = null;
if (S.onboarded) getWeather().then((ch) => { if (ch && ['', '#home', '#style'].includes(location.hash)) render(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
