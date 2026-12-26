import { esc, hm, baht, addDays, dayPart } from './shared.js';
import { $, SLIP, makeSession, loginForm, btn, h2, shut, runs, keepFocus, toast, careList } from './desk.js';
const who = makeSession('owner', '/owner'), { call } = who; // not the iPad's key: both can be open in one browser
const dayText = day => dayPart(day, 'th-TH', { weekday: 'short', day: 'numeric', month: 'short' });

const WEEK = [[1, 'จ'], [2, 'อ'], [3, 'พ'], [4, 'พฤ'], [5, 'ศ'], [6, 'ส'], [0, 'อา']], SHIFT = { a: 'เช้า', b: 'บ่าย' };
const SRC = { line: 'LINE', walkin: 'Walk-in', phone: 'โทร / แชท' };
const BANK = { '002': 'กรุงเทพ', '004': 'กสิกรไทย', '006': 'กรุงไทย', '011': 'ทีทีบี', '014': 'ไทยพาณิชย์', '022': 'ซีไอเอ็มบี ไทย', '024': 'ยูโอบี', '025': 'กรุงศรีฯ', '030': 'ออมสิน', '034': 'ธ.ก.ส.', '069': 'เกียรตินาคินภัทร', '073': 'แลนด์ แอนด์ เฮ้าส์', BILLERID: 'QR ร้านค้า (Biller ID)' };
const bank = type => BANK[type] ?? 'ธนาคารรหัส ' + esc(type);
const KIND = { all: 'ทุกประเภท', money: 'เงิน / สลิป', edit: 'แก้รายการ / ตั้งค่า', cancel: 'ยกเลิก / ไม่มา', points: 'แต้มสะสม', care: 'ดูแลเป็นพิเศษ', bad: 'ต้องดู (สลิปไม่ผ่าน ยืนยันเงินเอง ส่ง LINE ไม่ได้)' };
const CUT = [0, 1, 2, 3, 24], REMIND = [1, 2, 3, 6, 24], before = h => h ? `ก่อนนัด ${h} ชม.` : 'จนถึงเวลานัด';
const ERR = {
  offline: 'เชื่อมต่อไม่ได้ ยังไม่แน่ว่าบันทึกแล้วหรือไม่ เช็กเน็ตแล้วลองอีกครั้ง', no_owner: 'บัญชีนี้ไม่ใช่บัญชีเจ้าของร้าน', bad_login: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
  bad_staff: 'พนักงานคนนี้ถูกลบไปแล้ว', staff_busy: 'พนักงานคนนี้กำลังทำคิวอยู่ ปิดคิวนั้นก่อนแล้วค่อยลบ', too_many_staff: 'ตั้งกะได้สูงสุดวันละ 6 คนต่อสาขา',
  changed: 'เพิ่งมีการแก้จากอีกเครื่อง กรุณาดูค่าล่าสุดแล้วแก้ใหม่', last_service: 'ต้องเปิดขายไว้อย่างน้อย 1 บริการ', bad_account: 'เลขบัญชีไม่ถูกต้อง บัญชีธนาคารมี 10-15 หลัก ส่วน Biller ID มี 15 หลัก', account_taken: 'บัญชีนี้ใช้กับอีกสาขาอยู่ ลบจากสาขานั้นก่อน', bad_request: 'ข้อมูลไม่ถูกต้อง กรุณาเช็กแล้วลองใหม่',
};
Object.assign(ERR, { not_found: 'ข้อมูลนี้ถูกลบไปแล้ว' });
const errText = code => ERR[code] ?? 'ระบบขัดข้อง กรุณาลองอีกครั้ง';

/* ---------- state ---------- */
let D = null, L = null;    // the shop and the log, as the server last sent them
let br = 'all', whole = false, stf = null, day = null; // branch shown; branch in the staff card; day of the figures, null = today
const find = { q: '', kind: 'all' };
const typed = {}, newIds = {}; // text not saved yet, so a redraw does not lose it; ids for people being added
let offline = false, asked = 0, askedLog = 0, saving = 0, failed = '', drawn = '', sheet = null, draft = null;
let queue = Promise.resolve(); // changes go out one at a time, in the order they were made

const gone = e => {
  if (e.code !== 'unauthorized' && e.code !== 'no_owner') return false;
  D = L = null; asked++; askedLog++; who.forget(); close(); login(e.code === 'no_owner' ? e.code : ''); return true;
};
const load = async quiet => {
  const mine = ++asked; if (quiet !== true || !(L?.rows.length > 50)) loadLog(); // a look on its own does not fold older log pages back
  try { const got = await call('GET', '/home' + (day ? '?day=' + day : '')); if (mine !== asked) return; D = got; offline = false; if (day === D.today) day = null; }
  catch (e) { if (mine !== asked || gone(e)) return; offline = true; if (e.code === 'bad_day') { day = null; return load(); } }
  refresh();
};
const loadLog = async more => {
  const mine = ++askedLog, o = new URLSearchParams({ q: find.q, kind: find.kind, branch: br === 'all' ? '' : br, ...(more && { before: L.rows.at(-1).id }) });
  try { const got = await call('GET', '/log?' + o); if (mine !== askedLog) return; L = more ? { rows: [...L.rows, ...got.rows], more: got.more } : got; }
  catch (e) { if (mine !== askedLog || gone(e)) return; offline = true; }
  refresh();
};
const send = (path, body, done, sheetOf) => {
  saving++; asked++; // an answer still on its way was made before this change
  return queue = queue.then(async () => {
    try { await call('POST', path, body); if (sheetOf && draft === sheetOf) close(); toast(failed || done, !!failed); return true; } // a refusal is not covered by the next one's "saved"
    catch (e) { if (!gone(e)) toast(failed = errText(e.code), true); return false; }
    finally { if (!--saving) failed = ''; if (!saving && who.on()) { drawn = ''; await load(); } } // drawn: a refused choice goes back to what the server has
  });
};

/* ---------- drawing ---------- */
const opts = (list, cur) => list.map(([v, t]) => `<option value="${v}" ${String(v) === String(cur ?? '') ? 'selected' : ''}>${t}</option>`).join('');
const row = (a, b) => `<div class="row"><span>${a}</span>${b}</div>`;
const shown = () => D.branches.filter(b => br === 'all' || b.id === br);
const add = (list, key) => list.reduce((n, x) => n + x[key], 0);
const branchTabs = (cur, act, all) => `<div class="kview">${[...(all ? [['all', 'ทุกสาขา']] : []), ...D.branches.map(b => [b.id, esc(b.name) + (act === 'stf' && b.risk.length ? ' ⚠️' : '')])].map(([k, t]) => `<button type="button" data-act="${act}" data-k="${k}" aria-pressed="${k === cur}">${t}</button>`).join('')}</div>`;

const figures = () => {
  const bs = shown(), paid = bs.flatMap(b => b.paid).filter(p => p.k !== 'points'), qs = bs.flatMap(b => b.queues), sum = k => add(paid.filter(p => p.k === k), 'satang'), today = D.day === D.today;
  const count = (list, k) => add(list.filter(x => x.k === k), 'n'), live = qs.filter(x => x.status !== 'cancelled' && x.status !== 'noshow'), sold = bs.flatMap(b => b.sold), extras = bs.flatMap(b => b.extras);
  const extra = [...new Map(D.services.flatMap(s => s.addons).map(a => [a.id, a])).values()];
  const kpi = (t, v, small = '') => `<div class="card kpi"><span class="small muted">${t}</span><b>${v}</b><span class="small muted">${small}</span></div>`;
  return `<div class="kpis">${kpi('รับเงินแล้ว', baht(sum('cash') + sum('transfer')), `${add(paid, 'n')} คิว`)}${kpi('เงินสด', baht(sum('cash')), `${count(paid, 'cash')} คิว`)}${kpi('เงินโอน', baht(sum('transfer')), `${count(paid, 'transfer')} คิว`)}
      ${today ? kpi('รอตรวจสลิป', add(bs, 'waiting'), 'คิวที่ยังไม่ได้รับเงิน') : ''}${kpi('คิว', add(live, 'n'), `ไม่มา ${add(qs.filter(x => x.status === 'noshow'), 'n')} · ยกเลิก ${add(qs.filter(x => x.status === 'cancelled'), 'n')}`)}</div>
    <div class="two">${br === 'all' ? `<div class="card"><h3>ยอดแต่ละสาขา</h3><div class="tbl"><table id="byBranch"><tr><th>สาขา</th><th class="num">เงินสด</th><th class="num">โอน</th><th class="num">รวม</th></tr>${bs.map(b => { const s = k => add(b.paid.filter(p => p.k === k), 'satang'); return `<tr><td>${esc(b.name)}</td><td class="num">${baht(s('cash'))}</td><td class="num">${baht(s('transfer'))}</td><td class="num"><b>${baht(add(b.paid, 'satang'))}</b></td></tr>`; }).join('')}</table></div></div>` : ''}
      <div class="card" id="src"><h3>ลูกค้ามาจากทางไหน</h3>${Object.entries(SRC).map(([k, t]) => row(t, `<b>${add(live.filter(x => x.channel === k), 'n')} คิว</b>`)).join('')}</div>
      <div class="card" id="sold"><h3>บริการที่ขายได้</h3>${D.services.filter(s => s.active || count(sold, s.id)).map(s => row(esc(s.name_th), `<b>${count(sold, s.id)} ครั้ง</b>`)).join('')}${extra.filter(a => a.active || count(extras, a.id)).map(a => row('+ ' + esc(a.name_th), `<b>${count(extras, a.id)} ครั้ง</b>`)).join('')}
        ${row('★ ใช้แต้มสระฟรี', `<b>${add(bs, 'free')} ครั้ง</b>`)}
        ${D.day < addDays(D.today, -45) ? '' : row('แก้รายการที่หน้าร้าน<br><span class="small muted">ดูยอดเดิมและยอดใหม่ได้ในบันทึกด้านล่าง</span>', `<b>${add(bs, 'edits')} ครั้ง</b>`)}</div></div>`;
};

const settings = () => {
  const bs = shown(), s = D.settings, extra = [...new Map(D.services.flatMap(x => x.addons).map(a => [a.id, a])).values()];
  const item = (kind, x) => row(`${kind === 'addon' ? '+ ' : ''}${esc(x.name_th)}${x.active ? '' : ' <span class="pill cancelled">ปิดขาย</span>'}`, `<span class="line"><b>${baht(x.priceSatang)}</b>${btn('menu', 'แก้', 'btn', { k: kind, id: x.id })}</span>`);
  return `<div class="two"><div class="card" id="menu"><h3>เมนูและราคา <span class="muted small">ใช้ทุกสาขา</span></h3>${D.services.map(x => item('service', x)).join('')}${extra.map(x => item('addon', x)).join('')}</div>
    <div class="card"><h3>ตั้งค่าการจอง</h3>${bs.map(b => row(`<label for="p-${b.id}">รับจองออนไลน์ สาขา${esc(b.name)}</label>`, `<input type="checkbox" id="p-${b.id}" data-f="paused" data-id="${b.id}" ${b.paused ? '' : 'checked'}>`)).join('')}
      ${row('<label for="cut">ลูกค้ายกเลิกเองได้</label>', `<select id="cut" data-f="cancelHours">${opts(CUT.map(h => [h, before(h)]), s.cancelHours)}</select>`)}
      ${row('<label for="rem">เตือนนัดใน LINE</label>', `<select id="rem" data-f="remindHours">${opts(REMIND.map(h => [h, before(h)]), s.remindHours)}</select>`)}<p class="small muted">2 ข้อนี้ใช้ทุกสาขา · เตือน 1 ครั้งต่อคิว คิวที่จองใกล้กว่าเวลานี้ไม่มีข้อความเตือน ลูกค้าไม่ตอบคิวยังอยู่</p>
      ${row('<label for="stf">พนักงานยืนยันเงินโอนเองได้<br><span class="small muted" style="white-space:normal">ใช้เมื่อเงินเข้าแล้วแต่สลิปตรวจไม่ผ่าน มีชื่อเครื่องในบันทึก</span></label>', `<input type="checkbox" id="stf" data-f="staffTransfer" ${s.staffTransfer ? 'checked' : ''}>`)}
      <h3 class="gap">เลขบัญชีรับโอน</h3><p class="small muted">ใช้ตรวจว่าสลิปโอนเข้าบัญชีของร้านจริง</p>
      ${bs.map(b => `<div class="acc" data-branch="${b.id}">${row(`<b>${esc(b.name)}</b>`, btn('acc', '+ เพิ่มบัญชี', 'btn', { id: b.id }))}${b.accounts.map(a => row(`${bank(a.type)}<br>${esc(a.number)}`, btn('acc-del', 'ลบ', 'btn no', { id: b.id, k: a.type, to: a.number }))).join('') || '<p class="bad small">ยังไม่มีบัญชี สลิปของสาขานี้จะไม่ผ่านการตรวจ</p>'}</div>`).join('')}</div></div>`;
};

const staffCard = () => {
  const b = D.branches.find(x => x.id === (br === 'all' ? stf ?? D.branches[0].id : br)), sh = Object.fromEntries(b.shifts.map(s => [s.code, s]));
  const steps = []; for (let t = b.open; t <= b.close; t += 30) steps.push(t);
  const inShift = (s, t) => Object.values(s.week).some(c => sh[c].from <= t && t + 60 <= sh[c].to);
  const free = (w, t) => b.staff.filter(s => { const c = sh[s.week[w]]; return c && c.from <= t && t < c.to && !(s.breakMin !== null && s.breakMin <= t && t < s.breakMin + 60); }).length;
  const time = (code, end) => `<select data-f="shift" data-id="${b.id}" data-k="${code}" data-to="${end}" aria-label="กะ${SHIFT[code]} ${end === 'from' ? 'เริ่ม' : 'เลิก'}">${opts(steps.slice(end === 'from' ? 0 : 2, end === 'from' ? -2 : undefined).map(t => [t, hm(t)]), sh[code][end])}</select>`;
  return `<div class="card" id="staff" data-branch="${b.id}"><h3>พนักงานและกะ · ${esc(b.name)}</h3>${br === 'all' ? branchTabs(b.id, 'stf') : ''}
    ${b.risk.length ? `<div class="warn gap" style="margin-bottom:0">⚠️ มีคิวที่จองไว้มากกว่าพนักงานที่เข้ากะ <b>${b.risk.map(r => `${dayText(r.day)} ${r.starts.map(hm).join(', ')}`).join(' · ')}</b><br>คิวลูกค้ายังอยู่ครบ กรุณาเพิ่มคนหรือโทรเลื่อนลูกค้า ดูชื่อและเบอร์ได้ที่ iPad โดยเลือกวันนั้น</div>` : ''}
    <div class="line gap">${['a', 'b'].map(c => sh[c] ? `<span class="line" style="margin-right:14px"><b>กะ${SHIFT[c]}</b>${time(c, 'from')}ถึง${time(c, 'to')}</span>` : btn('shift-new', `+ เพิ่มกะ${SHIFT[c]}`, 'btn', { id: b.id, k: c })).join('')}</div>
    <div class="tbl gap"><table class="wk"><tr><th class="who">ชื่อ</th>${WEEK.map(([, t]) => `<th>${t}</th>`).join('')}<th>พัก 1 ชม.</th><th></th></tr>
    ${b.staff.map(s => `<tr><td class="who"><input type="text" data-f="name" data-id="${s.id}" maxlength="60" value="${esc(typed[s.id] ?? s.name)}" aria-label="ชื่อพนักงาน"></td>
      ${WEEK.map(([w, t]) => `<td><select class="w-${s.week[w] ?? 'off'}" data-f="week" data-id="${s.id}" data-k="d${w}" aria-label="กะวัน ${t} ของ ${esc(s.name)}">${opts([['', 'หยุด'], ...b.shifts.map(x => [x.code, SHIFT[x.code]])], s.week[w])}</select></td>`).join('')}
      <td><select data-f="break" data-id="${s.id}" aria-label="เวลาพักของ ${esc(s.name)}">${opts([['', 'ไม่กำหนด'], ...steps.filter(t => t === s.breakMin || inShift(s, t)).map(t => [t, `${hm(t)}–${hm(t + 60)}${inShift(s, t) ? '' : ' (นอกกะ)'}`])], s.breakMin)}</select></td>
      <td>${btn('del', 'ลบ', 'btn no', { id: s.id })}</td></tr>`).join('')}
    <tr class="capr"><td class="who">รับลูกค้าได้<br>ชม. ละ</td>${WEEK.map(([w]) => `<td>${runs(b.open, b.close, t => free(w, t)).map(([x, y, n]) => `<div>${hm(x)}–${hm(y)}<br><b>${n} คน</b></div>`).join('') || '<b>ปิดรับ</b>'}</td>`).join('')}<td></td><td></td></tr></table></div>
    <form class="line gap" id="newStaff" data-id="${b.id}"><input type="text" data-f="new" data-id="new-${b.id}" maxlength="60" placeholder="ชื่อพนักงานใหม่" aria-label="ชื่อพนักงานใหม่" value="${esc(typed['new-' + b.id] ?? '')}"><button class="btn">+ เพิ่มพนักงาน</button></form>
    <p class="small muted" style="margin-top:8px">ตั้งครั้งเดียวใช้ทุกสัปดาห์ เปลี่ยนแล้วเวลาว่างที่ลูกค้าเห็นเปลี่ยนตามทันที · ถ้าใครลากะทันหัน ให้แตะชื่อที่ iPad</p></div>`;
};

/* ---------- the log ---------- */
const ACTION = { create: 'เพิ่มคิว', inprog: 'เริ่มทำ', booked: 'ย้อนกลับเป็นรอรับบริการ', awaitpay: 'รอเงินโอน', done: 'รับเงิน ปิดคิว', cancelled: 'ยกเลิกคิว', noshow: 'ไม่มาตามนัด', edit: 'แก้รายการบริการ', attendance: 'ลงเวลาพนักงาน', slip_refused: 'สลิปไม่ผ่าน', transfer_by_staff: 'พนักงานยืนยันเงินโอนเอง', confirmed: 'ลูกค้ายืนยันว่ามาตามนัด', message_failed: 'ส่งข้อความ LINE ไม่สำเร็จ',
  points_use: 'ใช้แต้มสระฟรี', points_moved: 'ย้ายแต้มจากบัตรเดิม', points_link: 'รวมแต้มของเบอร์เข้า LINE', care: 'ดูแลเป็นพิเศษ', staff_transfer: 'แก้ตั้งค่า',
  paused: 'รับจองออนไลน์', settings: 'แก้ตั้งค่า', menu: 'แก้เมนู', shift: 'แก้เวลากะ', staff_add: 'เพิ่มพนักงาน', staff_name: 'แก้ชื่อพนักงาน', staff_break: 'แก้เวลาพัก', staff_week: 'แก้กะพนักงาน', staff_remove: 'ลบพนักงาน', account_add: 'เพิ่มบัญชีรับโอน', account_remove: 'ลบบัญชีรับโอน' };
const to = (a, b) => `${a} → ${b}`, code = c => c ? SHIFT[c] ?? c : 'หยุด', rest = m => m == null ? 'ไม่กำหนด' : hm(m), hours = r => r?.[0] == null ? 'ไม่มี' : r.map(hm).join('–');
const itemsText = i => { const s = D.services.find(x => x.id === i?.service); return s ? [s, ...s.addons.filter(a => i.addons?.includes(a.id))].map(x => x.name_th).join(' + ') : ''; };
// plain text; the caller escapes it
const detail = ({ action, detail: d, staff, channel }) => {
  const s = staff ?? '';
  switch (action) {
    case 'create': return `${SRC[d.channel ?? channel] ?? ''} ${baht(d.amount)}`;
    case 'done': return d.method === 'points' ? 'ใช้แต้ม ไม่มียอดต้องชำระ' : `${d.method === 'transfer' ? 'โอน' : 'เงินสด'} ${baht(d.amount)}${d.ref ? ' ref ' + d.ref : ''}`;
    case 'slip_refused': return (SLIP[d.why] ?? '') + (d.amount ? ` · ในสลิป ${baht(d.amount)} ต้องชำระ ${baht(d.price)}` : '');
    case 'edit': return to(`${itemsText(d.before)} ${baht(d.before.amount)}`, `${itemsText(d.after)} ${baht(d.after.amount)}`);
    case 'transfer_by_staff': return `โอน ${baht(d.amount)} ไม่มีสลิปที่ตรวจผ่าน`;
    case 'message_failed': return { remind: 'เตือนนัด', cancelled: 'แจ้งยกเลิก กรุณาโทรบอกลูกค้า', points: 'แจ้งแต้ม' }[d.kind];
    case 'points_use': return d.on ? 'เลือกใช้แต้ม' : 'เปลี่ยนใจ ไม่ใช้แต้ม';
    case 'points_link': return d.twice ? `บัตรเดิมถูกย้ายสองครั้ง ตัดออก ${d.twice} แต้ม` : '';
    case 'points_moved': return to(`${d.before} แต้ม`, `${d.after} แต้ม`);
    case 'care': return d.on ? 'แจ้งขอการดูแลเป็นพิเศษ' : 'ถอนหรือลบเรื่องดูแลเป็นพิเศษ';
    case 'staff_transfer': return 'พนักงานยืนยันเงินโอนเอง: ' + (d.on ? 'เปิด' : 'ปิด');
    case 'attendance': return `${s} ${d.day ? dayText(d.day) : ''} ${d.present === false ? 'ไม่มา' : d.present ? 'มาทำงาน' : 'กลับไปตามกะปกติ'}`;
    case 'paused': return d.paused ? 'ปิดรับชั่วคราว' : 'เปิดรับ';
    case 'settings': return [d.before.cancel !== d.after.cancel && `ยกเลิกเองได้ ${to(before(d.before.cancel), before(d.after.cancel))}`, d.before.remind !== d.after.remind && `เตือนนัด ${to(before(d.before.remind), before(d.after.remind))}`].filter(Boolean).join(' · ');
    case 'menu': return `${d.before.th}: ` + [d.before.th !== d.after.th && `ชื่อไทย → ${d.after.th}`, d.before.en !== d.after.en && `ชื่ออังกฤษ ${to(d.before.en, d.after.en)}`, d.before.price !== d.after.price && `ราคา ${to(baht(d.before.price), baht(d.after.price))}`, d.before.active !== d.after.active && (d.after.active ? 'เปิดขาย' : 'ปิดขาย')].filter(Boolean).join(' · ');
    case 'shift': return `กะ${SHIFT[d.shift] ?? d.shift} ${to(hours(d.before), hours(d.after))}`;
    case 'staff_add': return d.name;
    case 'staff_name': return to(d.before, d.after);
    case 'staff_break': return `${s} ${to(rest(d.before), rest(d.after))}`;
    case 'staff_week': return `${s} วัน ${WEEK.find(w => w[0] === d.weekday)[1]} ${to(code(d.before), code(d.after))}`;
    case 'account_add': case 'account_remove': return `${BANK[d.type] ?? d.type} ลงท้าย ${d.last4}`;
    default: return s;
  }
};
const logCard = () => `<div class="card" id="log"><h3>บันทึกการทำงาน</h3><p class="small muted">ระบบบันทึกเอง แก้ไขหรือลบไม่ได้ · เก็บย้อนหลัง 45 วัน</p>
  <div class="line gap"><input type="search" data-f="q" maxlength="60" placeholder="ค้นหาชื่อ เบอร์ รหัสคิว หรือเวลา" aria-label="ค้นหาบันทึก" value="${esc(find.q)}"><select data-f="kind" aria-label="ประเภท">${opts(Object.entries(KIND), find.kind)}</select></div>
  <div class="gap">${!L ? '<p class="muted">กำลังโหลด…</p>' : (whole ? L.rows : L.rows.slice(0, 12)).map(l => `<div class="log ${['slip_refused', 'transfer_by_staff', 'message_failed'].includes(l.action) ? 'red' : ''}"><span class="small">${l.day === D.today ? 'วันนี้' : dayPart(l.day, 'th-TH', { day: 'numeric', month: 'short' })} ${l.at}</span><span><b>${ACTION[l.action] ?? esc(l.action)}</b> ${l.code ? `${esc(l.code)} ${esc(l.customer)}` : ''}<br><span class="small">${esc(detail(l) || '✓')}</span>${l.care ? ' ' + btn('care', 'ดูรายละเอียด', 'btn', { id: l.care }) : ''}<br><span class="small muted">${l.actor === 'LINE' ? 'ลูกค้าทำเองใน LINE' : esc(l.actor)}${l.branch ? ' · ' + esc(D.branches.find(b => b.id === l.branch)?.name ?? '') : ' · ทุกสาขา'}</span></span></div>`).join('') || '<p class="muted">ไม่พบรายการ</p>'}</div>
  ${L?.more || !whole && L?.rows.length > 12 ? btn('more', 'ดูรายการก่อนหน้า', 'ghost') : ''}</div>`;

// a redraw waits while a button is held (it would swallow the click), a list is open (it would close it) or a change is on its way (it would show the old value)
let down = false, picking = null, late = false, drawing = false;
const refresh = () => { if (down || picking || saving) late = true; else { late = false; draw(); } };
const draw = () => {
  if (!D) { if (offline) $('#app').innerHTML = `<div class="login"><div class="warn">เชื่อมต่อไม่ได้</div>${btn('reload', 'ลองใหม่', 'primary')}</div>`; return; }
  const html = `<header class="top"><span class="logo">sōna</span><b>เจ้าของร้าน</b><button type="button" class="btn" style="margin-left:auto" data-act="logout">ออกจากระบบ</button></header>
    <main class="own">${offline ? `<div class="warn" role="status" style="margin:0">⚠️ เชื่อมต่อไม่ได้ ข้อมูลที่เห็นอาจไม่ล่าสุด ${btn('reload', 'ลองใหม่', 'btn')}</div>` : ''}
    <div class="line">${branchTabs(br, 'br', true)}<label>วันที่ <input type="date" data-f="day" max="${D.today}" value="${D.day}"></label>${D.day === D.today ? '' : `<b>ยอดของ${dayText(D.day)}</b>${btn('today', 'กลับมาวันนี้', 'btn')}`}</div>
    ${figures()}${settings()}${staffCard()}${logCard()}</main>`;
  if (html === drawn) return;
  drawn = html;
  const side = $('#staff .tbl')?.scrollLeft; drawing = true; keepFocus($('#app'), () => { $('#app').innerHTML = html; }); drawing = false; if (side) $('#staff .tbl').scrollLeft = side;
};
const release = () => { down = false; if (late) setTimeout(refresh); };
let touched = 0, dismiss;
const picked = () => { clearTimeout(dismiss); if (picking) { picking = null; if (late) setTimeout(refresh); } };
document.addEventListener('pointerdown', e => {
  touched = Date.now(); down = !!e.target.closest('button'); // not a <select>: its list swallows the release
  picked(); if (e.target.matches('.own select, .own input[type=date]')) { picking = e.target; dismiss = setTimeout(picked, 20000); } // a list closed without a choice says nothing
});
for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, release);
document.addEventListener('keydown', () => { touched = Date.now(); });
document.addEventListener('focusout', e => {
  if (drawing) return;
  if (e.target === picking) picked();
  if (e.target.dataset.f === 'name' && typed[e.target.dataset.id] !== undefined) SAVE.name(e.target); // after a redraw the browser no longer sees the half-typed name as a change
});

const login = error => { drawn = ''; offline = false; $('#app').innerHTML = loginForm('เข้าสู่ระบบเจ้าของร้าน', 'อีเมล', error && errText(error)); };

/* ---------- sheets ---------- */
const show = f => { sheet = f; keepFocus($('#sheet'), () => { $('#sheetIn').innerHTML = f(); }); if (!$('#sheet').open) { $('#sheet').showModal(); $('#sheetT').focus(); } };
const close = () => { if ($('#sheet').open) $('#sheet').close(); };
$('#sheet').addEventListener('close', () => { sheet = draft = null; });
const price = v => /^\d{1,5}$/.test(v.trim()) && Number(v) > 0 ? Number(v) * 100 : null;
const menuSheet = () => {
  const d = draft, why = !d.th.trim() || !d.en.trim() ? 'ใส่ชื่อให้ครบ' : price(d.price) === null ? 'ใส่ราคาเป็นจำนวนเต็มบาท' : '';
  return `${h2(d.kind === 'addon' ? 'แก้ Add-on' : 'แก้บริการ')}<label class="field">ชื่อไทย<input type="text" data-d="th" data-f="d-th" maxlength="60" value="${esc(d.th)}"></label><label class="field">ชื่ออังกฤษ<input type="text" data-d="en" data-f="d-en" maxlength="60" value="${esc(d.en)}"></label>
    <label class="field">ราคา (บาท)<input type="text" inputmode="numeric" data-d="price" data-f="d-price" maxlength="5" value="${esc(d.price)}"></label>
    <label class="add"><input type="checkbox" data-d="active" data-f="d-active" ${d.active ? 'checked' : ''}> เปิดขาย</label>
    <p class="small muted">หน้าจองของลูกค้าและ iPad ใช้ราคาใหม่ทันทีทุกสาขา คิวที่จองไว้แล้วใช้ราคาเดิม</p><button type="button" class="primary" data-act="menu-save" ${why ? 'disabled' : ''}>${why || 'บันทึก'}</button>${shut}`;
};
const accSheet = () => {
  const d = draft, n = d.number.replace(/[\s-]/g, ''), ok = d.type === 'BILLERID' ? /^\d{15}$/.test(n) : /^\d{10,15}$/.test(n), b = D.branches.find(x => x.id === d.branch);
  return `${h2('เพิ่มบัญชีรับโอน')}<p>สาขา${esc(b.name)}</p><label class="field">ธนาคาร<select data-d="type" data-f="d-type">${opts([['', 'เลือกธนาคาร'], ...Object.entries(BANK)], d.type)}</select></label>
    <label class="field">${d.type === 'BILLERID' ? 'Biller ID (15 หลัก)' : 'เลขบัญชี'}<input type="text" inputmode="numeric" data-d="number" data-f="d-number" maxlength="24" autocomplete="off" value="${esc(d.number)}"></label>
    <p class="small muted">ยังใช้พร้อมเพย์เบอร์โทรหรือเลขบัตรไม่ได้ เพราะสลิปแสดงแค่เลขท้าย</p><button type="button" class="primary" data-act="acc-save" ${d.type && ok ? '' : 'disabled'}>${!d.type ? 'เลือกธนาคารก่อน' : ok ? 'บันทึก' : 'ใส่เลขให้ครบ'}</button>${shut}`;
};

/* ---------- actions ---------- */
const staffOf = id => D.branches.flatMap(b => b.staff).find(s => s.id === id), branch = id => D.branches.find(b => b.id === id);
const ACT = {
  reload: load, close, more: () => { if (whole) return loadLog(true); whole = true; draw(); },
  br: el => { br = el.dataset.k; L = null; draw(); loadLog(); }, stf: el => { stf = el.dataset.k; draw(); }, today: () => { day = null; load(); },
  logout: () => show(() => `${h2('ออกจากระบบ?')}${btn('logout-ok', 'ออกจากระบบ', 'primary red')}${shut}`),
  'logout-ok': async () => { close(); if (saving) toast('กำลังบันทึกให้เสร็จก่อนออก'); await queue; if (!who.on()) return; who.signOut(); D = L = null; asked++; askedLog++; login(); },
  menu: el => { const { k, id } = el.dataset, x = (k === 'addon' ? D.services.flatMap(s => s.addons) : D.services).find(i => i.id === id); draft = { kind: k, id, was: x, tried: {}, th: x.name_th, en: x.name_en, price: String(x.priceSatang / 100), active: x.active }; show(menuSheet); },
  'menu-save': () => { const d = draft, all = { name_th: d.th.trim(), name_en: d.en.trim(), priceSatang: price(d.price), active: d.active }, changed = Object.fromEntries(Object.entries(all).filter(([k, v]) => v !== d.was[k] || k in d.tried)); // tried: its answer may have been lost after it was saved
    if (!Object.keys(changed).length) return close();
    Object.assign(d.tried, changed); return send(`/menu/${d.kind}/${d.id}`, changed, 'บันทึกเมนูแล้ว', d); },
  acc: el => { draft = { branch: el.dataset.id, type: '', number: '' }; show(accSheet); },
  'acc-save': () => { const d = draft; return send(`/branches/${d.branch}/accounts`, { type: d.type, number: d.number.replace(/[\s-]/g, ''), on: true }, 'เพิ่มบัญชีแล้ว', d); },
  'acc-del': el => { const { id, k, to: n } = el.dataset; show(() => `${h2('ลบบัญชีนี้?')}<p>${bank(k)} ${esc(n)}<br>สาขา${esc(branch(id).name)}</p><p class="small muted">สลิปที่โอนเข้าบัญชีนี้จะไม่ผ่านการตรวจอีก</p>${btn('acc-del-ok', 'ลบบัญชี', 'primary red', { id, k, to: n })}${shut}`); },
  'acc-del-ok': el => { const { id, k, to: n } = el.dataset; close(); return send(`/branches/${id}/accounts`, { type: k, number: n, on: false }, 'ลบบัญชีแล้ว'); },
  care: async el => {
    const { id } = el.dataset, d = draft = { care: null };
    show(() => `${h2('🧤 ดูแลเป็นพิเศษ')}${d.care ? `${careList(d.care)}<p class="small muted">ข้อมูลส่วนตัวของลูกค้า ระบบลบเองเมื่อครบ 45 วัน ลบก่อนได้เมื่อลูกค้าขอ</p>${btn('care-del', 'ลบข้อมูลนี้', 'ghost', { id })}` : '<p role="status">กำลังโหลด…</p>'}${shut}`);
    try { const { care } = await call('GET', '/care/' + id); if (draft !== d) return; d.care = care; show(sheet); }
    catch (e) { if (draft !== d || gone(e)) return; close(); toast(errText(e.code), true); loadLog(); }
  },
  'care-del': el => { const { id } = el.dataset; draft = null; show(() => `${h2('ลบข้อมูลดูแลเป็นพิเศษ?')}<p>ลบแล้วเรียกคืนไม่ได้ ในบันทึกเหลือแค่ว่าเคยแจ้งและถูกลบ</p>${btn('care-del-ok', 'ลบข้อมูล', 'primary red', { id })}${shut}`); },
  'care-del-ok': el => { close(); return send(`/care/${el.dataset.id}/remove`, {}, 'ลบข้อมูลดูแลเป็นพิเศษแล้ว'); },
  del: el => { const s = staffOf(el.dataset.id); show(() => `${h2(`ลบ ${esc(s.name)}?`)}<p>ชื่อจะหายจาก iPad และเวลาว่างจะลดลงทันที คิวและบันทึกเก่ายังอยู่ครบ</p>${btn('del-ok', 'ลบพนักงาน', 'primary red', { id: s.id })}${shut}`); },
  'del-ok': el => { close(); return send(`/staff/${el.dataset.id}/remove`, {}, 'ลบพนักงานแล้ว'); },
  'shift-new': el => { const { id, k } = el.dataset, b = branch(id), mid = Math.min(b.open + 180, b.close - 60); return send(`/branches/${id}/shifts/${k}`, k === 'a' ? { from: b.open, to: Math.max(b.close - 180, b.open + 60) } : { from: mid, to: b.close }, 'เพิ่มกะแล้ว ตั้งเวลาได้เลย'); },
};
// what a changed control saves
const SAVE = {
  day: el => { if (el.value > '2000' && el.value <= D.today) { day = el.value; load(); } },
  kind: el => { find.kind = el.value; loadLog(); },
  paused: el => send(`/branches/${el.dataset.id}/paused`, { paused: !el.checked }, el.checked ? 'เปิดรับจองออนไลน์แล้ว' : 'ปิดรับจองออนไลน์ชั่วคราวแล้ว'),
  staffTransfer: el => send('/staff-transfer', { on: el.checked }, el.checked ? 'พนักงานยืนยันเงินโอนเองได้แล้ว' : 'ปิดการยืนยันเงินโอนโดยพนักงานแล้ว'),
  cancelHours: el => settle({ cancelHours: Number(el.value) }), remindHours: el => settle({ remindHours: Number(el.value) }),
  shift: el => {
    const { id, k, to: end } = el.dataset; return send(`/branches/${id}/shifts/${k}`, { [end]: Number(el.value) }, 'บันทึกเวลากะแล้ว'); // the other end moves by itself when the shift gets too short
  },
  week: el => send(`/staff/${el.dataset.id}/week`, { weekday: Number(el.dataset.k.slice(1)), shift: el.value || null }, 'บันทึกกะแล้ว'),
  break: el => send(`/staff/${el.dataset.id}/break`, { breakMin: el.value === '' ? null : Number(el.value) }, 'บันทึกเวลาพักแล้ว'),
  name: el => { const { id } = el.dataset, name = el.value.trim(); delete typed[id]; if (!name || name === staffOf(id)?.name) { el.value = staffOf(id)?.name ?? ''; return; } return send(`/staff/${id}/name`, { name }, 'แก้ชื่อแล้ว'); },
};
const settle = o => send('/settings', o, 'บันทึกการตั้งค่าแล้ว');
document.addEventListener('click', e => { const el = e.target.closest('button[data-act]'); if (el && !el.disabled) ACT[el.dataset.act](el); });
document.addEventListener('change', e => {
  const el = e.target, k = el.dataset.d; picked();
  if (k && draft) { draft[k] = el.type === 'checkbox' ? el.checked : el.value; if (el.type !== 'text') show(sheet); return; }
  SAVE[el.dataset.f]?.(el);
});
let wait;
document.addEventListener('input', e => {
  const el = e.target, { f, d, id } = el.dataset;
  if (d && draft && el.type === 'text') { draft[d] = el.value; show(sheet); }
  else if (f === 'name' || f === 'new') typed[id] = el.value;
  else if (f === 'q') { find.q = el.value; clearTimeout(wait); wait = setTimeout(() => loadLog(), 300); }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'newStaff') {
    const b = e.target.dataset.id, key = 'new-' + b, name = (typed[key] ?? '').trim(); if (!name) return e.target.querySelector('input').focus();
    delete typed[key]; // the same name sent again after a lost answer is the same person
    if (await send(`/branches/${b}/staff`, { id: newIds[key + name] ??= crypto.randomUUID(), name }, `เพิ่ม ${name} แล้ว ตั้งกะได้เลย`)) delete newIds[key + name]; else if (D) { typed[key] ??= name; draw(); }
    return;
  }
  const f = new FormData(e.target), b = e.target.querySelector('button'); if (b.disabled) return; b.disabled = true;
  try { await who.signIn(f.get('email').trim(), f.get('password')); day = null; await load(); }
  catch ({ code: c }) { b.disabled = false; $('#loginErr').innerHTML = `<div class="warn">${c === 'offline' ? 'เชื่อมต่อไม่ได้ กรุณาเช็กอินเทอร์เน็ต' : errText(c)}</div>`; }
});
// looks again each minute, but not in the middle of something
const idle = () => !document.hidden && who.on() && !saving && Date.now() - touched > 15000;
setInterval(() => { if (idle()) load(true); }, 60000);
document.addEventListener('visibilitychange', () => { if (idle()) load(true); });
if (who.on()) load(); else login();
