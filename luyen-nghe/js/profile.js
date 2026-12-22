// Hồ sơ học sinh riêng của khóa Luyện nghe (họ tên + lớp tự nhập). Không bắt buộc chọn lớp TOEIC/IELTS.
import { LN_CONFIG as CFG } from './config.js?v=20261220u';
import * as S from './store.js?v=20261220u';
import { el, modal, icon } from './dom.js?v=20261222r';

const clean = (s) => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim();
export function validateName(raw) {
  const v = clean(raw);
  if (!v) return { error: 'Em vui lòng nhập họ và tên.' };
  if (v.length < 2) return { error: 'Họ và tên cần có ít nhất 2 ký tự.' };
  if (v.length > CFG.NAME_MAX) return { error: `Họ và tên tối đa ${CFG.NAME_MAX} ký tự.` };
  if (/[<>{}[\]\\=+@]/.test(v) || /^[-'"]/.test(v)) return { error: 'Họ và tên không được chứa ký tự đặc biệt.' };
  return { value: v };
}
export function validateClass(raw) {
  const v = clean(raw);
  if (!v) return { error: 'Em vui lòng nhập lớp (ví dụ: 6A, Lớp tối thứ 3, Tự học).' };
  if (v.length > CFG.CLASS_MAX || !/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(v)) return { error: `Lớp chỉ gồm chữ, số, khoảng trắng, dấu - _ . (tối đa ${CFG.CLASS_MAX} ký tự).` };
  return { value: v };
}

/** Chọn hồ sơ có sẵn hoặc tạo mới. Trả về hồ sơ hoặc null nếu hủy. */
export function chooseProfile(reason = '') {
  if (window.LMS && window.LMS.on) return Promise.resolve(S.activeProfile());   // [LMS] hồ sơ lấy từ tài khoản đăng nhập
  const list = S.profiles();
  const cur = S.activeProfile();
  const nameIn = el('input', { class: 'ln-input', id: 'ln-name', type: 'text', maxlength: CFG.NAME_MAX, autocomplete: 'name', placeholder: 'Ví dụ: Nguyễn Văn A', 'data-autofocus': true, 'aria-describedby': 'ln-name-err' });
  const classIn = el('input', { class: 'ln-input', id: 'ln-class', type: 'text', maxlength: CFG.CLASS_MAX, placeholder: 'Ví dụ: 6A hoặc Tự học', 'aria-describedby': 'ln-class-err' });
  const nameErr = el('p', { class: 'ln-field-error', id: 'ln-name-err' });
  const classErr = el('p', { class: 'ln-field-error', id: 'ln-class-err' });
  let picked = null;
  const body = el('form', { class: 'ln-profile-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); e.target.closest('dialog').querySelector('[data-value="ok"]').click(); } },
    reason ? el('p', { class: 'ln-muted' }, reason) : null,
    list.length ? el('div', { class: 'ln-profile-list' },
      el('p', { class: 'ln-label' }, 'Chọn hồ sơ đã có trên máy này'),
      el('ul', {}, list.map((p) => el('li', {}, el('button', { type: 'button', class: 'ln-profile-pick' + (cur && cur.id === p.id ? ' is-current' : ''),
        onclick: (e) => { picked = p; e.currentTarget.closest('dialog').lnClose('pick'); } },
        icon('user'), el('span', {}, el('strong', {}, p.name), ' · ', p.classCode), cur && cur.id === p.id ? el('em', {}, ' (đang dùng)') : null)))),
      el('p', { class: 'ln-label' }, 'Hoặc nhập học sinh mới')) : null,
    el('div', { class: 'ln-field' }, el('label', { for: 'ln-name' }, 'Họ và tên *'), nameIn, nameErr),
    el('div', { class: 'ln-field' }, el('label', { for: 'ln-class' }, 'Lớp *'), classIn, classErr),
    el('p', { class: 'ln-muted ln-small' }, 'Thông tin chỉ lưu trên máy này để tách bài làm của từng em.'),
    el('button', { type: 'submit', hidden: true, tabindex: -1 }, 'Lưu'));
  const p = modal({ title: 'Thông tin học sinh', body, buttons: [{ label: 'Lưu và tiếp tục', value: 'ok' }, { label: 'Hủy', value: null, cls: 'btn-ghost' }] });
  const dlg = document.querySelector('dialog.ln-modal:last-of-type');
  dlg.querySelector('[data-value="ok"]').addEventListener('click', (e) => {
    const n = validateName(nameIn.value), c = validateClass(classIn.value);
    nameErr.textContent = n.error || ''; classErr.textContent = c.error || '';
    nameIn.setAttribute('aria-invalid', String(!!n.error)); classIn.setAttribute('aria-invalid', String(!!c.error));
    if (n.error || c.error) { e.stopImmediatePropagation(); (n.error ? nameIn : classIn).focus(); return; }
    picked = S.upsertProfile(n.value, c.value).profile;
  }, { capture: true });
  return p.then((v) => {
    if (v === 'ok' && picked) return picked;
    if (v === 'pick' && picked) { S.setActiveProfile(picked.id); return picked; }
    return null;
  });
}

export async function ensureProfile(reason) {
  return S.activeProfile() || chooseProfile(reason);
}

export function profileBar(onChange) {
  const p = S.activeProfile();
  return el('div', { class: 'ln-profile-bar' }, icon('user'),
    p ? el('span', {}, 'Học sinh: ', el('strong', {}, p.name), ' · Lớp ', el('strong', {}, p.classCode)) : el('span', {}, 'Chưa chọn học sinh trên máy này'),
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: async () => { const r = await chooseProfile(); if (r) onChange && onChange(r); } }, p ? 'Đổi học sinh' : 'Nhập thông tin'));
}
