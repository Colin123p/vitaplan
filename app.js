'use strict';
/* ===== Helfer ===== */
const $ = (q, r = document) => r.querySelector(q);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dt = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const plus = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const wday = s => (dt(s).getDay() + 6) % 7; // 0 = Montag
const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const fmt = (s, o) => dt(s).toLocaleDateString('de-DE', o);
const long = s => fmt(s, { weekday: 'long', day: 'numeric', month: 'long' });
const short = s => fmt(s, { day: 'numeric', month: 'short' });
const rel = s => ({ [today()]: 'Heute', [plus(today(), 1)]: 'Morgen', [plus(today(), -1)]: 'Gestern' })[s];
const I = (d, s = 24, w = 1.8) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  cal: '<rect x="4" y="5.5" width="16" height="15" rx="4"/><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4"/>', pill: '<rect x="2.6" y="8" width="18.8" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="m9.2 9.2 5.6 5.6"/>',
  stat: '<path d="M6 20v-6M12 20V5M18 20v-9"/>', gear: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>',
  l: '<path d="m14.5 6-6 6 6 6"/>', r: '<path d="m9.5 6 6 6-6 6"/>', plus: '<path d="M12 5.5v13M5.5 12h13"/>', x: '<path d="m7 7 10 10M17 7 7 17"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  dots: '<path d="M12 6h.01M12 12h.01M12 18h.01" stroke-width="3"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>', info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11.5v4.5M12 8h.01"/>',
  bell: '<path d="M6.5 16V11a5.5 5.5 0 0 1 11 0v5l1.5 1.5H5zM10 20.3h4"/>', down: '<path d="M12 4.5v11M7.5 11.5 12 16l4.5-4.5M5 19.5h14"/>', up: '<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 19.5h14"/>', check: '<path d="m5.5 12.5 4.5 4.5 9-10"/>', phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>', cam: '<path d="M4 8.5h3.5L9 6h6l1.5 2.5H20V19H4z"/><circle cx="12" cy="13.3" r="3.2"/>'
};
const ic = (n, s, w) => I(IC[n], s, w);

/* ===== Daten ===== */
const KEY = 'vitaplan', TIME = /^([01]\d|2[0-3]):[0-5]\d$/, DATE = /^\d{4}-\d\d-\d\d$/;
const LOOKS = [['hell', 'Hell'], ['dunkel', 'Dunkel'], ['auto', 'Wie Handy']];
const fresh = () => ({ v: 1, items: {}, days: {}, set: { remind: true, look: 'hell' } });
/** Prüft fremde/alte Daten Feld für Feld, damit eine kaputte Sicherung die App nie lahmlegt. */
function clean(o) {
  const s = fresh(), str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  if (!o || typeof o !== 'object' || !o.items || !o.days) return null;
  for (const [id, i] of Object.entries(obj(o.items))) {
    if (!DB[id] && !(/^own-\w+$/.test(id) && i && i.own)) continue;
    const own = !DB[id] && { n: str(i.own.n, 60) || 'Eigenes Supplement', img: OWN_IMGS.includes(i.own.img) || /^data:image\/(webp|jpeg|png);base64,[\w+/=]+$/.test(i.own.img) ? i.own.img : OWN_IMGS[0] };
    s.items[id] = { ...(own ? { own } : {}), mine: !!i.mine, dose: str(i.dose, 80), time: TIME.test(i.time) ? i.time : '08:00', note: str(i.note, 2000), remind: !!i.remind,
      segs: (Array.isArray(i.segs) ? i.segs : []).filter(g => g && DATE.test(g.from) && Array.isArray(g.days)).map(g => ({ days: g.days.filter(d => Number.isInteger(d) && d >= 0 && d < 7), from: g.from, to: DATE.test(g.to) ? g.to : null, ...(Number.isInteger(g.every) && g.every > 1 && g.every < 100 ? { every: g.every } : {}) })) };
  }
  for (const [d, x] of Object.entries(obj(o.days))) {
    if (!DATE.test(d)) continue; const t = {};
    for (const k of ['add', 'skip', 'ov', 'done']) for (const [id, v] of Object.entries(obj(obj(x)[k]))) if (s.items[id])
      (t[k] ||= {})[id] = k === 'ov' || k === 'done' ? { ...(TIME.test(obj(v).time) ? { time: v.time } : {}), ...(typeof obj(v).dose === 'string' ? { dose: str(v.dose, 80) } : {}), ...(k === 'done' ? { at: +obj(v).at || 0 } : {}) } : 1;
    if (Object.keys(t).length) s.days[d] = t;
  }
  s.set.remind = obj(o.set).remind !== false; if (LOOKS.some(l => l[0] === obj(o.set).look)) s.set.look = o.set.look; return s;
}
let S = fresh();
try { const raw = localStorage.getItem(KEY); if (raw) { const c = clean(JSON.parse(raw)); if (c) S = c; else localStorage.setItem(KEY + '-defekt', raw); } } catch (e) { try { localStorage.setItem(KEY + '-defekt', localStorage.getItem(KEY)); } catch (_) {} }
/** Hell oder dunkel. Der kleine Script in index.html macht dasselbe vor dem ersten Bild, damit nichts weiß aufblitzt. */
const sysDark = matchMedia('(prefers-color-scheme:dark)');
function look() { const k = S.set.look, on = k === 'dunkel' || k === 'auto' && sysDark.matches; document.documentElement.classList.toggle('dark', on); document.querySelector('meta[name=theme-color]').content = on ? '#121814' : '#ffffff'; }
look(); sysDark.addEventListener?.('change', look);
let asked = false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Speichern fehlgeschlagen. Der Speicher des Handys ist voll.'); return false; }
  if (!asked && navigator.storage?.persist) { asked = true; navigator.storage.persist().catch(() => {}); }
  return true;
}
const info = id => { const o = S.items[id]?.own; return DB[id] || { id, n: o?.n || 'Supplement', c: 'Eigene', p: '#F0F2F1', d: 'Eigener Eintrag', l: '', i: '' }; };
const src = (id, small) => { const o = S.items[id]?.own?.img; if (o && o.startsWith('data:')) return o; return 'img/' + (o || id) + (small ? '-s' : '') + '.webp'; };
const isPh = id => !!S.items[id]?.own?.img?.startsWith('data:');
const pic = (id, bg) => `<span class="pic ${isPh(id) ? 'ph' : ''}" style="--p:${bg || info(id).p};background:${bg || info(id).p}"><img src="${src(id)}" alt="" loading="lazy" decoding="async"></span>`;
const day = d => S.days[d] ||= {};
const tidy = d => { const x = S.days[d]; if (!x) return; for (const k in x) if (!Object.keys(x[k]).length) delete x[k]; if (!Object.keys(x).length) delete S.days[d]; };
/** Trifft ein Planabschnitt diesen Tag? Mit every = n zählt jeder n-te Tag ab g.from, sonst die Wochentage. */
const hit = (g, d) => d >= g.from && (!g.to || d <= g.to) && (g.every ? Math.round((dt(d) - dt(g.from)) / 864e5) % g.every === 0 : g.days.includes(wday(d)));
/** Nächster Tag im Rhythmus, frühestens t */
const nextHit = (g, t) => { let d = g.from > t ? g.from : t; while (!hit({ ...g, to: null }, d)) d = plus(d, 1); return d; };
const inSeg = (segs, d) => segs.some(g => hit(g, d));
const isPlanned = (id, d) => { const x = S.days[d] || {}, it = S.items[id]; return !!it && !!(x.done?.[id] || x.add?.[id] || (inSeg(it.segs, d) && !x.skip?.[id])); };
const isDone = (id, d) => !!S.days[d]?.done?.[id];
const at = (id, d) => { const x = S.days[d] || {}, it = S.items[id], o = { ...x.ov?.[id], ...x.done?.[id] }; return { time: o.time ?? it.time, dose: o.dose ?? it.dose }; };
const list = d => Object.keys(S.items).filter(id => isPlanned(id, d)).sort((a, b) => at(a, d).time.localeCompare(at(b, d).time) || info(a).n.localeCompare(info(b).n, 'de'));
const count = d => { const l = list(d); return { n: l.length, k: l.filter(id => isDone(id, d)).length }; };
const mine = () => Object.keys(S.items).filter(id => S.items[id].mine).sort((a, b) => info(a).n.localeCompare(info(b).n, 'de', { numeric: true }));
const item = id => S.items[id] ||= { mine: false, dose: '', time: '08:00', note: '', remind: false, segs: [] };

function addDay(id, d) { const it = item(id); it.mine = true; const x = day(d); if (x.skip) delete x.skip[id]; if (!inSeg(it.segs, d)) (x.add ||= {})[id] = 1; tidy(d); }
function dropDay(id, d) { const x = day(d); for (const k of ['add', 'done', 'ov']) if (x[k]) delete x[k][id]; if (inSeg(S.items[id].segs, d)) (x.skip ||= {})[id] = 1; tidy(d); }
function cut(it, from) { it.segs = it.segs.filter(g => g.from < from).map(g => ({ ...g, to: !g.to || g.to >= from ? plus(from, -1) : g.to })); }
/** Plan ab einem Tag beenden. Abgehaktes und alles davor bleibt erhalten. */
function endFrom(id, from) { cut(S.items[id], from); for (const d in S.days) if (d >= from) { for (const k of ['add', 'skip']) if (S.days[d][k]) delete S.days[d][k][id]; tidy(d); } }
function toggle(id, d) {
  const x = day(d);
  if (x.done?.[id]) { delete x.done[id]; if (!inSeg(S.items[id].segs, d) || x.skip?.[id]) (x.add ||= {})[id] = 1; }
  else (x.done ||= {})[id] = { at: Date.now(), ...at(id, d) };
  tidy(d); save();
}
const daysText = a => a.length === 7 ? 'Täglich' : a.join() === '0,1,2,3,4' ? 'Montag bis Freitag' : a.join() === '5,6' ? 'Am Wochenende' : a.map(i => WD[i]).join(', ');
function planText(id) {
  const t = today(), g = S.items[id].segs.filter(g => !g.to || g.to >= t).pop();
  if (g && g.days.length) return (g.every ? `Jeden ${g.every}. Tag` : daysText(g.days)) + (g.from > t ? ' ab ' + short(g.from) : '') + (g.to ? ' bis ' + short(g.to) : '');
  const n = Object.keys(S.days).filter(d => d >= t && S.days[d].add?.[id]).sort();
  return n.length ? (n.length === 1 ? 'Am ' + short(n[0]) : 'An ' + n.length + ' einzelnen Tagen') : 'Nicht geplant';
}

/* ===== Seiten, Zurück-Taste, Meldungen ===== */
const stack = []; let pending = null, tab = 'cal';
function open_(kind, build) { // build(el) -> { render?, leave? }
  const el = document.createElement('div'); el.className = kind; $('#stack').append(el);
  const p = { el, ...build(el) }; stack.push(p); p.render?.(); history.pushState({ d: stack.length }, ''); return p;
}
const back = then => { pending = then || null; history.back(); };
addEventListener('popstate', e => {
  const d = e.state?.d || 0; if (d > stack.length) return history.go(stack.length - d);
  while (stack.length > d) { const p = stack.pop(); p.leave?.(); p.el.classList.add('out'); setTimeout(() => p.el.remove(), 260); }
  refresh(); const f = pending; pending = null; f?.();
});
const refresh = () => { renderTab(); stack.forEach(p => p.render?.()); };
let tT; function toast(m, label, fn) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(m)}</span>` + (label ? `<button>${esc(label)}</button>` : ''); if (label) $('button', t).onclick = () => { t.classList.remove('on'); fn(); };
  t.classList.add('on'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('on'), label ? 5500 : 2600);
}
/** Klicks: data-a="name:argument" ruft A.name(argument, element) */
const A = {};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) { if (e.target.classList.contains('sheet') && !e.target.classList.contains('out')) back(); return; }
  if (b.closest('.out')) return; const s = b.dataset.a, i = s.indexOf(':'); A[i < 0 ? s : s.slice(0, i)](i < 0 ? '' : s.slice(i + 1), b);
});
const sheet = (html, wire) => open_('sheet', el => { el.innerHTML = `<div role="dialog" aria-modal="true">${html}</div>`; wire?.(el); return {}; });
const confirm_ = (title, text, label, fn) => sheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p><button class="btn red" data-x>${esc(label)}</button><button class="btn grey" data-a="back">Abbrechen</button>`, el => $('[data-x]', el).onclick = () => back(fn));
A.back = () => back();
const ring = (k, n, s, w = 6) => { const r = (s - w) / 2, c = 2 * Math.PI * r, p = n ? k / n : 0; return `<span class="ring" style="width:${s}px;height:${s}px"><svg width="${s}" height="${s}" style="transform:rotate(-90deg)"><circle cx="${s / 2}" cy="${s / 2}" r="${r}" stroke="#fff" stroke-width="${w}"/>${p ? `<circle class="v" cx="${s / 2}" cy="${s / 2}" r="${r}" stroke="#5aa377" stroke-width="${w}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}"/>` : ''}</svg><span class="num">${n && k === n ? ic('check', s * .42, 2.6) : k + '/' + n}</span></span>`; };
const progText = (k, n) => `${k} von ${n} ${n === 1 ? 'Vitamin' : 'Vitaminen'} eingenommen`;

/* ===== Reiter ===== */
const TABS = [['cal', 'Kalender', 'cal'], ['mine', 'Meine Vitamine', 'pill'], ['stat', 'Statistiken', 'stat'], ['set', 'Einstellungen', 'gear']];
const V = {};
function renderTab() { look(); V[tab]($('#tab')); $('#nav').innerHTML = TABS.map(([id, n, i]) => `<button data-a="tab:${id}" class="${id === tab ? 'on' : ''}" ${id === tab ? 'aria-current="page"' : ''}><i>${ic(i)}</i>${n}</button>`).join(''); }
A.tab = id => { const m = $('#tab'); if (id === tab && id === 'cal') ym = today().slice(0, 7); tab = id; m.classList.remove('fade'); renderTab(); m.scrollTop = 0; void m.offsetWidth; m.classList.add('fade'); };

/* --- Kalender --- */
let ym = today().slice(0, 7), dir = '';
const shiftYm = (s, n) => { const [y, m] = s.split('-').map(Number), d = new Date(y, m - 1 + n, 1, 12); return iso(d).slice(0, 7); };
const monthDays = s => { const [y, m] = s.split('-').map(Number); return new Date(y, m, 0).getDate(); };
V.cal = m => {
  const [y, mo] = ym.split('-').map(Number), first = ym + '-01', lead = wday(first), n = monthDays(ym), rows = Math.ceil((lead + n) / 7), t = today(), c = count(t);
  const cs = getComputedStyle(m), free = m.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 168, h = Math.max(82, Math.min(124, Math.floor(free / rows) - 4)), cap = h >= 105 ? 6 : 4;
  const next = list(t).find(id => !isDone(id, t));
  let cells = '<span></span>'.repeat(lead);
  for (let i = 1; i <= n; i++) {
    const d = ym + '-' + pad(i), l = list(d), k = l.filter(id => isDone(id, d)).length, full = l.length && k === l.length, show = l.length > cap ? l.slice(0, cap - 1) : l;
    cells += `<button class="day ${d === t ? 'now' : ''} ${full ? 'full' : ''} ${wday(d) > 4 ? 'we' : ''}" style="height:${h}px" data-a="day:${d}" aria-label="${long(d)}${l.length ? ', ' + progText(k, l.length) : ', nichts geplant'}"><span class="n">${i}</span>${l.length ? `<span class="ics">${show.map(id => `<span class="ic ${isDone(id, d) ? 'ok' : d < t ? 'miss' : ''}"><img src="${src(id, 1)}" alt="" decoding="sync" ${isPh(id) ? 'style="border-radius:6px;object-fit:cover"' : ''}></span>`).join('')}${l.length > cap ? `<span class="more">+${l.length - cap + 1}</span>` : ''}</span>` : ''}</button>`;
  }
  m.innerHTML = `<div class="head"><h1><button data-a="months" aria-label="Monat wählen">${MON[mo - 1]} <span class="mut" style="font-weight:500">${y}</span></button></h1>${ym !== t.slice(0, 7) ? '<button class="pill" data-a="tab:cal">Heute</button>' : ''}<button class="ib" data-a="mon:-1" aria-label="Voriger Monat">${ic('l')}</button><button class="ib" data-a="mon:1" aria-label="Nächster Monat">${ic('r')}</button></div>
  ${c.n ? `<button class="today" data-a="day:${t}">${ring(c.k, c.n, 54)}<span class="tx"><b>${progText(c.k, c.n)}</b><span class="sm mut">${next ? 'Als Nächstes: ' + esc(info(next).n) + ', ' + at(next, t).time + ' Uhr' : 'Für heute ist alles erledigt.'}</span></span>${ic('r', 20)}</button>`
    : mine().length ? `<button class="today" data-a="day:${t}">${ring(0, 0, 54)}<span class="tx"><b>Heute ist nichts geplant</b><span class="sm mut">Tippe, um etwas einzutragen</span></span>${ic('r', 20)}</button>`
    : `<button class="today" data-a="db"><img src="img/multivitamin.webp" width="54" height="54" alt=""><span class="tx"><b>Füge dein erstes Vitamin hinzu</b><span class="sm mut">Danach siehst du es hier im Kalender</span></span>${ic('plus', 22)}</button>`}
  <div class="wd">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="cal ${dir}">${cells}</div>`; dir = '';
  const g = $('.cal', m); let x0, y0;
  g.ontouchstart = e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; };
  g.ontouchend = e => { const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.6) { e.preventDefault(); A.mon(dx < 0 ? 1 : -1); } };
};
A.mon = n => { dir = +n > 0 ? 'nx' : 'pv'; ym = shiftYm(ym, +n); renderTab(); };
A.months = () => { let y = +ym.slice(0, 4); sheet('', el => { const b = el.firstChild, r = () => { b.innerHTML = `<div class="top"><button class="ib" data-y="-1" aria-label="Voriges Jahr">${ic('l')}</button><div class="t"><b>${y}</b></div><button class="ib" data-y="1" aria-label="Nächstes Jahr">${ic('r')}</button></div><div class="months">${MON.map((n, i) => `<button class="pill ${ym === y + '-' + pad(i + 1) ? 'on' : ''}" data-m="${i + 1}">${n}</button>`).join('')}</div>`; }; r(); b.onclick = e => { const q = e.target.closest('button'); if (!q) return; if (q.dataset.y) { y += +q.dataset.y; r(); } else back(() => { ym = y + '-' + pad(q.dataset.m); renderTab(); }); }; }); };

/* --- Belohnung, wenn alles abgehakt ist (was: so viele waren vorher abgehakt) --- */
const COL = ['#8cc3a0', '#f3c98b', '#f2a9a0', '#a9c8ea', '#cdb8e6', '#f5dc8e'];
function party(el, d, was) {
  const s = $('.scroll', el), win = $('.prog.win', s), n = count(d).n;
  if (!win || d > today() || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  s.scrollTop = 0; s.classList.add('party');
  const F = 550, rg = $('.ring', win), an = (e, k, delay, duration, easing = 'ease-out') => e.animate(k, { delay, duration, easing, fill: 'backwards' });
  const old = document.createElement('div'); old.className = 'old'; old.innerHTML = `<b>${progText(was, n)}</b><span class="sm mut">${n - was === 1 ? 'Eins fehlt noch' : n - was + ' fehlen noch'}</span>`; win.append(old);
  const num = document.createElement('span'); num.className = 'num was'; num.textContent = was + '/' + n; rg.append(num);
  [old, num].forEach(e => e.animate([{ opacity: 1 }, { opacity: 0 }], { delay: F - 110, duration: 160, fill: 'both' }).onfinish = () => e.remove());
  const v = $('.v', rg), c = v.getAttribute('stroke-dasharray'); an(v, [{ strokeDashoffset: c * (1 - was / n) }, { strokeDashoffset: 0 }], 60, 480, 'cubic-bezier(.2,.7,.3,1)');
  an($('.disc', rg), [{ transform: 'scale(0)' }, { transform: 'scale(1.09)', offset: .6 }, { transform: 'scale(1)' }], F, 420);
  an($('.num path', rg), [{ strokeDasharray: 40, strokeDashoffset: 40 }, { strokeDasharray: 40, strokeDashoffset: 0 }], F + 160, 320);
  an($('.new', win), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], F + 100, 400);
  s.querySelectorAll('.row .pic').forEach((e, i) => an(e, [{ transform: 'none' }, { transform: 'translateY(-13px) rotate(5deg)', offset: .4 }, { transform: 'translateY(-3px) rotate(-4deg)', offset: .75 }, { transform: 'none' }], F + 250 + Math.min(i, 9) * 90, 500, 'ease-in-out'));
  const fx = document.createElement('canvas'), W = s.clientWidth, H = s.clientHeight, D = Math.min(devicePixelRatio || 1, 3), g = fx.getContext('2d'); fx.className = 'fx'; fx.width = W * D; fx.height = H * D; fx.style.height = H + 'px'; s.append(fx);
  const a = s.getBoundingClientRect(), b = rg.getBoundingClientRect(), X = b.left - a.left + b.width / 2, Y = b.top - a.top + b.height / 2, R = Math.random, cl = x => Math.min(1, Math.max(0, x)), t0 = performance.now() + F;
  const bits = Array.from({ length: 46 }, (_, i) => { const w = -Math.PI / 2 + (R() - .5) * 3, q = 190 + R() * 330; return { x: Math.cos(w) * q * 1.15 + 190, y: Math.sin(w) * q, r: R() * 6.3, s: (R() - .5) * 9, k: i % 3, c: COL[i % 6], z: .75 + R() * .55, d: R() * .1, w: R() * 6 }; });
  requestAnimationFrame(function draw(now) {
    if (!fx.isConnected) return; const t = (now - t0) / 1000; if (t > 2.4) { fx.remove(); s.classList.remove('party'); return; }
    requestAnimationFrame(draw); if (t < 0) return;
    g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
    const w = cl(t / .7); if (w < 1) { g.globalAlpha = (1 - w) * .55; g.lineWidth = 5 * (1 - w) + .5; g.strokeStyle = '#5aa377'; g.beginPath(); g.arc(X, Y, 36 + 46 * (1 - (1 - w) ** 3), 0, 7); g.stroke(); }
    for (const o of bits) {
      const u = t - o.d, al = 1 - cl((u - 1.5) / .8); if (u < 0 || !al) continue; const m = (1 - Math.exp(-2.6 * u)) / 2.6, z = o.z * cl(u * 9);
      g.save(); g.globalAlpha = al; g.translate(X + o.x * m + Math.sin(u * 3 + o.w) * 6 * u, Y + o.y * m * 1.1 + 105 * u * u); g.rotate(o.r + o.s * m * 2); g.scale(z, z); g.strokeStyle = g.fillStyle = o.c; g.lineCap = 'round'; g.beginPath();
      if (o.k === 0) { g.lineWidth = 8; g.moveTo(-5, 0); g.lineTo(5, 0); g.stroke(); g.strokeStyle = '#fff9'; g.beginPath(); g.moveTo(3, 0); g.lineTo(5, 0); g.stroke(); }
      else if (o.k === 1) { g.arc(0, 0, 4.5, 0, 7); g.fill(); }
      else { g.moveTo(-8, 0); g.quadraticCurveTo(0, -8, 8, 0); g.quadraticCurveTo(0, 8, -8, 0); g.fill(); }
      g.restore();
    }
  });
}

/* --- Einzelner Tag --- */
A.day = d => open_('page foot', el => {
  const p = { date: d };
  el.innerHTML = `<div class="scroll"></div><div class="bar"><button class="btn">${ic('plus', 20, 2.2)}Vitamin hinzufügen</button></div>`; $('.bar button', el).onclick = () => A.db(p.date);
  p.render = () => {
    const d = p.date, l = list(d), o = l.filter(id => !isDone(id, d)), k = l.filter(id => isDone(id, d));
    const row = id => { const a = at(id, d), on = isDone(id, d); return `<div class="row ${on ? 'done' : ''}"><button class="go" data-a="item:${esc(id)}">${pic(id)}<span class="tx"><b>${esc(info(id).n)}</b><span class="sm mut">${a.time} Uhr${a.dose ? ' · ' + esc(a.dose) : ''}</span></span></button><button class="dots" data-a="rowmenu:${d}|${esc(id)}" aria-label="Optionen für ${esc(info(id).n)}">${ic('dots', 20)}</button><button class="chk ${on ? 'on' : ''} ${p.pop === id ? 'pop' : ''}" data-id="${esc(id)}" role="checkbox" aria-checked="${on}" aria-label="${esc(info(id).n)} eingenommen"><i class="${on ? 'ck' : ''}"></i></button></div>`; };
    const s = $('.scroll', el);
    s.innerHTML = `<div class="top"><button class="ib p" data-a="back" aria-label="Zurück zum Kalender">${ic('x')}</button><div class="t"><b>${rel(d) || fmt(d, { weekday: 'long' })}</b><span class="sm mut">${rel(d) ? long(d) : fmt(d, { day: 'numeric', month: 'long', year: 'numeric' })}</span></div><button class="ib p" data-s="-1" aria-label="Voriger Tag" style="margin-right:-8px">${ic('l')}</button><button class="ib p" data-s="1" aria-label="Nächster Tag">${ic('r')}</button></div>` + (l.length ?
      `<div class="prog ${o.length ? '' : 'win'}">${ring(k.length, l.length, 72, 8).replace('<span class="num">', o.length ? '$&' : '<i class="disc"></i>$&')}<div class="new"><b>${o.length ? progText(k.length, l.length) : 'Alles geschafft!'}</b><span class="sm mut">${o.length ? (o.length === 1 ? 'Eins fehlt noch' : o.length + ' fehlen noch') : d === today() && streak() > 1 ? streak() + ' Tage in Folge' : progText(k.length, l.length)}</span></div></div>
      ${o.length ? `<div class="sec"><span>Noch offen</span>${o.length > 1 ? '<button data-all>Alle abhaken</button>' : ''}</div>${o.map(row).join('')}` : ''}${k.length ? `<div class="sec"><span>Eingenommen</span></div>${k.map(row).join('')}` : ''}`
      : `<div class="empty"><img src="img/eigen-1.webp" alt=""><h2>Nichts geplant</h2><p>Trag ein, was du an diesem Tag nehmen möchtest.</p></div>`);
    p.pop = null;
    s.querySelectorAll('.chk').forEach(b => b.onclick = () => { p.pop = b.dataset.id; toggle(b.dataset.id, d); navigator.vibrate?.(12); refresh(); if (o.length === 1 && o[0] === b.dataset.id) party(el, d, k.length); });
    s.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { p.date = plus(p.date, +b.dataset.s); ym = p.date.slice(0, 7); refresh(); s.scrollTop = 0; });
    const all = $('[data-all]', s); if (all) all.onclick = () => { o.forEach(id => toggle(id, d)); refresh(); party(el, d, k.length); };
  };
  return p;
});
A.rowmenu = arg => {
  const [d, id] = arg.split('|'), n = info(id).n, seg = inSeg(S.items[id].segs, d);
  sheet(`<h2>${esc(n)}</h2><p>${long(d)}</p><button class="act" data-k="ov">${ic('clock')}Uhrzeit und Dosis nur für diesen Tag</button><button class="act" data-k="plan">${ic('cal')}Plan, Notizen und Erinnerung</button><button class="act red" data-k="one">${ic('trash')}${seg ? 'Nur an diesem Tag entfernen' : 'Von diesem Tag entfernen'}</button>${seg ? `<button class="act red" data-k="all">${ic('trash')}Ab diesem Tag nicht mehr nehmen</button>` : ''}`,
    el => el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => back(() => {
      const old = JSON.stringify(S), undo = () => { S = clean(JSON.parse(old)); save(); refresh(); };
      if (b.dataset.k === 'ov') return ovSheet(d, id); if (b.dataset.k === 'plan') return A.item(id);
      if (b.dataset.k === 'one') dropDay(id, d); else { endFrom(id, d); if (isPlanned(id, d)) dropDay(id, d); }
      save(); refresh(); toast(n + ' entfernt', 'Rückgängig', undo);
    })));
};
function ovSheet(d, id) {
  const a = at(id, d);
  sheet(`<h2>${esc(info(id).n)}</h2><p>Gilt nur am ${long(d)}.</p><div class="two"><label class="f"><span>Uhrzeit</span><input type="time" value="${a.time}"></label><label class="f"><span>Deine Dosierung</span><input maxlength="80" placeholder="z. B. 1 Kapsel" value="${esc(a.dose)}"></label></div><button class="btn" data-x>Speichern</button>`,
    el => $('[data-x]', el).onclick = () => { const [t, o] = el.querySelectorAll('input'), v = { time: TIME.test(t.value) ? t.value : a.time, dose: o.value.trim() }; const x = day(d); (x.ov ||= {})[id] = v; if (x.done?.[id]) Object.assign(x.done[id], v); save(); back(); });
}

/* --- Datenbank mit Suche --- */
const norm = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const flat = s => norm(s).replace(/[^a-z0-9]/g, '');
let index; const buildIndex = () => index = Object.keys(DB).concat(Object.keys(S.items).filter(id => S.items[id].own)).map(id => { const x = info(id); return { id, n: norm(x.n), f: flat(x.n), w: norm(x.n).split(/[^a-z0-9]+/), i: norm(x.i || ''), c: norm(x.c), d: norm([x.d, x.l, x.q].join(' ')) }; });
/** Name zählt am meisten, dann Inhaltsstoffe, Kategorie, Beschreibung. Jedes Suchwort muss vorkommen. */
function find(q, cat) {
  buildIndex(); const fq = flat(q), words = norm(q).split(/[^a-z0-9]+/).filter(Boolean), out = [];
  index.forEach((x, k) => {
    if (cat && info(x.id).c !== cat) return; if (!words.length) return out.push([0, k, x.id]);
    let s = x.f === fq ? 1000 : fq.length > 1 && x.f.startsWith(fq) ? 600 : fq.length > 1 && x.f.includes(fq) ? 400 : 0;
    for (const w of words) {
      const one = w.length === 1, iw = x.i.split(/[^a-z0-9]+/);
      const p = x.w.includes(w) ? 100 : x.w.some(y => y.startsWith(w)) ? 70 : !one && x.n.includes(w) ? 50 : iw.includes(w) && !one ? 45 : !one && iw.some(y => y.startsWith(w)) ? 35 : !one && x.i.includes(w) ? 25 : !one && x.c.includes(w) ? 15 : w.length > 2 && x.d.includes(w) ? 8 : 0;
      if (!p) { if (s >= 400) continue; return; } s += p;
    }
    out.push([-s, k, x.id]);
  });
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
}
A.db = date => open_('page', el => {
  let q = '', cat = '';
  el.innerHTML = `<div class="scroll"><div class="top" style="margin-bottom:2px"><button class="ib p" data-a="back" aria-label="Zurück">${ic('l')}</button><div class="t"><b>Vitamin hinzufügen</b>${date ? `<span class="sm mut">für ${rel(date) ? rel(date).toLowerCase() : long(date)}</span>` : ''}</div><span class="ib p"></span></div><div class="stick"><label class="search">${ic('search', 22)}<input type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Name, Kategorie oder Inhaltsstoff" aria-label="Vitamine durchsuchen"><button class="ib p" data-clear hidden aria-label="Suche leeren">${ic('x', 20)}</button></label><div class="chips"></div></div><div class="res"></div></div>`;
  const inp = $('input', el), clr = $('[data-clear]', el), res = $('.res', el), ch = $('.chips', el), sc = $('.scroll', el);
  const chips = () => ch.innerHTML = ['', ...CATS].map(c => `<button class="pill ${c === cat ? 'on' : ''}" data-c="${esc(c)}" aria-pressed="${c === cat}">${esc(c || 'Alle')}</button>`).join('');
  const render = () => {
    const r = find(q, cat); let last;
    res.innerHTML = r.map(id => { const x = info(id), on = date ? isPlanned(id, date) : S.items[id]?.mine, h = !q.trim() && x.c !== last ? `<div class="sec"><span>${esc(last = x.c)}</span></div>` : ''; return `${h}<div class="row"><button class="go" data-a="item:${esc(id)}|${date || ''}">${pic(id)}<span class="tx"><b>${esc(x.n)}</b><span class="xs mut">${esc(x.d)}</span></span></button><button class="${on ? 'chk on' : 'plus'}" data-q="${esc(id)}" aria-label="${esc(x.n)} ${on ? (date ? 'von diesem Tag entfernen' : 'bearbeiten') : 'hinzufügen'}"><i class="${on ? 'ck' : ''}">${on ? '' : ic('plus', 20, 2.2)}</i></button></div>`; }).join('')
      + (r.length ? '' : `<div class="empty" style="padding-bottom:6px"><h2>Nichts gefunden</h2><p>„${esc(q)}“ ist nicht in der Datenbank. Du kannst es selbst anlegen.</p></div>`) + `<button class="btn soft" style="margin-top:14px" data-own>${ic('plus', 20, 2.2)}Eigenes Supplement anlegen</button>`;
  };
  chips();
  inp.oninput = () => { q = inp.value; clr.hidden = !q; render(); sc.scrollTop = 0; };
  clr.onclick = e => { e.preventDefault(); inp.value = q = ''; clr.hidden = true; render(); inp.focus(); };
  ch.onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; cat = b.dataset.c; const x = ch.scrollLeft; chips(); ch.scrollLeft = x; render(); sc.scrollTop = 0; };
  res.onclick = e => {
    if (e.target.closest('[data-own]')) return ownPage(q.trim(), date);
    const b = e.target.closest('[data-q]'); if (!b) return; const id = b.dataset.q; if (!date) return A.item(id);
    if (isPlanned(id, date)) { if (isDone(id, date)) return toast('Schon abgehakt. Entferne es in der Tagesansicht.'); dropDay(id, date); save(); render(); }
    else { addDay(id, date); save(); render(); toast(info(id).n + ' eingetragen', 'Wochentage wählen', () => A.item(id)); }
  };
  return { render };
});

/* --- Eigenes Supplement --- */
function ownPage(name, date) {
  open_('page foot', el => {
    const used = Object.values(S.items).map(i => i.own?.img); let img = OWN_IMGS.find(i => !used.includes(i)) || OWN_IMGS[0], ph = '';
    el.innerHTML = `<div class="scroll"><div class="top"><button class="ib p" data-a="back" aria-label="Zurück">${ic('l')}</button><div class="t"><b>Eigenes Supplement</b></div><span class="ib p"></span></div><label class="f"><span>Name</span><input maxlength="60" value="${esc(name)}" placeholder="Name auf der Packung"></label><span class="lab">Bild</span><div class="imgs"></div><label class="btn soft">${ic('cam', 22)}Foto deiner Packung verwenden<input type="file" accept="image/*" hidden></label></div><div class="bar"><button class="btn">Weiter</button></div>`;
    const g = $('.imgs', el), n = $('.f input', el), go = $('.bar .btn', el);
    const r = () => g.innerHTML = (ph ? [ph] : []).concat(OWN_IMGS).map((s, i) => `<button class="${s === img ? 'on' : ''}" data-i="${s === ph ? 'ph' : s}" aria-label="Bild ${i + 1}" aria-pressed="${s === img}"><img src="${s === ph ? s : 'img/' + s + '.webp'}" alt=""></button>`).join('');
    r(); g.onclick = e => { const b = e.target.closest('button'); if (b) { img = b.dataset.i === 'ph' ? ph : b.dataset.i; r(); } };
    const ok = () => go.disabled = !n.value.trim(); n.oninput = ok; ok();
    $('[type=file]', el).onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const u = URL.createObjectURL(f), im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'), s = Math.min(im.naturalWidth, im.naturalHeight); c.width = c.height = 320; c.getContext('2d').drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, 320, 320); URL.revokeObjectURL(u); img = ph = c.toDataURL('image/jpeg', .82); r(); }
      catch (_) { toast('Dieses Foto lässt sich nicht öffnen.'); }
    };
    go.onclick = () => { const id = 'own-' + Date.now().toString(36); draftOwn[id] = { n: n.value.trim(), img }; back(() => A.item(id + '|' + (date || ''))); };
    return {};
  });
}
const draftOwn = {};

/* --- Details eines Vitamins --- */
A.item = arg => {
  const [id, date] = arg.split('|'), t = today();
  if (draftOwn[id]) { item(id).own = draftOwn[id]; delete draftOwn[id]; }
  const it = S.items[id], isNew = !it?.mine, x = info(id), g = it?.segs.filter(g => !g.to || g.to >= t).pop();
  const D = { dose: it?.dose || '', time: it?.time || '08:00', note: it?.note || '', remind: it?.remind || false, days: g && !isNew ? [...g.days] : isNew && !date ? [0, 1, 2, 3, 4, 5, 6] : [], every: !isNew && g?.every || 0, from: '', to: g?.to || '', want: isNew && date ? { [date]: true } : {} };
  // „Ab“ ist beim Tagesrhythmus immer der nächste Einnahmetag, so bleibt der Rhythmus beim Speichern erhalten
  let ownFrom = false; const setFrom = () => { if (!ownFrom) D.from = D.every && isNew && date > t ? date : D.every && g?.every === D.every ? nextHit(g, t) : g && g.from > plus(t, g.every || 0) ? g.from : t; }; setFrom();
  const key = () => JSON.stringify([D.days, D.every, D.from, D.to]), k0 = isNew ? '' : key(), all0 = JSON.stringify(D);
  const seg = () => ({ days: [...D.days], from: D.from, to: D.to || null, ...(D.every ? { every: D.every } : {}) });
  // Wird ein Rhythmus verschoben, endet der alte schon heute, sonst lägen zwei Einnahmetage nebeneinander
  const cutAt = () => !isNew && g?.every && D.every && D.from > t ? t : D.from;
  const changed = () => key() !== k0, planned = d => D.want[d] ?? (changed() && d >= cutAt() ? !isDone(id, d) && !S.days[d]?.add?.[id] ? hit(seg(), d) && !S.days[d]?.skip?.[id] : true : isPlanned(id, d));
  const apply = () => {
    const i = item(id); Object.assign(i, { mine: true, dose: D.dose.trim(), time: D.time, note: D.note.trim(), remind: D.remind });
    if (changed()) { cut(i, cutAt()); if (D.days.length) i.segs.push(seg()); }
    for (const d in D.want) if (D.want[d] !== isPlanned(id, d)) D.want[d] ? addDay(id, d) : dropDay(id, d);
    return save();
  };
  open_('page foot', el => {
    let mym = (date || t).slice(0, 7), left = false;
    el.innerHTML = `<div class="scroll"><div class="top"><button class="ib p" data-a="back" aria-label="Zurück">${ic('l')}</button><div class="t"></div><span class="ib p"></span></div>
    <div class="hero" style="--p:${x.p};background:${x.p}"><img class="${isPh(id) ? 'ph' : ''}" src="${src(id)}" alt="${esc(x.n)}"></div>
    <span class="tag">${esc(x.c)}</span><h1 style="font-size:27px">${esc(x.n)}</h1>${x.l ? `<p style="margin-top:8px">${esc(x.l)}</p>` : ''}
    ${x.i || x.q ? `<dl class="facts">${x.i ? `<dt>Inhaltsstoffe und andere Namen</dt><dd>${esc(x.i)}</dd>` : ''}${x.q ? `<dt>Steckt zum Beispiel in</dt><dd>${esc(x.q)}</dd>` : ''}</dl>` : ''}
    ${x.h ? `<div class="hint">${ic('info', 20)}<span>${esc(x.h)}</span></div>` : ''}
    <h2 style="margin:24px 0 12px">Deine Einnahme</h2>
    <div class="two"><label class="f"><span>Uhrzeit</span><input type="time" data-f="time" value="${D.time}"></label><label class="f"><span>Deine Dosierung</span><input data-f="dose" maxlength="80" placeholder="z. B. 1 Kapsel" value="${esc(D.dose)}"></label></div>
    <p class="xs mut" style="margin:-4px 0 14px">Trag ein, was auf deiner Packung steht oder was dein Arzt gesagt hat. Die App empfiehlt keine Dosis.</p>
    <span class="lab">An diesen Tagen</span><div class="wdays"></div><div class="pre">${[['Täglich', '0123456'], ['Jeden 2. Tag', 'e2'], ['Jeden 3. Tag', 'e3'], ['Mo, Mi, Fr', '024'], ['Di, Do, Sa', '135'], ['Mo bis Fr', '01234'], ['Wochenende', '56'], ['Keine', '']].map(([n, v]) => `<button class="pill" data-p="${v}">${n}</button>`).join('')}</div>
    <p class="xs mut" data-next style="margin:-4px 0 14px" aria-live="polite"></p>
    <div class="two" data-range><label class="f"><span>Ab</span><input type="date" data-f="from" value="${D.from}"></label><label class="f"><span>Bis (optional)</span><input type="date" data-f="to" value="${D.to}"></label></div>
    <span class="lab">Einzelne Tage</span><p class="xs mut" style="margin:-3px 0 8px">Tippe auf Tage, um sie zusätzlich einzuplanen oder auszulassen.</p><div class="card" data-mini style="padding:10px"></div>
    <button class="sw" role="switch" data-rem><span class="tx"><b style="font-weight:600">Erinnerung</b><span class="xs mut" style="display:block">Zur Uhrzeit oben, an allen geplanten Tagen</span></span><i></i></button>
    <label class="f" style="margin-top:14px"><span>Persönliche Notizen</span><textarea data-f="note" maxlength="2000" placeholder="z. B. zum Frühstück nehmen">${esc(D.note)}</textarea></label>
    ${isNew ? '' : `<button class="btn red" data-del>${ic('trash', 20)}Aus meinen Vitaminen entfernen</button>`}</div><div class="bar"><button class="btn">${isNew ? 'Hinzufügen' : 'Speichern'}</button></div>`;
    const wd = $('.wdays', el), mini = $('[data-mini]', el), rem = $('[data-rem]', el);
    const draw = () => {
      const has = i => !D.every && D.days.includes(i), now = D.every ? 'e' + D.every : D.days.join('');
      wd.innerHTML = WD.map((n, i) => `<button class="${has(i) ? 'on' : ''}" data-d="${i}" aria-pressed="${has(i)}">${n}</button>`).join('');
      el.querySelectorAll('[data-p]').forEach(b => { b.classList.toggle('on', b.dataset.p === now); b.setAttribute('aria-pressed', b.dataset.p === now); });
      const nx = $('[data-next]', el), fr = $('[data-f=from]', el); nx.hidden = !D.every; if (fr.value !== D.from && document.activeElement !== fr) fr.value = D.from;
      if (D.every) { const a = nextHit(seg(), t); nx.textContent = 'Als Nächstes: ' + [0, 1, 2].map(k => plus(a, k * D.every)).filter(d => !D.to || d <= D.to).map(d => rel(d) || fmt(d, { weekday: 'short', day: 'numeric', month: 'short' })).join(' · ').replace(/\.$/, '') + '. Anderer Starttag? Ändere einfach „Ab“.'; }
      $('[data-range]', el).style.display = D.days.length ? '' : 'none'; rem.setAttribute('aria-checked', D.remind);
      const [y, m] = mym.split('-').map(Number); let h = '<span></span>'.repeat(wday(mym + '-01'));
      for (let i = 1; i <= monthDays(mym); i++) { const d = mym + '-' + pad(i), on = planned(d), lock = isDone(id, d); h += `<button class="${on ? 'on' : ''} ${d === t ? 'now' : ''}" data-m="${d}" ${lock ? 'disabled' : ''} aria-pressed="${on}" aria-label="${long(d)}">${i}</button>`; }
      mini.innerHTML = `<div class="top" style="margin:0"><button class="ib p" data-n="-1" aria-label="Voriger Monat">${ic('l', 20)}</button><div class="t"><b style="font-size:15px">${MON[m - 1]} ${y}</b></div><button class="ib p" data-n="1" aria-label="Nächster Monat">${ic('r', 20)}</button></div><div class="wd" style="margin:0 0 4px">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="mini">${h}</div>`;
    };
    draw();
    wd.onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; const i = +b.dataset.d; if (D.every) { D.every = 0; D.days = []; setFrom(); } D.days = D.days.includes(i) ? D.days.filter(v => v !== i) : [...D.days, i].sort(); draw(); };
    $('.pre', el).onclick = e => { const b = e.target.closest('[data-p]'); if (b) { const v = b.dataset.p; D.every = v[0] === 'e' ? +v.slice(1) : 0; D.days = D.every ? [0, 1, 2, 3, 4, 5, 6] : [...v].map(Number); setFrom(); draw(); } };
    mini.onclick = e => { const n = e.target.closest('[data-n]'), b = e.target.closest('[data-m]'); if (n) mym = shiftYm(mym, +n.dataset.n); else if (b) { const d = b.dataset.m, on = planned(d); D.want[d] = !on; } else return; draw(); };
    rem.onclick = () => { D.remind = !D.remind; draw(); if (D.remind) askNotify(); };
    el.oninput = e => { const f = e.target.dataset.f; if (!f) return; let v = e.target.value; if (f === 'time' && !TIME.test(v)) return; if (f === 'from') { v = DATE.test(v) ? v : t; ownFrom = true; } if (f === 'to' && v && v < D.from) v = D.from; D[f] = v; if (f === 'from' || f === 'to') draw(); };
    $('.bar .btn', el).onclick = () => { if (!apply()) return; left = true; const n = isNew ? x.n + ' hinzugefügt' : 'Gespeichert'; if (isNew && date) return back(() => toast(n)); back(() => toast(n)); };
    const del = $('[data-del]', el); if (del) del.onclick = () => confirm_(x.n + ' entfernen?', 'Alle geplanten Tage ab heute werden gelöscht. Was du schon abgehakt hast, bleibt in der Statistik.', 'Entfernen', () => { left = true; endFrom(id, t); S.items[id].mine = false; S.items[id].remind = false; save(); back(() => toast(x.n + ' entfernt')); });
    return { leave() { if (!left && !isNew && JSON.stringify(D) !== all0) { apply(); toast('Änderungen gespeichert'); } else if (!left && isNew && S.items[id]?.own && !S.items[id].segs.length && !Object.values(S.days).some(d => d.add?.[id] || d.done?.[id])) delete S.items[id]; } };
  });
};

/* --- Meine Vitamine --- */
V.mine = m => {
  const l = mine();
  m.innerHTML = `<div class="head"><h1>Meine Vitamine</h1>${l.length ? `<button class="ib gr" data-a="db" aria-label="Vitamin hinzufügen">${ic('plus', 24, 2.2)}</button>` : ''}</div>` + (l.length ? `<div class="grid2">${l.map(id => { const i = S.items[id]; return `<button class="tile" style="--p:${info(id).p};background:${info(id).p}" data-a="item:${esc(id)}"><img class="${isPh(id) ? 'ph' : ''}" src="${src(id)}" alt=""><b>${esc(info(id).n)}</b><span class="xs">${esc(planText(id))}</span><span class="xs">${i.time} Uhr${i.dose ? ' · ' + esc(i.dose) : ''}</span></button>`; }).join('')}</div>`
    : `<div class="empty"><img src="img/vitamin-c.webp" alt=""><h2>Noch keine Vitamine</h2><p>Such dir aus der Datenbank aus, was du nimmst, und leg die Tage fest.</p><button class="btn" data-a="db">${ic('plus', 20, 2.2)}Vitamin hinzufügen</button></div>`);
};

/* --- Statistiken --- */
let sMode = 'w', sRef = today(), sSel = null;
function streak() { const first = [...Object.keys(S.days), ...Object.values(S.items).flatMap(i => i.segs.map(g => g.from))].sort()[0]; let n = 0, d = today(); if (!first) return 0; for (; d >= first; d = plus(d, -1)) { const c = count(d); if (!c.n) continue; if (c.k === c.n) n++; else if (d !== today()) break; } return n; }
V.stat = m => {
  const t = today(), w = sMode === 'w', start = w ? plus(sRef, -wday(sRef)) : sRef.slice(0, 7) + '-01', n = w ? 7 : monthDays(sRef.slice(0, 7)), ds = Array.from({ length: n }, (_, i) => plus(start, i)), end = ds[n - 1];
  const past = ds.filter(d => d <= t), C = Object.fromEntries(past.map(d => [d, count(d)])), N = past.reduce((a, d) => a + C[d].n, 0), K = past.reduce((a, d) => a + C[d].k, 0), full = past.filter(d => C[d].n && C[d].n === C[d].k).length, act = past.filter(d => C[d].n).length;
  const per = {}; past.forEach(d => list(d).forEach(id => { const p = per[id] ||= { n: 0, k: 0 }; p.n++; if (isDone(id, d)) p.k++; }));
  const se = streak(), title = w ? (ds.includes(t) ? 'Diese Woche' : `${short(start)} bis ${short(end)}`) : `${MON[+start.slice(5, 7) - 1]} ${start.slice(0, 4)}`;
  if (!ds.includes(sSel)) sSel = null;
  const read = sSel ? (C[sSel]?.n ? `${fmt(sSel, { weekday: 'short', day: 'numeric', month: 'long' })}: ${C[sSel].k} von ${C[sSel].n} eingenommen` : `${fmt(sSel, { weekday: 'short', day: 'numeric', month: 'long' })}: ${sSel > t ? 'liegt noch vor dir' : 'nichts geplant'}`) : 'Tippe auf einen Balken für den Tag.';
  m.innerHTML = `<div class="head"><h1>Statistiken</h1></div><div class="seg"><button class="${w ? 'on' : ''}" data-a="smode:w" aria-pressed="${w}">Woche</button><button class="${w ? '' : 'on'}" data-a="smode:m" aria-pressed="${!w}">Monat</button></div>
  <div class="card"><div class="top" style="margin:-4px -6px 8px"><button class="ib p" data-a="sgo:-1" aria-label="Früher">${ic('l')}</button><div class="t"><b style="font-size:16px">${title}</b></div><button class="ib p" data-a="sgo:1" aria-label="Später" ${end >= t ? 'disabled style="opacity:.25"' : ''}>${ic('r')}</button></div>
  <div class="big num">${N ? Math.round(K / N * 100) + ' %' : 'Keine Daten'}</div><div class="mut sm" style="margin-top:6px">${N ? `${K} von ${N} geplanten Einnahmen abgehakt` : 'In diesem Zeitraum war nichts geplant.'}</div>
  <div class="bars" role="group" aria-label="Anteil eingenommen pro Tag">${ds.map(d => { const c = C[d]; return `<button class="${c?.n ? '' : 'no'} ${d === sSel ? 'sel' : ''}" data-a="ssel:${d}" aria-label="${long(d)}: ${c?.n ? c.k + ' von ' + c.n : 'nichts geplant'}"><i>${c?.k ? `<u style="height:${c.k / c.n * 100}%"></u>` : ''}</i></button>`; }).join('')}</div>
  <div class="bl">${ds.map((d, i) => `<span>${w ? WD[i] : [1, 8, 15, 22, 29].includes(i + 1) ? i + 1 + '.' : ''}</span>`).join('')}</div><div class="read" aria-live="polite">${read}</div></div>
  <div class="two" style="margin-bottom:14px"><div class="kp"><b class="num">${se} ${se === 1 ? 'Tag' : 'Tage'}</b><span class="sm mut">in Folge alles genommen</span></div><div class="kp"><b class="num">${full} von ${act}</b><span class="sm mut">Tagen vollständig</span></div></div>
  ${Object.keys(per).length ? `<div class="card"><h2 style="margin-bottom:6px">Nach Vitamin</h2>${Object.entries(per).sort((a, b) => b[1].k / b[1].n - a[1].k / a[1].n || info(a[0]).n.localeCompare(info(b[0]).n, 'de')).map(([id, p]) => `<div class="sup"><img src="${src(id, 1)}" alt=""><div class="tx"><div class="l"><b style="font-weight:600">${esc(info(id).n)}</b><span>${p.k} von ${p.n}</span></div><div class="track"><u style="width:${p.k / p.n * 100}%"></u></div></div></div>`).join('')}</div>` : ''}`;
};
A.smode = v => { sMode = v; sRef = today(); sSel = null; renderTab(); };
A.sgo = n => { if (sMode === 'w') sRef = plus(sRef, 7 * n); else sRef = shiftYm(sRef.slice(0, 7), +n) + '-01'; if (sRef > today()) sRef = today(); renderTab(); };
A.ssel = d => { sSel = d; renderTab(); };

/* --- Einstellungen --- */
const canNote = 'Notification' in window, standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
V.set = m => {
  const p = canNote ? Notification.permission : 'none', row = (a, i, t, s) => `<button class="set" data-a="${a}">${ic(i)}<span class="tx">${t}<span class="xs mut" style="display:block">${s}</span></span>${ic('r', 18)}</button>`;
  m.innerHTML = `<div class="head"><h1>Einstellungen</h1></div>
  <div class="card"><h2 style="margin-bottom:8px">Erinnerungen</h2><button class="sw" role="switch" aria-checked="${S.set.remind}" data-a="remind"><span class="tx">Erinnerungen in der App<span class="xs mut" style="display:block">${p === 'granted' ? 'Kommen, solange die App geöffnet ist' : p === 'denied' ? 'Mitteilungen sind in den Handy-Einstellungen blockiert' : p === 'none' ? 'Als Hinweis in der App, solange sie geöffnet ist' : 'Beim Einschalten fragt dein Handy nach Erlaubnis'}</span></span><i></i></button>
  ${row('ics', 'bell', 'In den Handy-Kalender übernehmen', 'Erinnert dich auch, wenn die App zu ist')}</div>
  <div class="card"><h2 style="margin-bottom:10px">Design</h2><div class="seg s3">${LOOKS.map(([k, n]) => `<button class="${S.set.look === k ? 'on' : ''}" data-a="look:${k}" aria-pressed="${S.set.look === k}">${n}</button>`).join('')}</div></div>
  <div class="card"><h2 style="margin-bottom:4px">Deine Daten</h2><p class="xs mut" style="margin-bottom:6px">Alles bleibt nur auf diesem Gerät gespeichert.</p>${row('backup', 'down', 'Sicherung speichern', 'Zum Beispiel vor einem Handywechsel')}${row('restore', 'up', 'Sicherung laden', 'Ersetzt die Daten in der App')}${row('wipe', 'trash', 'Alle Daten löschen', 'Vitamine, Plan und Verlauf')}</div>
  ${standalone ? '' : `<div class="card">${row('install', 'phone', 'Als App installieren', 'Mit Symbol auf dem Startbildschirm')}</div>`}
  <div class="hint">${ic('info', 20)}<span>Vitaplan ist eine Merkhilfe und ersetzt keine ärztliche Beratung. Die App empfiehlt keine Dosierungen, sie zeigt nur, was du selbst eingetragen hast.</span></div>
  <p class="xs mut" style="text-align:center;margin-top:16px">Vitaplan 1.0 · ${Object.keys(DB).length} Vitamine und Supplements</p>`;
};
function askNotify() { if (canNote && Notification.permission === 'default') Notification.requestPermission().then(() => tab === 'set' && renderTab()).catch(() => {}); }
A.look = k => { S.set.look = k; save(); const y = $('#tab').scrollTop; renderTab(); $('#tab').classList.remove('fade'); $('#tab').scrollTop = y; };
A.remind = () => { S.set.remind = !S.set.remind; save(); if (S.set.remind) askNotify(); renderTab(); };
async function give(name, type, text) {
  const f = new File([text], name, { type });
  if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); return true;
}
/** Kalenderdatei mit Wiederholung und Alarm, gleiche Uhrzeit + gleicher Plan werden zusammengefasst */
function makeIcs() {
  const t = today(), G = {}, BY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'], z = s => s.replace(/-/g, ''), te = s => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  const put = (k, id) => (G[k] ||= []).push(id);
  for (const id of mine()) { const i = S.items[id]; if (!i.remind) continue;
    for (const g of i.segs) if (g.days.length && (!g.to || g.to >= t)) put([g.every ? 'e' : 'w', i.time, g.every || g.days.join(''), g.every ? nextHit(g, t) : g.from > t ? g.from : t, g.to || ''].join('|'), id);
    for (const d in S.days) if (d >= t && S.days[d].add?.[id]) put(['d', at(id, d).time, d].join('|'), id); }
  const fold = l => { let o = '', n = 0; for (const c of l) { const b = new TextEncoder().encode(c).length; if (n + b > 73) { o += '\r\n '; n = 1; } o += c; n += b; } return o; };
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vitaplan//DE', 'CALSCALE:GREGORIAN'], stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, ''); let n = 0;
  for (const [k, ids] of Object.entries(G)) {
    const [ty, tm, a, from, to] = k.split('|'), T = 'T' + tm.replace(':', '') + '00'; let d = a, x = [];
    if (ty !== 'd') { const g = { from, to, days: [...a].map(Number), every: ty === 'e' ? +a : 0 }; d = nextHit(g, from); if (to && d > to) continue;
      x = [(g.every ? `RRULE:FREQ=DAILY;INTERVAL=${a}` : `RRULE:FREQ=WEEKLY;BYDAY=${g.days.map(i => BY[i]).join(',')}`) + (to ? `;UNTIL=${z(to)}T235959` : '')];
      Object.keys(S.days).filter(e => hit(g, e) && ids.every(id => S.days[e].skip?.[id])).forEach(e => x.push(`EXDATE:${z(e)}${T}`)); }
    const names = ids.map(id => info(id).n), desc = ids.map(id => info(id).n + (S.items[id].dose ? ': ' + S.items[id].dose : '')).join('\n'); n++;
    L.push('BEGIN:VEVENT', `UID:${[...k + ids].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}@vitaplan`, 'DTSTAMP:' + stamp, `DTSTART:${z(d)}${T}`, 'DURATION:PT10M', ...x, 'SUMMARY:' + te(names.length > 3 ? names.length + ' Vitamine nehmen' : names.join(', ') + ' nehmen'), 'DESCRIPTION:' + te(desc), 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + te('Vitamine nehmen'), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  }
  L.push('END:VCALENDAR'); return n ? L.map(fold).join('\r\n') + '\r\n' : null;
}
A.ics = () => sheet(`<h2>In den Handy-Kalender übernehmen</h2><p>Deine Erinnerungen landen als wiederkehrende Termine mit Alarm in deiner Kalender-App. So klingelt es auch, wenn Vitaplan geschlossen ist. Wenn du deinen Plan änderst, lösche die alten Termine und übernimm sie neu.</p><button class="btn" data-x>Kalenderdatei erstellen</button>`, el => $('[data-x]', el).onclick = () => { const s = makeIcs(); if (!s) return back(() => toast('Schalte zuerst bei einem Vitamin die Erinnerung ein.')); give('vitaplan-erinnerungen.ics', 'text/calendar', s); back(); });
A.backup = () => give('vitaplan-sicherung-' + today() + '.json', 'application/json', JSON.stringify(S));
A.restore = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { let c = null; try { c = clean(JSON.parse(await i.files[0].text())); } catch (_) {} if (!c) return toast('Das ist keine Vitaplan-Sicherung.'); confirm_('Sicherung laden?', `Sie enthält ${Object.values(c.items).filter(x => x.mine).length} Vitamine. Die jetzigen Daten in der App werden ersetzt.`, 'Ersetzen', () => { S = c; save(); refresh(); toast('Sicherung geladen'); }); }; i.click(); };
A.wipe = () => confirm_('Alle Daten löschen?', 'Vitamine, Plan und Verlauf werden gelöscht. Das lässt sich nicht rückgängig machen.', 'Alles löschen', () => { const k = S.set.look; S = fresh(); S.set.look = k; save(); refresh(); toast('Alle Daten gelöscht'); });
let inst; addEventListener('beforeinstallprompt', e => { e.preventDefault(); inst = e; });
A.install = () => { if (inst) { inst.prompt(); inst = null; return; } const ios = /iPhone|iPad/.test(navigator.userAgent); sheet(`<h2>Als App installieren</h2><p>${ios ? 'Öffne diese Seite in Safari, tippe auf Teilen und dann auf „Zum Home-Bildschirm“.' : 'Öffne diese Seite in Chrome, tippe oben rechts auf die drei Punkte und dann auf „App installieren“ oder „Zum Startbildschirm hinzufügen“.'} Danach startet Vitaplan wie eine normale App und funktioniert auch ohne Internet.</p><button class="btn" data-a="back">Verstanden</button>`); };

/* ===== Erinnerungen, solange die App läuft ===== */
let dayNow = today();
function tick() {
  const t = today(); if (t !== dayNow) { if (ym === dayNow.slice(0, 7)) ym = t.slice(0, 7); dayNow = t; renderTab(); }
  if (!S.set.remind) return; let sent = {}; try { sent = JSON.parse(localStorage.getItem(KEY + '-gemeldet')) || {}; } catch (_) {} if (sent.d !== t) sent = { d: t, ids: [] };
  const h = nowHM(), due = list(t).filter(id => S.items[id].remind && !isDone(id, t) && at(id, t).time <= h && !sent.ids.includes(id + at(id, t).time)); if (!due.length) return;
  due.forEach(id => sent.ids.push(id + at(id, t).time)); localStorage.setItem(KEY + '-gemeldet', JSON.stringify(sent));
  const msg = due.length > 2 ? due.length + ' Vitamine stehen an' : due.map(id => info(id).n).join(' und ') + (due.length > 1 ? ' stehen an' : ' steht an');
  if (document.visibilityState === 'visible') toast(msg, 'Ansehen', () => A.day(t));
  if (canNote && Notification.permission === 'granted' && navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(r => r?.showNotification('Vitaplan', { body: msg, icon: 'img/icon-192.png', tag: 'vitaplan-' + t }));
}
setInterval(tick, 20000); document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && tick());
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { const c = clean(JSON.parse(e.newValue)); if (c) { S = c; renderTab(); } } });
let rT; addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => tab === 'cal' && renderTab(), 120); });
const warm = mine().flatMap(id => [src(id, 1), src(id)]).map(u => { const i = new Image(); i.src = u; return i; }); // Bilder vorladen, damit nichts nachploppt
history.replaceState({ d: 0 }, ''); renderTab(); $('#tab').classList.add('fade'); setTimeout(tick, 1200);
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
