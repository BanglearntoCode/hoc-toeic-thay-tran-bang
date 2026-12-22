// Vẽ đề IELTS Listening hoàn toàn từ questions.json, giữ đúng bố cục đề gốc (heading, paragraph, bullet, table, image).
// {{n}} trong văn bản được thay bằng số câu + ô trả lời (hoặc đáp án khi xem lại). Mỗi câu chỉ có đúng một ô.
// Chỉ dùng textContent/createElement, không dùng innerHTML.
import { el } from '../../js/ui.js';
import { PH_RE, groupRange, placeholdersOf, safeRelative } from './data-loader.js';

// ---------- Tiện ích ----------
/** Mã ổn định của mẩu chữ có thể tô màu / ghi chú (annotations). Giống nhau ở màn làm bài và màn xem lại. */
const an = (id, label, q) => ({ 'data-an': id, 'data-an-l': label, 'data-an-q': q || null });
const anG = (g, sub) => an(g.id + sub, 'Phần đề ' + groupRange(g).replace(/^Questions?\s*/i, 'câu '));
const anQ = (q, sub = '') => an(q.id + sub, 'Câu ' + q.number, q.number);
/** Dòng chữ trong blocks: gọi tên theo các câu nằm trên dòng đó; không có câu nào thì theo cả nhóm. */
const anB = (c, key, text) => { const n = gapsIn(text).filter((x) => c.qByNum.has(x)); return n.length ? an(c.g.id + key, 'Câu ' + n.join(', '), n.join(', ')) : anG(c.g, key); };
const anSet = (g, sub) => { const n = g.questionNumbers.slice().sort((a, b) => a - b).join(', '); return an(g.id + sub, 'Câu ' + n, n); };

/** In đậm các cụm viết hoa trong instruction (ONE WORD ONLY, NO MORE THAN TWO WORDS…) – vẫn là văn bản gốc. */
export function instructionNodes(text) {
  const out = [];
  const re = /\b(?:[A-Z][A-Z/]*(?:\s+|$)){2,}|\b[A-Z]{3,}\b/g;
  let last = 0;
  for (const m of String(text || '').matchAll(re)) {
    const s = m[0].replace(/\s+$/, '');
    if (!/[A-Z]{2,}/.test(s)) continue;
    out.push(text.slice(last, m.index), el('strong', {}, s));
    last = m.index + s.length;
  }
  out.push(String(text || '').slice(last));
  return out.filter((x) => x !== '');
}

/** Ước lượng vượt giới hạn từ/số (chỉ để nhắc nhẹ, không ảnh hưởng chấm). */
export function overLimit(value, c) {
  if (!c || !value) return false;
  const toks = String(value).trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return false;
  const isNum = (t) => /\d/.test(t) && /^[£$€]?[\d.,:/\-–]+(st|nd|rd|th|am|pm|%)?$/i.test(t);
  let words = 0, numbers = 0, prevNum = false;
  for (const t of toks) {
    if (isNum(t)) { if (!prevNum) numbers++; prevNum = true; }   // "07866 510333" tính là một số
    else { words++; prevNum = false; }
  }
  const maxW = Number.isInteger(c.maxWords) ? c.maxWords : null;
  const maxN = Number.isInteger(c.maxNumbers) ? c.maxNumbers : null;
  if (maxW !== null && words > maxW) return true;
  if (maxN !== null && numbers > maxN) return true;
  if (maxN === 0 && toks.some((t) => /\d/.test(t))) return true;
  return false;
}
export function limitText(c) {
  if (!c) return '';
  const w = ['', 'ONE', 'TWO', 'THREE', 'FOUR'][c.maxWords] || String(c.maxWords || '');
  if (!c.maxWords) return '';
  return `${w} WORD${c.maxWords > 1 ? 'S' : ''}${c.maxNumbers ? ' AND/OR A NUMBER' : ''}`;
}

/**
 * @param {object} questions  nội dung questions.json
 * @param {object} opts
 *   mode: 'practice' | 'review'
 *   baseUrl: URL của questions.json (để giải src ảnh)
 *   responses: { [questionId|groupId]: string | string[] }
 *   onInput(key, value), onFocusQuestion(number)
 *   review: { stateOf(number) -> 'correct'|'wrong'|'blank'|'unknown', keyOf(number) -> string[] }
 * @returns {{ el: HTMLElement, targets: Map<number, HTMLElement>, gaps: Map<number, HTMLElement> }}
 */
export function renderTest(questions, opts) {
  const ctx = { ...opts, targets: new Map(), gaps: new Map(), responses: opts.responses || {} };
  const root = el('div', { class: 'il-exam' + (opts.mode === 'review' ? ' is-review' : '') },
    questions.groups.map((g) => renderGroup(g, ctx)));
  return { el: root, targets: ctx.targets, gaps: ctx.gaps };
}

function renderGroup(g, ctx) {
  const qByNum = new Map(g.questions.map((q) => [q.number, q]));
  const placed = new Set();
  const gctx = { ...ctx, g, qByNum, placed };
  const sec = el('section', { class: 'il-group', 'data-group': g.id, 'aria-labelledby': 'il-gh-' + g.id },
    el('header', { class: 'il-group-head' },
      el('h2', { class: 'il-group-range', id: 'il-gh-' + g.id, ...anG(g, '/range') }, groupRange(g)),
      el('p', { class: 'il-group-ins', lang: 'en', ...anG(g, '/ins') }, instructionNodes(g.instruction))));
  const body = el('div', { class: 'il-group-body', lang: 'en' });
  const isSet = g.questions.length && g.questions.every((q) => q.inputType === 'checkbox_group');
  const opts = Array.isArray(g.options) ? g.options : [];
  const blocks = Array.isArray(g.blocks) ? g.blocks : [];
  const hasSelect = !isSet && g.questions.some((q) => q.inputType === 'select');
  // Bản đồ / sơ đồ: chỉ là ký hiệu chữ cái trên ảnh (text trùng id) → không cần hộp liệt kê lại
  const lettersOnly = opts.length > 0 && opts.every((o) => !o.text || String(o.text).trim() === o.id);
  const isMap = hasSelect && blocks.some((b) => b && b.type === 'image');
  gctx.dupCheck = hasSelect && g.constraints && g.constraints.allowReuse === false && ctx.mode !== 'review' ? () => checkDuplicates(g, gctx) : null;
  // Danh sách lựa chọn dùng chung (matching / map / plan) hiển thị một lần.
  // Matching có hai heading: heading đầu là tên hộp lựa chọn, heading sau là tên danh sách câu.
  const headings = blocks.filter((b) => b && b.type === 'heading');
  let box = opts.length && hasSelect && !(isMap && lettersOnly) ? optionBox(opts, g) : null;
  if (box && g.type === 'flowchart_completion') {
    // Hộp lựa chọn thu gọn/mở lại được, đặt trên lưu đồ, không nổi đè lên câu hỏi.
    box = el('details', { class: 'il-optdetails', open: true },
      el('summary', { lang: 'vi' }, `Hộp lựa chọn ${opts[0].id}–${opts[opts.length - 1].id}`, el('span', { class: 'il-optdetails-hint' }, ' (bấm để thu gọn / mở lại)')), box);
  }
  const boxAfter = box && !isMap && headings.length >= 2 ? headings[0] : null;
  if (box && !boxAfter && !isMap) body.append(box);
  const rest = () => g.questions.filter((q) => !placed.has(q.number));
  if (isMap) {
    // Ảnh bên trái, danh sách câu bên phải (desktop) / bên dưới (điện thoại). Không vẽ ô giả lên ảnh.
    const fig = [];
    for (const b of blocks) {
      const n = renderBlock(b, gctx);
      if (!n) continue;
      if (b.type === 'image') fig.push(n); else body.append(n);
    }
    const range = opts.length ? `${opts[0].id}–${opts[opts.length - 1].id}` : '';
    const panel = el('div', { class: 'il-map-panel' },
      range ? el('p', { class: 'il-map-hint', lang: 'vi' }, `Chọn chữ cái ${range} trên ${fig.length ? 'hình' : 'đề'} cho mỗi câu.`) : null,
      box,
      el('div', { class: 'il-qlist' }, rest().map((q) => questionRow(q, gctx))));
    body.append(el('div', { class: 'il-map' }, el('div', { class: 'il-map-fig' }, fig), panel));
  } else if (g.type === 'flowchart_completion') {
    // Lưu đồ: mỗi paragraph là một bước (kể cả bước không có chỗ trống), nối dọc bằng mũi tên CSS.
    // Một bước có thể chứa nhiều {{n}}: inline() duyệt hết mọi placeholder trong đoạn.
    let flow = null;
    for (const b of blocks) {
      if (b && b.type === 'paragraph') {
        if (!flow) { flow = el('ol', { class: 'il-flow', 'aria-label': 'Lưu đồ (các bước từ trên xuống)', lang: 'en' }); body.append(flow); }
        const gaps = gapsIn(b.text);
        flow.append(el('li', { class: 'il-flow-step' + (gaps.length ? ' has-gap' : ''), 'data-gaps': gaps.join(',') },
          el('div', { class: 'il-flow-box', ...anB(gctx, '/b' + blocks.indexOf(b), b.text) }, inline(b.text, gctx))));
        continue;
      }
      flow = null;
      const n = renderBlock(b, gctx);
      if (n) body.append(n);
    }
  } else {
    for (const b of blocks) {
      const n = renderBlock(b, gctx);
      if (n) body.append(n);
      if (b === boxAfter) body.append(box);
    }
    if (isSet) body.append(checkboxGroup(g, gctx));
    else {
      // Câu chưa xuất hiện trong blocks (single choice, matching, sentence completion…): vẽ từ questions[].
      // Câu đã có {{n}} trong blocks thì KHÔNG vẽ thêm questions[].text.
      const r = rest();
      if (r.length) body.append(el('div', { class: 'il-qlist' }, r.map((q) => questionRow(q, gctx))));
    }
  }
  sec.append(body);
  if (gctx.dupCheck) gctx.dupCheck();
  return sec;
}

/** allowReuse = false: nhắc khi một chữ cái được chọn cho nhiều câu. Chỉ cảnh báo, không tự xóa câu khác. */
function checkDuplicates(g, c) {
  const sels = g.questions.map((q) => ({ q, s: c.targets.get(q.number) })).filter((x) => x.s && x.s.tagName === 'SELECT');
  for (const { q, s } of sels) {
    const w = document.getElementById('il-dup-' + q.number);
    if (!w) continue;
    const others = s.value ? sels.filter((x) => x.s !== s && x.s.value === s.value).map((x) => x.q.number) : [];
    w.hidden = !others.length;
    s.classList.toggle('is-dup', others.length > 0);
    if (others.length) { w.textContent = `Chữ ${s.value} cũng đang chọn cho câu ${others.join(', ')}. Mỗi chữ cái thường chỉ dùng một lần.`; s.setAttribute('aria-describedby', w.id); }
    else s.removeAttribute('aria-describedby');
  }
}

// ---------- Blocks ----------
function renderBlock(b, c) {
  const key = '/b' + (c.g.blocks || []).indexOf(b);
  switch (b && b.type) {
    case 'heading': return el('h3', { class: 'il-b-heading', ...anB(c, key, b.text) }, inline(b.text, c));
    case 'paragraph': return el('p', { class: 'il-b-para', ...anB(c, key, b.text) }, inline(b.text, c));
    case 'bullet': {
      const lv = Math.max(1, Math.min(4, Number(b.level) || 1));
      return el('div', { class: 'il-b-bullet il-lv' + lv, 'data-gaps': gapsIn(b.text).join(',') }, el('span', { class: 'il-b-text', ...anB(c, key, b.text) }, inline(b.text, c)));
    }
    case 'table': return renderTable(b, c, key);
    case 'image': {
      if (!safeRelative(b.src) || !c.baseUrl) return null;
      const src = String(new URL(b.src, c.baseUrl));
      const img = el('img', { src, alt: b.alt || '', loading: 'lazy', decoding: 'async' });
      const zoomBtn = el('button', { type: 'button', class: 'btn btn-sm btn-outline il-zoom-btn', lang: 'vi' }, 'Phóng to hình', el('span', { class: 'ie-sr' }, b.alt ? ': ' + b.alt : ''));
      const open = () => openZoom(src, b.alt || '', zoomBtn);
      zoomBtn.addEventListener('click', open);
      img.addEventListener('click', open);
      return el('figure', { class: 'il-b-figure' }, img, el('figcaption', { class: 'il-fig-cap' }, zoomBtn));
    }
    default: return null;
  }
}
const gapsIn = (t) => [...String(t || '').matchAll(PH_RE)].map((m) => Number(m[1]));

function renderTable(b, c, key) {
  const rows = Array.isArray(b.rows) ? b.rows : [];
  const covered = new Set();   // ô bị rowSpan/colSpan của ô khác che
  const trs = rows.map((row, ri) => {
    const tr = el('tr', { 'data-gaps': (row || []).flatMap((cell) => gapsIn(cell && cell.text)).join(',') });
    let col = 0;
    for (const cell of row || []) {
      while (covered.has(ri + ':' + col)) col++;
      if (!cell) { col++; continue; }
      const rs = Math.max(1, Number(cell.rowSpan) || 1), cs = Math.max(1, Number(cell.colSpan) || 1);
      for (let r = 0; r < rs; r++) for (let k = 0; k < cs; k++) if (r || k) covered.add((ri + r) + ':' + (col + k));
      const tag = cell.header ? 'th' : 'td';
      tr.append(el(tag, { rowspan: rs > 1 ? rs : null, colspan: cs > 1 ? cs : null, scope: cell.header ? 'col' : null, class: 'il-cell', ...anB(c, `${key}/r${ri}c${col}`, cell.text) }, inline(cell.text || '', c)));
      col += cs;
    }
    return tr;
  });
  // Hàng tiêu đề đầu bảng (mọi ô header) đặt trong <thead>
  const headRows = [];
  while (trs.length && rows[headRows.length] && rows[headRows.length].every((x) => x && x.header)) headRows.push(trs.shift());
  return el('div', { class: 'il-table-wrap', role: 'region', 'aria-label': 'Bảng trong đề (cuộn ngang nếu cần)', tabindex: 0 },
    el('table', { class: 'il-table' }, headRows.length ? el('thead', {}, headRows) : null, el('tbody', {}, trs)));
}

/** Văn bản có {{n}} → [text, gap, text…]. Giữ xuống dòng bằng CSS white-space: pre-line. */
function inline(text, c) {
  const s = String(text ?? '');
  const out = [];
  let last = 0;
  for (const m of s.matchAll(PH_RE)) {
    const n = Number(m[1]);
    const q = c.qByNum.get(n);
    if (!q || c.placed.has(n)) continue;          // không phải câu của nhóm / đã đặt → giữ nguyên văn bản
    out.push(s.slice(last, m.index));
    c.placed.add(n);
    out.push(gap(q, c));
    last = m.index + m[0].length;
  }
  out.push(s.slice(last));
  return out.filter((x) => x !== '');
}

// ---------- Ô trả lời ----------
function qnum(n) { return el('span', { class: 'il-qnum', 'aria-hidden': 'true' }, String(n)); }

function gap(q, c) {
  if (q.inputType !== 'text' && q.inputType !== undefined) {
    // Câu lựa chọn đặt trong bảng/ghi chú (vd map/plan labelling): ô chọn thu gọn
    if (q.inputType === 'select' || q.inputType === 'radio') return selectGap(q, c);
  }
  const n = q.number;
  if (c.mode === 'review') return reviewGap(q, c);
  const val = typeof c.responses[q.id] === 'string' ? c.responses[q.id] : '';
  const input = el('input', {
    type: 'text', id: 'il-q-' + n, class: 'il-input', value: val, 'data-q': n, 'data-qid': q.id,
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', inputmode: 'text', enterkeyhint: 'next',
    'aria-label': `Câu ${n}`, maxlength: 80,
  });
  input.value = val;
  const warn = el('span', { class: 'il-warn', id: 'il-warn-' + n, hidden: true }, 'Có thể vượt giới hạn từ');
  const lim = c.g.constraints;
  const checkWarn = () => {
    const over = overLimit(input.value, lim);
    warn.hidden = !over;
    input.classList.toggle('is-over', over);
    if (over) { input.setAttribute('aria-describedby', warn.id); warn.textContent = 'Có thể vượt giới hạn: ' + (limitText(lim) || 'số từ cho phép'); }
    else input.removeAttribute('aria-describedby');
  };
  input.addEventListener('input', () => { checkWarn(); c.onInput && c.onInput(q.id, input.value, n); });
  input.addEventListener('focus', () => c.onFocusQuestion && c.onFocusQuestion(n));
  checkWarn();
  const wrap = el('span', { class: 'il-gap' + (val.trim() ? ' is-answered' : ''), 'data-q': n }, el('label', { class: 'il-qnum', for: input.id }, String(n)), input, warn);
  c.targets.set(n, input); c.gaps.set(n, wrap);
  return wrap;
}

function reviewGap(q, c) {
  const n = q.number;
  const st = (c.review && c.review.stateOf(n)) || 'unknown';
  const raw = c.responses[q.id];
  const val = typeof raw === 'string' ? raw.trim() : '';
  const keys = (c.review && c.review.keyOf(n)) || [];
  const LABEL = { correct: 'Đúng', wrong: 'Sai', blank: 'Bỏ trống', unknown: 'Chưa chấm' };
  const wrap = el('span', { class: 'il-gap il-rgap is-' + st, 'data-q': n, id: 'il-q-' + n, tabindex: -1 },
    qnum(n),
    el('span', { class: 'il-rans' }, val ? el('span', { lang: 'en' }, val) : el('em', {}, 'bỏ trống')),
    el('span', { class: 'ie-sr' }, ' (' + LABEL[st] + ')'),
    (st === 'wrong' || st === 'blank') && keys.length ? el('span', { class: 'il-rkey' }, el('span', { class: 'il-rkey-lb' }, 'Đáp án: '), el('span', { lang: 'en' }, keys.join(' / '))) : null);
  c.targets.set(n, wrap); c.gaps.set(n, wrap);
  return wrap;
}

// ---------- Dạng lựa chọn (chuẩn bị cho Section 2–4) ----------
const optsOf = (q, g) => (Array.isArray(q.options) && q.options.length ? q.options : Array.isArray(g.options) ? g.options : []);

function optionBox(opts, g) {
  return el('dl', { class: 'il-optbox' }, opts.map((o) => el('div', { ...anG(g, '/o:' + o.id) }, el('dt', {}, o.id), el('dd', {}, o.text))));
}

function selectGap(q, c, text) {
  const n = q.number;
  c.placed.add(n);
  if (c.mode === 'review') return reviewGap(q, c);
  const val = typeof c.responses[q.id] === 'string' ? c.responses[q.id] : '';
  const optLabel = (o) => (o.text && String(o.text).trim() !== o.id ? `${o.id} – ${o.text}` : o.id);
  const sel = el('select', { id: 'il-q-' + n, class: 'il-select', 'data-q': n, 'data-qid': q.id, 'aria-label': `Câu ${n}${text ? ': ' + text : ''}` },
    el('option', { value: '' }, '— chọn —'), optsOf(q, c.g).map((o) => el('option', { value: o.id, selected: o.id === val }, optLabel(o))));
  sel.addEventListener('change', () => { c.onInput && c.onInput(q.id, sel.value, n); c.dupCheck && c.dupCheck(); });
  sel.addEventListener('focus', () => c.onFocusQuestion && c.onFocusQuestion(n));
  const dup = c.dupCheck ? el('span', { class: 'il-warn il-dup', id: 'il-dup-' + n, role: 'status', hidden: true }) : null;
  const wrap = el('span', { class: 'il-gap' + (text ? ' il-gap-sel' : '') + (val ? ' is-answered' : ''), 'data-q': n },
    el('label', { class: 'il-qnum', for: sel.id }, String(n)), text ? el('label', { class: 'il-qtext', for: sel.id, ...anQ(q) }, text) : null, sel, dup);
  c.targets.set(n, sel); c.gaps.set(n, wrap);
  return wrap;
}

function questionRow(q, c) {
  const n = q.number;
  if (q.inputType === 'radio') {
    const opts = optsOf(q, c.g);
    if (c.mode === 'review') {
      const raw = c.responses[q.id];
      const mine = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
      const keys = (c.review && c.review.keyOf(n)) || [];
      c.placed.add(n);
      return el('div', { class: 'il-qrow il-choice is-review', 'data-gaps': String(n) },
        el('p', { class: 'il-qtext', ...anQ(q) }, qnum(n), ' ', q.text),
        el('ul', { class: 'il-optlist' }, opts.map((o) => optMark(o, mine === o.id, keys.includes(o.id), anQ(q, '/o:' + o.id)))),
        reviewGap(q, c));
    }
    const val = typeof c.responses[q.id] === 'string' ? c.responses[q.id] : '';
    let clearBtn;
    const radios = opts.map((o, i) => {
      const r = el('input', { type: 'radio', name: 'il-r-' + q.id, value: o.id, id: `il-q-${n}-${i}`, checked: o.id === val, 'data-q': n });
      r.addEventListener('change', () => { if (r.checked) { clearBtn.hidden = false; c.onInput && c.onInput(q.id, r.value, n); } });
      r.addEventListener('focus', () => c.onFocusQuestion && c.onFocusQuestion(n));
      return el('label', { class: 'il-opt', for: r.id, ...anQ(q, '/o:' + o.id) }, r, el('span', { class: 'il-opt-id' }, o.id), el('span', {}, o.text));
    });
    clearBtn = el('button', { type: 'button', class: 'il-clear', lang: 'vi', hidden: !val, 'aria-label': `Bỏ chọn câu ${n}` }, 'Bỏ chọn');
    clearBtn.addEventListener('click', () => {
      for (const l of radios) l.querySelector('input').checked = false;
      clearBtn.hidden = true;
      c.onInput && c.onInput(q.id, '', n);
      const first = radios[0] && radios[0].querySelector('input'); if (first) first.focus();
    });
    const fs = el('fieldset', { class: 'il-qrow il-choice', 'data-q': n, 'data-gaps': String(n) }, el('legend', { ...anQ(q) }, qnum(n), ' ', q.text), radios, clearBtn);
    c.targets.set(n, radios[0] ? radios[0].querySelector('input') : fs); c.gaps.set(n, fs); c.placed.add(n);
    return fs;
  }
  if (q.inputType === 'select') {
    const text = String(q.text).replace(PH_RE, '').trim();
    if (c.mode === 'review') return el('div', { class: 'il-qrow il-qrow-sel', 'data-gaps': String(n) }, el('span', { class: 'il-qtext', ...anQ(q) }, text), ' ', selectGap(q, c));
    return el('div', { class: 'il-qrow il-qrow-sel', 'data-gaps': String(n) }, selectGap(q, c, text));
  }
  // text
  const hasPh = gapsIn(q.text).includes(n);
  const line = el('p', { class: 'il-qrow il-qline', ...anQ(q), 'data-gaps': String(n) }, hasPh ? inline(q.text, c) : [q.text, ' ', gap(q, c)]);
  c.placed.add(n);
  return line;
}

function checkboxGroup(g, c) {
  const limit = Number.isInteger(g.constraints && g.constraints.selectCount) ? g.constraints.selectCount : g.questionNumbers.length;
  const picked = Array.isArray(c.responses[g.id]) ? c.responses[g.id] : [];
  const nums = g.questionNumbers.slice().sort((a, b) => a - b);
  const label = nums.length > 1 ? `${nums[0]}–${nums[nums.length - 1]}` : String(nums[0]);
  if (c.mode === 'review') {
    const keys = (c.review && c.review.keyOf(nums[0])) || [];
    const gr = c.review && c.review.groupOf ? c.review.groupOf(g.id) : null;
    const mine = [...new Set(picked.map((v) => String(v).trim().toUpperCase()).filter(Boolean))];
    const missing = keys.filter((k) => !mine.includes(k));
    const got = gr ? gr.correctCount : null;
    const st = got == null ? 'unknown' : got === nums.length ? 'correct' : mine.length === 0 ? 'blank' : got === 0 ? 'wrong' : 'partial';
    const LB = { correct: 'Đúng cả hai', wrong: 'Sai', blank: 'Bỏ trống', partial: 'Đúng một phần', unknown: 'Chưa chấm' };
    const box = el('div', { class: `il-qrow il-choice is-review il-rset is-${st}` + (st !== 'correct' && st !== 'unknown' ? ' is-bad' : ''), id: 'il-q-' + nums[0], tabindex: -1, 'data-gaps': nums.join(',') },
      el('p', { class: 'il-rset-head' }, qnum(label), ' ', el('strong', { lang: 'vi' }, got == null ? LB.unknown : `${got}/${nums.length} · ${LB[st]}`)),
      el('ul', { class: 'il-optlist' }, (g.options || []).map((o) => optMark(o, mine.includes(o.id), keys.includes(o.id), anSet(g, '/o:' + o.id)))),
      el('dl', { class: 'il-rset-sum', lang: 'vi' },
        el('div', {}, el('dt', {}, 'Em chọn'), el('dd', {}, mine.length ? mine.join(', ') : '(bỏ trống)')),
        keys.length ? el('div', {}, el('dt', {}, 'Bộ đáp án đúng'), el('dd', {}, keys.join(', '), el('span', { class: 'il-variants' }, ' (không phân biệt thứ tự)'))) : null,
        missing.length && got !== nums.length ? el('div', {}, el('dt', {}, 'Lựa chọn còn thiếu'), el('dd', {}, missing.join(', '))) : null));
    nums.forEach((n) => { c.targets.set(n, box); c.gaps.set(n, box); c.placed.add(n); });
    return box;
  }
  const counter = el('p', { class: 'il-pick-count', lang: 'vi', 'aria-live': 'polite' });
  const note = el('p', { class: 'il-warn il-pick-note', lang: 'vi', role: 'status', hidden: true });
  const update = (vals) => {
    counter.textContent = `Đã chọn ${vals.length}/${limit}` + (vals.length ? ': ' + vals.slice().sort().join(', ') : '');
    counter.classList.toggle('is-partial', vals.length > 0 && vals.length < limit);
    counter.classList.toggle('is-full', vals.length >= limit);
  };
  const boxes = (g.options || []).map((o, i) => {
    const cb = el('input', { type: 'checkbox', value: o.id, id: `il-q-${g.id}-${i}`, checked: picked.includes(o.id), 'data-q': nums[0], 'data-group': g.id });
    cb.addEventListener('change', () => {
      const all = [...fs.querySelectorAll('input[type=checkbox]')];
      let vals = all.filter((x) => x.checked).map((x) => x.value);
      if (vals.length > limit) {   // chặn chọn quá selectCount; luôn cho bỏ chọn
        cb.checked = false; vals = vals.filter((v) => v !== cb.value);
        note.textContent = `Chỉ được chọn ${limit} đáp án. Em bỏ một lựa chọn trước khi chọn đáp án khác.`;
        note.hidden = false;
        return;
      }
      note.hidden = true;
      update(vals);
      c.onInput && c.onInput(g.id, vals, nums[0]);
    });
    cb.addEventListener('focus', () => c.onFocusQuestion && c.onFocusQuestion(nums[0]));
    return el('label', { class: 'il-opt', for: cb.id, ...anSet(g, '/o:' + o.id) }, cb, el('span', { class: 'il-opt-id' }, o.id), el('span', {}, o.text));
  });
  const fs = el('fieldset', { class: 'il-qrow il-choice il-set', 'data-gaps': nums.join(','), 'data-group': g.id },
    el('legend', {}, qnum(label), el('span', { lang: 'vi' }, ` Chọn ${limit} đáp án (mỗi đáp án đúng được 1 điểm)`)), boxes, counter, note);
  update(picked.filter((v) => typeof v === 'string'));
  nums.forEach((n) => { c.targets.set(n, boxes[0] ? boxes[0].querySelector('input') : fs); c.gaps.set(n, fs); c.placed.add(n); });
  return fs;
}

/** Một lựa chọn khi xem lại: ghi rõ bằng chữ (không chỉ dùng màu). */
function optMark(o, chosen, right, attrs) {
  return el('li', { class: (chosen ? 'is-chosen ' : '') + (right ? 'is-key' : ''), ...attrs }, el('span', { class: 'il-opt-id' }, o.id), ' ', o.text,
    chosen ? el('em', { lang: 'vi', 'data-an-skip': true }, right ? ' (em chọn · đúng)' : ' (em chọn · sai)') : right ? el('em', { lang: 'vi', 'data-an-skip': true }, ' (đáp án đúng)') : null);
}

// ---------- Phóng to hình (bản đồ / sơ đồ) ----------
// Hộp thoại riêng, không đụng tới đề, ô trả lời hay audio. Đóng xong trả focus về nút đã mở.
function openZoom(src, alt, returnTo) {
  let scale = 1;
  const img = el('img', { src, alt, class: 'il-zoom-img', draggable: 'false' });
  const view = el('div', { class: 'il-zoom-view', tabindex: 0, role: 'region', 'aria-label': 'Hình phóng to (kéo hoặc cuộn để xem)' }, img);
  const pct = el('span', { class: 'il-zoom-pct', 'aria-live': 'polite' }, '100%');
  const set = (k) => { scale = Math.max(1, Math.min(4, Math.round(k * 4) / 4)); img.style.width = (scale * 100) + '%'; pct.textContent = Math.round(scale * 100) + '%'; };
  const btn = (label, fn, cls = '') => el('button', { type: 'button', class: 'btn btn-sm btn-outline ' + cls, onclick: fn }, label);
  const dlg = el('dialog', { class: 'il-zoom', 'aria-label': 'Phóng to hình' + (alt ? ': ' + alt : ''), lang: 'vi' },
    el('div', { class: 'il-zoom-bar' },
      btn('−', () => set(scale - 0.5), 'il-zoom-out'), pct, btn('+', () => set(scale + 0.5), 'il-zoom-in'), btn('Vừa khung', () => set(1)),
      el('button', { type: 'button', class: 'btn btn-sm il-zoom-close', onclick: () => dlg.close() }, 'Đóng')),
    view);
  dlg.querySelector('.il-zoom-out').setAttribute('aria-label', 'Thu nhỏ');
  dlg.querySelector('.il-zoom-in').setAttribute('aria-label', 'Phóng to');
  // Kéo để xem bằng chuột (điện thoại dùng thao tác vuốt sẵn có của trình duyệt)
  let drag = null;
  view.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || scale === 1) return; drag = { x: e.clientX, y: e.clientY, l: view.scrollLeft, t: view.scrollTop }; view.setPointerCapture(e.pointerId); view.classList.add('is-drag'); });
  view.addEventListener('pointermove', (e) => { if (!drag) return; view.scrollLeft = drag.l - (e.clientX - drag.x); view.scrollTop = drag.t - (e.clientY - drag.y); });
  const stop = () => { drag = null; view.classList.remove('is-drag'); };
  view.addEventListener('pointerup', stop); view.addEventListener('pointercancel', stop);
  view.addEventListener('dblclick', () => set(scale > 1 ? 1 : 2));
  dlg.addEventListener('close', () => { dlg.remove(); if (returnTo && returnTo.isConnected) returnTo.focus({ preventScroll: true }); });
  document.body.append(dlg);
  dlg.showModal();
  set(1);
  dlg.querySelector('.il-zoom-in').focus();
}

export { placeholdersOf };
