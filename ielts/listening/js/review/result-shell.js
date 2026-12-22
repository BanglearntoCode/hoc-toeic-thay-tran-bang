// Trang kết quả IELTS Listening: hai màn trong cùng một trang.
//   1. Kết quả gọn: một hàng điểm, các nút, ô số câu; bảng đáp án, thống kê và lịch sử nằm trong mục mở khi cần.
//   2. Chữa bài: review-workspace.js (câu hỏi + đáp án | nghe lại + transcript).
// Địa chỉ #cau-12 mở thẳng chữa câu 12; nút Back của trình duyệt quay về màn kết quả. Không tạo lượt làm mới.
import { el } from '../../../js/ui.js';
import { svgIcon } from '../audio-player.js';
import { LS } from '../focus-ui.js';
import { STATUS, FILTERS, buildUnits, filterTotal, optionText, isChoice } from './review-model.js?v=20261222c';
import { createAnnotations } from '../../../js/annotations/annotation-engine.js?v=20261222h';
import { annOptions, numberOf } from '../listening-annotations.js?v=20261222h';
import { createWorkspace } from './review-workspace.js?v=20261222h';

const HASH = /^#cau-(\d{1,2})$/;
let live = null;     // { stop() } của trang kết quả đang mở

/**
 * @param {object} o
 *   root           phần tử chứa trang
 *   parts          [{ section, meta, questions, answers, result, audioUrl, scorerUrl }]
 *   responses, flags, scored
 *   back           { href, label }, titleParts[], shortTitle
 *   score          { main:'7/10', sub:'70%', extra:[node] }, counts { correct, wrong, blank }
 *   practiceWrong  hàm luyện lại câu sai riêng (Full Test). Không có thì mở chữa bài ở chế độ nghe và thử lại.
 *   actions        [node] nút thêm (làm lại, bài tiếp theo…)
 *   panels         [{ id, title, node }] mục thu gọn (thống kê, lịch sử…)
 *   annotations    { meta, fallback } highlight và ghi chú của lượt làm (chỉ xem)
 *   notice         node; pending: node thay cho điểm khi lượt chưa chấm
 */
export function mountResult(o) {
  if (live) live.stop();
  const units = buildUnits({ parts: o.parts, responses: o.responses, flags: o.flags });
  const count = (id) => filterTotal(units, FILTERS.find((f) => f.id === id));
  let ws = null;
  const ann = createAnnotations(annOptions(o.annotations.meta, o.parts, {
    mode: 'review', fallback: o.annotations.fallback, current: () => String(ws ? ws.section : o.parts[0].section),
    reveal: ({ part, item }) => {
      const p = o.parts.find((x) => String(x.section) === part); if (!p) return;
      go(numberOf(p.questions, item) || p.questions.groups[0].questionNumbers[0]);
    },
  }));
  const notesBtn = ann.button();

  const openReview = (start = {}) => {
    const n = start.number || (HASH.exec(location.hash) || [])[1];
    if (!ws) history.pushState({ rw: true }, '', '#cau-' + (n || units[0].nums[0]));
    showWorkspace(start);
  };
  const table = () => answerTable({ units, parts: o.parts, onReview: (n) => { closeDialogs(); go(n); }, onListen: (n) => { closeDialogs(); go(n, true); } });
  const go = (n, play) => { if (ws) ws.show(n, { play }); else openReview({ number: n, play }); };
  const closeDialogs = () => { for (const d of document.querySelectorAll('.rw-dialog[open]')) d.close(); };

  // ================= Màn kết quả gọn =================
  const btn = (label, n, cls, onclick, id) => el('button', { type: 'button', class: 'btn btn-sm ' + cls, 'data-act': id, disabled: n === 0, onclick }, label, n == null ? null : el('span', { class: 'rs-n' }, String(n)));
  function summary() {
    const c = o.counts;
    const strip = o.score ? el('section', { class: 'rs-strip', 'aria-label': 'Kết quả' },
      el('p', { class: 'rs-main' }, el('strong', {}, o.score.main), el('span', {}, o.score.sub)),
      el('ul', { class: 'rs-counts' },
        el('li', { class: 'is-correct' }, `✓ Đúng ${c.correct}`), el('li', { class: 'is-wrong' }, `✗ Sai ${c.wrong}`), el('li', { class: 'is-blank' }, `– Bỏ trống ${c.blank}`)),
      o.score.extra || null) : o.pending;
    const hist = o.panels.find((p) => p.id === 'history');
    const bad = count('bad');
    const actions = el('nav', { class: 'rs-actions', 'aria-label': 'Chức năng sau khi nộp' },
      btn('Chữa bài', null, 'rs-go', () => openReview(), 'review'),
      o.score ? [btn('Chỉ xem câu sai', count('wrong'), 'btn-outline', () => openReview({ filter: 'wrong', number: null, first: true }), 'wrong'),
        btn('Câu bỏ trống', count('blank'), 'btn-outline', () => openReview({ filter: 'blank', first: true }), 'blank'),
        bad ? btn('Luyện lại câu sai', null, 'btn-outline', () => (o.practiceWrong ? o.practiceWrong() : openReview({ filter: 'bad', trying: true, first: true })), 'retry') : null] : null,
      o.actions || null,
      hist ? btn('Xem lịch sử', null, 'btn-ghost', () => { const d = main.querySelector('[data-panel="history"]'); d.open = true; LS.scrollQuestionIntoVisibleArea(d); }, 'history') : null);
    const map = el('section', { class: 'rs-map', 'aria-labelledby': 'rs-map-h' },
      el('h2', { id: 'rs-map-h' }, 'Chọn một câu để chữa'),
      el('div', { class: 'rs-groups' }, o.parts.map((p) => el('div', { class: 'rs-group' },
        o.parts.length > 1 ? el('p', { class: 'rs-group-h' }, el('b', {}, 'Section ' + p.section), p.result ? el('span', {}, `${p.result.correctCount}/${p.result.maxScore}`) : null) : null,
        el('div', { class: 'rs-nums' }, units.filter((u) => u.part === p).map((u) => el('button', {
          type: 'button', class: `rw-n is-${u.status}` + (u.flagged ? ' is-flagged' : ''), 'data-q': u.nums[0], style: u.nums.length > 1 ? `grid-column:span ${u.nums.length}` : null,
          'aria-label': `Chữa câu ${u.label}, ${STATUS[u.status].label}${u.flagged ? ', đã đánh dấu' : ''}`, onclick: () => go(u.nums[0]),
        }, u.label, el('small', { 'aria-hidden': 'true' }, u.kind === 'set' && u.got != null ? `${u.got}/${u.nums.length}` : STATUS[u.status].mark))))))));
    const panel = (id, title, build) => {
      const d = el('details', { class: 'rs-panel', 'data-panel': id }, el('summary', {}, title));
      d.addEventListener('toggle', () => { if (d.open && d.children.length === 1) d.append(build()); });   // chỉ dựng khi mở lần đầu
      return d;
    };
    const main = el('div', { class: 'rs' }, o.notice || null, strip, actions, map,
      panel('table', `Bảng đáp án tổng hợp (${units.reduce((s, u) => s + u.nums.length, 0)} câu)`, table),
      o.panels.map((p) => panel(p.id, p.title, () => p.node)));
    return main;
  }

  const header = (inReview) => LS.createHeader({
    back: inReview ? { href: '#', text: 'Kết quả', label: 'Về trang kết quả', onclick: (e) => { e.preventDefault(); leave(); } } : { href: o.back.href, text: 'Danh sách', label: o.back.label },
    title: o.titleParts, shortTitle: o.shortTitle,
    badge: el('span', { class: 'ls-badge' }, inReview ? 'Chữa bài' : 'Kết quả'),
    status: o.score ? el('span', { class: 'ls-count' }, o.score.main) : null,
    submit: [notesBtn, inReview ? el('button', { type: 'button', class: 'btn btn-outline rw-table-btn', onclick: openTable }, 'Bảng đáp án') : null],
    settings: LS.createSettings({
      guide: inReview
        ? ['Bấm một dòng transcript để nghe từ dòng đó.', 'Nền xanh lá: dòng chứa dẫn chứng. Nền vàng: dòng đang phát. Vạch bên trái: phần sẽ nghe lại.', 'Bấm số câu khác trong đề để chuyển sang chữa câu đó.', 'Mọi thao tác ở đây không đổi điểm và không gửi gì cho giáo viên.']
        : ['Bài đã nộp không sửa được.', 'Chọn một câu để xem câu hỏi, đáp án và đoạn transcript cùng lúc.'],
      shortcuts: inReview ? [['←', 'Câu trước'], ['→', 'Câu sau']] : null,
    }),
  });

  function openTable() {
    const dlg = el('dialog', { class: 'rw-dialog rw-table-dlg', 'aria-label': 'Bảng đáp án tổng hợp' },
      el('div', { class: 'rw-dialog-head' }, el('h2', {}, 'Bảng đáp án'), el('button', { type: 'button', class: 'btn btn-sm', onclick: () => dlg.close() }, 'Đóng')),
      el('div', { class: 'rw-full-body', tabindex: 0 }, table()));
    dlg.addEventListener('close', () => dlg.remove());
    document.querySelector('.ls-app').append(dlg);
    dlg.showModal();
  }

  function showSummary() {
    ann.settle();
    if (ws) { ws.destroy(); ws = null; }
    o.root.replaceChildren(LS.createApp({ className: 'is-result', mainId: 'il-result-main', header: header(false), main: summary() }).el);
  }
  function showWorkspace(start) {
    if (ws) ws.destroy();
    ws = createWorkspace({
      units, parts: o.parts, responses: o.responses, scored: !!o.score, start, ann,
      onShow: (n) => history.replaceState(history.state, '', '#cau-' + n),
    });
    o.root.replaceChildren(LS.createApp({ className: 'is-review', mainId: 'il-result-main', header: header(true), main: ws.el, bottom: ws.bottom }).el);
    ws.start();
  }
  function leave() {
    if (history.state && history.state.rw) { history.back(); return; }
    history.replaceState(null, '', location.pathname + location.search);
    showSummary();
  }
  function route() {
    const m = HASH.exec(location.hash);
    if (m) { if (ws) ws.show(Number(m[1])); else showWorkspace({ number: Number(m[1]) }); } else if (ws || !o.root.querySelector('.rs')) showSummary();
  }
  window.addEventListener('popstate', route);
  live = {
    stop() { window.removeEventListener('popstate', route); if (ws) { ws.destroy(); ws = null; } ann.destroy(); live = null; },
  };
  route();
  return live;
}

/** Bảng đáp án: mỗi câu một dòng; nhóm chọn nhiều đáp án một dòng cho cả nhóm. */
function answerTable({ units, parts, onReview, onListen }) {
  const ans = (u, v) => { const t = isChoice(u) ? optionText(u, v) : ''; return [el('span', { class: 'il-keyv' }, v), t ? el('span', { class: 'rw-opt-t' }, t) : null]; };
  const list = (u, arr, sep) => arr.map((v, i) => [i ? el('span', { class: 'il-or' }, sep) : null, ans(u, v)]);
  const rowOf = (u) => el('tr', { class: 'is-' + u.status, 'data-q': u.nums[0] },
    el('th', { scope: 'row' }, u.label, u.flagged ? el('span', { class: 'rw-flag', title: 'Đã đánh dấu', 'aria-label': 'đã đánh dấu' }, ' ⚑') : null),
    el('td', { lang: 'en' }, u.mine.length ? (u.kind === 'set' ? list(u, u.mine, ', ') : ans(u, u.mine)) : el('em', { class: 'ie-muted', lang: 'vi' }, '(bỏ trống)')),
    el('td', { lang: 'en' }, u.keys.length ? list(u, u.keys, u.kind === 'set' ? ', ' : ' / ') : '–'),
    el('td', {}, el('span', { class: 'il-rbadge is-' + u.status }, u.kind === 'set' && u.got != null ? `${u.got}/${u.nums.length}` : `${STATUS[u.status].mark} ${STATUS[u.status].label}`)),
    el('td', { class: 'rs-tact' }, el('button', { type: 'button', class: 'btn btn-sm btn-outline', 'aria-label': `Xem chữa bài câu ${u.label}`, onclick: () => onReview(u.nums[0]) }, 'Chữa bài'),
      el('button', { type: 'button', class: 'btn btn-sm btn-ghost rs-listen', 'aria-label': `Nghe lại câu ${u.label}`, onclick: () => onListen(u.nums[0]) }, svgIcon('play'), 'Nghe')));
  return el('div', { class: 'il-table-wrap', role: 'region', 'aria-label': 'Bảng đáp án tổng hợp', tabindex: 0 },
    el('table', { class: 'il-res-table rs-table' },
      el('thead', {}, el('tr', {}, ['Câu', 'Em trả lời', 'Đáp án đúng', 'Kết quả', 'Xem lại'].map((h) => el('th', { scope: 'col' }, h)))),
      parts.map((p) => el('tbody', {}, parts.length > 1 ? el('tr', { class: 'lf-tr-sec' }, el('th', { colspan: 5, scope: 'rowgroup' }, `Section ${p.section}`)) : null, units.filter((u) => u.part === p).map(rowOf)))));
}
