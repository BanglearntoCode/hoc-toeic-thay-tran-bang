// Khung giao diện CHIA ĐÔI MÀN HÌNH của Reading Full Test (dùng cho làm bài, chữa bài, luyện lại câu sai).
//  ┌ header cố định ──────────────────────────────────────────────┐
//  ├ thanh Passage 1 · 2 · 3 (+ thẻ Bài đọc / Câu hỏi trên điện thoại)┤
//  ├ cột BÀI ĐỌC (cuộn riêng) ┃ thanh chia ┃ cột CÂU HỎI (cuộn riêng) ┤
//  └ Answer Sheet phía dưới ───────────────────────────────────────┘
// - Mỗi Passage có khối bài đọc và khối câu hỏi riêng, vẽ MỘT lần, chỉ ẩn/hiện khi chuyển (không vẽ lại, không mất đáp án).
// - Vị trí cuộn lưu riêng từng Passage × từng cột; chuyển Passage / đổi cỡ chữ / đổi tỉ lệ cột không mất vị trí đọc.
// - Thanh chia: kéo chuột / chạm, phím ← → (±5%), Home (về 50/50); giới hạn 30–70% và tối thiểu 300px mỗi bên.
// - Cỡ chữ A− A A+ đổi biến CSS --rf-fs (không dùng zoom).
import { el, $$ } from '../../js/ui.js';
import { RF_CONFIG as CFG } from './rf-config.js';
import { prefs, setPref } from './rf-shared.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * @param {object} o
 *   topbar: HTMLElement           header đã dựng sẵn (layout chèn thêm cụm công cụ hiển thị vào o.toolsHost nếu có)
 *   toolsHost: HTMLElement        nơi đặt nút cỡ chữ / bố cục
 *   passages: [{ passage, label, range:[a,b], passageNode, questionNode }]
 *   footer: HTMLElement|null      Answer Sheet
 *   banner: HTMLElement|null      thông báo dưới thanh Passage
 *   questionsLabel: 'Câu hỏi'
 *   current: số Passage mở đầu
 *   scroll: { reading:{1:y,…}, questions:{1:y,…} } vị trí cuộn đã lưu
 *   onPassage(p), onScroll(scrollState)
 */
export function createSplitLayout(o) {
  const pf = prefs();
  let split = clamp(Number(pf.split) || CFG.SPLIT.DEFAULT, CFG.SPLIT.MIN, CFG.SPLIT.MAX);
  let font = clamp(Number(pf.fontSize) || CFG.FONT.DEFAULT, CFG.FONT.MIN, CFG.FONT.MAX);
  const scroll = { reading: { ...((o.scroll && o.scroll.reading) || {}) }, questions: { ...((o.scroll && o.scroll.questions) || {}) } };
  let current = o.passages.some((p) => p.passage === o.current) ? o.current : o.passages[0].passage;
  let mtab = 'passage';

  // ---------- Thanh Passage ----------
  const tabs = new Map(o.passages.map((p) => {
    const b = el('button', { type: 'button', role: 'tab', class: 'rf-ptab', id: 'rf-ptab-' + p.passage, 'aria-controls': 'rf-work', 'data-p': p.passage },
      el('span', { class: 'rf-ptab-name' }, p.label), el('span', { class: 'rf-ptab-prog' }));
    b.addEventListener('click', () => setPassage(p.passage));
    return [p.passage, b];
  }));
  const tablist = el('div', { class: 'rf-ptabs', role: 'tablist', 'aria-label': 'Chọn Passage' }, [...tabs.values()]);
  tablist.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || !e.target.classList.contains('rf-ptab')) return;
    const ids = o.passages.map((p) => p.passage);
    const i = ids.indexOf(Number(e.target.dataset.p));
    const n = ids[(i + (e.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length];
    e.preventDefault(); setPassage(n); tabs.get(n).focus();
  });
  const mtabs = el('div', { class: 'rf-mtabs', role: 'tablist', 'aria-label': 'Chuyển khung' },
    [['passage', 'Bài đọc'], ['questions', o.questionsLabel || 'Câu hỏi']].map(([id, label]) =>
      el('button', { type: 'button', role: 'tab', class: 'rf-mtab', 'data-tab': id, 'aria-selected': String(id === mtab), onclick: () => setMobileTab(id) }, label)));

  // ---------- Hai cột ----------
  const readingPane = el('section', { class: 'rf-pane rf-pane-reading', 'aria-label': 'Bài đọc', tabindex: '-1' },
    o.passages.map((p) => el('div', { class: 'rf-pane-in', 'data-p': p.passage, hidden: true }, p.passageNode)));
  const questionPane = el('section', { class: 'rf-pane rf-pane-questions', 'aria-label': o.questionsLabel || 'Câu hỏi', tabindex: '-1' },
    o.passages.map((p) => el('div', { class: 'rf-pane-in', 'data-p': p.passage, hidden: true }, p.questionNode)));
  const splitter = el('div', { class: 'rf-splitter', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-controls': 'rf-work',
    'aria-label': 'Kéo để đổi độ rộng bài đọc và câu hỏi', 'aria-valuemin': CFG.SPLIT.MIN, 'aria-valuemax': CFG.SPLIT.MAX },
  el('span', { class: 'rf-splitter-grip', 'aria-hidden': 'true' }));
  const work = el('div', { class: 'rf-work', id: 'rf-work' }, readingPane, splitter, questionPane);

  // ---------- Công cụ: cỡ chữ + bố cục ----------
  const fontOut = el('output', { class: 'rf-font-val', 'aria-live': 'polite' });
  const presetBtns = CFG.SPLIT.PRESETS.map((v) => el('button', { type: 'button', class: 'rf-tool rf-preset', 'data-split': v, title: `Bài đọc ${v}% / Câu hỏi ${100 - v}%`, 'aria-label': `Bài đọc ${v} phần trăm, câu hỏi ${100 - v} phần trăm`, onclick: () => setSplit(v, true) }, `${v}/${100 - v}`));
  const tools = el('div', { class: 'rf-tools' },
    el('span', { class: 'rf-tool-group', role: 'group', 'aria-label': 'Cỡ chữ' },
      el('button', { type: 'button', class: 'rf-tool', 'aria-label': 'Giảm cỡ chữ', title: 'Giảm cỡ chữ', onclick: () => setFont(font - 1) }, 'A−'),
      el('button', { type: 'button', class: 'rf-tool', 'aria-label': 'Cỡ chữ mặc định', title: 'Cỡ chữ mặc định', onclick: () => setFont(CFG.FONT.DEFAULT) }, 'A'),
      el('button', { type: 'button', class: 'rf-tool', 'aria-label': 'Tăng cỡ chữ', title: 'Tăng cỡ chữ', onclick: () => setFont(font + 1) }, 'A+'), fontOut),
    el('span', { class: 'rf-tool-group rf-split-tools', role: 'group', 'aria-label': 'Tỉ lệ hai cột' }, presetBtns,
      el('button', { type: 'button', class: 'rf-tool', title: 'Khôi phục 50/50', 'aria-label': 'Khôi phục kích thước mặc định 50/50', onclick: () => setSplit(CFG.SPLIT.DEFAULT, true) }, '↺')));
  if (o.toolsHost) o.toolsHost.append(tools);

  const app = el('div', { class: 'rf-app' + (o.className ? ' ' + o.className : ''), 'data-tab': mtab },
    o.topbar,
    el('div', { class: 'rf-pbar' }, tablist, mtabs),
    o.banner || null,
    work,
    o.footer || null);

  // ---------- Hành vi ----------
  function applySplit() {
    app.style.setProperty('--rf-left', split + '%');
    splitter.setAttribute('aria-valuenow', String(Math.round(split)));
    splitter.setAttribute('aria-valuetext', `Bài đọc ${Math.round(split)}%, câu hỏi ${Math.round(100 - split)}%`);
    presetBtns.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.split) === Math.round(split))));
  }
  function setSplit(v, save) {
    const keep = rememberRatios();
    const w = work.getBoundingClientRect().width;
    let lo = CFG.SPLIT.MIN, hi = CFG.SPLIT.MAX;
    if (w > 0) { lo = Math.max(lo, (100 * CFG.SPLIT.MIN_PX) / w); hi = Math.min(hi, 100 - (100 * CFG.SPLIT.MIN_PX) / w); }
    split = hi >= lo ? clamp(v, lo, hi) : 50;
    applySplit();
    keep();
    if (save) setPref('split', Math.round(split));
  }
  function setFont(v) {
    const keep = rememberRatios();
    font = clamp(v, CFG.FONT.MIN, CFG.FONT.MAX);
    app.style.setProperty('--rf-fs', font + 'px');
    fontOut.textContent = font + 'px';
    keep();
    setPref('fontSize', font);
  }
  /** Giữ vị trí đọc tương đối khi đổi cỡ chữ / độ rộng cột. */
  function rememberRatios() {
    const r = [readingPane, questionPane].map((p) => (p.scrollHeight > p.clientHeight ? p.scrollTop / (p.scrollHeight - p.clientHeight) : 0));
    return () => requestAnimationFrame(() => [readingPane, questionPane].forEach((p, i) => { if (r[i] > 0) p.scrollTop = r[i] * (p.scrollHeight - p.clientHeight); }));
  }

  // Kéo thanh chia (chuột / bút / chạm)
  splitter.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    splitter.setPointerCapture(e.pointerId);
    app.classList.add('is-resizing');
    const rect = work.getBoundingClientRect();
    const move = (ev) => setSplit(((ev.clientX - rect.left) / rect.width) * 100, false);
    const up = () => { splitter.removeEventListener('pointermove', move); splitter.removeEventListener('pointerup', up); splitter.removeEventListener('pointercancel', up); app.classList.remove('is-resizing'); setPref('split', Math.round(split)); };
    splitter.addEventListener('pointermove', move);
    splitter.addEventListener('pointerup', up);
    splitter.addEventListener('pointercancel', up);
  });
  splitter.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
    if (step) { e.preventDefault(); setSplit(split + step, true); }
    else if (e.key === 'Home' || e.key === 'Enter') { e.preventDefault(); setSplit(CFG.SPLIT.DEFAULT, true); }
  });
  splitter.addEventListener('dblclick', () => setSplit(CFG.SPLIT.DEFAULT, true));

  // Vị trí cuộn (chỉ ghi khi khung đang hiện)
  let scrollT = 0;
  const onScroll = (which, pane) => () => {
    if (!pane.clientHeight) return;
    scroll[which][current] = Math.round(pane.scrollTop);
    clearTimeout(scrollT); scrollT = setTimeout(() => o.onScroll && o.onScroll(scroll), 300);
  };
  readingPane.addEventListener('scroll', onScroll('reading', readingPane), { passive: true });
  questionPane.addEventListener('scroll', onScroll('questions', questionPane), { passive: true });

  function restoreScroll() {
    readingPane.scrollTop = scroll.reading[current] || 0;
    questionPane.scrollTop = scroll.questions[current] || 0;
  }
  function setPassage(p, { silent = false } = {}) {
    if (!tabs.has(p)) return;
    if (p !== current) {
      if (readingPane.clientHeight) scroll.reading[current] = Math.round(readingPane.scrollTop);
      if (questionPane.clientHeight) scroll.questions[current] = Math.round(questionPane.scrollTop);
    }
    current = p;
    $$('.rf-pane-in', work).forEach((n) => { n.hidden = Number(n.dataset.p) !== p; });
    for (const [k, b] of tabs) { const on = k === p; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; b.classList.toggle('is-on', on); }
    app.dataset.passage = String(p);
    restoreScroll();
    if (!silent && o.onPassage) o.onPassage(p);
  }
  function setMobileTab(t) {
    mtab = t; app.dataset.tab = t;
    $$('.rf-mtab', mtabs).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    restoreScroll();
  }
  const isNarrow = () => getComputedStyle(mtabs).display !== 'none';

  applySplit();
  app.style.setProperty('--rf-fs', font + 'px');
  fontOut.textContent = font + 'px';
  window.addEventListener('resize', () => setSplit(split, false));

  return {
    app, work, readingPane, questionPane, tabs, tools,
    get passage() { return current; },
    setPassage, setMobileTab, isNarrow, restoreScroll,
    scrollState: () => {
      if (readingPane.clientHeight) scroll.reading[current] = Math.round(readingPane.scrollTop);
      if (questionPane.clientHeight) scroll.questions[current] = Math.round(questionPane.scrollTop);
      return { reading: { ...scroll.reading }, questions: { ...scroll.questions } };
    },
    setTabProgress(p, text, full) { const b = tabs.get(p); if (!b) return; b.querySelector('.rf-ptab-prog').textContent = text; b.classList.toggle('is-full', !!full); },
    init() { setPassage(current, { silent: true }); requestAnimationFrame(() => { setSplit(split, false); restoreScroll(); }); },
  };
}
