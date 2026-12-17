// Renderer câu hỏi theo type. Thêm dạng mới: viết một hàm render và đăng ký vào RENDERERS.
// Khóa đáp án là question.id; số hiển thị là question.number (không phải vị trí trong mảng).
// Không đưa đáp án, bằng chứng, lời giải hay từ vựng vào DOM ở đây.
import { el } from './ui.js';

/**
 * ctx = { answers, flags, onAnswer(id, value), onFlag(id), include: Set<id>|null, locked: bool }
 */
export function renderGroups(lesson, ctx) {
  return lesson.questionGroups.map((g) => {
    const qs = g.questions.filter((q) => !ctx.include || ctx.include.has(q.id));
    if (!qs.length) return null;
    const fn = RENDERERS[g.type] || (g.options ? renderChoice : renderSentences);
    const nums = qs.map((q) => q.number);
    const range = ctx.include ? (nums.length > 1 ? `Câu ${nums.join(', ')}` : `Câu ${nums[0]}`)
      : (g.range && g.range[0] !== g.range[1] ? `Questions ${g.range[0]}–${g.range[1]}` : `Question ${g.range ? g.range[0] : nums[0]}`);
    return el('section', { class: 'ie-group ie-type-' + g.type, 'data-group': g.id, 'aria-labelledby': 'ie-gh-' + g.id },
      el('h3', { class: 'ie-group-range', id: 'ie-gh-' + g.id }, range),
      el('p', { class: 'ie-group-instruction' }, g.instruction),
      fn(g, qs, ctx));
  }).filter(Boolean);
}

const byNumber = (qs) => Object.fromEntries(qs.map((q) => [q.number, q]));
/** Nhóm câu theo sections[].numbers (thứ tự liên kết với question.number). Câu không thuộc section nào → nhóm cuối không tiêu đề. */
function sectionsOf(g, qs) {
  const map = byNumber(qs), used = new Set(), out = [];
  for (const s of g.sections || []) {
    const items = (s.numbers || []).map((n) => map[n]).filter(Boolean);
    items.forEach((q) => used.add(q.id));
    if (items.length) out.push({ title: s.title || '', items });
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

/** Ô nhập đặt đúng tại vị trí ____ trong prompt, có số câu ngay tại chỗ. */
function blankLine(q, ctx, tag = 'span') {
  const parts = String(q.prompt).split('____');
  const id = 'ie-in-' + q.id;
  const input = el('input', { type: 'text', class: 'ie-blank-input', id, 'data-qid': q.id, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    maxlength: 60, 'aria-label': `Câu ${q.number}`, disabled: ctx.locked });
  input.value = ctx.answers[q.id] || '';
  input.addEventListener('input', () => ctx.onAnswer(q.id, input.value));
  const blank = el('span', { class: 'ie-blank' }, el('label', { class: 'ie-blank-num', for: id, 'aria-hidden': 'true' }, String(q.number)), input);
  return el(tag, { class: 'ie-q ie-q-blank', 'data-qid': q.id, 'data-number': q.number, id: 'ie-q-' + q.number },
    parts[0], blank, parts[1] ?? '', ' ', flagBtn(q, ctx));
}

function renderChoice(g, qs, ctx) {
  return el('div', { class: 'ie-choice-list' }, qs.map((q) => {
    const name = 'ie-r-' + q.id;
    return el('fieldset', { class: 'ie-q ie-q-choice', 'data-qid': q.id, 'data-number': q.number, id: 'ie-q-' + q.number },
      el('legend', {}, el('span', { class: 'ie-qnum' }, String(q.number)), el('span', { class: 'ie-qtext' }, q.prompt)),
      el('div', { class: 'ie-options' }, (g.options || []).map((o) => {
        const input = el('input', { type: 'radio', name, value: o, 'data-qid': q.id, disabled: ctx.locked });
        input.checked = ctx.answers[q.id] === o;
        input.addEventListener('change', () => { if (input.checked) ctx.onAnswer(q.id, o); });
        return el('label', { class: 'ie-option' }, input, el('span', {}, o));
      }), flagBtn(q, ctx)));
  }));
}

function renderSentences(g, qs, ctx) {
  return sectionsOf(g, qs).map((s) => el('div', { class: 'ie-sec' },
    s.title ? el('h4', { class: 'ie-sec-title' }, s.title) : null,
    el('ol', { class: 'ie-sentences' }, s.items.map((q) => el('li', {}, blankLine(q, ctx, 'p'))))));
}

function renderSummary(g, qs, ctx) {
  return el('div', { class: 'ie-summary' }, sectionsOf(g, qs).map((s) => el('div', { class: 'ie-sec' },
    s.title ? el('h4', { class: 'ie-sec-title' }, s.title) : null,
    el('p', { class: 'ie-summary-text' }, s.items.map((q, i) => [i ? ' ' : '', blankLine(q, ctx)])))));
}

function renderNotes(g, qs, ctx) {
  return el('ul', { class: 'ie-note-tree' }, sectionsOf(g, qs).map((s) => el('li', { class: 'ie-note-sec' },
    s.title ? el('strong', { class: 'ie-sec-title' }, s.title) : null,
    el('ul', {}, s.items.map((q) => el('li', {}, blankLine(q, ctx)))))));
}

function renderFlow(g, qs, ctx) {
  const secs = sectionsOf(g, qs);
  return el('ol', { class: 'ie-flow', 'aria-label': 'Sơ đồ các bước' }, secs.map((s, i) => el('li', { class: 'ie-flow-step' },
    el('div', { class: 'ie-flow-box' },
      s.title ? el('p', { class: 'ie-sec-title' }, s.title) : null,
      s.items.map((q) => blankLine(q, ctx, 'p'))),
    i < secs.length - 1 ? el('span', { class: 'ie-flow-arrow', 'aria-hidden': 'true' }, '↓') : null)));
}

function renderTable(g, qs, ctx) {
  const cols = g.columns && g.columns.length ? g.columns : ['', ''];
  return sectionsOf(g, qs).map((s) => el('div', { class: 'ie-table-wrap', role: 'region', 'aria-label': s.title || 'Bảng', tabindex: 0 },
    el('table', { class: 'ie-table' },
      s.title ? el('caption', {}, s.title) : null,
      el('thead', {}, el('tr', {}, cols.map((c) => el('th', { scope: 'col' }, c)))),
      el('tbody', {}, s.items.map((q) => el('tr', {},
        el('th', { scope: 'row' }, q.rowLabel || ''),
        el('td', {}, blankLine(q, ctx))))))));
}

export const RENDERERS = {
  true_false_not_given: renderChoice,
  sentence_completion: renderSentences,
  summary_completion: renderSummary,
  note_completion: renderNotes,
  flowchart_completion: renderFlow,
  table_completion: renderTable,
};
