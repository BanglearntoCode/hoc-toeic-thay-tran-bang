// IELTS Writing: chọn Task → danh sách 20 đề Task 2 (ngang hàng, mở hết) → trang viết.
// Một trang (writing/index.html), điều hướng bằng hash: #task-2, #wt2-14, #wt2-14/lich-su.
// Mã bài trên URL chỉ dùng để TRA trong danh mục đã kiểm tra, không bao giờ ghép thành đường dẫn file.
// Mọi nội dung (đề, bài mẫu, bài viết học sinh) được chèn bằng textContent qua el(), không dùng innerHTML.
import { WRITING_CONFIG as CFG, writingSyncOn } from './config.js?v=20261220w3';
import { loadCatalog, loadStructures, usableGuide, modelOk, lessonStructures, modelHighlights, MODEL_LABELS, TASK_ID, DataError } from './data.js?v=20261221w1';
import * as W from './store.js?v=20261220w3';
import * as Sync from './sync.js?v=20261220w3';
import { countWords } from './words.mjs?v=20261220w3';
import * as P from '../../js/store.js';
import { chooseProfile, profileBar } from '../../js/profile.js';
import { el, modal, toast, icon, fmtDate, fmtDuration, fmtClock, errorCard } from '../../js/ui.js';

const root = document.getElementById('iw-root');
const heroEl = document.getElementById('iw-hero');
const TAB_ID = W.uid('tab-');
const TARGET = CFG.TARGET_WORDS;
let cat = null;
let current = null;            // bộ điều khiển của màn hình đang hiện (có leave())
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

const learner = () => W.learnerOf(P.activeProfile());
const lessonHref = (l, extra = '') => '#' + l.id + extra;
const label = (l) => `Bài ${String(l.number).padStart(2, '0')}`;
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

// ---------------------------------------------------------------- khung trang
function setHero({ eyebrow, title, lead, hidden = false }) {
  heroEl.hidden = hidden;
  if (hidden) return;
  heroEl.querySelector('.ie-eyebrow').textContent = eyebrow;
  heroEl.querySelector('h1').textContent = title;
  heroEl.querySelector('.ie-lead').textContent = lead;
}
function setCrumbs(items) {
  const nav = document.getElementById('iw-crumbs');
  const parts = [['../../index.html', 'Trang chủ'], ['../index.html', 'IELTS'], ...items];
  nav.replaceChildren(...parts.flatMap(([href, text], i) => {
    const last = i === parts.length - 1;
    const node = last ? el('span', { 'aria-current': 'page' }, text) : el('a', { href }, text);
    return i ? [' ', el('span', { 'aria-hidden': 'true' }, '/'), ' ', node] : [node];
  }));
}
function setTitle(t) { document.title = t + ' – Học TIẾNG ANH cùng thầy Trần Bằng'; }

function parseRoute(hash) {
  const h = String(hash || '');
  if (!h || h === '#') return { view: 'tasks' };
  if (h === '#task-1') return { view: 'tasks', task1: true };
  if (h === '#task-2') return { view: 'list' };
  const m = /^#(wt2-\d{2})(\/lich-su)?$/.exec(h);
  if (m && cat.byId.has(m[1])) return { view: 'write', lesson: cat.byId.get(m[1]), history: !!m[2] };
  return { view: 'list', notFound: true };
}

async function route() {
  if (current && current.leave) current.leave();
  current = null;
  const r = parseRoute(location.hash);
  if (r.view === 'tasks') return renderTasks(r);
  if (r.view === 'list') return renderList(r);
  await ensureLearner();
  if (parseRoute(location.hash).lesson !== r.lesson) return;   // đã đổi trang trong lúc chọn hồ sơ
  renderWriter(r.lesson, { openHistory: r.history });
}

/** Chưa có hồ sơ: mời nhập họ tên + lớp IELTS (một lần). Hủy → chế độ khách, chỉ lưu tại máy. */
async function ensureLearner() {
  if (P.activeProfile() || W.guestChosen()) return;
  const p = await chooseProfile({ reason: 'Nhập họ tên và chọn lớp IELTS để lưu bài theo hồ sơ của em và gửi bài nộp cho giáo viên. Bấm Hủy nếu muốn viết ở chế độ khách (bài chỉ lưu trên máy này, không gửi cho giáo viên).' });
  if (!p) W.setGuestChosen();
}

// ---------------------------------------------------------------- tiến độ
function courseState(lk) {
  const byLesson = new Map();
  for (const a of W.attemptsOf(lk, TASK_ID)) {
    if (!cat.byId.has(a.lessonId)) continue;
    if (!byLesson.has(a.lessonId)) byLesson.set(a.lessonId, []);
    byLesson.get(a.lessonId).push(a);
  }
  const drafts = new Map([...W.draftsOf(lk, TASK_ID, cat.version)].filter(([id]) => cat.byId.has(id)));
  let unsent = 0;
  for (const list of byLesson.values()) for (const a of list) if (!Sync.isDelivered(Sync.syncStateOf(a))) unsent++;
  const latestDraft = [...drafts.values()].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] || null;
  return { byLesson, drafts, unsent, latestDraft, submitted: byLesson.size, total: cat.lessons.length };
}
const pctOf = (st) => Math.round((st.submitted / st.total) * 1000) / 10;

function lessonStatus(st, l) {
  const atts = st.byLesson.get(l.id) || [], d = st.drafts.get(l.id);
  const words = d ? countWords(d.essay) : 0;
  const unsent = atts.filter((a) => !Sync.isDelivered(Sync.syncStateOf(a))).length;
  return { atts, draft: d, words, unsent, isNew: !atts.length && !d };
}

function progressBlock(st, lr) {
  const pct = pctOf(st);
  return el('section', { class: 'ie-card iw-summary', 'aria-labelledby': 'iw-sum-h' },
    el('h2', { id: 'iw-sum-h', class: 'iw-sum-title' }, `Đã nộp ${st.submitted}/${st.total} bài`),
    el('div', { class: 'iw-meter', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct, 'aria-label': 'Tiến độ Writing Task 2' },
      el('span', { style: `width:${pct}%` })),
    el('p', { class: 'iw-sum-line' }, `${pct}% khóa · ${st.drafts.size} bài có nháp`),
    st.latestDraft && cat.byId.get(st.latestDraft.lessonId) ? (() => {
      const l = cat.byId.get(st.latestDraft.lessonId);
      return el('a', { class: 'btn btn-sm iw-continue', href: lessonHref(l) }, `Tiếp tục viết: ${label(l)} · ${l.title}`, icon('arrow'));
    })() : null,
    syncNotice(st, lr));
}
function syncNotice(st, lr) {
  if (lr.guest) return el('p', { class: 'ie-alert ie-alert-warn iw-note' }, 'Chưa chọn hồ sơ học sinh (chế độ khách): bài chỉ lưu trên máy này và không gửi tới giáo viên. Bấm "Nhập thông tin" để lưu theo hồ sơ.');
  if (!writingSyncOn()) return el('p', { class: 'ie-muted ie-small iw-note' }, 'Bài nộp được lưu trên thiết bị này, chưa gửi tới giáo viên. Tiến độ và lịch sử chỉ có trên trình duyệt này.');
  if (st.unsent) return el('p', { class: 'ie-alert ie-alert-warn iw-note' }, `${st.unsent} bài nộp chưa gửi tới giáo viên. Website sẽ tự gửi lại khi có mạng; em cũng có thể bấm "Gửi lại" trong lịch sử của từng bài.`);
  return el('p', { class: 'ie-muted ie-small iw-note' }, 'Lịch sử bài nộp lưu trên trình duyệt này; bài nộp đã gửi tới giáo viên.');
}

// ---------------------------------------------------------------- màn hình chọn Task
function renderTasks(r) {
  setTitle('IELTS Writing');
  setHero({ eyebrow: 'IELTS Academic · Writing', title: 'IELTS Writing', lead: 'Chọn Task để luyện viết.' });
  setCrumbs([['#', 'Writing']]);
  const t1 = (cat.tasks.find((t) => t.id === 'task-1') || {}).status === 'available';
  const lr = learner();
  const st = courseState(lr.key);
  const draw = () => root.replaceChildren(...[
    profileBar(() => route()),
    r.task1 && !t1 ? el('p', { class: 'ie-alert ie-alert-warn', role: 'status' }, 'Writing Task 1 sắp ra mắt.') : null,
    el('ul', { class: 'ie-tiles iw-task-tiles', 'aria-label': 'Các Task Writing' },
      el('li', { class: 'ie-tile is-soon', 'aria-disabled': 'true' },
        el('div', { class: 'ie-tile-top' }, el('span', { class: 'ie-badge is-soon' }, 'Sắp ra mắt')),
        el('h2', { class: 'ie-tile-title' }, 'Writing Task 1'),
        el('p', { class: 'ie-tile-desc' }, 'Mô tả biểu đồ, bảng số liệu, quy trình và bản đồ.'),
        el('button', { type: 'button', class: 'btn btn-ghost ie-tile-go', disabled: true }, 'Sắp ra mắt')),
      el('li', { class: 'ie-tile' },
        el('div', { class: 'ie-tile-top' }, el('span', { class: 'ie-badge is-open' }, 'Đang mở')),
        el('h2', { class: 'ie-tile-title' }, 'Writing Task 2'),
        el('p', { class: 'ie-tile-desc' }, `Viết bài luận: ${st.total} đề mở sẵn, chọn đề bất kỳ để bắt đầu.`),
        el('p', { class: 'ie-muted ie-small' }, `Đã nộp ${st.submitted}/${st.total} bài · ${st.drafts.size} bài có nháp`),
        el('a', { class: 'btn ie-tile-go', href: '#task-2' }, 'Vào Task 2 ', icon('arrow'))))].filter(Boolean));
  draw();
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- danh sách 20 đề
function renderList(r) {
  setTitle('IELTS Writing Task 2');
  setHero({ eyebrow: 'IELTS Academic · Writing', title: 'IELTS Writing Task 2', lead: `${cat.lessons.length} đề mở sẵn, ngang hàng nhau. Chọn đề bất kỳ, viết dần, quay lại viết tiếp bất cứ lúc nào.` });
  setCrumbs([['#', 'Writing'], ['#task-2', 'Task 2']]);
  const ui = W.listUi();
  const f = { q: ui.q || '', topic: ui.topic || '', type: ui.type || '', status: ui.status || '' };
  const topics = [...new Set(cat.lessons.map((l) => l.topic))];
  const types = [...new Set(cat.lessons.map((l) => l.type))];
  if (!topics.includes(f.topic)) f.topic = '';
  if (!types.includes(f.type)) f.type = '';
  const STATUS = [['', 'Mọi trạng thái'], ['new', 'Chưa làm'], ['draft', 'Đang viết'], ['submitted', 'Đã nộp'], ['unsent', 'Chưa gửi tới giáo viên']];
  if (!STATUS.some(([v]) => v === f.status)) f.status = '';

  const lr = learner();
  let st = courseState(lr.key);
  const search = el('input', { class: 'ie-input', type: 'search', id: 'iw-q', placeholder: 'Số bài, tên đề hoặc từ khóa trong đề', autocomplete: 'off', value: f.q });
  const sel = (id, labelText, opts, val) => {
    const s = el('select', { class: 'ie-input', id }, opts.map(([v, t]) => el('option', { value: v }, t)));
    s.value = val;
    return el('div', { class: 'iw-field' }, el('label', { for: id }, labelText), s);
  };
  const fTopic = sel('iw-topic', 'Chủ đề', [['', 'Mọi chủ đề'], ...topics.map((t) => [t, t])], f.topic);
  const fType = sel('iw-type', 'Dạng đề', [['', 'Mọi dạng đề'], ...types.map((t) => [t, t])], f.type);
  const fStatus = sel('iw-status', 'Trạng thái', STATUS, f.status);
  const count = el('p', { class: 'ie-muted ie-small iw-count', role: 'status', 'aria-live': 'polite' });
  const clearBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => clearFilters() }, 'Xóa lọc');
  const grid = el('ol', { class: 'iw-grid', 'aria-label': 'Danh sách đề Writing Task 2' });
  const empty = el('div', { class: 'ie-card iw-empty', hidden: true },
    el('p', {}, 'Không có đề nào khớp với tìm kiếm và bộ lọc hiện tại.'),
    el('button', { type: 'button', class: 'btn btn-sm', onclick: () => clearFilters() }, 'Xóa lọc để xem đủ ' + cat.lessons.length + ' đề'));

  const matches = (l) => {
    const s = lessonStatus(st, l);
    if (f.topic && l.topic !== f.topic) return false;
    if (f.type && l.type !== f.type) return false;
    if (f.status === 'new' && !s.isNew) return false;
    if (f.status === 'draft' && !s.draft) return false;
    if (f.status === 'submitted' && !s.atts.length) return false;
    if (f.status === 'unsent' && !s.unsent) return false;
    const q = norm(f.q).trim();
    if (!q) return true;
    const num = /^(?:bai\s*)?0*(\d{1,3})$/.exec(q);
    if (num) return l.number === Number(num[1]);
    const hay = norm([label(l), 'bai ' + l.number, l.title, l.topic, l.type, l.prompt, (l.tags || []).join(' ')].join(' '));
    return q.split(/\s+/).every((w) => hay.includes(w));
  };

  function card(l) {
    const s = lessonStatus(st, l);
    const n = s.atts.length;
    let badge, line;
    if (s.draft && n) { badge = ['Đang viết', 'is-draft']; line = `Đã nộp ${n} lần · Nháp mới ${s.words} từ`; }
    else if (s.draft) { badge = ['Đang viết', 'is-draft']; line = `Đang viết · ${s.words} từ`; }
    else if (n) { badge = ['Đã nộp', 'is-done']; line = `Đã nộp ${n} lần`; }
    else { badge = ['Chưa làm', 'is-new']; line = 'Chưa làm'; }
    const primary = s.draft ? 'Viết tiếp' : n ? 'Viết lại' : 'Bắt đầu viết';
    return el('li', { class: 'iw-card', 'data-lesson': l.id },
      el('div', { class: 'iw-card-top' },
        el('span', { class: 'iw-num', 'aria-hidden': 'true' }, String(l.number).padStart(2, '0')),
        el('span', { class: 'ie-badge ' + badge[1] }, badge[0])),
      el('h3', { class: 'iw-card-title' }, `${label(l)} · ${l.title}`),
      el('p', { class: 'iw-card-meta' }, `${l.topic} · ${l.type}`),
      el('p', { class: 'iw-card-line' }, line),
      s.unsent ? el('p', { class: 'iw-card-unsent' }, lr.guest ? 'Chỉ lưu trên máy (chế độ khách)' : 'Chưa gửi tới giáo viên') : null,
      el('div', { class: 'iw-card-actions' },
        el('a', { class: 'btn btn-sm', href: lessonHref(l), 'data-act': 'open' }, primary, el('span', { class: 'ie-sr' }, ' ' + label(l))),
        n ? el('a', { class: 'btn btn-sm btn-outline', href: lessonHref(l, '/lich-su') }, s.draft ? `Lịch sử (${n})` : 'Xem bài đã nộp', el('span', { class: 'ie-sr' }, ' ' + label(l))) : null));
  }

  function apply({ persist = true } = {}) {
    f.q = search.value; f.topic = fTopic.querySelector('select').value; f.type = fType.querySelector('select').value; f.status = fStatus.querySelector('select').value;
    if (persist) W.setListUi({ q: f.q, topic: f.topic, type: f.type, status: f.status });
    const shown = cat.lessons.filter(matches);
    grid.replaceChildren(...shown.map(card));
    empty.hidden = shown.length > 0;
    grid.hidden = !shown.length;
    count.textContent = `Hiển thị ${shown.length}/${cat.lessons.length} đề`;
    clearBtn.disabled = !(f.q || f.topic || f.type || f.status);
  }
  function clearFilters() {
    search.value = ''; for (const w of [fTopic, fType, fStatus]) w.querySelector('select').value = '';
    apply(); search.focus();
  }
  search.addEventListener('input', () => apply());
  for (const w of [fTopic, fType, fStatus]) w.querySelector('select').addEventListener('change', () => apply());

  const summary = el('div');
  const drawSummary = () => summary.replaceChildren(progressBlock(st, lr));
  drawSummary();
  root.replaceChildren(...[
    profileBar(() => route()),
    r.notFound ? el('p', { class: 'ie-alert ie-alert-warn', role: 'alert' }, 'Không tìm thấy bài này. Em chọn một đề trong danh sách bên dưới.') : null,
    summary,
    el('form', { class: 'ie-card iw-filters', role: 'search', 'aria-label': 'Tìm và lọc đề', onsubmit: (e) => e.preventDefault() },
      el('div', { class: 'iw-field iw-field-q' }, el('label', { for: 'iw-q' }, 'Tìm đề'), search),
      fTopic, fType, fStatus,
      el('div', { class: 'iw-filter-foot' }, count, clearBtn)),
    grid, empty].filter(Boolean));
  apply({ persist: false });

  // Cập nhật nhãn khi hàng đợi gửi thay đổi (không đổi bộ lọc / vị trí cuộn)
  const off = Sync.onSyncChange(() => { st = courseState(lr.key); drawSummary(); const y = window.scrollY; apply({ persist: false }); window.scrollTo(0, y); });
  // Khôi phục vị trí cuộn + đưa focus về thẻ vừa mở
  requestAnimationFrame(() => {
    const last = ui.lastLesson && grid.querySelector(`[data-lesson="${CSS.escape(ui.lastLesson)}"] a[data-act="open"]`);
    if (last) last.focus({ preventScroll: true });
    window.scrollTo(0, Number(ui.scrollY) || 0);
  });
  const onClick = (e) => { const c = e.target.closest('[data-lesson]'); if (c) W.setListUi({ lastLesson: c.dataset.lesson, scrollY: window.scrollY }); };
  grid.addEventListener('click', onClick);
  current = { leave() { off(); W.setListUi({ scrollY: window.scrollY }); } };
}

// Tô nổi bật các câu cho trước trong một đoạn mà KHÔNG đổi văn bản (textContent của kết quả = đoạn gốc).
function markSentences(text, sentences) {
  const hits = [];
  for (const s of sentences) {
    const i = text.indexOf(s);
    if (i >= 0 && !hits.some((h) => i < h.end && i + s.length > h.start)) hits.push({ start: i, end: i + s.length });
  }
  hits.sort((a, b) => a.start - b.start);
  const out = [];
  let pos = 0;
  for (const h of hits) {
    if (h.start > pos) out.push(text.slice(pos, h.start));
    out.push(el('mark', { class: 'iw-mark' }, text.slice(h.start, h.end)));
    pos = h.end;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return out;
}

// ---------------------------------------------------------------- trang viết
function renderWriter(l, { openHistory = false, flash = null } = {}) {
  const lr = learner();
  const lk = lr.key;
  const dk = W.draftKey(lk, TASK_ID, l.id, cat.version);
  const idx = cat.lessons.indexOf(l);
  const prev = cat.lessons[idx - 1] || null, next = cat.lessons[idx + 1] || null;
  const attempts = () => W.attemptsOf(lk, TASK_ID, l.id);
  let atts = attempts();
  const latest = atts[atts.length - 1] || null;

  setTitle(`${label(l)} · ${l.title} – IELTS Writing Task 2`);
  setHero({ hidden: true });
  setCrumbs([['#', 'Writing'], ['#task-2', 'Task 2'], ['', label(l)]]);

  // ---- trạng thái
  const fresh = () => ({
    draftId: W.uid('d-'), lessonId: l.id, task: TASK_ID, contentVersion: cat.version,
    essay: '', outline: { ...W.EMPTY_OUTLINE }, timer: { on: false, remaining: CFG.SUGGESTED_MINUTES * 60, running: false, ended: false },
    activeSec: 0, parentAttemptId: latest ? latest.attemptId : null, startedFrom: latest ? 'blank' : 'new',
    createdAt: new Date().toISOString(), rev: 0,
  });
  const stored = W.readDraft(dk);
  let draft = stored ? { ...fresh(), ...stored, outline: { ...W.EMPTY_OUTLINE, ...(stored.outline || {}) }, timer: { ...fresh().timer, ...(stored.timer || {}) } } : fresh();
  let baseRev = stored ? Number(stored.rev) || 0 : 0;
  let dirty = false, saveTimer = 0, conflict = null, dead = false, submitting = false, tick = 0;
  let activeSec = Number(draft.activeSec) || 0;
  const timer = draft.timer;

  // ---- phần tử
  const ta = el('textarea', { class: 'iw-essay', id: 'iw-essay', lang: 'en', spellcheck: 'true', autocapitalize: 'sentences', placeholder: 'Write your essay here…', 'aria-describedby': 'iw-count iw-save' });
  ta.value = draft.essay || '';
  const countEl = el('span', { class: 'iw-wc', id: 'iw-count' });
  const barCount = el('span', { class: 'iw-bar-wc' });
  const saveEl = el('p', { class: 'iw-save', id: 'iw-save', role: 'status', 'aria-live': 'polite' });
  const barSave = el('span', { class: 'iw-bar-save' });
  const timerEl = el('span', { class: 'iw-bar-timer', hidden: true });
  const alerts = el('div', { class: 'iw-alerts' });
  const submitBtn = el('button', { type: 'button', class: 'btn iw-submit', onclick: () => submit() }, 'Nộp bài');
  const outlineFields = {};
  const OUTLINE = [['introduction', 'Introduction'], ['body1', 'Body 1'], ['body2', 'Body 2'], ['conclusion', 'Conclusion']];

  function updateCount() {
    const n = countWords(ta.value);
    const txt = `${n} / ${TARGET} từ`;
    countEl.textContent = txt; barCount.textContent = txt;
    countEl.classList.toggle('is-ok', n >= TARGET); barCount.classList.toggle('is-ok', n >= TARGET);
  }
  function setSave(kind, extra = '') {
    const map = {
      idle: ['', ''], saving: ['Đang lưu…', 'is-pending'],
      saved: ['Đã lưu trên máy lúc ' + new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }), 'is-ok'],
      empty: ['Chưa có nội dung để lưu', ''],
      error: ['Chưa lưu được trên máy' + (extra === 'quota' ? ' (bộ nhớ trình duyệt đã đầy)' : ' (trình duyệt chặn lưu)') + '. Hãy bấm "Tải bài .txt" để giữ bài.', 'is-error'],
      conflict: ['Tạm dừng tự lưu vì bài đang được sửa ở tab khác.', 'is-error'],
    };
    const [t, c] = map[kind] || map.idle;
    saveEl.textContent = t; saveEl.className = 'iw-save ' + c;
    barSave.textContent = kind === 'saved' ? 'Đã lưu' : kind === 'error' ? 'Chưa lưu được' : kind === 'conflict' ? 'Tạm dừng lưu' : kind === 'saving' ? 'Đang lưu…' : '';
    barSave.className = 'iw-bar-save ' + c;
  }

  function collect() {
    draft.essay = ta.value;
    for (const [k] of OUTLINE) draft.outline[k] = outlineFields[k].value;
    draft.activeSec = activeSec;
    draft.timer = { ...timer };
    return draft;
  }

  /** Lưu ngay (bỏ qua debounce). Trả về true nếu đã lưu (hoặc không có gì để lưu). */
  function save({ force = false } = {}) {
    clearTimeout(saveTimer); saveTimer = 0;
    if (dead) return true;
    if (!dirty && !force) return true;
    if (conflict) { setSave('conflict'); return false; }
    collect();
    const cur = W.readDraft(dk);
    if (cur && (Number(cur.rev) || 0) !== baseRev) { showConflict('changed'); return false; }
    if (!cur && baseRev > 0) { showConflict('gone'); return false; }
    if (!W.draftHasContent(draft) && !timer.on) {
      if (cur) W.remove(dk);
      baseRev = 0; dirty = false; setSave('empty');
      return true;
    }
    const rec = { ...draft, rev: baseRev + 1, writer: TAB_ID, updatedAt: new Date().toISOString() };
    const r = W.writeJSON(dk, rec);
    if (!r.ok) { setSave('error', r.reason); return false; }
    draft = rec; baseRev = rec.rev; dirty = false; setSave('saved');
    return true;
  }
  function changed() {
    if (dead) return;
    dirty = true;
    if (!conflict) setSave('saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => save(), CFG.AUTOSAVE_MS);
  }

  function showConflict(kind) {
    conflict = kind;
    setSave('conflict');
    const box = el('div', { class: 'ie-alert ie-alert-warn iw-conflict', role: 'alert' },
      el('p', {}, kind === 'gone'
        ? 'Bản nháp của bài này vừa được nộp hoặc xóa ở một tab/cửa sổ khác. Tự lưu đang tạm dừng để không ghi đè âm thầm.'
        : 'Bài này vừa được sửa ở một tab/cửa sổ khác. Tự lưu đang tạm dừng để hai tab không ghi đè lên nhau.'),
      el('div', { class: 'ie-btn-row' },
        el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: () => { dead = true; renderWriter(l); } }, kind === 'gone' ? 'Tải lại trang viết' : 'Dùng bản mới nhất'),
        el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => {
          const cur = W.readDraft(dk);
          baseRev = cur ? Number(cur.rev) || 0 : 0;
          if (!cur) { draft.draftId = W.uid('d-'); }
          conflict = null; box.remove(); dirty = true; save({ force: true });
        } }, 'Giữ bản ở tab này'),
        el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => downloadTxt() }, 'Tải bài .txt')));
    alerts.querySelectorAll('.iw-conflict').forEach((n) => n.remove());
    alerts.prepend(box);
  }

  // Tab khác ghi cùng bản nháp
  function onStorage(e) {
    if (dead || e.key !== dk) return;
    let nv = null; try { nv = e.newValue ? JSON.parse(e.newValue) : null; } catch (x) { nv = null; }
    if (nv && nv.writer === TAB_ID) return;
    if (nv && (Number(nv.rev) || 0) === baseRev) return;
    if (!dirty && !conflict) {
      if (!nv) { if (baseRev > 0) { dead = true; renderWriter(l, { flash: { info: 'Bài này vừa được nộp hoặc xóa ở tab khác. Trang viết đã được tải lại.' } }); } return; }
      // Tab này không có thay đổi chưa lưu: nhận bản mới nhất, báo rõ.
      const sel = [ta.selectionStart, ta.selectionEnd];
      draft = { ...draft, ...nv, outline: { ...W.EMPTY_OUTLINE, ...(nv.outline || {}) } };
      baseRev = Number(nv.rev) || 0;
      ta.value = draft.essay || '';
      for (const [k] of OUTLINE) outlineFields[k].value = draft.outline[k] || '';
      try { ta.setSelectionRange(...sel); } catch (x) { /* bỏ qua */ }
      updateCount(); toast('Đã cập nhật bài từ tab khác.');
      return;
    }
    showConflict(nv ? 'changed' : 'gone');
  }

  // ---- đồng hồ + thời gian làm
  function drawTimer() {
    timerEl.hidden = !timer.on;
    timerBox.replaceChildren(...timerControls());
    if (!timer.on) return;
    timerEl.textContent = timer.remaining > 0 ? '⏱ ' + fmtClock(timer.remaining) + (timer.running ? '' : ' (tạm dừng)') : '⏱ Hết giờ';
    timerEl.classList.toggle('is-low', timer.remaining <= 300);
  }
  function timerControls() {
    if (!timer.on) return [el('p', { class: 'ie-muted ie-small' }, `Gợi ý: ${CFG.SUGGESTED_MINUTES} phút. Đồng hồ là tùy chọn; hết giờ chỉ nhắc, không tự nộp hay xóa bài.`),
      el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: () => { Object.assign(timer, { on: true, running: true, remaining: CFG.SUGGESTED_MINUTES * 60, ended: false }); changed(); drawTimer(); } }, `Bật đồng hồ ${CFG.SUGGESTED_MINUTES} phút`)];
    return [
      el('p', { class: 'iw-timer-big', 'aria-live': 'off' }, timer.remaining > 0 ? fmtClock(timer.remaining) : 'Hết giờ'),
      el('div', { class: 'ie-btn-row' },
        timer.remaining > 0 ? el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: () => { timer.running = !timer.running; changed(); drawTimer(); } }, timer.running ? 'Tạm dừng' : 'Tiếp tục đếm') : null,
        el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => { Object.assign(timer, { on: false, running: false, remaining: CFG.SUGGESTED_MINUTES * 60, ended: false }); changed(); drawTimer(); } }, 'Tắt đồng hồ'))];
  }
  function timeUp() {
    timer.running = false; timer.ended = true; changed(); drawTimer();
    toast(`Đã hết ${CFG.SUGGESTED_MINUTES} phút gợi ý.`);
    alerts.append(el('p', { class: 'ie-alert ie-alert-warn iw-timeup', role: 'alert' }, `Đã hết ${CFG.SUGGESTED_MINUTES} phút gợi ý. Bài của em vẫn còn nguyên; em có thể viết tiếp và nộp khi sẵn sàng.`));
  }
  const interval = setInterval(() => {
    if (dead) return;
    if (document.visibilityState === 'visible') activeSec = Math.min(activeSec + 1, 6 * 3600);
    if (timer.on && timer.running && timer.remaining > 0) {
      timer.remaining -= 1;
      if (timer.remaining <= 0) timeUp(); else drawTimer();
    }
    if (++tick % 15 === 0 && (timer.on || W.draftHasContent(collect()))) { dirty = true; save(); }
  }, 1000);

  // ---- tải .txt
  function downloadTxt(a) {
    const essay = a ? a.essay : ta.value;
    const head = `IELTS Writing Task 2 · ${label(l)} (${l.id})\n${l.title}\n${l.topic} · ${l.type}`;
    const meta = a ? `Lần nộp ${a.attemptNo} · ${fmtDate(a.submittedAt)}` : `Bản đang viết · ${new Date().toLocaleString('vi-VN')}`;
    const text = `${head}\n${meta}\n\nĐỀ BÀI\n${l.prompt}\n\nBÀI VIẾT CỦA TÔI (${countWords(essay)} từ)\n${essay}\n`;
    const link = el('a', { href: URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/plain;charset=utf-8' })), download: `${l.id}${a ? '-lan-' + a.attemptNo : ''}.txt` });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  }

  // ---- sao chép bài cũ để viết lại
  async function copyFrom(a) {
    if (ta.value.trim()) {
      const ok = await modal({ title: 'Thay nội dung đang viết?', body: el('p', {}, `Bài đang viết (${countWords(ta.value)} từ) sẽ được thay bằng bài lần ${a.attemptNo}. Bài nộp cũ vẫn được giữ nguyên.`),
        buttons: [{ label: 'Thay nội dung', value: 'ok' }, { label: 'Hủy', value: null, cls: 'btn-ghost' }] });
      if (ok !== 'ok') return;
    }
    ta.value = a.essay; draft.parentAttemptId = a.attemptId; draft.startedFrom = 'copy';
    updateCount(); changed(); save();
    ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    toast(`Đã sao chép bài lần ${a.attemptNo}. Lần nộp tới sẽ là một bản mới.`);
  }

  async function clearEssay() {
    if (!ta.value.trim()) return;
    const ok = await modal({ title: 'Xóa bài đang viết?', body: el('p', {}, `Toàn bộ ${countWords(ta.value)} từ đang viết sẽ bị xóa khỏi ô viết bài. Dàn ý và các bài đã nộp không bị ảnh hưởng.`),
      buttons: [{ label: 'Giữ bài', value: null, cls: '' }, { label: 'Xóa bài', value: 'ok', cls: 'btn-ghost' }] });
    if (ok !== 'ok') return;
    ta.value = ''; updateCount(); changed(); save();
  }

  // ---- nộp bài
  async function submit() {
    if (submitting || dead) return;
    submitting = true; submitBtn.disabled = true;
    let snap = null;
    try {
      const essay = ta.value;
      const wc = countWords(essay);
      if (!wc) { await modal({ title: 'Chưa có bài để nộp', body: el('p', {}, 'Ô viết bài đang trống. Em viết bài rồi nộp nhé.') }); ta.focus(); return; }
      if (conflict) { await modal({ title: 'Chưa nộp được', body: el('p', {}, 'Bài đang được sửa ở tab khác. Em chọn "Dùng bản mới nhất" hoặc "Giữ bản ở tab này" trước khi nộp.') }); return; }
      const syncOn = !lr.guest && await Sync.syncActive();
      const ok = await modal({
        title: `Nộp ${label(l)}?`,
        body: el('div', {},
          el('p', {}, `Bài của em có ${wc} từ.`),
          wc < TARGET ? el('p', { class: 'ie-alert ie-alert-warn' }, `Bài chưa đạt ${TARGET} từ (mục tiêu tối thiểu khi luyện). Em vẫn có thể nộp để giáo viên chữa, hoặc viết thêm.`) : null,
          essay.length > CFG.ESSAY_MAX_CHARS ? el('p', { class: 'ie-alert ie-alert-warn' }, `Bài dài hơn ${CFG.ESSAY_MAX_CHARS.toLocaleString('vi-VN')} ký tự nên sẽ chỉ lưu trên máy, chưa gửi được tới giáo viên.`) : null,
          el('p', { class: 'ie-muted ie-small' }, lr.guest ? 'Chế độ khách: bài nộp chỉ lưu trên máy này, không gửi tới giáo viên.'
            : syncOn ? 'Bài nộp được lưu trên máy rồi gửi tới giáo viên. Dàn ý, khung cấu trúc và bài mẫu không được gửi.'
              : 'Bài nộp sẽ được lưu trên thiết bị này, chưa gửi tới giáo viên.'),
          el('p', { class: 'ie-muted ie-small' }, 'Sau khi nộp, em vẫn có thể viết lại thành một bản mới; bài nộp này được giữ nguyên.')),
        buttons: [{ label: wc < TARGET ? 'Vẫn nộp để giáo viên chữa' : 'Nộp bài', value: 'ok' }, { label: 'Viết tiếp', value: null, cls: 'btn-ghost' }],
      });
      if (ok !== 'ok' || dead) return;
      let failMsg = '';
      await W.withLock('submit:' + dk, async () => {
        dirty = true; save({ force: true });
        if (conflict) { failMsg = 'Bài đang được sửa hoặc vừa được nộp ở tab khác.'; return; }
        const cur = W.readDraft(dk);
        const prevAtts = attempts();
        const s = {
          schema: 1, attemptId: W.uid('iw-'), parentAttemptId: draft.parentAttemptId || null, draftId: draft.draftId,
          task: TASK_ID, lessonId: l.id, lessonTitle: l.title, topic: l.topic, questionType: l.type, prompt: l.prompt,
          contentVersion: cat.version, attemptNo: prevAtts.length + 1,
          essay: ta.value, wordCount: countWords(ta.value), durationSec: activeSec,
          submittedAt: new Date().toISOString(), status: 'pending_review',
          studentId: lr.id || null, name: lr.name, classCode: lr.classCode, guest: lr.guest, learnerKey: lk,
        };
        const r = W.saveAttemptSnapshot(lk, s);
        if (!r.ok) { failMsg = 'Chưa lưu được bài nộp trên máy (' + (r.reason === 'quota' ? 'bộ nhớ trình duyệt đã đầy' : 'trình duyệt chặn lưu') + '). Bản nháp vẫn được giữ nguyên. Em hãy bấm "Tải bài .txt" để giữ bài, rồi thử nộp lại.'; return; }
        // Chỉ dọn đúng bản nháp vừa nộp (không xóa nháp khác hay nháp mới của tab khác).
        if (cur && cur.draftId === draft.draftId) W.remove(dk);
        snap = s;
      });
      if (failMsg) { await modal({ title: 'Chưa nộp được', body: el('p', {}, failMsg) }); return; }
      if (!snap) return;
      dead = true; dirty = false;
      await Sync.enqueueAttempt(snap);   // ghi hàng đợi trước khi vẽ lại trang
      leaveWriter();
      renderWriter(l, { openHistory: true, flash: { attemptId: snap.attemptId } });
    } finally {
      submitting = false;
      if (!dead) submitBtn.disabled = false;
    }
  }

  // ---- lịch sử
  const historyBox = el('div');
  function drawHistory() {
    atts = attempts();
    if (!atts.length) { historyBox.replaceChildren(); return; }
    const det = el('details', { class: 'ie-card iw-tool iw-history', id: 'iw-history', open: openHistory || !!(flash && flash.attemptId) },
      el('summary', {}, `Lịch sử nộp bài (${atts.length})`),
      el('p', { class: 'ie-muted ie-small' }, lr.guest ? 'Lịch sử chỉ lưu trên trình duyệt của thiết bị này (chế độ khách).'
        : `Lịch sử chỉ lưu trên trình duyệt của thiết bị này, theo hồ sơ ${lr.name}. Đổi máy hoặc xóa dữ liệu trình duyệt sẽ không còn lịch sử ở đây.`),
      el('ol', { class: 'iw-attempts', reversed: true }, atts.slice().reverse().map((a) => attemptItem(a))));
    historyBox.replaceChildren(det);
  }
  function attemptItem(a) {
    const st = Sync.syncStateOf(a);
    const lab = Sync.syncLabel(st);
    const isNew = flash && flash.attemptId === a.attemptId;
    return el('li', { class: 'iw-attempt' + (isNew ? ' is-new' : ''), 'data-attempt': a.attemptId },
      el('p', { class: 'iw-attempt-head' }, el('strong', {}, `Lần ${a.attemptNo}`), ` · ${fmtDate(a.submittedAt)} · ${a.wordCount} từ` + (a.durationSec ? ` · ${fmtDuration(a.durationSec)}` : '')),
      el('p', { class: 'iw-sync ' + lab.cls }, lab.text,
        lab.retry ? el('button', { type: 'button', class: 'ie-linkbtn iw-retry', onclick: () => Sync.retryNow(a.attemptId) }, ' Gửi lại') : null),
      el('details', { class: 'iw-attempt-body', open: isNew },
        el('summary', {}, 'Xem bài đã nộp'),
        el('div', { class: 'iw-essay-view', lang: 'en' }, a.essay),
        el('div', { class: 'ie-btn-row' },
          el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: () => copyFrom(a) }, 'Sao chép bài này để viết lại'),
          el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => downloadTxt(a) }, 'Tải .txt'))));
  }
  const offSync = Sync.onSyncChange(() => { if (!dead) drawHistory(); });

  // ---- khối hỗ trợ (đều mặc định đóng, không bắt buộc)
  const timerBox = el('div', { class: 'iw-timer-box' });
  const outlineBox = el('details', { class: 'ie-card iw-tool' },
    el('summary', {}, 'Dàn ý của tôi (tùy chọn)'),
    el('p', { class: 'ie-muted ie-small' }, 'Lưu riêng với bài viết, không tính vào số từ và không gửi cho giáo viên. Em có thể bỏ qua và viết thẳng.'),
    OUTLINE.map(([k, t]) => {
      const f = el('textarea', { class: 'ie-input iw-outline', id: 'iw-ol-' + k, rows: 3, lang: 'en' });
      f.value = draft.outline[k] || '';
      f.addEventListener('input', changed);
      outlineFields[k] = f;
      return el('div', { class: 'iw-field' }, el('label', { for: 'iw-ol-' + k }, t), f);
    }));
  const caret = { s: ta.value.length, e: ta.value.length };
  ta.addEventListener('blur', () => { caret.s = ta.selectionStart; caret.e = ta.selectionEnd; });
  const backToEssay = () => el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => { ta.focus({ preventScroll: false }); try { ta.setSelectionRange(caret.s, caret.e); } catch (e) { /* bỏ qua */ } } }, 'Quay lại chỗ đang viết');

  const modelBox = (() => {
    const m = l.model;
    const ok = modelOk(m);
    const words = ok ? (Number.isInteger(m.words) ? m.words : countWords(m.paragraphs.join(' '))) : 0;
    const marks = ok ? modelHighlights(l) : [];
    return el('details', { class: 'ie-card iw-tool iw-model', id: 'iw-model' },
      el('summary', {}, 'Bài mẫu tham khảo', ok ? el('span', { class: 'iw-summary-note' }, ` · ${words} từ`) : null),
      ok ? [
        el('p', { class: 'ie-muted ie-small' }, `Bài mẫu · ${words} từ` + (words < TARGET ? ' · dưới 250 từ' : '') + '. Dùng để tham khảo cách triển khai, không tự điền vào bài của em.'
          + (marks.some((x) => x.length) ? ' Câu tô màu ở thân bài là các cấu trúc Besides, When, Although.' : '')),
        m.paragraphs.map((p, i) => el('div', { class: 'iw-model-para' }, el('h4', {}, MODEL_LABELS[i]), el('p', { lang: 'en' }, markSentences(p, marks[i] || [])))),
        backToEssay(),
      ] : el('p', { class: 'ie-muted' }, 'Bài mẫu của đề này đang được cập nhật. Em vẫn viết, lưu và nộp bài bình thường.'));
  })();
  const guide = usableGuide(l.guide);
  const guideBox = guide ? el('details', { class: 'ie-card iw-tool' },
    el('summary', {}, 'Gợi ý từ vựng và ý tưởng cho đề này'),
    guide.vocabulary.length ? [el('h4', {}, 'Từ vựng'), el('ul', { class: 'iw-list' }, guide.vocabulary.map((v) => el('li', {}, v)))] : null,
    guide.ideas.map((x) => [el('h4', {}, x.label || 'Ý tưởng'), el('p', { class: 'iw-pre' }, x.points)]),
    backToEssay()) : null;
  const structBox = el('div');
  loadStructures().then((parts) => {
    if (!parts || dead) return;
    structBox.replaceChildren(el('details', { class: 'ie-card iw-tool' },
      el('summary', {}, 'Bảng cấu trúc câu chung (mọi đề)'),
      el('p', { class: 'ie-muted ie-small' }, 'Tài liệu chung cho mọi đề. Không bắt buộc áp dụng.'),
      parts.map((p) => [el('h4', {}, p.label), el('ul', { class: 'iw-list iw-struct' }, p.rows.map((r) => el('li', {}, el('strong', {}, r[0]), r.slice(1).map((c) => el('span', { class: 'iw-pre' }, c)))))]),
      backToEssay()));
  });

  // Khung 9 cấu trúc riêng của đề (lesson.structures), đặt ngay dưới đề, mặc định mở. Chỉ hiển thị, không đụng bài viết.
  const lessonStruct = lessonStructures(l);
  const lessonStructBox = el('details', { class: 'ie-card iw-tool iw-lstruct', id: 'iw-lstruct', open: true },
    el('summary', {}, 'Cấu trúc tham khảo · 9 mẫu'),
    lessonStruct ? [
      el('p', { class: 'ie-muted ie-small iw-lstruct-note' }, 'Ký hiệu: S là chủ ngữ, V là động từ, V3 là quá khứ phân từ. Câu ví dụ lấy từ bài mẫu của chính đề này.'),
      lessonStruct.map((g) => el('section', { class: 'iw-lstruct-group', 'aria-label': g.label },
        el('h4', {}, g.label),
        el('ol', { class: 'iw-lstruct-list' }, g.items.map((it) => el('li', { class: 'iw-lstruct-item' },
          el('strong', { class: 'iw-lstruct-formula' }, it.formula),
          el('span', { class: 'iw-lstruct-purpose' }, it.purpose),
          el('span', { class: 'iw-lstruct-example', lang: 'en' }, it.example)))))),
    ] : el('p', { class: 'ie-muted' }, 'Khung cấu trúc của đề này đang được cập nhật. Em vẫn viết, lưu và nộp bài bình thường.'));

  // ---- thanh dính + bố cục
  const promptPop = el('div', { class: 'iw-bar-prompt', id: 'iw-bar-prompt', hidden: true }, el('p', { lang: 'en' }, l.prompt));
  const promptBtn = el('button', { type: 'button', class: 'btn btn-sm btn-ghost iw-bar-btn', 'aria-expanded': 'false', 'aria-controls': 'iw-bar-prompt',
    onclick: () => { const open = promptPop.hidden; promptPop.hidden = !open; promptBtn.setAttribute('aria-expanded', String(open)); } }, 'Đề bài');
  const bar = el('div', { class: 'iw-bar' },
    el('div', { class: 'iw-bar-row' },
      el('a', { class: 'iw-bar-back', href: '#task-2' }, icon('back'), el('span', { class: 'ie-sr' }, 'Về danh sách đề')),
      el('strong', { class: 'iw-bar-title' }, label(l)), barCount, timerEl, barSave, promptBtn),
    promptPop);

  const lessonNav = el('nav', { class: 'iw-lesson-nav', 'aria-label': 'Chuyển bài' },
    prev ? el('a', { class: 'btn btn-sm btn-ghost', href: lessonHref(prev), rel: 'prev' }, '← ', label(prev)) : el('span', { class: 'btn btn-sm btn-ghost is-disabled', 'aria-disabled': 'true' }, 'Bài đầu tiên'),
    el('a', { class: 'btn btn-sm btn-ghost', href: '#task-2' }, 'Danh sách 20 bài'),
    next ? el('a', { class: 'btn btn-sm btn-ghost', href: lessonHref(next), rel: 'next' }, label(next), ' →') : el('span', { class: 'btn btn-sm btn-ghost is-disabled', 'aria-disabled': 'true' }, 'Bài cuối cùng'));

  const promptCard = el('section', { class: 'ie-card iw-prompt', 'aria-labelledby': 'iw-h1' },
    el('p', { class: 'ie-eyebrow' }, `IELTS Writing Task 2 · ${label(l)}`),
    el('h1', { id: 'iw-h1', class: 'iw-h1', tabindex: -1 }, l.title),
    el('p', { class: 'iw-chips' }, el('span', { class: 'ie-chip' }, l.topic), el('span', { class: 'ie-chip' }, l.type)),
    el('blockquote', { class: 'iw-prompt-text', lang: 'en' }, l.prompt),
    el('p', { class: 'ie-muted ie-small' }, `Gợi ý: ${CFG.SUGGESTED_MINUTES} phút · tối thiểu ${TARGET} từ.`),
    lessonNav);

  const rewriteNote = atts.length ? el('p', { class: 'ie-alert iw-rewrite' },
    `Em đã nộp bài này ${atts.length} lần. Bài đang viết sẽ là lần ${atts.length + 1}; các bài đã nộp được giữ nguyên.`,
    !ta.value.trim() ? el('button', { type: 'button', class: 'ie-linkbtn', onclick: () => copyFrom(atts[atts.length - 1]) }, ` Sao chép bài lần ${atts.length} để sửa`) : null) : null;

  if (flash && flash.attemptId) {
    const a = atts.find((x) => x.attemptId === flash.attemptId);
    if (a) alerts.append(el('div', { class: 'ie-alert ie-alert-ok iw-flash', role: 'status' },
      el('p', {}, el('strong', {}, `Đã nộp ${label(l)} lần ${a.attemptNo}`), ` · ${a.wordCount} từ.`),
      el('p', { class: 'iw-flash-sync' }, Sync.syncLabel(Sync.syncStateOf(a)).text),
      el('p', { class: 'ie-small' }, 'Bài nộp nằm trong "Lịch sử nộp bài". Em có thể xem bài mẫu tham khảo, viết lại thành bản mới hoặc chọn đề khác.')));
  } else if (flash && flash.info) alerts.append(el('p', { class: 'ie-alert ie-alert-warn', role: 'status' }, flash.info));

  const editor = el('section', { class: 'ie-card iw-editor', 'aria-label': 'Bài viết của em' },
    alerts, rewriteNote,
    el('label', { for: 'iw-essay', class: 'iw-editor-label' }, 'Bài viết của em'),
    ta,
    el('div', { class: 'iw-editor-foot' }, countEl, saveEl),
    el('div', { class: 'iw-actions' },
      el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => { dirty = true; if (save({ force: true })) toast('Đã lưu nháp trên máy.'); } }, 'Lưu nháp'),
      el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => downloadTxt() }, 'Tải bài .txt'),
      submitBtn));

  const tools = el('aside', { class: 'iw-tools', 'aria-label': 'Công cụ hỗ trợ (tùy chọn)' },
    el('details', { class: 'ie-card iw-tool', open: timer.on }, el('summary', {}, 'Đồng hồ (tùy chọn)'), timerBox),
    outlineBox, structBox, historyBox,
    el('p', { class: 'iw-danger' }, el('button', { type: 'button', class: 'ie-linkbtn', onclick: () => clearEssay() }, 'Xóa bài đang viết…')));

  root.replaceChildren(profileBar(() => route()), bar,
    el('div', { class: 'iw-layout' },
      el('div', { class: 'iw-lead' }, promptCard, lessonStructBox, guideBox),
      editor,
      el('div', { class: 'iw-after' }, modelBox),
      tools));

  ta.addEventListener('input', () => { updateCount(); changed(); });
  updateCount(); drawTimer(); drawHistory();
  setSave(stored ? 'saved' : 'idle');
  if (stored) saveEl.textContent = 'Đã khôi phục bản nháp lưu lúc ' + fmtDate(stored.updatedAt);

  // ---- lưu khi rời trang / chuyển nền / đổi hồ sơ
  const onVis = () => { if (document.visibilityState === 'hidden') save(); };
  const onHide = () => save();
  const onBefore = (e) => { if (!dead && (dirty || conflict) && !save()) { e.preventDefault(); e.returnValue = ''; } };
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('pagehide', onHide);
  window.addEventListener('beforeunload', onBefore);
  window.addEventListener('storage', onStorage);

  function leaveWriter() {
    save();
    dead = true;
    clearTimeout(saveTimer); clearInterval(interval); offSync();
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('pagehide', onHide);
    window.removeEventListener('beforeunload', onBefore);
    window.removeEventListener('storage', onStorage);
  }
  current = { leave: leaveWriter };

  if (openHistory || (flash && flash.attemptId)) requestAnimationFrame(() => { const h = document.getElementById('iw-history'); if (h) h.scrollIntoView({ block: 'start' }); else window.scrollTo(0, 0); });
  else { window.scrollTo(0, 0); document.getElementById('iw-h1').focus({ preventScroll: true }); }
}

// ---------------------------------------------------------------- khởi động
async function boot() {
  root.replaceChildren(el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải…'));
  try { cat = await loadCatalog(); }
  catch (e) { root.replaceChildren(errorCard(e instanceof DataError ? e.message : 'Lỗi không xác định khi tải dữ liệu.', boot)); return; }
  window.addEventListener('hashchange', () => route());
  window.addEventListener('pageshow', (e) => { if (e.persisted) route(); });
  Sync.startSync();
  route();
}
boot();
