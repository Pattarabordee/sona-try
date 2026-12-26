// small things both screens need
export const esc = s => String(s).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt()};`);
export const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
export const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
export const baht = satang => (satang / 100).toLocaleString('th-TH') + '.-'; // the shop writes prices as "150.-"
export const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const dayPart = (day, locale, o) => new Date(day + 'T00:00:00Z').toLocaleDateString(locale, { timeZone: 'UTC', ...o });
export const shownPhone = p => p.startsWith('0') ? p : '+' + p; // foreign numbers are stored without their +
// what a customer may ask us to be careful with, as api/care.js knows it. The words are health data: show them only when someone taps
export const CARE = { ear: ['เพิ่งเจาะหู', 'New ear piercing'], surgery: ['เพิ่งศัลยกรรม', 'Recent surgery'], other: ['อื่น ๆ', 'Other'] };
export const careSent = c => c.on.length ? { on: c.on, note: c.on.includes('other') ? c.note : '' } : null; // a note whose box is no longer ticked stays here
export const toggled = (list, k) => list.includes(k) ? list.filter(x => x !== k) : [...list, k];
const digits = p => p.replace(/[^\d+]/g, '').replace(/^\+660?/, '0').replace(/\D/g, '');
export const phoneOk = p => (/^\s*\+(?!\s*66)/.test(p) ? /^[1-9]\d{7,14}$/ : /^0\d{8,9}$/).test(digits(p));
