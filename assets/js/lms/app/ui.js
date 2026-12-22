// Thành phần dùng chung của trang đăng nhập, góc học tập và trang quản lý. Mọi chữ từ dữ liệu đều đi qua text node, không ghép HTML.
export const LMS = window.LMS, sb = LMS && LMS.sb, rpc = LMS && LMS.rpc;
export const ROOT = window.LMS_ROOT;
export function h(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'value') n.value = v; else if (k === 'checked') n.checked = !!v; else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat(9).filter((x) => x != null && x !== false).map((x) => x instanceof Node ? x : String(x))); return n;
}
export const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, onclick }, label);
export const chip = (t, kind = '') => h('span', { class: 'chip ' + kind }, t);
export const empty = (t) => h('p', { class: 'empty' }, t);
let toastT;
export function toast(msg, bad) { document.querySelector('.toast')?.remove(); const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, msg); (document.querySelector('dialog[open]:last-of-type') || document.body).append(t); clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 4500); }
/** Chạy một việc: khóa nút khi đang chạy, báo lỗi rõ ràng, không nuốt lỗi. */
export async function run(button, fn, ok) {
  if (button) button.disabled = true;
  try { const r = await fn(); if (ok) toast(ok); return r === undefined ? true : r; } catch (e) { console.error(e); toast(e.message || 'Có lỗi, thử lại nhé.', true); return null; } finally { if (button) button.disabled = false; }
}
export function dialog(title, body, { wide, buttons = [] } = {}) {
  const d = h('dialog', { class: wide ? 'wide' : '', 'aria-label': title }), box = h('div', { class: 'dlg' }, h('div', { class: 'row between' }, h('h2', {}, title), btn('Đóng', () => d.close(), 'sm')), body, buttons.length ? h('div', { class: 'row end' }, buttons) : null);
  d.append(box); d.addEventListener('close', () => { const t = d.querySelector('.toast'); d.remove(); if (t) document.body.append(t); }); document.body.append(d); d.showModal(); return d;
}
export const confirmBox = (title, text, yes = 'Đồng ý') => new Promise((ok) => { let r = false; const d = dialog(title, h('p', { class: 'pre' }, text), { buttons: [btn(yes, () => { r = true; d.close(); }, 'main')] }); d.addEventListener('close', () => ok(r)); });

export function field(f, val) {
  const id = 'f-' + f.name; let input;
  if (f.type === 'check') { input = h('input', { type: 'checkbox', id, checked: val }); return { node: h('label', { class: 'check' }, input, h('span', {}, f.label, f.help ? h('small', { class: 'muted' }, ' ' + f.help) : null)), get: () => input.checked, input }; }
  if (f.type === 'checks') { const boxes = f.options.map(([v, t]) => ({ v, i: h('input', { type: 'checkbox', checked: (val || []).includes(v) }), t })); return { node: h('fieldset', { class: 'pick' }, h('legend', {}, h('b', {}, f.label)), boxes.length ? boxes.map((b) => h('label', { class: 'check' }, b.i, b.t)) : h('p', { class: 'muted' }, 'Chưa có mục nào.')), get: () => boxes.filter((b) => b.i.checked).map((b) => b.v), input: boxes[0]?.i }; }
  if (f.type === 'select') { input = h('select', { id }, f.options.map(([v, t]) => h('option', { value: v }, t))); input.value = val ?? f.options[0]?.[0] ?? ''; }
  else if (f.type === 'textarea') input = h('textarea', { id, value: val ?? '', maxlength: f.max || 4000 });
  else input = h('input', { id, type: f.type || 'text', value: val ?? '', maxlength: f.max || 200, min: f.min, max: f.maxval, step: f.step, autocomplete: 'off', required: f.required });
  return { node: h('label', { class: 'field' }, h('span', {}, f.label, f.required ? ' *' : ''), input, f.help ? h('small', {}, f.help) : null), get: () => input.value.trim(), input };
}
/** Hộp thoại nhập liệu. onSave nhận {tên: giá trị}; ném lỗi thì hộp thoại giữ nguyên nội dung đã nhập. */
export function formDialog(title, fields, initial, onSave, { save = 'Lưu', wide, extra } = {}) {
  const fs = fields.map((f) => [f, field(f, (initial || {})[f.name] ?? f.value)]), err = h('p', { class: 'err', role: 'alert' });
  const submit = h('button', { type: 'submit', class: 'btn main' }, save);
  const form = h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; const out = {}; for (const [f, x] of fs) { out[f.name] = x.get(); if (f.required && !String(out[f.name]).trim()) { err.textContent = 'Cần nhập: ' + f.label; x.input.focus(); return; } }
    submit.disabled = true; try { await onSave(out); d.close(); } catch (x) { err.textContent = x.message; } finally { submit.disabled = false; } } },
    h('div', { class: 'grid2' }, fs.filter(([f]) => !['textarea', 'checks', 'check'].includes(f.type)).map(([, x]) => x.node)), fs.filter(([f]) => ['textarea', 'checks', 'check'].includes(f.type)).map(([, x]) => x.node), extra, err, h('div', { class: 'row end' }, submit));
  const d = dialog(title, form, { wide }); return { dialog: d, fields: Object.fromEntries(fs.map(([f, x]) => [f.name, x])) };
}
/** cols: [{t: tiêu đề, v: dòng → Node hoặc chữ, s?: dòng → giá trị sắp xếp}]. */
export function table(cols, rows, { none = 'Chưa có dữ liệu.', page = 50 } = {}) {
  let sortBy = null, dir = 1, shown = page; const wrap = h('div', { class: 'stack' });
  const draw = () => {
    if (!rows.length) return wrap.replaceChildren(empty(none));
    const list = sortBy == null ? rows : [...rows].sort((a, b) => { const x = cols[sortBy].s(a), y = cols[sortBy].s(b); return (x == null ? 1 : y == null ? -1 : typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'vi')) * dir; });
    wrap.replaceChildren(h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Bảng dữ liệu' }, h('table', {}, h('thead', {}, h('tr', {}, cols.map((c, i) => h('th', { scope: 'col', 'aria-sort': sortBy === i ? (dir > 0 ? 'ascending' : 'descending') : null }, c.s ? h('button', { type: 'button', style: 'background:none;border:0;padding:0;font-weight:inherit;cursor:pointer', onclick: () => { dir = sortBy === i ? -dir : 1; sortBy = i; draw(); } }, c.t, sortBy === i ? (dir > 0 ? ' ▲' : ' ▼') : '') : c.t)))),
      h('tbody', {}, list.slice(0, shown).map((r) => h('tr', {}, cols.map((c) => h('td', {}, c.v(r)))))))), list.length > shown ? h('div', { class: 'row' }, btn(`Xem thêm (còn ${list.length - shown})`, () => { shown += 200; draw(); }, 'sm')) : '');
  };
  draw(); return wrap;
}
/** Đọc hết bảng qua từng trang 1000 dòng (giới hạn của Supabase). */
export async function all(name, cols = '*', f = (q) => q, order = null, max = 20000) {
  const out = [];
  for (let i = 0; i < max; i += 1000) { let q = f(sb.from(name).select(cols)); if (order) q = q.order(order.replace('-', ''), { ascending: !order.startsWith('-') }); const r = await q.range(i, i + 999); if (r.error) throw new Error(r.error.message); out.push(...r.data); if (r.data.length < 1000) break; }
  return out;
}
const TZ = 'Asia/Ho_Chi_Minh';
export const dt = (x) => x ? new Date(x).toLocaleString('vi-VN', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
export const day = (x) => x ? String(x).slice(0, 10).split('-').reverse().join('/') : '';
export const today = (off = 0) => new Date(Date.now() + off * 864e5).toLocaleDateString('en-CA', { timeZone: TZ });
export const fromLocal = (v) => v ? new Date(v + ':00+07:00').toISOString() : null;
export const toLocal = (x) => x ? new Date(Date.parse(x) + 7 * 36e5).toISOString().slice(0, 16) : '';
export const dur = (s) => { s = Math.round(s || 0); return s >= 3600 ? `${Math.floor(s / 3600)} giờ ${Math.floor(s % 3600 / 60)} phút` : s >= 60 ? `${Math.floor(s / 60)} phút` : `${s} giây`; };
export const n1 = (x) => x == null ? '' : String(+Number(x).toFixed(2)).replace('.', ',');
export function score(s) {
  if (s.scale === 'band') return s.band == null ? (s.correct != null && s.total ? `${n1(s.correct)}/${s.total}, dưới band 2,5` : 'Chờ chấm') : 'Band ' + Number(s.band).toFixed(1).replace('.', ',') + (s.correct != null && s.total ? ` (${n1(s.correct)}/${s.total})` : '');
  if (s.status === 'PENDING_REVIEW' || s.status === 'AI_DRAFT_READY') return `${n1(s.correct)}/${s.total ?? ''}, chưa tính câu dịch`;
  return s.total ? `${n1(s.correct)}/${s.total}` + (s.score != null ? ` (${n1(s.score)}%)` : '') : s.score == null ? '' : n1(s.score);
}
export const SUB = { AUTO_GRADED: ['Đã chấm', 'ok'], PENDING_REVIEW: ['Chờ chấm', 'warn'], AI_DRAFT_READY: ['Có bản nháp, chờ duyệt', 'warn'], APPROVED: ['Đã duyệt', 'ok'], RETURNED: ['Đã trả bài', 'ok'] };
export const subChip = (s) => chip(...(SUB[s] || [s])); export const ROW = { missing: ['Chưa nộp', 'bad'], in_progress: ['Đang làm', 'warn'], pending_review: ['Chờ chấm', 'warn'], submitted: ['Đã nộp', 'ok'], excused: ['Được miễn', ''] };
export async function copy(t, ok = 'Đã sao chép.') { try { await navigator.clipboard.writeText(t); toast(ok); } catch { const a = h('textarea', { value: t }); dialog('Sao chép nội dung', a); a.select(); } }
export function download(name, blob) { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
export const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
export async function logout() { try { await LMS.push(); } catch { /* vẫn đăng xuất; bản nháp còn trên máy */ } await sb.auth.signOut({ scope: 'local' }); location.href = ROOT + 'dang-nhap.html'; }
/** Phiên và quyền luôn hỏi máy chủ, không suy ra từ email hay dữ liệu trong trình duyệt. */
export async function session() {
  const s = (await sb.auth.getSession()).data.session; if (!s) return null;
  const me = await rpc('me'); if (!me) { await sb.auth.signOut({ scope: 'local' }); return null; }
  LMS.me = me; LMS.staff = !!(me.admin || me.teacher); return me;
}
export const ERR = (e) => h('div', { class: 'card stack' }, h('h2', {}, 'Chưa tải được trang'), h('p', {}, e.message || String(e)), h('div', { class: 'row' }, btn('Thử lại', () => location.reload(), 'main'), btn('Đăng xuất', logout)));
