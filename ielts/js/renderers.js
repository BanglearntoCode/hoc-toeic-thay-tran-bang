// Renderer câu hỏi theo type. Thêm dạng mới: viết một hàm render và đăng ký vào RENDERERS.
// Khóa đáp án là question.id; số hiển thị là question.number (không phải vị trí trong mảng).
// Không đưa đáp án, bằng chứng, lời giải hay từ vựng vào DOM ở đây.
import { el } from './ui.js';

/** Chỗ trống trong prompt: 3 dấu gạch dưới trở lên (P1 cũ / P2 / P3 dùng ____, P1 Cambridge dùng ___). */
export const BLANK_RE = /_{3,}/;
/** Gắn mã ổn định cho mẩu chữ có thể tô màu / ghi chú (annotations). q: số câu liên quan, dùng để gọi tên trong danh sách ghi chú. */
const an = (id, label, q) => ({ 'data-an': id, 'data-an-l': label, 'data-an-q': q == null ? null : q });
const anQ = (q, sub = '') => an(q.id + sub, 'Câu ' + q.number, q.number);
const anG = (g, sub) => an(g.id + sub, g.range ? 'Phần đề câu ' + (g.range[0] === g.range[1] ? g.range[0] : g.range[0] + '–' + g.range[1]) : 'Phần đề');
const anPair = (g, sub) => { const n = g.questions.map((q) => q.number).sort((a, b) => a - b); return an(g.id + sub, 'Câu ' + n.join(', '), n.join(', ')); };
const splitBlank = (prompt) => String(prompt).split(BLANK_RE);

/**
 * ctx = { answers, flags, onAnswer(id, value), onFlag(id), include: Set<id>|null, locked: bool, baseUrl?: URL của file bài (để tải hình g.diagram) }
 */
export function renderGroups(lesson, ctx) {
  return lesson.questionGroups.map((g) => {
    const qs = g.questions.filter((q) => !ctx.include || ctx.include.has(q.id));
    if (!qs.length) return null;
    const fn = RENDERERS[g.type] || (g.options && g.options.length ? renderChoice : renderSentences);
    const nums = qs.map((q) => q.number);
    const range = ctx.include ? (nums.length > 1 ? `Câu ${nums.join(', ')}` : `Câu ${nums[0]}`)
      : (g.range && g.range[0] !== g.range[1] ? `Questions ${g.range[0]}–${g.range[1]}` : `Question ${g.range ? g.range[0] : nums[0]}`);
    return el('section', { class: 'ie-group ie-type-' + g.type, 'data-group': g.id, 'aria-labelledby': 'ie-gh-' + g.id },
      el('h3', { class: 'ie-group-range', id: 'ie-gh-' + g.id, ...anG(g, '/range') }, range),
      el('p', { class: 'ie-group-instruction', ...anG(g, '/ins') }, g.instruction),
      g.diagram ? diagramFigure(g, ctx.baseUrl || lesson.baseUrl) : null,
      fn(g, qs, ctx));
  }).filter(Boolean);
}

/** Hình minh họa của nhóm (g.diagram, đường dẫn tương đối với file bài). Bấm để phóng to / thu nhỏ; có liên kết mở ảnh gốc. */
function diagramFigure(g, base) {
  let src = g.diagram;
  try { src = new URL(g.diagram, base || document.baseURI).href; } catch (e) { /* giữ nguyên */ }
  const img = el('img', { src, alt: g.alt || 'Hình minh họa cho câu hỏi', loading: 'lazy', decoding: 'async' });
  const btn = el('button', { type: 'button', class: 'ie-diagram-zoom', 'aria-pressed': 'false', 'aria-label': 'Phóng to hình minh họa' }, img);
  const fig = el('figure', { class: 'ie-diagram' }, btn,
    el('figcaption', { class: 'ie-muted ie-small' }, 'Bấm vào hình để phóng to · ', el('a', { href: src, target: '_blank', rel: 'noopener' }, 'Mở ảnh gốc')));
  btn.addEventListener('click', () => {
    const on = !fig.classList.contains('is-zoomed');
    fig.classList.toggle('is-zoomed', on); btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Thu nhỏ hình minh họa' : 'Phóng to hình minh họa');
  });
  return fig;
}

const byNumber = (qs) => Object.fromEntries(qs.map((q) => [q.number, q]));
/** Nhóm câu theo sections[].numbers (thứ tự liên kết với question.number). Câu không thuộc section nào → nhóm cuối không tiêu đề. */
function sectionsOf(g, qs) {
  const map = byNumber(qs), used = new Set(), out = [];
  for (const [i, s] of (g.sections || []).entries()) {
    const items = (s.numbers || []).map((n) => map[n]).filter(Boolean);
    items.forEach((q) => used.add(q.id));
    if (items.length) out.push({ title: s.title || '', an: anG(g, '/s' + i), items });
  }
  const rest = qs.filter((q) => !used.has(q.id));
  if (rest.length) out.push({ title: '', items: rest });
  return out;
}

function flagBtn(q, ctx) {
  const on = !!ctx.flags[q.id];
  return el('button', { type: 'button', class: 'ie-flag' + (on ? ' is-on' : ''), 'aria-pressed': on ? 'true' : 'false', 'data-flag': q.id,
    'aria-label': `Đánh dấu câu ${q.number} để xem lại`, title: 'Đánh dấu để xem lại', disabled: ctx.locked,
    onclick: (e) => { ctx.onFlag(q.id); const b = e.currentTarget, v = !!ctx.flags[q.id]; b.classList.toggle('is-on', v); b.setAttribute('aria-pressed', v ? 'true' : 'false'); } }, '⚑');
}

/** Câu hai ô (splitFields = 2): hai ô nhập, giá trị lưu chung một câu "x and y" (chấm một điểm). */
const JOIN_RE = /\s*\band\b\s*/i;
function splitValue(v) { const s = String(v || ''); if (!s.trim()) return ['', '']; const p = s.split(JOIN_RE); return [p[0] || '', p.slice(1).join(' and ') || '']; }
function splitLine(q, ctx, tag, parts) {
  const joiner = q.joiner || 'and';
  const [v0, v1] = splitValue(ctx.answers[q.id]);
  const mk = (i, v) => {
    const input = el('input', { type: 'text', class: 'ie-blank-input' + (i ? ' is-second' : ''), id: 'ie-in-' + q.id + (i ? '-2' : ''), 'data-qid': q.id, 'data-split': String(i), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      maxlength: 40, 'aria-label': `Câu ${q.number}, ô ${i + 1}`, disabled: ctx.locked });
    input.value = v;
    return input;
  };
  const a = mk(0, v0), b = mk(1, v1);
  const sync = () => { const x = a.value.trim(), y = b.value.trim(); ctx.onAnswer(q.id, x || y ? `${x} ${joiner} ${y}`.trim() : ''); };
  a.addEventListener('input', sync); b.addEventListener('input', sync);
  return el(tag, { class: 'ie-q ie-q-blank ie-q-split', ...anQ(q), 'data-qid': q.id, 'data-number': q.number, id: 'ie-q-' + q.number },
    parts[0], el('span', { class: 'ie-blank' }, el('label', { class: 'ie-blank-num', for: a.id, 'aria-hidden': 'true' }, String(q.number)), a),
    parts[1] ?? ' and ', el('span', { class: 'ie-blank' }, b), parts.slice(2).join(' '), ' ', flagBtn(q, ctx),
    el('span', { class: 'ie-muted ie-small ie-split-note', 'data-an-skip': true }, ' (hai ô, tính một điểm)'));
}

/** Ô nhập đặt đúng tại vị trí chỗ trống (___ hoặc ____) trong prompt, có số câu ngay tại chỗ. */
function blankLine(q, ctx, tag = 'span') {
  const parts = splitBlank(q.prompt);
  if (q.splitFields === 2) return splitLine(q, ctx, tag, parts);
  const id = 'ie-in-' + q.id;
  const input = el('input', { type: 'text', class: 'ie-blank-input', id, 'data-qid': q.id, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    maxlength: 60, 'aria-label': `Câu ${q.number}`, disabled: ctx.locked });
  input.value = ctx.answers[q.id] || '';
  input.addEventListener('input', () => ctx.onAnswer(q.id, input.value));
  const blank = el('span', { class: 'ie-blank' }, el('label', { class: 'ie-blank-num', for: id, 'aria-hidden': 'true' }, String(q.number)), input);
  return el(tag, { class: 'ie-q ie-q-blank', ...anQ(q), 'data-qid': q.id, 'data-number': q.number, id: 'ie-q-' + q.number },
    parts[0], blank, parts[1] ?? '', ' ', flagBtn(q, ctx));
}

function renderChoice(g, qs, ctx) {
  return el('div', { class: 'ie-choice-list' }, qs.map((q) => {
    const name = 'ie-r-' + q.id;
    return el('fieldset', { class: 'ie-q ie-q-choice', 'data-qid': q.id, 'data-number': q.number, id: 'ie-q-' + q.number },
      el('legend', {}, el('span', { class: 'ie-qnum' }, String(q.number)), el('span', { class: 'ie-qtext', ...anQ(q) }, q.prompt)),
      el('div', { class: 'ie-options' }, (g.options || []).map((o) => {
        const input = el('input', { type: 'radio', name, value: o, 'data-qid': q.id, disabled: ctx.locked });
        input.checked = ctx.answers[q.id] === o;
        input.addEventListener('change', () => { if (input.checked) ctx.onAnswer(q.id, o); });
        return el('label', { class: 'ie-option' }, input, el('span', { ...anQ(q, '/o:' + o) }, o));
      }), flagBtn(q, ctx)));
  }));
}

function renderSentences(g, qs, ctx) {
  return sectionsOf(g, qs).map((s) => el('div', { class: 'ie-sec' },
    s.title ? el('h4', { class: 'ie-sec-title', ...s.an }, s.title) : null,
    el('ol', { class: 'ie-sentences' }, s.items.map((q) => el('li', {}, blankLine(q, ctx, 'p'))))));
}

function renderSummary(g, qs, ctx) {
  return el('div', { class: 'ie-summary' }, sectionsOf(g, qs).map((s) => el('div', { class: 'ie-sec' },
    s.title ? el('h4', { class: 'ie-sec-title', ...s.an }, s.title) : null,
    el('p', { class: 'ie-summary-text' }, s.items.map((q, i) => [i ? ' ' : '', blankLine(q, ctx)])))));
}

function renderNotes(g, qs, ctx) {
  return el('ul', { class: 'ie-note-tree' }, sectionsOf(g, qs).map((s) => el('li', { class: 'ie-note-sec' },
    s.title ? el('strong', { class: 'ie-sec-title', ...s.an }, s.title) : null,
    el('ul', {}, s.items.map((q) => el('li', {}, blankLine(q, ctx)))))));
}

function renderFlow(g, qs, ctx) {
  const secs = sectionsOf(g, qs);
  return el('ol', { class: 'ie-flow', 'aria-label': 'Sơ đồ các bước' }, secs.map((s, i) => el('li', { class: 'ie-flow-step' },
    el('div', { class: 'ie-flow-box' },
      s.title ? el('p', { class: 'ie-sec-title', ...s.an }, s.title) : null,
      s.items.map((q) => blankLine(q, ctx, 'p'))),
    i < secs.length - 1 ? el('span', { class: 'ie-flow-arrow', 'aria-hidden': 'true' }, '↓') : null)));
}

function renderTable(g, qs, ctx) {
  // Bảng không khai báo cột (P1 Cambridge: mỗi dòng là một câu có chỗ trống) → hiện như danh sách câu theo tiêu đề bảng.
  if (!(g.columns && g.columns.length) && !qs.some((q) => q.rowLabel)) return renderSentences(g, qs, ctx);
  const cols = g.columns && g.columns.length ? g.columns : ['', ''];
  return sectionsOf(g, qs).map((s) => el('div', { class: 'ie-table-wrap', role: 'region', 'aria-label': s.title || 'Bảng', tabindex: 0 },
    el('table', { class: 'ie-table' },
      s.title ? el('caption', { ...s.an }, s.title) : null,
      el('thead', {}, el('tr', {}, cols.map((c, i) => el('th', { scope: 'col', ...anG(g, '/c' + i) }, c)))),
      el('tbody', {}, s.items.map((q) => el('tr', {},
        el('th', { scope: 'row', ...anQ(q, '/row') }, q.rowLabel || ''),
        el('td', {}, blankLine(q, ctx))))))));
}

// ---------- Passage 2 / Passage 3 ----------
const hasBlank = (q) => splitBlank(q.prompt).length === 2;

/** Bảng phương án chung của nhóm (hiển thị một lần): mã + nội dung từ g.optionLabels. */
function optionBank(g) {
  const labels = g.optionLabels || {};
  const codes = (g.options || []).filter((c) => labels[c] != null);
  if (!codes.length) return null;
  return el('dl', { class: 'ie-bank', 'aria-label': 'Danh sách phương án' }, codes.map((c) => el('div', { class: 'ie-bank-row', ...anG(g, '/o:' + c) },
    el('dt', { class: 'ie-bank-code' }, c), el('dd', { lang: 'en' }, labels[c]))));
}

/** Ô chọn mã (A, B, … hoặc i, ii, …) cho một câu. Chọn lại cùng một mã ở nhiều câu vẫn được. */
function codeSelect(g, q, ctx) {
  const sel = el('select', { class: 'ie-code-select', 'data-qid': q.id, id: 'ie-in-' + q.id, 'aria-label': `Câu ${q.number}`, disabled: ctx.locked },
    el('option', { value: '' }, '—'), (g.options || []).map((c) => el('option', { value: c }, c)));
  sel.value = ctx.answers[q.id] || '';
  sel.addEventListener('change', () => ctx.onAnswer(q.id, sel.value));
  return el('span', { class: 'ie-blank ie-blank-select' }, el('label', { class: 'ie-blank-num', for: 'ie-in-' + q.id, 'aria-hidden': 'true' }, String(q.number)), sel);
}

/** matching_features / matching_endings / matching_headings / matching_information / summary_word_bank. */
function renderMatching(g, qs, ctx) {
  const bank = g.type === 'matching_information' ? null : optionBank(g);
  const line = (q) => {
    const parts = splitBlank(q.prompt);
    const body = hasBlank(q) ? [parts[0], codeSelect(g, q, ctx), parts[1]] : [el('span', { class: 'ie-qtext', lang: 'en' }, q.prompt), ' ', codeSelect(g, q, ctx)];
    return el('p', { class: 'ie-q ie-q-match', ...anQ(q), 'data-qid': q.id, 'data-number': q.number, id: 'ie-q-' + q.number }, ...body, ' ', flagBtn(q, ctx));
  };
  const list = g.type === 'summary_word_bank'
    ? sectionsOf(g, qs).map((s) => el('div', { class: 'ie-sec' }, s.title ? el('h4', { class: 'ie-sec-title', ...s.an }, s.title) : null,
      el('div', { class: 'ie-summary-text' }, s.items.map(line))))
    : el('div', { class: 'ie-match-list' }, qs.map(line));
  return [bank, list];
}

/** multiple_choice: chữ cái và toàn bộ nội dung q.options[code]. */
function renderMultipleChoice(g, qs, ctx) {
  return el('div', { class: 'ie-choice-list' }, qs.map((q) => {
    const name = 'ie-r-' + q.id, opts = q.options || {};
    const codes = (g.options || []).filter((c) => opts[c] != null);
    return el('fieldset', { class: 'ie-q ie-q-choice ie-q-mc', 'data-qid': q.id, 'data-number': q.number, id: 'ie-q-' + q.number },
      el('legend', {}, el('span', { class: 'ie-qnum' }, String(q.number)), el('span', { class: 'ie-qtext', lang: 'en', ...anQ(q) }, q.prompt)),
      el('div', { class: 'ie-mc-options' }, codes.map((c) => {
        const input = el('input', { type: 'radio', name, value: c, 'data-qid': q.id, disabled: ctx.locked });
        input.checked = ctx.answers[q.id] === c;
        input.addEventListener('change', () => { if (input.checked) ctx.onAnswer(q.id, c); });
        return el('label', { class: 'ie-mc-option', ...anQ(q, '/o:' + c) }, input, el('span', { class: 'ie-mc-code' }, c), el('span', { lang: 'en' }, opts[c]));
      })), flagBtn(q, ctx));
  }));
}

/**
 * choose_two: g.stem một lần, các checkbox theo g.optionLabels, tối đa số câu của nhóm (thường 2) mã khác nhau.
 * Mã đã chọn được ghi lần lượt vào id của từng câu (theo thứ tự số câu, mã xếp theo bảng chữ cái).
 * Khi chỉ luyện lại một câu của cặp (ctx.include), chỉ được chọn một mã cho câu đó.
 */
function renderChooseTwo(g, qs, ctx) {
  const slots = qs.slice().sort((a, b) => a.number - b.number);
  const max = slots.length;
  const picked = () => slots.map((q) => ctx.answers[q.id]).filter((v) => v && String(v).trim());
  const boxes = [];
  const note = el('p', { class: 'ie-muted ie-small ie-pair-note', 'aria-live': 'polite' });
  const refresh = () => {
    const cur = picked();
    boxes.forEach((b) => { b.checked = cur.includes(b.value); b.disabled = ctx.locked || (!b.checked && cur.length >= max); });
    note.textContent = `Đã chọn ${cur.length}/${max}` + (cur.length >= max ? '. Bỏ chọn một phương án nếu muốn đổi.' : '.');
  };
  const write = (codes) => {
    const sorted = [...new Set(codes)].sort();
    slots.forEach((q, i) => ctx.onAnswer(q.id, sorted[i] || ''));
    refresh();
  };
  const labels = g.optionLabels || {};
  const fs = el('fieldset', { class: 'ie-q ie-q-pair', 'data-qid': slots[0].id, 'data-number': slots[0].number, id: 'ie-q-' + slots[0].number, 'data-pair': g.id },
    el('legend', {}, el('span', { class: 'ie-qnum' }, slots.map((q) => q.number).join('–')), el('span', { class: 'ie-qtext', lang: 'en', ...anPair(g, '/stem') }, g.stem || slots[0].prompt)),
    slots.slice(1).map((q) => el('span', { class: 'ie-anchor', 'data-qid': q.id, 'data-number': q.number, id: 'ie-q-' + q.number })),
    el('div', { class: 'ie-mc-options' }, (g.options || []).filter((c) => labels[c] != null).map((c) => {
      const cb = el('input', { type: 'checkbox', value: c, 'data-pair': g.id, disabled: ctx.locked });
      boxes.push(cb);
      cb.addEventListener('change', () => {
        const cur = picked();
        write(cb.checked ? (cur.length >= max ? cur : [...cur, c]) : cur.filter((x) => x !== c));
      });
      return el('label', { class: 'ie-mc-option', ...anPair(g, '/o:' + c) }, cb, el('span', { class: 'ie-mc-code' }, c), el('span', { lang: 'en' }, labels[c]));
    })),
    note, el('span', { class: 'ie-pair-flags' }, slots.map((q) => flagBtn(q, ctx))));
  fs._refresh = refresh;
  refresh();
  return fs;
}

/** Đồng bộ lại các ô trả lời từ ctx.answers (khi tab khác sửa cùng bài). */
export function syncInputs(host, answers) {
  host.querySelectorAll('input[data-qid], select[data-qid]').forEach((i) => {
    const v = answers[i.dataset.qid] || '';
    if (i.dataset.split != null) { if (document.activeElement !== i) i.value = splitValue(v)[Number(i.dataset.split)]; return; }
    if (i.type === 'radio') i.checked = v === i.value;
    else if (document.activeElement !== i) i.value = v;
  });
  host.querySelectorAll('.ie-q-pair').forEach((f) => { if (f._refresh) f._refresh(); });
}

export const RENDERERS = {
  yes_no_not_given: renderChoice,
  multiple_choice: renderMultipleChoice,
  choose_two: renderChooseTwo,
  matching_information: renderMatching,
  matching_headings: renderMatching,
  matching_features: renderMatching,
  matching_endings: renderMatching,
  summary_word_bank: renderMatching,
  completion_word_or_number: renderSentences,
  true_false_not_given: renderChoice,
  sentence_completion: renderSentences,
  summary_completion: renderSummary,
  note_completion: renderNotes,
  flowchart_completion: renderFlow,
  table_completion: renderTable,
};
