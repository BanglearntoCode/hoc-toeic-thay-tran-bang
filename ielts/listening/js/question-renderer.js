// Vẽ đề IELTS Listening hoàn toàn từ questions.json, giữ đúng bố cục đề gốc (heading, paragraph, bullet, table, image).
// {{n}} trong văn bản được thay bằng số câu + ô trả lời (hoặc đáp án khi xem lại). Mỗi câu chỉ có đúng một ô.
// Chỉ dùng textContent/createElement, không dùng innerHTML.
import { el } from '../../js/ui.js';
import { PH_RE, groupRange, placeholdersOf, safeRelative } from './data-loader.js';

// ---------- Tiện ích ----------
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
      el('h2', { class: 'il-group-range', id: 'il-gh-' + g.id }, groupRange(g)),
      el('p', { class: 'il-group-ins', lang: 'en' }, instructionNodes(g.instruction))));
  const body = el('div', { class: 'il-group-body', lang: 'en' });
  const isSet = g.questions.length && g.questions.every((q) => q.inputType === 'checkbox_group');
  const opts = Array.isArray(g.options) ? g.options : [];
  // Danh sách lựa chọn dùng chung (matching / map / plan) hiển thị một lần
  if (opts.length && !isSet && g.questions.some((q) => q.inputType === 'select')) body.append(optionBox(opts));
  for (const b of g.blocks || []) { const n = renderBlock(b, gctx); if (n) body.append(n); }
  if (isSet) body.append(checkboxGroup(g, gctx));
  else {
    // Câu chưa xuất hiện trong blocks (vd sentence completion / multiple choice ở Section 2–4): vẽ từ questions[].
    // Câu đã có {{n}} trong blocks thì KHÔNG vẽ thêm questions[].text.
    const rest = g.questions.filter((q) => !placed.has(q.number));
    if (rest.length) body.append(el('div', { class: 'il-qlist' }, rest.map((q) => questionRow(q, gctx))));
  }
  sec.append(body);
  return sec;
}

// ---------- Blocks ----------
function renderBlock(b, c) {
  switch (b && b.type) {
    case 'heading': return el('h3', { class: 'il-b-heading' }, inline(b.text, c));
    case 'paragraph': return el('p', { class: 'il-b-para' }, inline(b.text, c));
    case 'bullet': {
      const lv = Math.max(1, Math.min(4, Number(b.level) || 1));
      return el('div', { class: 'il-b-bullet il-lv' + lv, 'data-gaps': gapsIn(b.text).join(',') }, el('span', { class: 'il-b-text' }, inline(b.text, c)));
    }
    case 'table': return renderTable(b, c);
    case 'image': {
      if (!safeRelative(b.src) || !c.baseUrl) return null;
      return el('figure', { class: 'il-b-figure' }, el('img', { src: String(new URL(b.src, c.baseUrl)), alt: b.alt || '', loading: 'lazy', decoding: 'async' }), b.alt ? el('figcaption', { class: 'ie-sr' }, b.alt) : null);
    }
    default: return null;
  }
}
const gapsIn = (t) => [...String(t || '').matchAll(PH_RE)].map((m) => Number(m[1]));

function renderTable(b, c) {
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
      tr.append(el(tag, { rowspan: rs > 1 ? rs : null, colspan: cs > 1 ? cs : null, scope: cell.header ? 'col' : null, class: 'il-cell' }, inline(cell.text || '', c)));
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

function optionBox(opts) {
  return el('dl', { class: 'il-optbox' }, opts.map((o) => el('div', {}, el('dt', {}, o.id), el('dd', {}, o.text))));
}

function selectGap(q, c) {
  const n = q.number;
  c.placed.add(n);
  if (c.mode === 'review') return reviewGap(q, c);
  const val = typeof c.responses[q.id] === 'string' ? c.responses[q.id] : '';
  const sel = el('select', { id: 'il-q-' + n, class: 'il-select', 'data-q': n, 'aria-label': `Câu ${n}` },
    el('option', { value: '' }, '—'), optsOf(q, c.g).map((o) => el('option', { value: o.id, selected: o.id === val }, o.id)));
  sel.addEventListener('change', () => c.onInput && c.onInput(q.id, sel.value, n));
  sel.addEventListener('focus', () => c.onFocusQuestion && c.onFocusQuestion(n));
  const wrap = el('span', { class: 'il-gap' + (val ? ' is-answered' : ''), 'data-q': n }, el('label', { class: 'il-qnum', for: sel.id }, String(n)), sel);
  c.targets.set(n, sel); c.gaps.set(n, wrap);
  return wrap;
}

function questionRow(q, c) {
  const n = q.number;
  if (q.inputType === 'radio') {
    const opts = optsOf(q, c.g);
    if (c.mode === 'review') {
      return el('div', { class: 'il-qrow', 'data-gaps': String(n) }, el('p', { class: 'il-qtext' }, qnum(n), ' ', q.text), reviewGap(q, c));
    }
    const val = typeof c.responses[q.id] === 'string' ? c.responses[q.id] : '';
    const radios = opts.map((o, i) => {
      const r = el('input', { type: 'radio', name: 'il-r-' + q.id, value: o.id, id: `il-q-${n}-${i}`, checked: o.id === val, 'data-q': n });
      r.addEventListener('change', () => { if (r.checked) c.onInput && c.onInput(q.id, r.value, n); });
      r.addEventListener('focus', () => c.onFocusQuestion && c.onFocusQuestion(n));
      return el('label', { class: 'il-opt', for: r.id }, r, el('span', { class: 'il-opt-id' }, o.id), el('span', {}, o.text));
    });
    const fs = el('fieldset', { class: 'il-qrow il-choice', 'data-q': n, 'data-gaps': String(n) }, el('legend', {}, qnum(n), ' ', q.text), radios);
    c.targets.set(n, radios[0] ? radios[0].querySelector('input') : fs); c.gaps.set(n, fs); c.placed.add(n);
    return fs;
  }
  if (q.inputType === 'select') {
    return el('div', { class: 'il-qrow', 'data-gaps': String(n) }, el('span', { class: 'il-qtext' }, String(q.text).replace(PH_RE, '').trim()), ' ', selectGap(q, c));
  }
  // text
  const hasPh = gapsIn(q.text).includes(n);
  const line = el('p', { class: 'il-qrow il-qline', 'data-gaps': String(n) }, hasPh ? inline(q.text, c) : [q.text, ' ', gap(q, c)]);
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
    const box = el('div', { class: 'il-qrow il-choice is-review', id: 'il-q-' + nums[0], tabindex: -1, 'data-gaps': nums.join(',') },
      el('p', {}, qnum(label)),
      el('ul', { class: 'il-optlist' }, (g.options || []).map((o) => {
        const chosen = picked.includes(o.id), right = keys.includes(o.id);
        return el('li', { class: (chosen ? 'is-chosen ' : '') + (right ? 'is-key' : '') }, el('span', { class: 'il-opt-id' }, o.id), ' ', o.text,
          chosen ? el('em', {}, right ? ' (em chọn · đúng)' : ' (em chọn · sai)') : right ? el('em', {}, ' (đáp án)') : null);
      })));
    nums.forEach((n) => { c.targets.set(n, box); c.gaps.set(n, box); c.placed.add(n); });
    return box;
  }
  const boxes = (g.options || []).map((o, i) => {
    const cb = el('input', { type: 'checkbox', value: o.id, id: `il-q-${g.id}-${i}`, checked: picked.includes(o.id), 'data-q': nums[0] });
    cb.addEventListener('change', () => {
      const all = [...fs.querySelectorAll('input[type=checkbox]')];
      let vals = all.filter((x) => x.checked).map((x) => x.value);
      if (vals.length > limit) { cb.checked = false; vals = vals.filter((v) => v !== cb.value); }   // chặn chọn quá selectCount
      c.onInput && c.onInput(g.id, vals, nums[0]);
    });
    cb.addEventListener('focus', () => c.onFocusQuestion && c.onFocusQuestion(nums[0]));
    return el('label', { class: 'il-opt', for: cb.id }, cb, el('span', { class: 'il-opt-id' }, o.id), el('span', {}, o.text));
  });
  const fs = el('fieldset', { class: 'il-qrow il-choice', 'data-gaps': nums.join(',') }, el('legend', {}, qnum(label), ` Chọn ${limit} đáp án`), boxes);
  nums.forEach((n) => { c.targets.set(n, boxes[0] ? boxes[0].querySelector('input') : fs); c.gaps.set(n, fs); c.placed.add(n); });
  return fs;
}

export { placeholdersOf };
