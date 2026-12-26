import { esc, store, hm, baht, addDays, phoneOk, shownPhone, dayPart as part, CARE, careSent, toggled } from './shared.js';

const { api, liffId, devToken } = window.SONA;
const $ = s => document.querySelector(s);

let lang = store.get('lang') ?? (/^th/i.test(navigator.language) ? 'th' : 'en');
const L = (th, en) => lang === 'en' ? en : th;
const nm = o => L(o.name_th, o.name_en);
const dayPart = (day, o) => part(day, L('th-TH', 'en-GB'), o);
const dayText = day => dayPart(day, { weekday: 'short', day: 'numeric', month: 'short' });

const STATUS = { booked: ['รอรับบริการ', 'Booked'], inprog: ['กำลังทำ', 'In progress'], awaitpay: ['รอตรวจสลิป', 'Checking payment'], done: ['เสร็จสิ้น', 'Completed'], noshow: ['ไม่มาตามนัด', 'No-show'], cancelled: ['ยกเลิก', 'Cancelled'] };
const ERR = {
  slot_taken: ['ช่วงเวลานี้เพิ่งเต็ม กรุณาเลือกใหม่', 'That time was just taken. Please pick another.'],
  menu_changed: ['ร้านเพิ่งเปลี่ยนเมนูหรือราคา กรุณาเช็กรายการแล้วกดยืนยันอีกครั้ง', 'The shop has just changed the menu or prices. Please check your choices and confirm again.'],
  too_late: ['เลยเวลาที่ทำรายการนี้ได้แล้ว กรุณาเลือกเวลาอื่นหรือติดต่อร้าน', 'It is too late for that. Please pick another time or contact the shop.'],
  already_booked: ['เบอร์นี้มีคิวที่จองกับร้านไว้แล้ว จองได้ครั้งละ 1 คิว ถ้าต้องการเปลี่ยน กรุณาทักแชทหรือโทรหาร้าน', 'This number already has a booking. To change it, please chat with or call the shop.'],
  online_paused: ['ร้านปิดรับจองออนไลน์ชั่วคราว กรุณาทักแชทหรือโทรหาร้าน', 'Online booking is paused. Please chat with or call the shop.'],
  few_points: ['แต้มไม่พอแล้ว กรุณาเช็กยอดแล้วกดยืนยันอีกครั้ง', 'You no longer have enough points. Please check the total and confirm again.'],
  changed: ['คิวนี้แก้เองไม่ได้แล้ว กรุณาติดต่อร้าน', 'This booking can no longer be changed here. Please contact the shop.'],
  bad_phone: ['เบอร์โทรไม่ถูกต้อง กรุณาเช็กอีกครั้ง', 'That phone number does not look right. Please check it.'],
  cannot_cancel: ['คิวนี้ยกเลิกเองไม่ได้แล้ว กรุณาติดต่อร้าน', 'This booking can no longer be cancelled here. Please contact the shop.'],
  unauthorized: ['หมดเวลาการเข้าสู่ระบบ กรุณาปิดหน้านี้แล้วเปิดใหม่จากแชท LINE ของร้าน', 'Your login has expired. Please close this page and open it again from the shop\'s LINE chat.'],
  offline: ['เชื่อมต่อไม่ได้ กรุณาเช็กอินเทอร์เน็ตแล้วลองอีกครั้ง', 'Could not connect. Please check your internet and try again.'],
};
const ERR_ELSE = ['ระบบขัดข้อง กรุณาลองอีกครั้ง หรือทักแชทหาร้าน', 'Something went wrong. Please try again or chat with the shop.'];
const errText = code => L(...(ERR[code] ?? ERR_ELSE));
const ABOUT = { // wording and icons of the menu; names and prices come from the database
  s1: [['ทุกความยาว', 'Any hair length'], '<circle cx="12" cy="8" r="5.5"/><circle cx="12" cy="8" r="2.4"/><path d="M10.6 13.4V21h2.8v-7.6"/>'],
  s2: [['สระผม + ทรีทเม้นท์ดีท็อกซ์เย็น + นวดหนังศีรษะ', 'Wash + cooling detox treatment + scalp massage'], '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/>'],
  s3: [['สระผมคุณผู้ชาย + นวดศีรษะ', "Men's wash + head massage"], '<path d="M6 10a6 6 0 0 1 12 0v3a6 6 0 0 1-12 0z"/><path d="M6 10c3 .5 5-1 6-3 1 2 3 3.5 6 3M9.5 16.5c1.5-1 3.5-1 5 0"/>'],
};
const LEAF = cls => `<svg class="leaf ${cls}" viewBox="0 0 80 80" fill="currentColor" aria-hidden="true"><path d="M2 4C24 16 44 34 64 76" stroke="currentColor" stroke-width="1.5" fill="none"/>${[[12, 9], [22, 16], [31, 25], [40, 35], [48, 46], [55, 57], [61, 68]].map(([x, y], i) => { const s = i % 2 ? 1 : -1, cx = x + 7 * s, cy = y - 5 * s; return `<ellipse cx="${cx}" cy="${cy}" rx="7.5" ry="3.2" transform="rotate(${s > 0 ? -12 : 72} ${cx} ${cy})"/>`; }).join('')}</svg>`;

/* ---------- state ---------- */
let H;                   // what the server last said: menu, today, own bookings
let screen = 'book', last = null, busy = false;
let free = null;         // start times on sale for the picked branch and day; null while loading, an error code when it failed
let visit = 0;           // number of the newest screen change, so a slow older answer cannot replace a newer screen
let asked = 0;           // number of the newest times request, so a slow older answer is ignored
let sent = null;         // the last booking request, resent with the same id if the answer never arrived
const F = { branch: '', service: '', addons: [], day: '', start: null, name: '', phone: '', usePoints: false, care: { on: [], note: '' } };
let editing = null;      // the care being changed on a booking already made

const branch = id => H.branches.find(b => b.id === id);
const service = id => H.services.find(s => s.id === id);
const sold = s => s.addons.filter(a => a.active);
const usePoints = () => F.usePoints && service(F.service).pointsOk && H.points.free >= H.points.reward;
const total = () => (usePoints() ? 0 : service(F.service).priceSatang) + sold(service(F.service)).filter(a => F.addons.includes(a.id)).reduce((n, a) => n + a.priceSatang, 0);
const cutoff = () => H.cancelCutoffHours ? L(`ก่อนนัด ${H.cancelCutoffHours} ชม.`, `up to ${H.cancelCutoffHours} h before your appointment`) : L('จนถึงเวลานัด', 'any time before your appointment');
const items = b => { const s = service(b.service); return [s, ...s.addons.filter(a => b.addons.includes(a.id))].map(nm).map(esc).join(' + '); };
const cost = b => b.usePoints ? L(`ใช้ ${H.points.reward} แต้มสระฟรี`, `Free wash with ${H.points.reward} points`) + (b.priceSatang ? ' · ' + baht(b.priceSatang) : '') : baht(b.priceSatang);
const when = b => `${dayText(b.day)} · ${hm(b.start)}–${hm(b.start + 60)}`;

/* ---------- server ---------- */
const token = async () => {
  if (!liffId) return devToken;
  if (!window.liff) await new Promise((ok, no) => document.head.append(Object.assign(document.createElement('script'), { src: 'https://static.line-scdn.net/liff/edge/2/sdk.js', onload: ok, onerror: no })));
  await liff.init({ liffId });
  if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return new Promise(() => {}); }
  return liff.getIDToken();
};
let login;
// LINE's ID token lasts an hour and the SDK has no call to renew it, so log in again: outside the LINE app with login(),
// inside it (where login() is not allowed) by opening the LIFF link again. At most once a minute, so it can never loop
const relogin = () => {
  login = undefined;
  if (!liffId || Date.now() - (Number(store.get('relogin')) || 0) < 6e4) return;
  store.set('relogin', Date.now());
  if (liff.isInClient()) location.replace('https://liff.line.me/' + liffId); else { liff.logout(); liff.login({ redirectUri: location.href }); }
  return new Promise(() => {}); // the page is on its way out
};
const call = async (method, path, body) => {
  let res, data;
  try {
    login ??= token();
    const idToken = await login;
    res = await fetch(api + path, { method, headers: { authorization: 'Bearer ' + idToken, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    data = await res.json();
  } catch { login = res ? login : undefined; throw { code: 'offline', unsure: true }; }
  if (res.status === 401) await relogin();
  if (!res.ok) throw { code: data.code, unsure: res.status >= 500 };
  return data;
};
// writes in the customer's own name in the shop's chat; the shop answers with the confirmation card. Outside the LINE app there is
// no chat to write in, and the booking stands either way
const tell = text => (window.SONA.chat ?? (t => liff.isInClient() && liff.sendMessages([{ type: 'text', text: t }])))(text);
const loadHome = async () => {
  const mine = visit, fresh = await call('GET', '/home');
  if (mine !== visit) return false;
  H = fresh;
  const prev = H.bookings[0], open = H.services.filter(s => s.active);
  if (!branch(F.branch)) F.branch = prev?.branch ?? H.branches[0].id;
  if (!open.some(s => s.id === F.service)) F.service = (open.find(s => s.id === prev?.service) ?? open[0]).id;
  F.addons = F.addons.filter(id => sold(service(F.service)).some(a => a.id === id));
  F.name ||= H.name; F.phone ||= prev ? shownPhone(prev.phone) : window.SONA.phone ?? ''; // a made-up one in the try-out
  if (F.day < H.today || F.day > addDays(H.today, 6)) { F.day = H.today; F.start = null; }
  return true;
};
const loadTimes = async () => {
  const mine = ++asked;
  free = null; drawTimes();
  let got;
  try { got = (await call('GET', `/times?branch=${encodeURIComponent(F.branch)}&day=${F.day}`)).free; } catch (e) { got = e.code; }
  if (mine !== asked) return;
  free = got;
  if (F.start !== null && !(Array.isArray(free) && free.includes(F.start))) F.start = null;
  drawTimes();
  say(Array.isArray(free) ? L(`มีเวลาว่าง ${free.length} ช่วง`, `${free.length} free times`) : errText(free));
};

/* ---------- drawing ---------- */
const pick = (act, k, on, html, cls = '') => `<button type="button" class="${cls}" data-act="${act}" data-k="${esc(k)}" aria-pressed="${on}">${html}</button>`;
const LATE = () => `<div class="warn">⏰ ${L('เพื่อให้ทุกท่านได้รับบริการตรงเวลา ห้ามมาสายเกิน 10 นาทีค่ะ', 'So that everyone is served on time, please do not arrive more than 10 minutes late.')}</div>`;
const cancelBtn = b => `<button type="button" class="ghost" data-act="ask" data-k="${b.id}" ${b.canCancel ? '' : 'disabled'}>${b.canCancel ? L('ยกเลิกคิวนี้', 'Cancel this booking') : L(`ยกเลิกเองได้${cutoff()}เท่านั้น กรุณาทักแชทหรือโทรหาร้าน`, `You can cancel ${cutoff()}. Please chat with or call the shop.`)}</button>`;
const head = () => `<header>${screen === 'mine' ? `<button type="button" class="left" data-act="go" data-k="book">‹ ${L('จองคิว', 'Book')}</button>` : `<button type="button" class="left" data-act="go" data-k="mine">${L('คิวของฉัน', 'My bookings')}</button>`}
  <button type="button" class="right" data-act="lang" lang="${L('en', 'th')}">${L('English', 'ภาษาไทย')}</button>${LEAF('')}${LEAF('r')}<div class="logo">sōna</div><div class="tag">— hair wash &amp; blow dry —</div></header>`;

const ptsBox = choose => {
  const { have, free, reward } = H.points, ok = service(F.service).pointsOk, dots = Math.max(0, Math.min(free, reward));
  const names = H.services.filter(s => s.active && s.pointsOk).map(nm).map(esc).join(L(' และ ', ' or '));
  return `<div class="pts" id="pts"><div class="star" aria-hidden="true">★</div><div><b>${L(`แต้มสะสม ${free} แต้ม`, `${free} point${free === 1 ? '' : 's'}`)}</b><div class="dots" aria-hidden="true">${'●'.repeat(dots)}${'○'.repeat(reward - dots)}</div>
    <div class="small">${free < reward ? L(`อีก ${reward - free} แต้ม ได้สระฟรี 1 ครั้ง`, `${reward - free} more for a free wash`) : !choose || ok ? L('ครบแล้ว ใช้สระฟรีได้เลย', 'You have a free wash') : L('ใช้ได้กับ ', 'For ') + names}${have > free ? `<br>${L(`กันไว้ ${have - free} แต้มสำหรับคิวฟรีที่จองแล้ว`, `${have - free} points are set aside for your free booking`)}` : ''}</div>
    ${choose && free >= reward && ok ? `<label class="add"><input type="checkbox" data-act="points" ${F.usePoints ? 'checked' : ''}><span>${L(`ใช้ ${reward} แต้ม สระฟรี`, `Use ${reward} points for a free wash`)}</span></label>` : ''}</div></div>`;
};
const careBox = (c, act) => `${Object.entries(CARE).map(([k, t]) => `<label class="add"><input type="checkbox" data-act="${act}" data-k="${k}" ${c.on.includes(k) ? 'checked' : ''}><span>${L(...t)}</span></label>`).join('')}
  ${c.on.includes('other') ? `<textarea rows="2" maxlength="150" data-note="${act}" aria-label="${L('รายละเอียดที่อยากให้ดูแล', 'What should we take care with?')}" placeholder="${L('เช่น มีแผลที่หนังศีรษะ หนังศีรษะแห้งหรือลอก', 'e.g. a wound on the scalp, dry or flaky scalp')}">${esc(c.note)}</textarea>` : ''}
  <p class="small muted">🔒 ${L('เห็นเฉพาะคนของร้าน ไม่แสดงในแชท · การติ๊กคือยินยอมให้ร้านใช้ข้อมูลนี้เตรียมการดูแล และเก็บไว้ 45 วันแล้วลบ แก้หรือถอนเองได้ก่อนเริ่มคิว ขอให้ร้านลบก่อนได้', 'Only the shop can see this. It is not shown in the chat. By ticking, you agree that the shop may use it to prepare for your visit and keep it for 45 days, then delete it. You can change or withdraw it before your visit starts, and ask the shop to delete it sooner.')}</p>`;
const careOf = b => b.care ? b.care.on.map(k => k === 'other' && b.care.note ? b.care.note : L(...CARE[k])).map(esc).join(' · ') : '';
const careBtn = b => b.waiting ? `<button type="button" class="ghost" data-act="careOpen" data-k="${b.id}">${b.care ? L('แก้การดูแลเป็นพิเศษ', 'Change special care') : L('ขอการดูแลเป็นพิเศษ', 'Ask for special care')}</button>` : '';

const mineScreen = () => `<h1 tabindex="-1">${L('คิวของฉัน', 'My bookings')}</h1>${ptsBox(false)}${H.bookings.map(b => `<div class="ticket"><h2><span>${b.code}</span><span class="pill ${b.status}">${L(...STATUS[b.status])}</span></h2>
  <div><b>${when(b)}</b> · ${esc(nm(branch(b.branch)))}</div><div class="small">${items(b)} · ${cost(b)}</div>${b.care ? `<div class="small">🧤 ${L('ดูแลเป็นพิเศษ', 'Special care')}: ${careOf(b)}</div>` : ''}${careBtn(b)}${b.waiting ? cancelBtn(b) : ''}${['inprog', 'awaitpay'].includes(b.status) && b.priceSatang ? `<div class="small">${L('ถ้าโอนเงิน ส่งรูปสลิปในแชท LINE ของร้าน ระบบจะตรวจและปิดคิวให้เอง', 'Paying by transfer? Send the slip in our LINE chat and we will close your booking.')}</div>` : ''}</div>`).join('') || `<p class="muted">${L('ยังไม่มีคิว', 'No bookings yet')}</p>`}`;

const doneScreen = b => `<div class="done"><div class="tick" aria-hidden="true">✓</div><h1 tabindex="-1">${L('จองคิวสำเร็จ', 'Booking confirmed')}</h1></div>
  <div class="ticket done"><div class="small muted">${L('รหัสจอง', 'Booking code')}</div><div class="code">${b.code}</div><b>${when(b)}</b>
    <div class="small">${L('สาขา', '')}${esc(nm(branch(b.branch)))} · ${items(b)}</div>
    ${b.care ? `<div class="small">🧤 ${L('แจ้งร้านเรื่องดูแลเป็นพิเศษแล้ว', 'The shop knows about your special care')}</div>` : ''}
    <div class="small muted">${b.usePoints ? cost(b).split(' · ')[0] + (b.priceSatang ? ' · ' : '') : ''}${b.priceSatang ? L(`ชำระที่ร้าน ${baht(b.priceSatang)} (เงินสดหรือโอน)`, `Pay ${baht(b.priceSatang)} at the shop (cash or Thai bank transfer)`) : L(' · ไม่ต้องชำระเงิน', ' · nothing to pay')}</div></div>
  ${LATE()}<p class="small muted">${L(`ถ้ามาไม่ได้ ยกเลิกได้${cutoff()} ที่นี่หรือที่ "คิวของฉัน"`, `If you can't come, cancel ${cutoff()} here or under "My bookings".`)}</p>
  <button type="button" class="primary" data-act="go" data-k="mine">${L('ดูคิวของฉัน', 'See my bookings')}</button>${cancelBtn(b)}`;

const heldScreen = b => `<h1 tabindex="-1">${L('มีคิวที่จองไว้แล้ว', 'You already have a booking')}</h1>
  <div class="ticket done"><div class="code">${b.code}</div><b>${when(b)}</b><div class="small">${L('สาขา', '')}${esc(nm(branch(b.branch)))} · ${items(b)}</div></div>
  <p class="small muted">${L(`จองได้ครั้งละ 1 คิว ถ้าอยากเปลี่ยนวันหรือเวลา ให้ยกเลิกคิวนี้ก่อนแล้วจองใหม่ ยกเลิกเองได้${cutoff()}`, `You can hold one booking at a time. To change the day or time, cancel this one and book again. You can cancel ${cutoff()}.`)}</p>
  <button type="button" class="primary" data-act="go" data-k="mine">${L('ดูคิวของฉัน', 'See my bookings')}</button>${cancelBtn(b)}`;

const bookScreen = () => `<section><h2>1. ${L('เลือกสาขา', 'Branch')}</h2><div class="brs">${H.branches.map(b => pick('branch', b.id, F.branch === b.id, `<b>${esc(nm(b))}</b><br><span class="small muted">${hm(b.open)}–${hm(b.close)}</span>`)).join('')}</div></section>
  <section><h2>2. ${L('เลือกบริการ', 'Service')}</h2><div class="svcs">${H.services.filter(s => s.active).map(s => pick('service', s.id, F.service === s.id, `<span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">${ABOUT[s.id]?.[1] ?? ''}</svg></span><span class="tx"><span class="nm">${esc(nm(s))}</span><br><span class="small muted">${ABOUT[s.id] ? L(...ABOUT[s.id][0]) : ''}</span></span><span class="p">${baht(s.priceSatang)}</span>`, 'svc')).join('')}</div></section>
  ${sold(service(F.service)).length ? `<section><h2><span>3. <span class="tagpill">ADD-ON</span> ${L('บริการเสริม', 'Extras')}</span></h2><div class="card">${sold(service(F.service)).map(a => `<label class="add"><input type="checkbox" data-act="addon" data-k="${esc(a.id)}" ${F.addons.includes(a.id) ? 'checked' : ''}><span>${esc(nm(a))}</span><span class="lead"></span><span class="r">+${baht(a.priceSatang)}</span></label>`).join('')}</div></section>` : ''}
  ${ptsBox(true)}
  <section><h2>4. ${L('เลือกวัน', 'Day')}</h2><div class="days">${[0, 1, 2, 3, 4, 5, 6].map(n => addDays(H.today, n)).map((d, n) => pick('day', d, F.day === d, `${n ? dayPart(d, { weekday: 'short' }) : L('วันนี้', 'Today')}<br><b>${dayPart(d, { day: 'numeric' })}</b>`)).join('')}</div></section>
  <section><h2><span>5. ${L('เลือกเวลา', 'Time')}</span><span class="small muted">${L('คิวละ 1 ชั่วโมง รวม Add-on', '1 hour, add-ons included')}</span></h2><div id="times"></div></section>
  <label class="field">${L('ชื่อ (จาก LINE)', 'Name (from LINE)')}<input data-f="name" maxlength="60" autocomplete="name" value="${esc(F.name)}"></label>
  <label class="field">${L('เบอร์โทร (ให้ร้านติดต่อเรื่องคิว)', 'Phone (so the shop can reach you)')}<input data-f="phone" type="tel" maxlength="30" autocomplete="tel" placeholder="08x-xxx-xxxx" value="${esc(F.phone)}"><span class="muted">${L('เบอร์ต่างประเทศ ขึ้นต้นด้วย + และรหัสประเทศ', 'Non-Thai number: start with + and the country code')}</span></label>
  <section><h2><span>${L('ขอการดูแลเป็นพิเศษ', 'Special care')} <span class="small muted">${L('(ถ้ามี)', '(optional)')}</span></span></h2><div class="card care" id="care">${careBox(F.care, 'care')}</div></section>
  ${LATE()}<div class="warn">⚠ ${L('ไม่รับสระผมต่อทุกรูปแบบ · เพื่อสุขอนามัยของลูกค้าทุกท่าน', 'We do not wash hair extensions of any kind, for hygiene reasons')}</div>
  <div id="sum"></div>`;

const timesHtml = () => {
  const b = branch(F.branch), all = [];
  if (b.paused) return `<div class="warn">${errText('online_paused')}</div>`;
  if (free === null) return `<p class="muted">${L('กำลังเช็กเวลาว่าง…', 'Checking free times…')}</p>`;
  if (!Array.isArray(free)) return `<div class="warn">${errText(free)}</div><button type="button" class="ghost" data-act="retry">${L('ลองอีกครั้ง', 'Try again')}</button>`;
  for (let t = b.open; t + 60 <= b.close; t += 30) all.push(t);
  return `${free.length ? '' : `<p class="warn">${L('วันที่เลือกไม่มีเวลาว่างแล้ว ลองเลือกวันอื่น', 'No free times on this day. Please try another day.')}</p>`}
    <div class="slots">${all.map(t => `<button type="button" data-act="start" data-k="${t}" aria-pressed="${F.start === t}" ${free.includes(t) ? '' : 'disabled'}>${hm(t)}</button>`).join('')}</div>
    <p class="small muted">${L('ช่วงที่ขีดฆ่า = คิวเต็ม เลยเวลาแล้ว หรือไม่มีช่างเข้ากะ', 'Crossed out = full, already past, or no stylist on duty')}</p>`;
};
const drawTimes = () => { if ($('#times')) { keepFocus(() => { $('#times').innerHTML = timesHtml(); }); drawSum(); } };
const missing = () => branch(F.branch).paused ? L('ปิดรับจองออนไลน์ชั่วคราว', 'Online booking is paused') : F.start === null ? L('เลือกเวลาก่อน', 'Pick a time first') : !F.name.trim() ? L('ใส่ชื่อก่อน', 'Enter your name first') : !phoneOk(F.phone) ? L('ใส่เบอร์โทรก่อน', 'Enter your phone number first') : '';
const drawSum = () => {
  if (!$('#sum')) return;
  keepFocus(() => { $('#sum').innerHTML = `<div class="sum"><span>${F.start === null ? L('ยังไม่ได้เลือกเวลา', 'No time picked yet') : `${dayText(F.day)} · ${hm(F.start)}`}<br><span class="small muted">${esc(nm(branch(F.branch)))} · ${L('1 ชั่วโมง', '1 hour')}</span></span><span class="p">${baht(total())}</span></div>
    <button type="button" class="primary" style="margin-top:10px" data-act="book" ${busy ? 'aria-disabled="true"' : missing() ? 'disabled' : ''}>${busy ? L('กำลังจอง…', 'Booking…') : missing() || L('ยืนยันการจอง', 'Confirm booking')}</button>`; });
};
// redrawing replaces the button that was just pressed; put a keyboard or screen-reader user back on it
const keepFocus = draw => { const a = document.activeElement?.dataset ?? {}; draw(); if (a.act) document.querySelector(`[data-act="${a.act}"]${a.k ? `[data-k="${CSS.escape(a.k)}"]` : ''}`)?.focus({ preventScroll: true }); };
const draw = fresh => {
  document.documentElement.lang = lang;
  const held = H.bookings.find(b => b.waiting);
  keepFocus(() => { $('#app').innerHTML = head() + `<main>${screen === 'mine' ? mineScreen() : screen === 'done' ? doneScreen(last) : held ? heldScreen(held) : bookScreen()}</main>`; });
  if ($('#times')) { $('#times').innerHTML = timesHtml(); drawSum(); }
  if (fresh) { scrollTo(0, 0); $('main h1')?.focus({ preventScroll: true }); } // a screen reader reads the new heading
};
const say = text => { $('#say').textContent = text; };
const toast = text => { $('#toast').textContent = text; clearTimeout(toast.t); toast.t = setTimeout(() => { $('#toast').textContent = ''; }, 6000); };
const fail = code => { $('#app').innerHTML = `<main><div class="warn">${errText(code)}</div><button type="button" class="primary" data-act="open">${L('ลองอีกครั้ง', 'Try again')}</button></main>`; };

/* ---------- actions ---------- */
const open = async (to = 'book') => {
  const mine = ++visit;
  $('main').style.opacity = .5;
  try { if (!await loadHome()) return; } catch (e) { return mine === visit && fail(e.code); }
  screen = to; draw(true);
  if ($('#times')) loadTimes();
};
const booked = b => {
  sent = null; busy = false; F.start = null;
  F.usePoints = false; F.care = { on: [], note: '' };
  if (b.status === 'booked') { last = b; screen = 'done'; (async () => tell(`${L('จองคิว', 'Book')} ${b.code}`))().catch(() => {}); } else screen = 'mine'; // resent after it was cancelled elsewhere
  draw(true);
};
const book = async () => {
  if (busy || missing()) return;
  const wish = { branch: F.branch, service: F.service, addons: [...F.addons].sort(), day: F.day, start: F.start, name: F.name.trim(), phone: F.phone, priceSatang: total(), usePoints: usePoints(), care: careSent(F.care) };
  if (JSON.stringify(sent?.wish) !== JSON.stringify(wish)) sent = { id: crypto.randomUUID(), wish };
  busy = true; visit++; $('main').style.opacity = ''; drawSum();
  try {
    const b = await call('POST', '/bookings', { requestId: sent.id, lang, ...wish });
    H.bookings = [b, ...H.bookings.filter(x => x.id !== b.id)];
    booked(b);
  } catch ({ code, unsure }) {
    if (unsure) { // it may have gone through: look, and if that fails too keep the picked time so pressing again resends the same request
      const known = H.bookings.map(b => b.id), got = await loadHome().catch(() => false);
      const b = got && H.bookings.find(b => b.waiting && !known.includes(b.id));
      if (b) return booked(b);
      busy = false; toast(errText(code)); return drawSum();
    }
    busy = false;
    sent = null;
    if (['already_booked', 'online_paused', 'menu_changed', 'bad_service', 'bad_addon', 'few_points'].includes(code)) await loadHome().catch(() => {});
    if (code === 'already_booked' && H.bookings.some(b => b.waiting)) return draw(true); // their own booking explains itself
    toast(errText(code === 'bad_service' || code === 'bad_addon' ? 'menu_changed' : code));
    draw(); if ($('#times')) loadTimes();
  }
};
const cancel = async id => {
  sent = null; // booking the same time again is a new request
  try { await call('POST', `/bookings/${id}/cancel`); } catch ({ code }) { toast(errText(code === 'too_late' ? 'cannot_cancel' : code)); }
  open('mine');
};
const ask = id => {
  const b = H.bookings.find(x => x.id === id);
  $('#ask').innerHTML = `<form method="dialog"><h1 id="askT">${L('ยกเลิกคิว', 'Cancel booking')} ${b.code}?</h1><p>${when(b)} · ${L('ช่วงเวลานี้จะเปิดให้คนอื่นจองทันที', 'This time opens to other customers right away.')}</p>
    <button class="primary" value="yes">${L('ยืนยันยกเลิก', 'Yes, cancel')}</button><button class="ghost" value="">${L('ไม่ยกเลิก', 'Keep it')}</button></form>`;
  $('#ask').returnValue = '';
  $('#ask').onclose = () => { if ($('#ask').returnValue === 'yes') cancel(id); };
  $('#ask').showModal();
};
const careOpen = id => { const b = H.bookings.find(x => x.id === id); editing = { id, on: [...b.care?.on ?? []], note: b.care?.note ?? '' }; careAsk(); $('#ask').showModal(); };
const careAsk = error => {
  $('#ask').innerHTML = `<form method="dialog"><h1 id="askT">${L('การดูแลเป็นพิเศษ', 'Special care')}</h1>${error ? `<div class="warn" role="alert">${errText(error)}</div>` : ''}<div id="careE">${careBox(editing, 'careE')}</div>
    <button class="primary" value="yes">${L('บันทึก', 'Save')}</button><button class="ghost" value="">${L('ปิด', 'Close')}</button></form>`;
  $('#ask').returnValue = '';
  $('#ask').onclose = () => { const c = editing; editing = null; if ($('#ask').returnValue === 'yes') saveCare(c); };
};
const saveCare = async c => {
  const { id } = c;
  try { const b = await call('POST', `/bookings/${id}/care`, { care: careSent(c) }); H.bookings = H.bookings.map(x => x.id === id ? b : x); draw(); say(L('บันทึกแล้ว', 'Saved')); }
  catch ({ code }) {
    if (code === 'changed' || code === 'not_found') { toast(errText('changed')); return open('mine'); }
    editing = c; careAsk(code); $('#ask').showModal(); // what they wrote is still there to send again
  }
};
// ticking "other" brings the note; the rest of the page stays as it is
const redrawCare = (sel, c, act) => { keepFocus(() => { $(sel).innerHTML = careBox(c, act); }); };
const ACT = {
  points: () => { F.usePoints = !F.usePoints; drawSum(); }, careOpen,
  care: k => { F.care.on = toggled(F.care.on, k); redrawCare('#care', F.care, 'care'); }, careE: k => { editing.on = toggled(editing.on, k); redrawCare('#careE', editing, 'careE'); },
  open: () => open(), retry: loadTimes, book, ask,
  go: to => open(to),
  lang: () => { lang = L('en', 'th'); store.set('lang', lang); draw(); },
  branch: k => { F.branch = k; F.start = null; draw(); loadTimes(); },
  day: k => { F.day = k; F.start = null; draw(); loadTimes(); },
  service: k => { F.service = k; F.addons = F.addons.filter(id => sold(service(k)).some(a => a.id === id)); draw(); },
  addon: k => { F.addons = toggled(F.addons, k); drawSum(); },
  start: k => { F.start = +k; drawTimes(); },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (busy && e.target.closest('label')) e.preventDefault(); // a tick made while the booking is on its way would show but not count
  if (el && !el.disabled && !busy) ACT[el.dataset.act](el.dataset.k);
});
document.addEventListener('input', e => { const n = e.target.dataset.note; if (n) (n === 'care' ? F.care : editing).note = e.target.value; if (e.target.dataset.f) { F[e.target.dataset.f] = e.target.value; drawSum(); } });
// a page left open overnight still says yesterday is today
document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy && H && new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10) !== H.today) open(screen); });
open(/view(=|%3D)mine/i.test(location.search) ? 'mine' : 'book'); // the "my bookings" button in the LINE menu; LIFF may hand the address over encoded
