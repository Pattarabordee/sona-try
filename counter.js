import { esc, store, hm, baht, addDays, phoneOk, shownPhone, dayPart, CARE, careSent, toggled } from './shared.js';
import { $, SLIP, makeSession, loginForm, btn, h2, shut, runs, keepFocus, toast, careList } from './desk.js';
const who = makeSession('session', '/counter'), { call } = who;
const dayText = day => dayPart(day, 'th-TH', { weekday: 'short', day: 'numeric', month: 'short' });

const STATUS = { booked: 'รอรับบริการ', inprog: 'กำลังทำ', awaitpay: 'รอตรวจสลิป', done: 'เสร็จสิ้น', noshow: 'ไม่มาตามนัด', cancelled: 'ยกเลิก' };
const SRC = { line: 'LINE', walkin: 'Walk-in', phone: 'โทร / แชท' };
const ERR = {
  offline: 'เชื่อมต่อไม่ได้ ยังไม่แน่ว่าบันทึกแล้วหรือไม่ เช็กเน็ตแล้วกดอีกครั้งได้ ระบบไม่บันทึกซ้ำ',
  slot_taken: 'ช่วงเวลานี้เพิ่งเต็ม กรุณาเลือกใหม่', too_late: 'เลยเวลานี้ไปแล้ว กรุณาเลือกใหม่',
  menu_changed: 'เมนูหรือราคาเพิ่งเปลี่ยน กรุณาเช็กยอดแล้วกดใหม่', price_changed: 'ยอดของคิวนี้เพิ่งเปลี่ยน กรุณาเช็กแล้วกดใหม่',
  bad_service: 'บริการนี้ปิดขายแล้ว กรุณาเลือกใหม่', bad_addon: 'Add-on นี้ปิดขายแล้ว กรุณาเลือกใหม่', bad_phone: 'เบอร์โทรไม่ถูกต้อง กรุณาเช็กอีกครั้ง',
  changed: 'สถานะคิวนี้เพิ่งเปลี่ยน กรุณาดูรายการใหม่', staff_busy: 'ช่างคนนี้ยังมีคิวที่กำลังทำอยู่ ปิดคิวนั้นก่อน', bad_day: 'คิวนี้ไม่ใช่ของวันนี้แล้ว กรุณาดูรายการใหม่', too_early: 'ยังไม่ถึงเวลานัด กด "ไม่มา" ไม่ได้',
  few_points: 'แต้มไม่พอ กรุณาดูแต้มล่าสุด', no_points_here: 'บริการนี้ใช้แต้มไม่ได้', moved_already: 'ลูกค้าคนนี้ย้ายแต้มไปแล้ว แก้ได้เฉพาะในวันที่ย้าย', moved_on_phone: 'เบอร์นี้ย้ายแต้มจากบัตรเดิมไปแล้ว ถ้าเป็นบัตรใบเดียวกันให้กดรวมแต้ม ถ้าเป็นบัตรของคนอื่นที่ใช้เบอร์ร่วมกัน อย่ากดรวม ให้ลูกค้าจองครั้งหน้าด้วยเบอร์ของตัวเองแล้วค่อยย้ายแต้ม', phone_linked: 'เบอร์นี้ผูกกับ LINE ของคนอื่นแล้ว', not_allowed: 'เจ้าของร้านปิดการยืนยันเงินโอนโดยพนักงานไว้',
  phone_held: 'ยังไม่ได้บันทึก เบอร์นี้มีคิวอยู่แล้ว', no_device: 'บัญชีนี้ยังไม่ได้ผูกกับสาขา กรุณาติดต่อผู้ดูแลระบบ', bad_login: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง', ...SLIP,
};
const errText = code => ERR[code] ?? 'ระบบขัดข้อง กรุณาลองอีกครั้ง';

/* ---------- state ---------- */
let D = null;              // the day on screen, as the server last sent it
let day = null;            // the day picked at the top; null = today, so the screen moves on by itself after midnight
let mode = 'list', offline = false, busy = false;
let asked = 0, waiting = 0, drawn = '', shown = ''; // newest request; how many are out; what page and sheet show now, to leave them alone when nothing changed
let sheet = null;          // the open sheet: a function that draws it from D, so it is never older than the list behind it
let draft = null;          // walk-in, phone booking or edit being filled in

const load = async () => {
  const mine = ++asked; waiting++;
  try {
    const got = await call('GET', '/day' + (day ? '?day=' + day : ''));
    if (mine !== asked) return;
    D = got; offline = false;
    if (day && day <= D.today) { const past = day < D.today; day = null; if (past) return load(); }
    announce(); money(); if (draft?.failed) loadFree();
  } catch (e) {
    if (mine !== asked) return;
    if (e.code === 'unauthorized' || e.code === 'no_device') { D = null; who.forget(); $('#sheet').close(); return login(e.code === 'no_device' ? e.code : ''); }
    offline = true; // keep the last list on screen: the shop still has customers to serve
    if (D && (day ?? D.today) !== D.day) { day = D.day === D.today ? null : D.day; drawn = ''; } // the picker goes back to the day the list is from
  } finally { waiting--; }
  draw();
};
// new LINE bookings since the bell was last pressed
const seen = () => Number(store.get('seen') ?? -1);
const unread = () => D.news.filter(b => b.n > seen());
let told = 0;
const announce = () => {
  const top = D.news[0]?.n ?? 0;
  if (seen() < 0) { store.set('seen', top); told = top; }
  told ||= seen();
  const fresh = D.news.filter(b => b.n > told);
  if (fresh.length) { told = top; toast(`🔔 คิวใหม่จาก LINE ${fresh.length > 1 ? fresh.length + ' คิว' : `${dayText(fresh[0].day)} ${hm(fresh[0].start)} · ${fresh[0].name}`}`); }
};

// transfers that came in since the last look: a soft two-note chime and no spoken amount, so the shop stays quiet
let heard = null, fresh = [], audio;
document.addEventListener('click', () => { audio ??= new AudioContext(); audio.resume(); }); // an iPad plays nothing before the first touch
const chime = () => {
  if (audio?.state !== 'running') return;
  [[880, 0], [1175, .16]].forEach(([hz, wait]) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + wait;
    o.frequency.value = hz; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.12, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .5);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .5);
  });
};
const money = () => {
  fresh = heard ? D.paidIn.filter(p => !p.byStaff && !heard.has(p.id)) : []; heard = new Set(D.paidIn.map(p => p.id));
  if (fresh.length) { chime(); toast(`✓ เงินโอนเข้า ${fresh.map(p => `${baht(p.satang)} ${p.name}`).join(' · ')}`); }
};

/* ---------- drawing ---------- */
const service = id => D.services.find(s => s.id === id);
const items = b => { const s = service(b.service); return [s, ...s.addons.filter(a => b.addons.includes(a.id))].map(x => esc(x.name_th)).join(' + '); };
const find = id => [...D.bookings, ...D.left].find(b => b.id === id);
const tel = b => `<a class="tel small" href="tel:${esc(shownPhone(b.phone))}">${esc(shownPhone(b.phone))}</a>`;
const src = b => `<span class="src ${b.channel}">${SRC[b.channel]}</span>`;
const pill = b => `<span class="pill ${b.status}">${STATUS[b.status]}</span>${b.staffName ? ` <span class="muted">${esc(b.staffName)}</span>` : ''}`;
const isToday = () => D.day === D.today;

const acts = b => ({
  booked: (isToday() ? btn('start', 'เริ่มทำ', 'btn big', { id: b.id }) : '') + `<span class="stk">${btn('edit', 'แก้รายการ', 'btn', { id: b.id })}${btn('drop', isToday() ? 'ยกเลิก / ไม่มา' : 'ยกเลิก', 'btn no', { id: b.id })}</span>`,
  inprog: `<span class="stk">${btn('edit', 'แก้รายการ', 'btn', { id: b.id })}${b.day === D.today ? btn('undo', 'กดเริ่มผิด', 'btn', { id: b.id }) : ''}</span>` + btn('pay', 'รับเงิน', 'btn big', { id: b.id }),
  awaitpay: btn('move', 'จ่ายเงินสดแทน', 'btn', { id: b.id, to: 'cash', price: b.priceSatang }) + btn('scan', 'สแกนสลิป', 'btn big', { id: b.id }),
}[b.status] ?? (b.paid ? `<span class="small muted">${b.paid === 'points' ? `ใช้ ${D.branch.reward} แต้ม` : `${b.paid === 'cash' ? 'เงินสด' : 'โอน'} ${baht(b.priceSatang)}`}</span>` : ''));
const refused = b => b.refused ? `<div class="small bad">✗ ${b.refused.why === 'slip_amount' ? `ยอดไม่ตรง (โอน ${baht(b.refused.amount)} ต้องจ่าย ${baht(b.refused.price)})` : errText(b.refused.why)}</div>` : '';
const cost = b => (b.usePoints ? '★ สระฟรี ' : '') + baht(b.priceSatang);
const tags = b => (b.care ? btn('care', '🧤 ดูแลพิเศษ', 'tag hand', { id: b.id }) + ' ' : '') + (['noshow', 'cancelled'].includes(b.status) ? '' : btn('points', `★ ${b.points.have} แต้ม`, 'tag', { id: b.id }));
const confirmed = b => b.status === 'booked' && b.confirmed ? ' <span class="pill inprog">✓ ลูกค้ายืนยันแล้ว</span>' : '';
const HOW = { inprog: { line: 'ถ้าโอน ระบบปิดคิวเองเมื่อลูกค้าส่งสลิปใน LINE' }, awaitpay: { line: 'รอลูกค้าส่งสลิปในแชท LINE', walkin: 'สแกนสลิปจากมือถือลูกค้า', phone: 'สแกนสลิปจากมือถือลูกค้า' } };

const working = t => D.staff.filter(s => s.onDuty && s.from <= t && t < s.to && !(s.breakMin !== null && s.breakMin <= t && t < s.breakMin + 60)).length;

const rows = list => list.map(b => `<div class="q ${b.status} ${['done', 'noshow', 'cancelled'].includes(b.status) ? 'over' : ''}">
  <div><div class="t">${hm(b.start)}</div>${b.day < D.today ? `<div class="small">${dayText(b.day)}</div>` : ''}<div class="small muted">ถึง ${hm(b.start + 60)}</div></div>
  <div><div><b>${esc(b.name)}</b> ${src(b)} ${tel(b)} ${tags(b)}</div><div class="small muted">${b.code} · ${items(b)} · ${cost(b)}</div>
    <div class="small">${pill(b)}${confirmed(b)}${b.priceSatang && HOW[b.status]?.[b.channel] ? ` <span class="muted">· ${HOW[b.status][b.channel]}</span>` : ''}</div>${refused(b)}</div>
  <div class="act">${acts(b)}</div></div>`).join('');

// overlapping queues share the width side by side
const calView = () => {
  const { open, close } = D.branch, PX = 1.6, list = D.bookings.filter(b => b.status !== 'cancelled'), pos = new Map();
  let group = [], lanes = [], end = -1;
  const flush = () => group.forEach(b => { pos.get(b).n = lanes.length; });
  for (const b of list) {
    if (b.start >= end) { flush(); group = []; lanes = []; }
    let l = lanes.findIndex(e => e <= b.start); if (l < 0) l = lanes.length;
    lanes[l] = b.start + 60; end = Math.max(end, b.start + 60); group.push(b); pos.set(b, { l, n: 1 });
  }
  flush();
  const hours = []; for (let h = Math.ceil(open / 60) * 60; h < close; h += 60) hours.push(h);
  return `<div class="cal" style="height:${(close - open) * PX}px">${hours.map(h => `<div class="ch" style="top:${(h - open) * PX}px"><span>${hm(h)}</span></div>`).join('')}
    ${isToday() && D.now > open && D.now < close ? `<div class="cnow" style="top:${(D.now - open) * PX}px"></div>` : ''}
    ${list.map(b => { const p = pos.get(b); return `<button type="button" class="cb ${b.status}" data-act="open" data-id="${b.id}" style="top:${(b.start - open) * PX}px;height:${60 * PX - 2}px;left:calc(${p.l / p.n * 100}% + 2px);width:calc(${100 / p.n}% - 4px)"><b>${b.care ? '<span role="img" aria-label="ดูแลพิเศษ">🧤</span> ' : ''}${hm(b.start)} ${esc(b.name)}</b><span>${items(b)}</span><span>${STATUS[b.status]}${b.staffName ? ' · ' + esc(b.staffName) : ''}</span></button>`; }).join('')}</div>`;
};

const page = () => {
  const n = unread().length, live = D.bookings.filter(b => b.status !== 'cancelled' && b.status !== 'noshow'), title = isToday() ? 'วันนี้' : ' ' + dayText(D.day);
  const risk = D.risk.reduce((out, t) => { const l = out.at(-1); if (l && l[1] >= t) l[1] = t + 60; else out.push([t, t + 60]); return out; }, []);
  return `<header class="top"><h1 class="logo">sōna</h1><b>สาขา${esc(D.branch.name)}</b>
      <select data-act="day" aria-label="วันที่แสดง">${[0, 1, 2, 3, 4, 5, 6].map(i => addDays(D.today, i)).map((d, i) => `<option value="${d}" ${d === D.day ? 'selected' : ''}>${i ? '' : 'วันนี้ '}${dayText(d)} · ${D.counts[d] ?? 0} คิว</option>`).join('')}</select>
      <span class="muted small" id="clock"></span>
      <span class="kview">${[['list', '☰ รายการ'], ['cal', '📅 ปฏิทิน']].map(([k, t]) => `<button type="button" data-act="mode" data-k="${k}" aria-pressed="${mode === k}">${t}</button>`).join('')}</span>
      <button type="button" class="bell" data-act="bell" aria-label="คิวใหม่จาก LINE ${n} คิว">🔔 ${n ? `<span class="badge">${n}</span>` : ''}</button></header>
    <div class="grid"><div class="side">
      <div class="card"><h3>พนักงาน${title}</h3><div class="chips">${D.staff.map(s => `<button type="button" class="chip ${s.onDuty ? 'on' : ''}" data-act="staff" data-id="${s.id}">${s.onDuty ? '✓ ' : ''}${esc(s.name)}<small>${s.onDuty ? `${hm(s.from)}–${hm(s.to)}` : s.weekly ? 'ไม่อยู่' : 'ไม่มีกะ'}</small></button>`).join('')}</div>
        <div style="margin-top:8px">${runs(D.branch.open, D.branch.close, working).map(([a, b, c]) => `<div class="row small"><span>${hm(a)}–${hm(b)}</span><b>รับได้ ชม. ละ ${c} คน</b></div>`).join('') || '<p class="small">ไม่มีคนเข้ากะ รับคิวไม่ได้</p>'}</div>
        <p class="small muted" style="margin-top:6px">ถ้าใครลา หรือเรียกสแปร์มาแทน แตะที่ชื่อ</p></div>
      ${btn('add', '+ ลูกค้า Walk-in', 'primary', { k: 'walkin' })}${btn('add', '+ จองทางโทร / แชท', 'primary blue', { k: 'phone' })}
      <div class="card" id="paidIn"><h3>เงินโอนเข้าวันนี้</h3>${D.paidIn.slice(0, 4).map(p => `<div class="row small ${fresh.some(f => f.id === p.id) ? 'fresh' : ''}"><span>${p.at} · ${esc(p.name)}</span><b class="${p.byStaff ? '' : 'ok'}">${p.byStaff ? 'พนักงานยืนยัน' : '✓'} ${baht(p.satang)}</b></div>`).join('') || '<p class="small muted">ยังไม่มี</p>'}
        ${D.paidIn.length ? `<div class="row small"><span>รวม ${D.paidIn.length} คิว</span><b>${baht(D.paidIn.reduce((n, p) => n + p.satang, 0))}</b></div>` : ''}</div>
      <div class="card"><h3>สรุป${title}</h3>${Object.keys(STATUS).map(k => [k, D.bookings.filter(b => b.status === k).length]).filter(x => x[1]).map(([k, c]) => `<div class="row small"><span class="pill ${k}">${STATUS[k]}</span><b>${c}</b></div>`).join('') || '<p class="small muted">ยังไม่มีคิว</p>'}
        <h3 style="margin-top:12px">ลูกค้ามาจากทางไหน</h3>${Object.keys(SRC).map(k => `<div class="row small"><span class="src ${k}">${SRC[k]}</span><b>${live.filter(b => b.channel === k).length} คิว</b></div>`).join('')}</div>
      ${btn('logout', 'ออกจากระบบ', 'ghost small')}
    </div><main>
      ${offline ? `<div class="warn" role="status">⚠️ เชื่อมต่อไม่ได้ นี่คือรายการล่าสุดเมื่อ ${hm(D.now)} น. ระบบกำลังลองใหม่เอง</div>` : ''}
      ${D.branch.paused ? '<div class="warn">ร้านปิดรับจองออนไลน์อยู่ ลูกค้าจองผ่าน LINE ไม่ได้</div>' : ''}
      ${isToday() ? '' : `<div class="okbox">กำลังดูคิวล่วงหน้า <b>${dayText(D.day)}</b></div>`}
      ${risk.map(([a, b]) => `<div class="warn">⚠️ ช่วง <b>${hm(a)}–${hm(b)}</b> มีคิวมากกว่าพนักงานที่ทำได้ ระบบปิดรับจองช่วงนี้แล้ว กรุณาหาคนมาแทน หรือโทรขอเลื่อนเวลาลูกค้า</div>`).join('')}
      ${isToday() && D.left.length ? `<div class="warn">⚠️ คิวจากวันก่อนที่ยังไม่ปิด ${D.left.length} คิว ช่างที่มีคิว "กำลังทำ" ค้างอยู่จะเริ่มคิวใหม่ไม่ได้ กรุณารับเงินปิดคิวก่อน</div>${rows(D.left)}<hr>` : ''}
      ${mode === 'cal' ? calView() : rows(D.bookings) || '<div class="card muted">ยังไม่มีคิว</div>'}</main></div>`;
};
const draw = () => {
  if (!D) return offline && fail();
  const html = page();
  if (html !== drawn) { drawn = html; keepFocus($('#app'), () => { $('#app').innerHTML = html; }); }
  $('#clock').textContent = hm(D.now);
  if (sheet) show(sheet);
};
const fail = () => { drawn = ''; $('#app').innerHTML = `<div class="login"><div class="warn">เชื่อมต่อไม่ได้ กรุณาเช็กอินเทอร์เน็ต ระบบกำลังลองใหม่เอง</div>${btn('reload', 'ลองอีกครั้ง', 'primary')}</div>`; };
const login = code => {
  drawn = ''; sheet = null; heard = null; // the next login may be another branch
  $('#app').innerHTML = loginForm('เข้าสู่ระบบหน้าร้าน', 'อีเมลของสาขา', code && errText(code));
};
/* ---------- sheets ---------- */
const show = make => {
  sheet = make; const html = make(), el = $('#sheet'), inside = $('#sheetIn');
  if (!html) return close();
  if (html !== shown) { shown = html; keepFocus(inside, () => { inside.innerHTML = html; }); }
  if (!el.open) { el.showModal(); el.querySelector('h2').focus(); }
};
const close = () => { sheet = null; draft = null; $('#sheet').close(); };
$('#sheet').addEventListener('close', () => { // Esc too
  sheet = null; draft = null;
  const t = $('#sheet #toast:popover-open'); if (t) { document.body.append(t); t.showPopover(); } // the sheet must not take its message with it
});
const line = b => `<div class="small muted">${b.code} · ${hm(b.start)}–${hm(b.start + 60)} · ${items(b)} · ${cost(b)}</div>`;

const openSheet = id => () => { const b = find(id); return b && `${h2(`${esc(b.name)} ${src(b)}`)}${line(b)}<div class="small">${pill(b)}${confirmed(b)} ${tel(b)}</div><div>${tags(b)}</div><div class="act">${acts(b)}</div>${shut}`; };
const startSheet = id => () => {
  const b = find(id); if (b?.status !== 'booked') return;
  const on = D.staff.filter(s => s.onDuty), with_ = s => [...D.bookings, ...D.left].find(x => x.staffId === s.id && x.status === 'inprog');
  return `${h2(`ใครทำคิวนี้ · ${esc(b.name)}`)}${line(b)}${on.map(s => { const at = with_(s); return `<button type="button" class="primary" data-act="move" data-id="${id}" data-to="start" data-staff="${s.id}" ${at ? 'disabled' : ''}>${esc(s.name)}${at ? ` · กำลังทำ ${esc(at.name)}` : ''}</button>`; }).join('') || '<div class="warn" style="margin:0">วันนี้ยังไม่มีพนักงานเข้ากะ แตะชื่อพนักงานทางซ้ายเพื่อลงชื่อก่อน</div>'}${shut}`;
};
const dropSheet = id => () => {
  const b = find(id); if (b?.status !== 'booked') return;
  return `${h2(`${esc(b.name)} · ${hm(b.start)}`)}${line(b)}<p>ช่วงเวลานี้จะเปิดให้คนอื่นจองทันที${b.channel !== 'line' ? '' : b.day > D.today || b.day === D.today && b.start > D.now ? ' ถ้ากดยกเลิก ระบบจะส่งข้อความแจ้งลูกค้าใน LINE' : ' เลยเวลานัดแล้ว ระบบจะไม่ส่งข้อความแจ้งลูกค้า'}</p>${btn('move', b.channel === 'line' ? 'ยกเลิกคิว' : 'ลูกค้าแจ้งยกเลิก', 'primary', { id, to: 'cancel' })}
    ${isToday() && b.start <= D.now ? btn('move', 'ลูกค้าไม่มาตามนัด', 'primary red', { id, to: 'noshow' }) : ''}${shut}`;
};
const undoSheet = id => () => {
  const b = find(id); if (b?.status !== 'inprog') return;
  return `${h2(`กดเริ่มผิด · ${esc(b.name)}`)}${line(b)}<p>คิวนี้จะกลับไปรอรับบริการ และ ${esc(b.staffName)} จะว่างทันที</p>${btn('move', 'ย้อนเป็นรอรับบริการ', 'primary', { id, to: 'undo', staff: b.staffId })}${shut}`;
};
// the free wash, where it can be chosen or taken back
const useBtn = b => !['booked', 'inprog'].includes(b.status) || !service(b.service).pointsOk || !b.usePoints && b.points.free < D.branch.reward ? '' : btn('use', b.usePoints ? 'ไม่ใช้แต้มครั้งนี้' : `★ ใช้ ${D.branch.reward} แต้ม สระฟรี`, 'ghost', { id: b.id, k: b.usePoints ? 'off' : 'on' });
const paySheet = id => () => {
  const b = find(id); if (b?.status !== 'inprog') return;
  const { reward } = D.branch, { have } = b.points;
  if (!b.priceSatang) return `${h2(`ปิดคิว · ${esc(b.name)}`)}${line(b)}<div class="okbox" style="margin:0">ลูกค้าใช้แต้มสระฟรี ไม่มียอดต้องชำระ<br>★ ระบบตัด ${reward} แต้มให้เอง เหลือ ${have - reward} แต้ม</div>${btn('move', 'ปิดคิว (ใช้แต้ม)', 'primary', { id, to: 'cash', price: 0 })}${useBtn(b)}${shut}`;
  return `${h2(`รับเงิน · ${esc(b.name)}`)}<div class="sum"><span>${items(b)}</span><b>${baht(b.priceSatang)}</b></div>
    <div class="okbox" style="margin:0">★ ${b.usePoints ? `ใช้ ${reward} แต้มสระฟรี เก็บเฉพาะ Add-on` : `มี ${have} แต้ม ปิดคิวแล้วระบบบวกให้เองเป็น ${have + 1}`}</div>${useBtn(b)}
    <div class="half">${btn('move', '💵 เงินสด', 'pay', { id, to: 'cash', price: b.priceSatang })}${btn('move', '📲 โอน', 'pay', { id, to: 'transfer', price: b.priceSatang })}</div>
    <p class="small muted">${b.channel === 'line' ? 'ลูกค้าโอนแล้วส่งสลิปในแชท LINE ของร้านได้เลย ไม่ต้องกด "โอน" ระบบตรวจและปิดคิวให้เอง' : 'ลูกค้าไม่ได้จองทาง LINE กด "โอน" แล้วกด "สแกนสลิป" ถ่ายสลิปในมือถือลูกค้า'}</p>${shut}`;
};
const scanSheet = id => () => {
  const b = find(id); if (b?.status !== 'awaitpay') return;
  return `${h2(`สแกนสลิป · ${esc(b.name)}`)}<div class="sum"><span>ต้องได้รับ</span><b>${baht(b.priceSatang)}</b></div>${refused(b)}
    ${draft.checking ? '<div class="okbox" role="status" style="margin:0">กำลังตรวจกับธนาคาร…</div>' : `<label class="primary shoot">📷 ถ่ายรูปสลิป<input type="file" accept="image/*" capture="environment" data-act="slip" data-id="${id}"></label>`}
    <p class="small muted">ถ่ายหน้าจอมือถือลูกค้าให้เห็น QR บนสลิปชัด ๆ ระบบเช็กยอด บัญชีของสาขา เวลาโอน และสลิปซ้ำ</p>${D.branch.staffTransfer ? btn('sure', 'สลิปตรวจไม่ผ่าน แต่เงินเข้าแล้ว', 'ghost', { id }) : ''}${shut}`;
};
const sureSheet = id => () => {
  const b = find(id); if (b?.status !== 'awaitpay') return;
  return `${h2(`ยืนยันเงินโอนเอง · ${esc(b.name)}`)}<div class="warn" style="margin:0">เปิดแอปธนาคารของร้านดูก่อนว่ามีเงิน <b>${baht(b.priceSatang)}</b> เข้าจริง ระบบบันทึกว่าพนักงานเป็นคนยืนยัน และเจ้าของร้านเห็นรายการนี้</div>${btn('move', `เห็นเงินเข้า ${baht(b.priceSatang)} แล้ว ปิดคิว`, 'primary', { id, to: 'transferred', price: b.priceSatang })}${shut}`;
};
/* ---------- points and special care ---------- */
const pointsSheet = id => () => {
  const b = find(id); if (!b || ['noshow', 'cancelled'].includes(b.status)) return;
  const { have, free, moved, phone, linked } = b.points, held = have - free, open = !moved || moved.today, n = draft.moved ?? '';
  return `${h2(`★ แต้ม · ${esc(b.name)}`)}<div class="sum"><span>${b.channel === 'line' ? 'แต้มของบัญชี LINE นี้' : linked === false ? 'แต้มของบัญชี LINE ที่ผูกเบอร์นี้ไว้' : `แต้มของเบอร์ ${esc(shownPhone(b.phone))}`}</span><b>${have} แต้ม</b></div>
    <p class="small muted">${b.usePoints ? `คิวนี้ใช้ ${D.branch.reward} แต้มสระฟรี ระบบตัดแต้มตอนปิดคิว` : `ครบ ${D.branch.reward} แต้มสระฟรี 1 ครั้ง จ่ายเงิน 1 คิวได้ 1 แต้ม ระบบบวกให้เอง`}${held ? ` · กันไว้ ${held} แต้มสำหรับคิวฟรีอีกคิว` : ''}</p>${useBtn(b)}
    ${phone === null ? '' : `<div class="card" style="display:grid;gap:10px"><b>เบอร์ ${esc(shownPhone(b.phone))} ${phone ? `มี ${phone} แต้มจากหน้าร้าน` : 'ยังไม่ผูกกับ LINE นี้'}</b><p class="small muted">ลูกค้าพิมพ์เบอร์นี้เอง ก่อนรวมให้โทรเข้าเบอร์นี้แล้วดูว่าเครื่องลูกค้าดัง รวมแล้วแยกกลับไม่ได้</p>${btn('link', 'เช็กเบอร์แล้ว รวมแต้มเข้า LINE', 'ghost', { id })}</div>`}
    ${open ? `<div class="card" style="display:grid;gap:10px"><b>${moved ? `ย้ายจากบัตรเดิมแล้ว ${moved.n} แต้ม` : 'ย้ายแต้มจากบัตร LINE เดิม'}</b><p class="small muted">${moved ? 'ถ้าใส่ผิด แก้ได้ภายในวันนี้' : 'ให้ลูกค้าเปิดบัตรเดิมให้ดู แล้วใส่จำนวนแต้มที่เห็น ทำได้ครั้งเดียวต่อลูกค้า'}</p>
      <label class="field">จำนวนแต้มในบัตรเดิม<input type="text" inputmode="numeric" maxlength="3" autocomplete="off" data-f="moved" value="${esc(n)}"></label>
      <button type="button" class="primary" data-act="save-moved" data-id="${id}" ${/^\d{1,3}$/.test(n) && +n <= 200 && (moved || +n > 0) ? '' : 'disabled'}>${/^\d{1,3}$/.test(n) ? `บันทึก ${+n} แต้ม` : 'บันทึก'}</button></div>` : `<p class="small muted">ย้ายแต้มจากบัตรเดิมแล้ว ${moved.n} แต้ม</p>`}${shut}`;
};
const careBox = c => `<div class="card"><b>ขอการดูแลเป็นพิเศษ</b> <span class="small muted">(ถ้ามี)</span>${Object.entries(CARE).map(([k, [t]]) => `<label class="add"><input type="checkbox" data-f="care" data-k="${k}" value="${k}" ${c.on.includes(k) ? 'checked' : ''}>${t}</label>`).join('')}
    ${c.on.includes('other') ? `<textarea rows="2" maxlength="150" data-f="careNote" aria-label="รายละเอียดที่อยากให้ดูแล" placeholder="เช่น มีแผลที่หนังศีรษะ หนังศีรษะแห้งหรือลอก">${esc(c.note)}</textarea>` : ''}
    <p class="small muted">🔒 ข้อมูลสุขภาพ บอกลูกค้าก่อนว่าร้านใช้เตรียมการดูแลและเก็บไว้ 45 วัน ติ๊กเมื่อลูกค้ายินยอม</p></div>`;
const careSheet = id => () => {
  const b = find(id), c = draft.care; if (!b || !['booked', 'inprog', 'awaitpay'].includes(b.status) || b.care !== draft.at) return; // changed or withdrawn meanwhile: the old words must not stay on the screen, or be saved again
  if (draft.edit) return `${h2(`🧤 ดูแลพิเศษ · ${esc(b.name)}`)}${careBox(c)}${btn('save-care', 'บันทึก', 'primary', { id })}${shut}`;
  return `${h2(`🧤 ดูแลพิเศษ · ${esc(b.name)}`)}<div class="small muted">${hm(b.start)}–${hm(b.start + 60)} · ${items(b)}</div>${c ? `${careList(c)}<div class="okbox" style="margin:0">เตรียมถุงมือให้พร้อมก่อนลูกค้ามาถึง</div><p class="small muted">ข้อมูลส่วนตัวของลูกค้า อ่านแล้วปิดหน้าต่างนี้ จบคิวแล้วหายจาก iPad</p>${btn('edit-care', 'แก้ข้อมูล', 'ghost', { id })}` : '<p role="status">กำลังโหลด…</p>'}${shut}`;
};
// a photo from the iPad is several MB: smaller goes faster on the shop's Wi-Fi and the QR is still readable
const shrink = async file => {
  if (file.size < 1e6) return file;
  const img = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(done => c.toBlob(done, 'image/jpeg', .9));
};
const staffSheet = id => () => {
  const s = D.staff.find(x => x.id === id); if (!s || draft.day !== D.day) return; // the list moved to another day under the sheet
  const shift = D.shifts.find(x => x.code === draft.shift), breaks = []; if (shift) for (let t = shift.from; t + 60 <= shift.to; t += 30) breaks.push(t);
  return `${h2(`${esc(s.name)} · ${isToday() ? 'วันนี้' : dayText(D.day)}`)}<div class="small muted">${s.onDuty ? `เข้ากะ ${hm(s.from)}–${hm(s.to)}${s.breakMin === null ? ' · ไม่มีพัก' : ` · พัก ${hm(s.breakMin)}`}` : 'ไม่อยู่'} · มีผลเฉพาะวันที่เลือก</div>
    ${s.onDuty ? btn('attend', 'ลา / ไม่มา', 'primary red', { id, k: 'off' }) : ''}
    ${s.weekly ? btn('attend', 'มาตามกะประจำ', 'primary', { id, k: 'plan' }) : ''}
    <div class="card" style="display:grid;gap:10px"><b>${s.weekly ? 'เปลี่ยนกะเฉพาะวันนั้น' : 'เรียกมาเข้ากะ'}</b>
      <div class="half"><label class="field">กะ<select data-f="shift">${D.shifts.map(x => `<option value="${esc(x.code)}" ${x.code === draft.shift ? 'selected' : ''}>${hm(x.from)}–${hm(x.to)}</option>`).join('')}</select></label>
      <label class="field">พัก 1 ชม.<select data-f="breakMin"><option value="">ไม่มีพัก</option>${breaks.map(t => `<option value="${t}" ${String(t) === String(draft.breakMin) ? 'selected' : ''}>${hm(t)}–${hm(t + 60)}</option>`).join('')}</select></label></div>
      <button type="button" class="primary" data-act="attend" data-id="${id}" data-k="shift" ${shift ? '' : 'disabled'}>บันทึกกะ</button></div>${shut}`;
};
const menu = (d, kept = {}) => {
  const s = service(d.service);
  return `<div role="radiogroup" aria-label="บริการ">${D.services.filter(x => x.active || x.id === kept.service).map(x => `<label class="add"><input type="radio" name="service" data-f="service" data-k="${esc(x.id)}" value="${esc(x.id)}" ${x.id === d.service ? 'checked' : ''}>${esc(x.name_th)}<span class="lead"></span><span class="r">${baht(x.id === kept.service ? kept.servicePriceSatang : x.priceSatang)}</span></label>`).join('')}</div>
    <div>${extras(s, kept).map(a => `<label class="add"><input type="checkbox" data-f="addon" data-k="${esc(a.id)}" value="${esc(a.id)}" ${d.addons.includes(a.id) ? 'checked' : ''}>${esc(a.name_th)}<span class="lead"></span><span class="r">+${baht(kept.addonPrices?.[a.id] ?? a.priceSatang)}</span></label>`).join('')}</div>`;
};
const extras = (s, kept = {}) => s.addons.filter(a => a.active || kept.addons?.includes(a.id));
const total = (d, kept = {}) => { const s = service(d.service); return (kept.usePoints && s.pointsOk ? 0 : s.id === kept.service ? kept.servicePriceSatang : s.priceSatang) + extras(s, kept).filter(a => d.addons.includes(a.id)).reduce((n, a) => n + (kept.addonPrices?.[a.id] ?? a.priceSatang), 0); };
const editSheet = id => () => {
  const b = find(id); if (!b || !['booked', 'inprog'].includes(b.status)) return;
  const same = draft.service === b.service && String([...draft.addons].sort()) === String(b.addons);
  return `${h2(`แก้รายการ · ${esc(b.name)}`)}<div class="small muted">เดิม: ${items(b)} · ${cost(b)}</div>${menu(draft, b)}
    ${b.usePoints ? `<p class="small">★ ${service(draft.service).pointsOk ? 'ค่าบริการใช้แต้ม จ่ายเฉพาะ Add-on' : 'บริการนี้ใช้แต้มไม่ได้ คิวนี้จะกลับไปจ่ายเงิน และแต้มยังอยู่ครบ'}</p>` : ''}${b.care || !same ? '' : btn('add-care', '🧤 เพิ่มการดูแลเป็นพิเศษ', 'ghost', { id })}
    <div class="sum"><span>ยอดใหม่</span><b>${baht(total(draft, b))}</b></div><p class="small muted">ระบบบันทึกยอดเดิมและยอดใหม่ไว้ใน log ทุกครั้งที่แก้</p>
    <button type="button" class="primary" data-act="save-edit" data-id="${id}" ${same ? 'disabled' : ''}>บันทึก · ${baht(total(draft, b))}</button>${shut}`;
};
const addSheet = () => {
  const d = draft, walk = d.channel === 'walkin', left = d.start === null ? 0 : d.start + 60 - D.now, running = d.day === D.today && d.start !== null && d.start < D.now;
  const why = !d.name.trim() ? 'ใส่ชื่อก่อน' : !phoneOk(d.phone) ? 'ใส่เบอร์โทรก่อน' : d.start === null ? 'เลือกเวลาก่อน' : '';
  return `${h2(walk ? 'ลูกค้า Walk-in' : 'จองทางโทร / แชท')}<div class="small muted">สาขา${esc(D.branch.name)} · คิวละ 1 ชั่วโมง ใช้เวลาว่างชุดเดียวกับที่ลูกค้าจองใน LINE</div>
    <label class="field">ชื่อลูกค้า<input type="text" data-f="name" maxlength="60" autocomplete="off" value="${esc(d.name)}"></label>
    <label class="field">เบอร์โทร<input type="tel" data-f="phone" maxlength="30" autocomplete="off" placeholder="08x-xxx-xxxx" value="${esc(d.phone)}"><span class="muted">เบอร์ต่างประเทศ ขึ้นต้นด้วย + และรหัสประเทศ</span></label>
    ${menu(d)}
    <div class="half"><label class="field">วัน<select data-f="day">${[0, 1, 2, 3, 4, 5, 6].map(i => addDays(D.today, i)).map((x, i) => `<option value="${x}" ${x === d.day ? 'selected' : ''}>${i ? dayText(x) : 'วันนี้'}</option>`).join('')}</select></label>
      <label class="field">เวลาที่ว่าง<select data-f="start" ${d.free?.length ? '' : 'disabled'}>${d.free === null ? '<option>กำลังเช็ก…</option>' : d.failed ? '<option>เช็กเวลาไม่ได้ กำลังลองใหม่</option>' : d.free.map(t => `<option value="${t}" ${t === d.start ? 'selected' : ''}>${hm(t)}${d.day === D.today && t < D.now ? ` (รอบนี้ เหลือ ${t + 60 - D.now} นาที)` : ''}</option>`).join('') || '<option>เต็มทั้งวัน</option>'}</select></label></div>
    ${careBox(d.care)}
    <div class="foot">${d.held ? `<div class="warn" style="margin:0" role="alert">⚠️ เบอร์นี้มีคิว ${esc(d.held.code)} อยู่แล้ว (สาขา${esc(d.held.branch)} ${dayText(d.held.day)} ${hm(d.held.start)}) ปกติจองได้ครั้งละ 1 คิว ถ้ามาด้วยกันหลายคน กดบันทึกอีกครั้ง</div>` : ''}
    <div class="sum"><span>${d.start === null ? 'ยังไม่มีเวลา' : `${d.day === D.today ? 'วันนี้' : dayText(d.day)} <b class="when">${hm(d.start)}</b>${running ? ` เหลือ ${left} นาที` : ''}`}</span><b>${baht(total(d))}</b></div>
    <button type="button" class="primary" data-act="save-add" ${why ? 'disabled' : ''}>${why || (d.held ? 'บันทึกเพิ่มอีก 1 คิว' : 'บันทึกคิว')}</button></div>${shut}`;
};
const loadFree = async () => {
  const d = draft; d.free = null; d.failed = false; const mine = d.asked = (d.asked ?? 0) + 1; show(addSheet);
  let free; try { free = (await call('GET', `/times?day=${d.day}&channel=${d.channel}`)).free; } catch { /* load() asks again once the connection is back */ }
  if (draft !== d || d.asked !== mine) return;
  if (!free) { d.failed = true; d.free = []; d.start = null; return show(addSheet); }
  d.free = free;
  // a full hour first; the round already running is only an option
  if (!free.includes(d.start)) d.start = free.find(t => d.day !== D.today || t >= D.now) ?? free[0] ?? null;
  show(addSheet);
};

/* ---------- actions ---------- */
// sends one change, then shows what the server has. Returns the refusal, or null when it was saved
const send = async (path, body, done) => {
  if (busy) return 'busy';
  busy = true; asked++; // an answer still on its way was made before this change
  try { const r = await call('POST', path, body); busy = false; close(); if (done) toast(done(r)); await load(); return null; }
  catch (e) { busy = false; if (e.code === 'phone_held' && draft) { draft.held = e.held; show(addSheet); return e.code; } toast(errText(e.code), true); await load(); return e.code; }
};
const ACT = {
  reload: load, close,
  mode: el => { mode = el.dataset.k; draw(); },
  bell: () => {
    const list = unread(); store.set('seen', D.news[0]?.n ?? seen()); draw();
    show(() => `${h2('คิวใหม่จาก LINE')}${list.map(b => `<div class="row"><span>${esc(b.name)}</span><b>${dayText(b.day)} ${hm(b.start)}</b></div>`).join('') || '<p class="muted">ไม่มีคิวใหม่</p>'}${shut}`);
  },
  logout: () => show(() => `${h2('ออกจากระบบ?')}<p>ต้องใส่อีเมลและรหัสผ่านของสาขาใหม่ก่อนใช้งานครั้งต่อไป</p>${btn('logout-ok', 'ออกจากระบบ', 'primary red')}${shut}`),
  'logout-ok': () => { close(); who.signOut(); D = null; asked++; login(); },
  open: el => show(openSheet(el.dataset.id)),
  start: el => show(startSheet(el.dataset.id)),
  drop: el => show(dropSheet(el.dataset.id)),
  undo: el => show(undoSheet(el.dataset.id)),
  pay: el => show(paySheet(el.dataset.id)),
  points: el => { draft = {}; show(pointsSheet(el.dataset.id)); },
  use: el => send(`/bookings/${el.dataset.id}/points`, { on: el.dataset.k === 'on' }, () => el.dataset.k === 'on' ? 'ใช้แต้มสระฟรีแล้ว' : 'กลับไปจ่ายเงินตามปกติแล้ว'),
  link: el => send(`/bookings/${el.dataset.id}/link`, {}, () => 'รวมแต้มเข้า LINE แล้ว'),
  'save-moved': el => { const n = Number(draft.moved); return send(`/bookings/${el.dataset.id}/moved`, { n }, () => `ย้ายแต้มแล้ว ${n} แต้ม`); },
  care: async el => {
    const { id } = el.dataset, d = draft = { care: null, at: find(id).care }; show(careSheet(id));
    try { const { care } = await call('GET', `/bookings/${id}/care`); if (draft !== d) return; d.care = care; show(sheet); }
    catch (e) { if (draft !== d) return; close(); toast(errText(e.code === 'not_found' ? 'changed' : e.code), true); load(); }
  },
  'edit-care': () => { draft.edit = true; show(sheet); },
  'add-care': el => { draft = { edit: true, at: null, care: { on: [], note: '' } }; show(careSheet(el.dataset.id)); },
  'save-care': el => { const { care, at } = draft; return send(`/bookings/${el.dataset.id}/care`, { care: careSent(care), was: at }, () => care.on.length ? 'บันทึกการดูแลเป็นพิเศษแล้ว' : 'ถอนการดูแลเป็นพิเศษแล้ว'); },
  sure: el => show(sureSheet(el.dataset.id)),
  move: el => { const { id, to, staff, price } = el.dataset, b = find(id), left = b && ` · แต้มรวม ${b.points.have + (b.usePoints ? -D.branch.reward : 1)}`; return send(`/bookings/${id}/${to}`, { staff, priceSatang: price && Number(price) }, to === 'cash' ? () => Number(price) ? `รับเงินสด ${baht(price)} ปิดคิวแล้ว${left}` : 'ใช้แต้มสระฟรี ปิดคิวแล้ว' + left : to === 'transferred' ? () => `ปิดคิวแล้ว โอน ${baht(price)} พนักงานยืนยันเอง${left}` : null); },
  scan: el => { draft = {}; show(scanSheet(el.dataset.id)); },
  slip: async el => {
    const d = draft, id = el.dataset.id, file = el.files[0]; if (!file || busy) return;
    const redraw = () => { show(sheet); if (sheet && !$('#sheetIn').contains(document.activeElement)) $('#sheetT').focus(); }; // the button in focus was replaced
    d.checking = true; redraw();
    const image = await shrink(file).catch(() => null); // not a picture this iPad can open
    if (!image) toast(errText('slip_unreadable'), true); else await send(`/bookings/${id}/slip`, image);
    if (draft === d) { d.checking = false; redraw(); }
  },
  staff: el => {
    const s = D.staff.find(x => x.id === el.dataset.id);
    draft = { day: D.day, shift: s.shift ?? s.weekly ?? D.shifts[0]?.code, breakMin: s.onDuty ? s.breakMin ?? '' : '' }; show(staffSheet(s.id));
  },
  attend: el => {
    const { id, k } = el.dataset, brk = draft.breakMin;
    return send(`/staff/${id}/day`, { day: draft.day, present: { off: false, plan: null, shift: true }[k], ...(k === 'shift' && { shift: draft.shift, breakMin: brk === '' ? null : Number(brk) }) }, () => 'บันทึกแล้ว เวลาที่จองได้เปลี่ยนตามทันที');
  },
  edit: el => { const b = find(el.dataset.id); draft = { service: b.service, addons: [...b.addons] }; show(editSheet(b.id)); },
  'save-edit': el => { const b = find(el.dataset.id), price = total(draft, b); return send(`/bookings/${b.id}/edit`, { service: draft.service, addons: draft.addons, priceSatang: price }, () => `แก้รายการแล้ว ยอดใหม่ ${baht(price)}`); },
  add: el => {
    draft = { channel: el.dataset.k, name: '', phone: '', service: D.services.find(s => s.active).id, addons: [], day: el.dataset.k === 'walkin' ? D.today : D.day, start: null, free: null, held: null, care: { on: [], note: '' } };
    loadFree();
  },
  'save-add': async () => {
    const d = draft, { channel, service, addons, day, start, phone } = d, wish = { channel, service, addons: [...addons].sort(), day, start, name: d.name.trim(), phone, priceSatang: total(d), care: careSent(d.care) }, key = JSON.stringify(wish);
    if (d.sent !== key) { d.sent = key; d.requestId = crypto.randomUUID(); } // the same form sent again is the same booking
    const refused = await send('/bookings', { requestId: d.requestId, ...wish, again: !!d.held }, r => `บันทึกคิว ${r.code} · ${wish.name} ${dayText(day)} ${hm(start)} แล้ว`);
    if (refused === 'changed') d.sent = null; // that booking was cancelled: the next press makes a new one
    // only when the time itself was refused: after a lost answer the form must stay the same booking
    if (['slot_taken', 'too_late', 'bad_day'].includes(refused) && draft === d) loadFree();
  },
};
document.addEventListener('click', e => { const el = e.target.closest('button[data-act]'); if (el && !el.disabled && !busy) ACT[el.dataset.act](el); });
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.act === 'slip') return ACT.slip(el);
  if (el.dataset.act === 'day') { day = el.value; el.blur(); return load(); }
  const f = el.dataset.f; if (!draft || !f || ['name', 'phone', 'moved', 'careNote'].includes(f)) return;
  if (f === 'addon') draft.addons = el.checked ? [...draft.addons, el.value] : draft.addons.filter(a => a !== el.value);
  else if (f === 'service') { draft.service = el.value; draft.addons = draft.addons.filter(a => service(el.value).addons.some(x => x.id === a && x.active)); }
  else if (f === 'care') draft.care.on = toggled(draft.care.on, el.value);
  else if (f === 'start') draft.start = Number(el.value);
  else if (f === 'shift') { draft.shift = el.value; draft.breakMin = ''; }
  else draft[f] = el.value;
  if (f === 'day') return loadFree();
  show(sheet);
});
document.addEventListener('input', e => { const f = e.target.dataset.f; if (draft && f === 'careNote') draft.care.note = e.target.value; if (draft && f === 'moved') { draft.moved = e.target.value; show(sheet); } if (draft && (f === 'name' || f === 'phone')) { draft[f] = e.target.value; draft.held = null; show(sheet); } });
document.addEventListener('submit', async e => {
  if (e.target.id !== 'login') return;
  e.preventDefault();
  if (busy) return;
  busy = true; const f = new FormData(e.target);
  try { await who.signIn(f.get('email').trim(), f.get('password')); busy = false; day = null; await load(); }
  catch ({ code }) { busy = false; $('#loginErr').innerHTML = `<div class="warn">${code === 'offline' ? 'เชื่อมต่อไม่ได้ กรุณาเช็กอินเทอร์เน็ต' : errText(code)}</div>`; }
});
// shortcut: asks every 10 s (about 240,000 calls a month for two iPads); move to a push channel if that gets too many
setInterval(() => { if (!document.hidden && !busy && !waiting && who.on()) load(); }, 10000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy && who.on()) load(); });
if (who.on()) load(); else login();
