// what the iPad and the owner's page share: the login, buttons, messages
import { esc, store, hm, CARE } from './shared.js';
const { api, auth } = window.SONA;
export const $ = s => document.querySelector(s);

// why a slip was refused, as api/slip.js answers it
export const SLIP = {
  slip_unreadable: 'อ่านสลิปไม่ได้ ถ่ายใหม่ให้เห็น QR บนสลิปชัด ๆ', slip_not_found: 'ธนาคารยังไม่พบรายการนี้ รอ 1-2 นาทีแล้วลองใหม่', slip_fake: 'สลิปไม่ผ่านการตรวจกับธนาคาร',
  slip_used: 'สลิปนี้ใช้ไปแล้ว', slip_counted: 'พนักงานยืนยันเงินโอนยอดนี้ไปแล้วในคิวก่อนหน้า ดูในแอปธนาคารว่ามีเงินเข้าอีกครั้งไหม ถ้ามีให้ยืนยันเงินโอนเอง', slip_account: 'บัญชีปลายทางไม่ใช่ของสาขานี้', slip_amount: 'ยอดในสลิปไม่ตรงกับยอดที่ต้องชำระ', slip_old: 'สลิปนี้ไม่ใช่ของการใช้บริการครั้งนี้',
  slip_unavailable: 'ระบบตรวจสลิปขัดข้อง กรุณาลองใหม่ หรือรับเงินสดแทน',
};

/* ---------- login: the password goes to Supabase Auth only, never to our API ---------- */
// key: where this page keeps its session; root: the API behind it, under config.js's api
export const makeSession = (key, root) => {
  let session = JSON.parse(store.get(key) ?? 'null'), renewing = null;
  const keep = s => { session = s && { access: s.access_token, refresh: s.refresh_token, until: Date.now() + s.expires_in * 1000 }; store.set(key, JSON.stringify(session)); };
  const authCall = async (grant, body) => {
    const res = await fetch(`${auth.url}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: auth.key, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }).catch(() => { throw { code: 'offline' }; });
    if (res.ok) return res.json();
    throw { code: res.status === 400 || res.status === 401 || res.status === 403 ? 'bad_login' : 'server_error' };
  };
  // a refresh token works once, so everyone waits for the same renewal, and another tab's newer session is used first
  const renew = () => renewing ??= (async () => {
    const was = session, now = JSON.parse(store.get(key) ?? JSON.stringify(was));
    if (!now) throw { code: 'bad_login' }; // logged out in another tab
    if (now.refresh !== was.refresh && now.until > Date.now() + 60000) { session = now; return; }
    const got = await authCall('refresh_token', { refresh_token: now.refresh });
    if (session !== was) throw { code: 'unauthorized' }; // logged out meanwhile: do not bring it back
    keep(got);
  })().finally(() => { renewing = null; });

  const call = async (method, path, body, again) => {
    if (!session) throw { code: 'unauthorized' };
    const was = session;
    try { if (again || session.until < Date.now() + 60000) await renew(); } catch (e) { if (e.code !== 'bad_login') throw e; if (session === was) keep(null); throw { code: 'unauthorized' }; }
    let res, data;
    try {
      res = await fetch(api + root + path, { method, headers: { authorization: 'Bearer ' + session.access, ...(body && { 'content-type': body instanceof Blob ? body.type || 'image/jpeg' : 'application/json' }) }, body: body instanceof Blob ? body : body && JSON.stringify(body), signal: AbortSignal.timeout(method === 'GET' ? 10000 : 20000) });
      data = await res.json();
    } catch { throw { code: 'offline' }; }
    if (res.status === 401 && !again) return call(method, path, body, true);
    if (!res.ok) throw data;
    return data;
  };
  return {
    call, on: () => !!session, forget: () => keep(null),
    signIn: async (email, password) => keep(await authCall('password', { email, password })),
    signOut: () => {
      const token = session?.access; keep(null);
      if (token) fetch(auth.url + '/auth/v1/logout?scope=local', { method: 'POST', headers: { apikey: auth.key, authorization: 'Bearer ' + token } }).catch(() => {}); // already forgotten here either way
    },
  };
};
export const loginForm = (title, label, error) => `<form class="login" id="login"><h1 class="logo">sōna</h1><p style="text-align:center">${title}</p>
    <label class="field">${label}<input name="email" type="email" autocomplete="username" required></label>
    <label class="field">รหัสผ่าน<input name="password" type="password" autocomplete="current-password" required></label>
    <div id="loginErr" role="alert">${error ? `<div class="warn">${error}</div>` : ''}</div><button class="primary">เข้าสู่ระบบ</button></form>`;

/* ---------- drawing ---------- */
export const careList = c => `<ul style="margin:0;padding-left:20px;font-size:17px">${c.on.map(k => `<li>${esc(k === 'other' ? 'อื่น ๆ: ' + (c.note || 'ไม่ได้ระบุ กรุณาถามลูกค้า') : CARE[k][0])}</li>`).join('')}</ul>`;
export const btn = (act, text, cls, o = {}) => `<button type="button" class="${cls}" data-act="${act}" ${Object.entries(o).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${text}</button>`;
export const h2 = text => `<h2 id="sheetT" tabindex="-1">${text}</h2>`;
export const shut = btn('close', 'ปิด', 'ghost');
// neighbouring half hours with the same number, as one line
export const runs = (from, to, value) => {
  const out = [];
  for (let t = from; t < to; t += 30) { const v = value(t), l = out.at(-1); if (l && l[2] === v) l[1] = t + 30; else out.push([t, t + 30, v]); }
  return out.filter(r => r[2]);
};
// redrawing replaces the button that was just pressed; put a keyboard or screen-reader user back on it
export const keepFocus = (root, change) => {
  const a = root.contains(document.activeElement) ? document.activeElement : null, sel = a && ['f', 'act', 'id', 'k', 'to', 'staff'].filter(k => a.dataset[k]).map(k => `[data-${k}="${CSS.escape(a.dataset[k])}"]`).join('');
  const caret = ['text', 'tel', 'search', 'textarea'].includes(a?.type) ? a.selectionStart : null;
  change();
  const again = sel && root.querySelector(sel);
  if (again) { again.focus({ preventScroll: true }); if (caret !== null) again.setSelectionRange(caret, caret); }
};
let toastTimer;
export const toast = (text, bad = false) => {
  const t = $('#toast'), el = $('#sheet'); (el.open ? el : document.body).append(t); // outside an open sheet it would be silent to a screen reader
  t.textContent = text; t.className = bad ? 'bad' : '';
  t.hidePopover(); t.showPopover(); // shown last, so it lies above an open sheet
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidePopover(), 6000);
};
