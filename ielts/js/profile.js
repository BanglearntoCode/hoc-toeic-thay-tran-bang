// Hồ sơ học sinh (họ tên + lớp IELTS) – hỗ trợ nhiều học sinh trên một máy dùng chung.
import { IELTS_CONFIG as CFG } from './config.js';
import * as S from './store.js';
import { el, modal, icon } from './ui.js';

export function validateName(raw) {
  const name = String(raw || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!name) return { error: 'Em vui lòng nhập họ và tên.' };
  if (name.length < 2) return { error: 'Họ và tên cần có ít nhất 2 ký tự.' };
  if (name.length > CFG.NAME_MAX) return { error: `Họ và tên tối đa ${CFG.NAME_MAX} ký tự.` };
  if (/[<>{}[\]\\=+@]/.test(name) || /^[-'"]/.test(name)) return { error: 'Họ và tên không được chứa ký tự đặc biệt.' };
  return { value: name };
}
export function validateClass(raw) {
  const c = String(raw || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (CFG.CLASSES.length) return CFG.CLASSES.includes(c) ? { value: c } : { error: 'Em vui lòng chọn lớp của mình trong danh sách.' };
  if (!c) return { error: 'Em vui lòng nhập mã lớp.' };
  if (c.length > CFG.CLASS_MAX || !/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(c)) return { error: 'Mã lớp chỉ gồm chữ, số, khoảng trắng, dấu - _ . (tối đa ' + CFG.CLASS_MAX + ' ký tự).' };
  return { value: c };
}

/** Hộp chọn/tạo hồ sơ. Trả về hồ sơ đã chọn hoặc null nếu hủy. */
export async function chooseProfile({ reason = '' } = {}) {
  if (window.LMS && window.LMS.on) return S.activeProfile();   // [LMS] hồ sơ lấy từ tài khoản đăng nhập
  const list = S.profiles();
  const current = S.activeProfile();
  const nameIn = el('input', { class: 'ie-input', id: 'ie-name', type: 'text', maxlength: CFG.NAME_MAX, autocomplete: 'name', placeholder: 'Ví dụ: Nguyễn Văn A', 'data-autofocus': true });
  const classIn = CFG.CLASSES.length
    ? el('select', { class: 'ie-input', id: 'ie-class' }, el('option', { value: '' }, '-- Chọn lớp IELTS --'), CFG.CLASSES.map((c) => el('option', { value: c }, c)))
    : el('input', { class: 'ie-input', id: 'ie-class', type: 'text', maxlength: CFG.CLASS_MAX, placeholder: 'Nhập mã lớp do giáo viên cung cấp' });
  const nameErr = el('p', { class: 'ie-field-error', id: 'ie-name-err', 'aria-live': 'polite' });
  const classErr = el('p', { class: 'ie-field-error', id: 'ie-class-err', 'aria-live': 'polite' });
  nameIn.setAttribute('aria-describedby', 'ie-name-err'); classIn.setAttribute('aria-describedby', 'ie-class-err');

  let picked = null;
  const existing = list.length ? el('div', { class: 'ie-profile-list' },
    el('p', { class: 'ie-label' }, 'Chọn hồ sơ đã có trên máy này'),
    el('ul', {}, list.map((p) => el('li', {},
      el('button', { type: 'button', class: 'ie-profile-pick' + (current && current.id === p.id ? ' is-current' : ''), 'data-profile': p.id,
        onclick: (e) => { picked = p; e.currentTarget.closest('dialog').ieClose(); } },
        icon('user'), el('span', {}, el('strong', {}, p.name), ' · ', p.classCode), current && current.id === p.id ? el('em', {}, ' (đang dùng)') : null)))),
    el('p', { class: 'ie-label ie-sep' }, 'Hoặc nhập học sinh mới')) : null;

  const body = el('form', { class: 'ie-profile-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); e.target.closest('dialog').querySelector('[data-value="ok"]').click(); } },
    reason ? el('p', { class: 'ie-muted' }, reason) : null,
    existing,
    el('div', { class: 'ie-field' }, el('label', { for: 'ie-name' }, 'Họ và tên *'), nameIn, nameErr),
    el('div', { class: 'ie-field' }, el('label', { for: 'ie-class' }, 'Lớp *'), classIn, classErr),
    CFG.CLASSES.length ? null : el('p', { class: 'ie-muted ie-small' }, 'Danh sách lớp IELTS chưa được cấu hình nên em nhập mã lớp do giáo viên cung cấp.'),
    el('button', { type: 'submit', hidden: true, tabindex: -1 }, 'Lưu'));

  // Hộp thoại: kiểm tra hợp lệ trước khi đóng
  return new Promise((resolve) => {
    const p = modal({ title: 'Thông tin học sinh', body, buttons: [{ label: 'Lưu và tiếp tục', value: 'ok', cls: '' }, { label: 'Hủy', value: null, cls: 'btn-ghost' }] });
    const dlg = document.querySelector('dialog.ie-modal:last-of-type');
    const okBtn = dlg.querySelector('[data-value="ok"]');
    okBtn.addEventListener('click', (e) => {
      const n = validateName(nameIn.value), c = validateClass(classIn.value);
      nameErr.textContent = n.error || ''; classErr.textContent = c.error || '';
      nameIn.setAttribute('aria-invalid', n.error ? 'true' : 'false'); classIn.setAttribute('aria-invalid', c.error ? 'true' : 'false');
      if (n.error || c.error) { e.stopImmediatePropagation(); (n.error ? nameIn : classIn).focus(); return; }
      picked = S.upsertProfile(n.value, c.value);
    }, { capture: true });
    p.then((v) => {
      if (picked && picked.profile) return resolve(picked.profile);   // hồ sơ mới
      if (picked && picked.id) { S.setActiveProfile(picked.id); return resolve(picked); } // hồ sơ cũ
      resolve(null);
    });
  });
}

/** Thanh "Học sinh: … · Đổi học sinh" dùng ở các trang danh sách. */
export function profileBar(onChange) {
  const p = S.activeProfile();
  const bar = el('div', { class: 'ie-profile-bar' },
    icon('user'),
    p ? el('span', { class: 'ie-profile-name' }, 'Học sinh: ', el('strong', {}, p.name), ' · Lớp ', el('strong', {}, p.classCode))
      : el('span', { class: 'ie-profile-name' }, 'Chưa chọn học sinh trên máy này'),
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: async () => { const r = await chooseProfile(); if (r) onChange && onChange(r); } },
      p ? 'Đổi học sinh' : 'Nhập thông tin'));
  return bar;
}
