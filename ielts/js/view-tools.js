// Công cụ hiển thị dùng chung cho trang luyện từng Passage (page-lesson.js) và Reading Full Test (reading-full/).
// Chỉ lo giao diện: thanh chia cột, hộp cài đặt, chữa từng câu, xem dẫn chứng rồi quay lại. Không đọc/ghi bài làm, không chấm, không gửi.
// Chữa từng câu dùng window.ReviewNav (assets/js/review-nav.js); trang gọi phải nạp file đó trước.
import { el, modal, typeLabel } from './ui.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Thanh chia hai cột: kéo chuột/chạm, phím ← → (±5%), Home hoặc nhấp đúp về mặc định. Tỉ lệ nằm ở biến CSS --ie-left của app. */
export function createSplitBar({ app, work, value, base = 55, min = 30, max = 70, minPx = 300, onSave }) {
  let split = clamp(Number(value) || base, min, max);
  const bar = el('div', { class: 'ie-splitter', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': 'Kéo để đổi độ rộng bài đọc và câu hỏi', 'aria-valuemin': min, 'aria-valuemax': max }, el('span', { 'aria-hidden': 'true' }));
  function set(v, save) {
    const w = work.getBoundingClientRect().width, lo = w ? Math.max(min, (100 * minPx) / w) : min, hi = w ? Math.min(max, 100 - (100 * minPx) / w) : max;
    split = hi >= lo ? clamp(v, lo, hi) : 50;
    app.style.setProperty('--ie-left', split + '%');
    bar.setAttribute('aria-valuenow', String(Math.round(split)));
    bar.setAttribute('aria-valuetext', `Bài đọc ${Math.round(split)}%, câu hỏi ${Math.round(100 - split)}%`);
    if (save) onSave(Math.round(split));
  }
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); bar.setPointerCapture(e.pointerId);
    const r = work.getBoundingClientRect();
    const move = (ev) => set(((ev.clientX - r.left) / r.width) * 100);
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); onSave(Math.round(split)); };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  });
  bar.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
    if (d) { e.preventDefault(); set(split + d, true); } else if (e.key === 'Home') { e.preventDefault(); set(base, true); }
  });
  bar.addEventListener('dblclick', () => set(base, true));
  app.style.setProperty('--ie-left', split + '%');
  bar.setAttribute('aria-valuenow', String(Math.round(split)));
  return { el: bar, set: (v) => set(v, true), get value() { return Math.round(split); } };
}

/**
 * Nút ⚙ mở hộp cài đặt.
 *   font: { get, step(±1) }, split: { get, set, presets } (bỏ qua khi màn hình hẹp), actions: [{ label(), onclick }], help: [chuỗi]
 */
export function settingsButton({ cls = 'ie-tool', isNarrow, font, split, actions = [], help = [] }) {
  const open = () => {
    const val = el('output', { class: 'ie-set-val', 'aria-live': 'polite' }, font.get() + ' px');
    const fb = (d, t, label) => el('button', { type: 'button', class: 'ie-tool', 'aria-label': label, onclick: () => { font.step(d); val.textContent = font.get() + ' px'; } }, t);
    const presets = split && !isNarrow() ? split.presets.map((v) => el('button', { type: 'button', class: 'ie-tool', 'aria-pressed': String(split.get() === v), onclick: (e) => { split.set(v); presets.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, `${v}/${100 - v}`)) : null;
    const row = (label, ...kids) => el('div', { class: 'ie-set-row', role: 'group', 'aria-label': label }, el('span', {}, label), el('span', { class: 'ie-set-ctl' }, kids));
    modal({ title: 'Cài đặt và trợ giúp', className: 'ie-settings', body: el('div', {},
      row('Cỡ chữ', fb(-1, 'A−', 'Giảm cỡ chữ'), val, fb(1, 'A+', 'Tăng cỡ chữ')),
      presets ? row('Bài đọc / Câu hỏi', presets) : null,
      actions.length ? el('div', { class: 'ie-btn-row' }, actions.map((a) => el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: (e) => { e.currentTarget.closest('dialog').ieClose(); a.onclick(); } }, a.label()))) : null,
      help.length ? [el('h3', { class: 'ie-h3' }, 'Cách dùng'), el('ul', { class: 'ie-help' }, help.map((t) => el('li', {}, t)))] : null) });
  };
  return el('button', { type: 'button', class: cls + ' ie-set-btn', 'aria-label': 'Cài đặt và trợ giúp', title: 'Cài đặt và trợ giúp', onclick: open }, '⚙');
}

/**
 * Xem dẫn chứng trong bài đọc rồi quay lại đúng chỗ đang đọc.
 *   pane: khung cuộn của bài đọc; key(): mã Passage đang mở; isNarrow(); toPassage(item); toQuestions()
 */
export function createEvidenceNav({ pane, key = () => 0, isNarrow, toPassage, toQuestions }) {
  const tops = {};          // khung ẩn (display:none) mất vị trí cuộn nên tự nhớ theo Passage
  let back = null, shown = null;
  const posBtn = el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: () => { const b = back; hide(); if (b) { toPassage(b.key); pane.scrollTop = b.top; if (b.from && b.from.offsetParent) b.from.focus({ preventScroll: true }); else pane.focus({ preventScroll: true }); } } }, '↩ Về chỗ đang đọc');
  const qBtn = el('button', { type: 'button', class: 'btn btn-sm', onclick: () => { const b = back; hide(); toQuestions(); if (b && b.from && b.from.isConnected) { b.from.scrollIntoView({ block: 'center' }); b.from.focus({ preventScroll: true }); } } });
  const bar = el('div', { class: 'ie-ev-nav', role: 'group', 'aria-label': 'Sau khi xem dẫn chứng', hidden: true }, qBtn, posBtn);
  pane.append(bar);
  pane.addEventListener('scroll', () => { if (pane.clientHeight) tops[key()] = pane.scrollTop; }, { passive: true });
  function hide() { bar.hidden = true; back = null; }
  return {
    /** Trả về false nếu trích đoạn không có trong bài đọc. */
    open({ pv, ev, passage = key(), number, from }) {
      const top = tops[passage] || 0;
      if (shown && shown !== pv) shown.clearEvidence();
      toPassage(passage);
      if (!pv.showEvidence(ev)) { hide(); return false; }
      shown = pv;
      back = { key: passage, top, from };
      qBtn.textContent = '← Câu ' + number;
      qBtn.hidden = !isNarrow();
      bar.hidden = false;
      return true;
    },
    clear() { hide(); if (shown) shown.clearEvidence(); shown = null; },
    /** Vị trí đọc đã nhớ của Passage đang mở (dùng khi hiện lại khung bài đọc). */
    restore() { pane.scrollTop = tops[key()] || 0; },
  };
}

/** Số lựa chọn đúng / thiếu / sai của một nhóm choose_two (không xét thứ tự). */
export function pairCounts(qs, rows, answers) {
  const right = qs.filter((q) => (rows[q.id] || {}).status === 'correct').length;
  const missing = qs.filter((q) => !String(answers[q.id] || '').trim()).length;
  return { right, missing, wrong: Math.max(0, qs.length - right - missing) };
}

/** Thẻ chữa một nhóm choose_two: gộp một thẻ, đáp án thứ tự bất kỳ, lời giải gắn theo MÃ chuẩn. */
export function pairCard({ g, qs, rows, answers, idPrefix, cls = '', optText, withText, evidenceRow, extra }) {
  const c = pairCounts(qs, rows, answers);
  const mine = qs.map((q) => String(answers[q.id] || '').trim()).filter(Boolean);
  const st = c.right === qs.length ? 'is-correct' : mine.length ? 'is-wrong' : 'is-blank';
  const all = g.questions.slice().sort((x, y) => x.number - y.number);
  const keyOf = Object.fromEntries(all.map((q) => [q.acceptedAnswers[0], q]));
  const codes = g.unorderedAnswers && g.unorderedAnswers.length ? g.unorderedAnswers : all.map((q) => q.acceptedAnswers[0]);
  return el('li', { class: `ie-ritem ie-ritem-pair ${cls} ${st}`, id: idPrefix + qs[0].number, 'data-number': qs[0].number, 'data-pair': g.id },
    qs.slice(1).map((q) => el('span', { class: 'ie-anchor', id: idPrefix + q.number, 'data-number': q.number })),
    el('div', { class: 'ie-ritem-head' }, el('span', { class: 'ie-qnum' }, qs.map((q) => q.number).join('–')),
      el('span', { class: 'ie-badge ' + st }, `Đúng ${c.right}/${qs.length}`), el('span', { class: 'ie-pair-counts' }, `Thiếu ${c.missing} · Sai ${c.wrong}`), el('span', { class: 'ie-muted ie-small' }, typeLabel(g.type))),
    extra || null,
    el('p', { class: 'ie-ritem-prompt', lang: 'en' }, g.stem || qs[0].prompt),
    el('dl', { class: 'ie-ritem-ans' },
      el('dt', {}, 'Em chọn'), el('dd', { class: 'ie-pair-mine' }, mine.length ? mine.map((x) => el('div', {}, withText(g, all[0], x))) : '(bỏ trống)'),
      el('dt', {}, 'Đáp án (thứ tự bất kỳ)'), el('dd', {}, codes.map((x) => el('div', {}, el('strong', {}, x), ' – ', optText(g, all[0], x))))),
    el('p', { class: 'ie-muted ie-small' }, 'Mỗi phương án đúng được 1 điểm, không phụ thuộc thứ tự em chọn.'),
    codes.map((x) => {
      const q = keyOf[x]; if (!q) return null;
      return el('div', { class: 'ie-pair-explain', 'data-code': x }, q.explanationVi ? el('p', { class: 'ie-explain' }, el('strong', {}, x + ': '), q.explanationVi) : null, evidenceRow(q));
    }));
}

/** Cặp diễn đạt tương đương, chỉ khi dữ liệu đã có đối chiếu. */
export const paraphraseList = (q) => (q.paraphrases && q.paraphrases.length
  ? el('ul', { class: 'ie-para-list' }, q.paraphrases.map((p) => el('li', {}, el('span', { lang: 'en' }, p.text), ' ≈ ', el('span', { lang: 'en' }, p.equivalent)))) : null);

/** Gộp câu thành mục chữa: mỗi câu một mục, choose_two một mục cho cả nhóm. list: [{ g, q, passage? }] theo thứ tự câu. */
export function reviewEntries(list, rows, answers, flags) {
  const out = [], seen = new Set();
  for (const { g, q, passage } of list) {
    if (g.type === 'choose_two') {
      if (seen.has(g.id)) continue;
      seen.add(g.id);
      const qs = g.questions.filter((x) => rows[x.id]).sort((x, y) => x.number - y.number), c = pairCounts(qs, rows, answers);
      out.push({ id: g.id, g, q, qs, passage, number: qs.map((x) => x.number).join('–'), n: qs.length, nWrong: c.wrong, nBlank: c.missing, flagged: qs.some((x) => flags(x)),
        nFlag: qs.filter((x) => flags(x)).length, status: c.right === qs.length ? 'correct' : c.wrong ? 'wrong' : 'blank' });
      continue;
    }
    const s = (rows[q.id] || {}).status, f = !!flags(q);
    out.push({ id: q.id, g, q, passage, number: q.number, n: 1, nWrong: s === 'incorrect' || s === 'over_limit' ? 1 : 0, nBlank: s === 'blank' || !s ? 1 : 0, flagged: f, nFlag: f ? 1 : 0,
      status: s === 'correct' ? 'correct' : s === 'incorrect' || s === 'over_limit' ? 'wrong' : 'blank' });
  }
  return out;
}

/**
 * Khu chữa bài: công tắc Từng câu / Danh sách, bộ lọc, bảng số câu, nút trước sau.
 *   entries: từ reviewEntries; card(entry) → <li>; onShow(entry|null); mode, onMode; filter, onFilter
 * → { head, body, bar, nav, show(id), destroy }
 */
export function createReviewer({ entries, card, onShow, mode = 'one', onMode, filter = 'all', onFilter, foot }) {
  const body = el('div', { class: 'ie-rv-body' });
  const nav = window.ReviewNav.create({
    items: entries, start: (entries.find((x) => x.nWrong) || entries[0] || {}).id,
    filters: [{ id: 'all', count: (x) => x.n }, { id: 'wrong', test: (x) => x.nWrong > 0, count: (x) => x.nWrong }, { id: 'blank', test: (x) => x.nBlank > 0, count: (x) => x.nBlank }, { id: 'flag', count: (x) => x.nFlag }],
    onShow(x, f) { onFilter(f.id); paint(x); },
  });
  const tg = (m, label) => el('button', { type: 'button', class: 'ie-rv-mode', 'data-mode': m, onclick: () => { mode = m; onMode(m); paint(nav.current); } }, label);
  const modes = [tg('one', 'Từng câu'), tg('list', 'Danh sách')];
  const gridBox = el('div', { class: 'ie-rv-grid', id: 'ie-rv-grid', hidden: true }, nav.grid, nav.legend);
  const gridBtn = el('button', { type: 'button', class: 'rn-step', 'aria-expanded': 'false', 'aria-controls': 'ie-rv-grid', onclick: () => setGrid(gridBox.hidden) }, 'Bảng câu');
  const bar = el('div', { class: 'ie-rv-bar' }, gridBox, gridBtn, nav.stepper);
  function setGrid(on) { gridBox.hidden = !on; gridBtn.setAttribute('aria-expanded', String(on)); }
  bar.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !gridBox.hidden) { setGrid(false); gridBtn.focus(); } });
  const footBox = el('div', {});
  /** Vẽ lại phần dưới thẻ (ví dụ liên kết Ôn từ khi vừa biết bài có bộ từ vựng) mà không đổi câu đang xem. */
  function refreshFoot() { const x = nav.current; footBox.replaceChildren(...[x && foot && foot(x)].filter(Boolean)); }
  function paint(x) {
    modes.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    bar.hidden = mode !== 'one';
    if (mode === 'one') {
      setGrid(false);
      body.replaceChildren(x ? el('ol', { class: 'ie-review-list is-one' }, card(x)) : nav.emptyBox(), footBox);
      refreshFoot();
    } else {
      const list = nav.visible();
      body.replaceChildren(list.length ? el('ol', { class: 'ie-review-list' }, list.map(card)) : nav.emptyBox());
    }
    onShow(x, mode);
  }
  return {
    head: el('div', { class: 'ie-rv-head' }, el('div', { class: 'ie-rv-modes', role: 'group', 'aria-label': 'Cách xem' }, modes), nav.filterBar), body, bar, nav,
    get mode() { return mode; },
    start() { if (filter !== 'all') { nav.start(); nav.setFilter(filter); } else nav.start(); },
    show(id) { const x = nav.find(id) || entries.find((e) => e.qs && e.qs.some((q) => q.id === id)); if (!x) return null; if (!nav.visible().includes(x)) nav.setFilter('all'); nav.show(x); return x; },
    refreshFoot, destroy() { nav.destroy(); },
  };
}
