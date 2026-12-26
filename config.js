// config.js of the online try-out. The code comes with the link, after the # so it never reaches the web host's log. It stays
// in the address, for whoever copies it or goes on in another browser (LINE, Messenger), and on this device
(() => {
  const root = 'https://esndxezbmusqqqasriuj.supabase.co/functions/v1/sona-try', gate = 'sb_publishable_KeuoxYOUKV7gU15DBc85dA_AVElc4ZO', store = localStorage, page = location.pathname.split('/').pop() || 'index.html', role = new URLSearchParams(location.search).get('as');
  const given = location.hash.match(/^#k=([0-9a-f]{12})$/)?.[1];
  if (given) store.setItem('try-code', given);
  const code = store.getItem('try-code');
  if (!code && page !== 'index.html') { location.replace('index.html'); return; }
  if (code) history.replaceState(null, '', location.pathname + location.search + '#k=' + code);
  if (!store.getItem('lang')) store.setItem('lang', 'th'); // the steps on the first page are in Thai
  // Supabase lets a call through to the function when Authorization holds the project's public key: so that goes there, and who we are goes beside it
  const send = window.fetch;
  let resting = false; // a screen left on asks nothing more: the free plan has a monthly limit
  if (gate) window.fetch = (url, o = {}) => {
    if (!String(url).startsWith(root)) return send(url, o);
    if (resting) return new Promise(() => {});
    const h = new Headers(o.headers); h.set('x-try', h.get('authorization') ?? h.get('apikey') ?? ''); h.delete('apikey'); h.set('authorization', 'Bearer ' + gate);
    return send(url, { ...o, headers: h });
  };
  const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => (b % 36).toString(36)).join('');
  const u = store.getItem('try-u') ?? fresh(); store.setItem('try-u', u);
  const api = root + '/api/v1', devToken = code + '.' + u;
  window.SONA = {
    api, liffId: '', auth: { url: root, key: code + '.' + (role ?? 'owner') }, devToken, phone: '087000' + String(parseInt(u.slice(-6), 36) % 10000).padStart(4, '0'), book: 'book.html', code, newCustomer: () => store.setItem('try-u', fresh()),
    chat: text => fetch(api + '/try/chat', { method: 'POST', headers: { authorization: 'Bearer ' + devToken, 'content-type': 'application/json' }, body: JSON.stringify({ text }) }),
  };
  // straight in, without the login form
  const key = page === 'counter.html' ? 'session' : page === 'owner.html' ? 'owner' : null, token = code + '.' + role;
  if (key && role && JSON.parse(store.getItem(key) ?? 'null')?.access !== token) store.setItem(key, JSON.stringify({ access: token, refresh: token, until: Date.now() + 31536e6 }));
  if (page === 'index.html') return;
  let idle;
  const awake = () => { clearTimeout(idle); idle = setTimeout(() => {
    resting = true;
    const b = document.createElement('button');
    b.id = 'rest'; b.textContent = 'พักหน้าจอไว้ แตะเพื่อเล่นต่อ'; b.onclick = () => location.reload();
    b.style.cssText = 'position:fixed;inset:0;z-index:99;border:0;background:#34506Bee;color:#fff;font:600 22px system-ui,sans-serif';
    document.body.append(b); b.focus();
  }, 30 * 60000); };
  addEventListener('pointerdown', awake); addEventListener('keydown', awake); awake();
  const bar = document.createElement('nav');
  bar.style.cssText = 'display:flex;gap:4px 14px;flex-wrap:wrap;align-items:center;justify-content:center;background:#34506B;color:#fff;font:14px/1.4 system-ui,sans-serif;padding:2px 12px';
  const link = (href, text) => `<a href="${href}" style="color:#fff;display:inline-flex;align-items:center;min-height:44px">${text}</a>`;
  bar.innerHTML = '<span>ระบบทดลอง</span>' + link('index.html', 'หน้าแรก') + (key ? '' : page === 'chat.html' ? link('book.html', 'หน้าจองคิว') : link('chat.html', 'แชท LINE'));
  document.body.prepend(bar);
})();
