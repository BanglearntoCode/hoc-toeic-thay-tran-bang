/*
 * XÁC NHẬN NGƯỜI HỌC trước khi hiện dữ liệu cá nhân (viec-hoc.html, so-tay.html).
 * Website không có tài khoản: tên và lớp chỉ là thông tin tự khai, không phải xác thực. Vì vậy trên máy dùng chung, trang không tự
 * mở bài của hồ sơ gần nhất mà hỏi "đây có phải em không". Lựa chọn chỉ giữ trong thẻ trình duyệt này (sessionStorage).
 */
import * as N from './nguon.mjs';
const el = window.App.el;
const KEY = 'tb-viec-hoc-xac-nhan-v1';
const load = () => { try { const v = JSON.parse(sessionStorage.getItem(KEY)); return v && v.v === 1 && Array.isArray(v.ok) ? v.ok : []; } catch (e) { return []; } };
const save = (ok) => { try { sessionStorage.setItem(KEY, JSON.stringify({ v: 1, ok })); } catch (e) { /* bỏ qua: hỏi lại lần sau */ } };

let memory = null;       // khi trình duyệt chặn sessionStorage
/** Hồ sơ đã được xác nhận trong thẻ này và vẫn đang là hồ sơ đang dùng của khóa tương ứng. */
export function confirmed() { const ok = memory || load(); return N.identities().filter((x) => ok.includes(N.identityKey(x))); }
export function forget() { memory = []; save([]); }

const COURSE_LINKS = [['grammar.html', '25 chuyên đề ngữ pháp'], ['tenses.html', 'Luyện tập 12 thì'], ['toeic.html', 'Luyện đề TOEIC'], ['ielts/index.html', 'Luyện IELTS'], ['luyen-nghe/index.html', 'Luyện nghe A1–B2']];
export const courseLinks = () => el('ul', { class: 'vh-courses' }, COURSE_LINKS.map(([href, t]) => el('li', {}, el('a', { href }, t))));

/** Màn hình hỏi người học. done() được gọi sau khi xác nhận. */
export function gate(done) {
  const ids = N.identities();
  if (!ids.length) {
    return el('div', { class: 'card' }, el('h2', { class: 'vh-h2' }, 'Chưa có bài nào trên máy này'),
      el('p', {}, 'Khi em làm bài trên máy này, bài đang làm và kết quả sẽ hiện ở đây. Bài làm trên máy khác không tự chuyển sang.'),
      el('p', { class: 'vh-strong' }, 'Chọn một khóa để bắt đầu:'), courseLinks());
  }
  const groups = new Map();
  ids.forEach((x) => { const k = N.personKey(x); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); });
  const list = [...groups.values()], single = list.length === 1;
  const boxes = [];
  const err = el('p', { class: 'field-error', role: 'alert' });
  const label = (g) => [el('strong', {}, g[0].name), ' · ' + g[0].className, el('small', {}, 'Khóa: ' + g.map((x) => N.SRC_LABEL[x.src]).join('; '))];
  const go = () => {
    const ok = single ? list[0] : list.filter((g, i) => boxes[i].checked).flat();
    if (!ok.length) { err.textContent = 'Em chọn ít nhất một dòng là của em nhé.'; boxes[0].focus(); return; }
    memory = ok.map(N.identityKey); save(memory);
    done();
  };
  return el('div', { class: 'card vh-gate' },
    el('h2', { class: 'vh-h2' }, single ? 'Đây có phải em không?' : 'Em là ai trong các hồ sơ này?'),
    el('p', { class: 'muted' }, single ? 'Máy có thể nhiều bạn dùng chung nên trang hỏi trước khi mở bài làm.' : 'Các khóa trên máy này đang dùng tên hoặc lớp khác nhau. Em chỉ chọn những dòng là của em.'),
    single ? el('p', { class: 'vh-person' }, label(list[0]))
      : el('div', { class: 'vh-persons' }, list.map((g) => { const b = el('input', { type: 'checkbox' }); boxes.push(b); return el('label', { class: 'vh-person' }, b, el('span', {}, label(g))); })),
    err,
    el('div', { class: 'btn-row' }, el('button', { class: 'btn', type: 'button', onclick: go }, single ? 'Đúng là em' : 'Xem việc học của em')),
    el('details', { class: 'vh-more' }, el('summary', {}, 'Không phải em?'),
      el('p', {}, 'Em mở khóa đang học và nhập đúng họ tên, lớp của em ở đó. Sau đó quay lại trang này. Bài của bạn khác vẫn được giữ nguyên.'), courseLinks()));
}
export const whoLine = (ids, onChange) => {
  const names = [...new Map(ids.map((x) => [N.personKey(x), `${x.name} (${x.className})`])).values()];
  return el('p', { class: 'vh-who' }, el('span', {}, 'Đang xem bài của ', el('strong', {}, names.join(', '))),
    el('button', { type: 'button', class: 'vh-link', onclick: () => { forget(); onChange(); } }, 'Đổi người học'));
};
