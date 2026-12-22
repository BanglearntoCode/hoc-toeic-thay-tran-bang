/*
 * TRANG "SỔ TAY CÂU SAI": danh sách câu sai / bỏ trống của các lượt đã chấm trên máy và phần ôn lại.
 * Ôn lại là luyện riêng: không đổi điểm lượt cũ, không vào lịch sử làm bài, không gửi Google Sheets.
 */
import * as N from './nguon.mjs';
import { confirmed, gate, whoLine } from './nguoi-hoc.mjs';
import { buildEntries, setRemembered, setPracticed, sessionOnly } from './cau-sai.mjs';
import { open, StaleError } from './bai-luyen.mjs';
const el = window.App.el;
const root = document.getElementById('stRoot'), head = document.querySelector('.vh-main > h1'), lead = document.querySelector('.vh-lead');
const PAGE = 20, QUICK = 10, SESSION = 'tb-so-tay-phien-v1';
const put = (...n) => root.replaceChildren(...n.filter(Boolean));
const when = (iso) => (iso ? new Date(iso).toLocaleDateString('vi-VN') : 'không rõ ngày');
const uniq = (l) => [...new Set(l)].filter(Boolean);
const focusOn = (n) => { if (!n) return; n.tabIndex = -1; n.focus({ preventScroll: true }); window.scrollTo(0, 0); };

let ids = [], entries = [], saveOk = true, running = null;
const picked = new Set();
const VIEWS = {
  recent: ['Gần nhất', () => true], many: ['Sai nhiều lần', (e) => e.nWrong >= 2], blank: ['Bỏ trống', (e) => e.nBlank > 0],
  fresh: ['Chưa ôn', (e) => !e.saved.r], ok: ['Đã nhớ', (e) => !!e.saved.ok]
};
const f = { view: 'recent', course: '', lesson: '', type: '', shown: PAGE };
/** Bộ lọc "Bỏ trống" tách riêng: "Gần nhất" và "Sai nhiều lần" chỉ gồm câu có lần trả lời sai. Câu đã nhớ chỉ hiện ở bộ lọc "Đã nhớ". */
const inView = (v, e) => (v === 'ok' ? !!e.saved.ok : !e.saved.ok && (v === 'blank' || v === 'fresh' || e.nWrong > 0) && VIEWS[v][1](e));
const inScope = (e) => (!f.course || e.course === f.course) && (!f.lesson || e.lessonId === f.lesson) && (!f.type || e.type === f.type);
const visible = () => { const l = entries.filter((e) => inScope(e) && inView(f.view, e)); return f.view === 'many' ? l.sort((a, b) => b.nWrong - a.nWrong || b.at.localeCompare(a.at)) : l; };

async function load(focus) {
  ids = confirmed();
  if (!ids.length) { put(gate(() => load(true))); if (focus) focusOn(root.querySelector('h2')); return; }
  put(el('div', { class: 'card muted', role: 'status' }, 'Đang đọc các bài đã nộp trên máy...'));
  const got = await Promise.all(ids.map(async (me) => ({ me, ...(await N.collect(me)) })));
  ({ entries, saveOk } = await buildEntries(got));
  const q = new URLSearchParams(location.search);
  if (entries.some((e) => e.course === q.get('khoa'))) f.course = q.get('khoa');
  if (entries.some((e) => e.course === f.course && e.lessonId === q.get('bai'))) f.lesson = q.get('bai');
  const s = readSession();
  if (s) return practice(s.keys.map((k) => entries.find((e) => e.key === k)).filter(Boolean), s);
  list(focus);
}

// ---------------------------------------------------------------- danh sách
function list(focus) {
  stop();
  head.hidden = lead.hidden = false;
  const who = whoLine(ids, () => { picked.clear(); clearSession(); load(true); });
  if (!entries.length) {
    put(who, el('div', { class: 'card' }, el('h2', { class: 'vh-h2' }, 'Sổ tay đang trống'),
      el('p', {}, 'Khi em nộp một bài được chấm tự động, các câu sai và câu bỏ trống sẽ hiện ở đây. Bài viết và câu chờ giáo viên chấm không nằm trong sổ tay.'),
      el('a', { class: 'btn btn-outline', href: 'viec-hoc.html' }, 'Việc học của tôi')));
    if (focus) focusOn(root.querySelector('h2'));
    return;
  }
  const tabs = el('div', { class: 'st-tabs', role: 'group', 'aria-label': 'Lọc theo trạng thái' });
  const sel = (id, label) => { const s = el('select', { class: 'input', id }); return [el('div', { class: 'st-field' }, el('label', { for: id }, label), s), s]; };
  const [cBox, cSel] = sel('stCourse', 'Khóa'), [lBox, lSel] = sel('stLesson', 'Bài'), [tBox, tSel] = sel('stType', 'Dạng câu');
  const fill = (s, all, opts, v) => s.replaceChildren(el('option', { value: '' }, all), ...opts.map(([k, t]) => { const o = el('option', { value: k }, t); o.selected = k === v; return o; }));
  const ul = el('ul', { class: 'vh-list' }), count = el('p', { class: 'vh-meta', role: 'status' });
  const more = el('button', { type: 'button', class: 'vh-link', onclick: () => { const n = ul.children.length; f.shown += PAGE; paint(); const x = ul.children[n]; if (x) x.querySelector('input, a, button').focus(); } }, 'Xem thêm');
  const quick = el('button', { type: 'button', class: 'btn', onclick: () => practice(visible().filter((e) => !e.gone).slice(0, QUICK)) });
  const chosen = el('button', { type: 'button', class: 'btn btn-outline', onclick: () => practice(entries.filter((e) => picked.has(e.key))) });
  const bars = () => {
    const n = Math.min(QUICK, visible().filter((e) => !e.gone).length);
    quick.textContent = f.view === 'recent' ? `Ôn ${n} mục gần nhất` : `Ôn ${n} mục đầu danh sách`; quick.disabled = !n;
    chosen.textContent = `Ôn mục đã chọn (${picked.size})`; chosen.disabled = !picked.size;
  };
  function paint() {
    const inC = entries.filter((e) => !f.course || e.course === f.course);
    fill(cSel, 'Tất cả khóa', uniq(entries.map((e) => e.course)).map((c) => [c, entries.find((e) => e.course === c).courseLabel]), f.course);
    const lessons = f.course ? uniq(inC.map((e) => e.lessonId)) : [];
    if (!lessons.includes(f.lesson)) f.lesson = '';
    fill(lSel, f.course ? 'Tất cả bài' : 'Chọn khóa trước', lessons.map((l) => [l, inC.find((e) => e.lessonId === l).title]), f.lesson); lSel.disabled = !f.course;
    const types = uniq(inC.map((e) => e.type)).sort((a, b) => a.localeCompare(b, 'vi'));
    if (!types.includes(f.type)) f.type = '';
    fill(tSel, types.length ? 'Tất cả dạng' : 'Chưa có nhãn dạng', types.map((t) => [t, t]), f.type); tSel.disabled = !types.length;
    tabs.replaceChildren(...Object.entries(VIEWS).map(([k, [t]]) => el('button', { type: 'button', class: 'st-tab', 'data-view': k, 'aria-pressed': String(f.view === k), onclick: () => { f.view = k; f.shown = PAGE; paint(); tabs.querySelector(`[data-view=${k}]`).focus(); } },
      t + ' ', el('b', {}, String(entries.filter((e) => inScope(e) && inView(k, e)).length)))));
    const l = visible();
    ul.replaceChildren(...l.slice(0, f.shown).map(item));
    more.hidden = l.length <= f.shown; if (!more.hidden) more.textContent = `Xem thêm (còn ${l.length - f.shown})`;
    count.textContent = l.length ? `${l.length} mục` : 'Không có mục nào khớp bộ lọc này.';
    bars();
  }
  function item(e) {
    const cb = el('input', { type: 'checkbox', 'aria-label': `Chọn ${e.title}, ${e.qLabel}`, onchange: () => { if (cb.checked) picked.add(e.key); else picked.delete(e.key); bars(); } });
    cb.checked = picked.has(e.key); cb.disabled = !!e.gone;
    const r = e.saved.r;
    const facts = [e.nWrong ? `Sai ${e.nWrong} lần` : '', e.nBlank ? `Bỏ trống ${e.nBlank} lần` : '', e.part, 'Gần nhất ' + when(e.at),
      e.later === 'correct' ? 'Lượt nộp sau đã đúng' : '', r ? `Ôn ${when(r.at)}: ${r.s === 'correct' ? 'trả lời đúng' : r.s === 'wrong' ? 'còn sai' : 'đã xem đáp án'}` : 'Chưa ôn'].filter(Boolean);
    return el('li', { class: 'vh-item st-item' }, el('label', { class: 'st-pick' }, cb),
      el('div', { class: 'vh-item-main' }, el('p', { class: 'vh-course' }, e.courseLabel + (e.type ? ' · ' + e.type : '')), el('p', { class: 'vh-title' }, `${e.title} · ${e.qLabel}`),
        el('p', { class: 'vh-meta' }, e.saved.ok ? el('span', { class: 'vh-badge is-ok' }, 'Đã nhớ') : null, e.review ? el('span', { class: 'vh-badge is-wait' }, 'Câu cần rà soát') : null, e.gone ? el('span', { class: 'vh-badge is-wait' }, 'Lượt gốc không còn chi tiết') : null, el('span', {}, facts.join(' · ')))),
      e.href ? el('a', { class: 'btn btn-sm btn-ghost', href: e.href, 'aria-label': `Mở lượt gốc: ${e.title}` }, 'Lượt gốc') : null);
  }
  cSel.addEventListener('change', () => { f.course = cSel.value; f.lesson = ''; f.type = ''; f.shown = PAGE; paint(); });
  lSel.addEventListener('change', () => { f.lesson = lSel.value; f.shown = PAGE; paint(); });
  tSel.addEventListener('change', () => { f.type = tSel.value; f.shown = PAGE; paint(); });
  paint();
  put(who,
    saveOk ? null : el('p', { class: 'alert alert-warn' }, 'Trình duyệt không cho lưu thêm nên các dấu "Đã nhớ" và lần ôn chỉ giữ tới khi em đóng trang.'),
    ids.some(sessionOnly) && entries.some((e) => sessionOnly(e.me)) ? el('p', { class: 'vh-notes' }, 'Luyện đề TOEIC chỉ ghi tên và lớp, không có hồ sơ riêng. Vì vậy dấu "Đã nhớ" và lần ôn của TOEIC chỉ giữ tới khi em đóng thẻ này.') : null,
    el('section', { class: 'card st-card' }, el('h2', { class: 'vh-h2' }, 'Chọn câu để ôn'), tabs, el('div', { class: 'st-filters' }, cBox, lBox, tBox), el('div', { class: 'btn-row st-go' }, quick, chosen), count, ul, more),
    el('p', { class: 'vh-notes' }, 'Sổ tay chỉ gồm câu được chấm tự động và có đáp án. Bài viết và câu chờ giáo viên chấm không nằm trong sổ tay. ', el('a', { href: 'viec-hoc.html' }, 'Về Việc học của tôi')));
  if (focus) focusOn(root.querySelector('h2'));
}

// ---------------------------------------------------------------- ôn lại
/* Phiên ôn chỉ giữ trong thẻ này để tải lại không mất chỗ: mã mục, vị trí, câu trả lời của lần này, trạng thái. */
function readSession() { try { const s = JSON.parse(sessionStorage.getItem(SESSION)); return s && s.v === 1 && Array.isArray(s.keys) && s.keys.length ? s : null; } catch (e) { return null; } }
function saveSession(s) { try { sessionStorage.setItem(SESSION, JSON.stringify(s)); } catch (e) { /* vẫn ôn được, chỉ không giữ khi tải lại */ } }
function clearSession() { try { sessionStorage.removeItem(SESSION); } catch (e) { /* bỏ qua */ } }
function stop() { if (running) { running.dead = true; if (running.unit) running.unit.destroy(); running = null; } }

function practice(queue, saved) {
  stop();
  if (!queue.length) { clearSession(); return list(true); }
  const s = saved && saved.keys.length === queue.length ? saved : { v: 1, keys: queue.map((e) => e.key), i: 0, val: {}, st: {} };
  const me = running = { dead: false, unit: null };
  head.hidden = lead.hidden = true;
  const bar = el('div', { class: 'st-bar' }), body = el('div', { class: 'st-body' }), foot = el('div', { class: 'st-foot' });
  put(el('section', { class: 'st-run', 'aria-label': 'Ôn câu sai' }, bar, body, foot));
  const finish = () => {
    stop(); clearSession();
    const v = Object.values(s.st), n = (x) => v.filter((y) => y === x).length;
    put(el('div', { class: 'card' }, el('h2', { class: 'vh-h2' }, 'Xong lượt ôn'), el('p', {}, `Trả lời đúng ${n('correct')}, còn sai ${n('wrong')}, chỉ xem đáp án ${n('seen')}, chưa làm ${queue.length - v.length} trong ${queue.length} mục.`),
      el('p', { class: 'vh-meta' }, 'Lượt ôn này không đổi điểm các bài đã nộp và không gửi cho giáo viên.'),
      el('div', { class: 'btn-row' }, n('wrong') + n('seen') ? el('button', { type: 'button', class: 'btn', onclick: () => practice(queue.filter((e, i) => ['wrong', 'seen'].includes(s.st[i]))) }, 'Ôn lại câu chưa đúng') : null, el('button', { type: 'button', class: 'btn btn-outline', onclick: () => list(true) }, 'Về sổ tay'))));
    focusOn(root.querySelector('h2'));
  };
  async function show(focus) {
    const i = s.i, e = queue[i]; let u = null, seq = me.seq = (me.seq || 0) + 1;
    if (me.unit) { me.unit.destroy(); me.unit = null; }
    saveSession(s);
    const title = el('h2', { class: 'st-title' }, `${e.title} · ${e.qLabel}`);
    bar.replaceChildren(el('div', { class: 'st-bar-main' }, el('p', { class: 'vh-meta' }, `Mục ${i + 1}/${queue.length} · ${e.courseLabel}`), title), el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: finish }, 'Kết thúc'));
    body.replaceChildren(el('p', { class: 'muted', role: 'status' }, 'Đang mở câu hỏi...'));
    const prev = el('button', { type: 'button', class: 'btn btn-ghost', disabled: i === 0, onclick: () => { s.i--; show(true); } }, 'Trước');
    const next = el('button', { type: 'button', class: 'btn btn-outline', onclick: () => { if (s.i + 1 < queue.length) { s.i++; show(true); } else finish(); } }, i + 1 < queue.length ? 'Câu sau' : 'Xong');
    const main = el('button', { type: 'button', class: 'btn', disabled: true }, 'Kiểm tra'), peek = el('button', { type: 'button', class: 'btn btn-ghost', disabled: true }, 'Xem đáp án');
    foot.replaceChildren(prev, peek, main, next);
    const alive = () => !me.dead && me.seq === seq;
    try { u = await open(e); }
    catch (err) {
      if (!alive()) return;
      console.warn('[Sổ tay]', e.key, err);
      const stale = err instanceof StaleError;
      body.replaceChildren(el('div', { class: 'card' }, el('p', { class: 'vh-strong' }, stale ? 'Đề của câu này đã được cập nhật.' : 'Chưa mở được câu này.'),
        el('p', {}, stale ? 'Đề hiện tại khác với lúc em làm nên trang không đối chiếu câu trả lời cũ. Lịch sử của em vẫn được giữ.' : 'Có thể mạng đang yếu hoặc thiếu tệp dữ liệu. Sổ tay của em không bị thay đổi.'),
        el('div', { class: 'btn-row' }, stale ? null : el('button', { type: 'button', class: 'btn', onclick: () => show(true) }, 'Thử lại'), e.href ? el('a', { class: 'btn btn-outline', href: e.href }, 'Mở lượt gốc') : null)));
      if (focus) focusOn(title);
      return;
    }
    if (!alive()) { u.destroy(); return; }
    me.unit = u;
    if (s.val[i] !== undefined) u.set(s.val[i]);
    const answer = el('div', { class: 'st-answer', 'aria-live': 'polite' }), hint = el('p', { class: 'field-error', role: 'alert' });
    const q = el('div', { class: 'card st-question' }, e.review ? el('p', { class: 'alert alert-warn' }, 'Câu này cần rà soát đáp án nên chưa chắc là em sai.') : null, u.notes.map((t) => el('p', { class: 'vh-meta' }, t)), u.work, hint, answer);
    body.className = 'st-body' + (u.material && (u.material.matches('.st-doc') || u.material.querySelector('.st-photo, .ln-figure')) ? ' has-doc' : '');
    body.replaceChildren(...[u.material ? el('div', { class: 'card st-material', tabindex: '0', role: 'region', 'aria-label': 'Tài liệu của câu hỏi' }, u.material) : null, q].filter(Boolean));
    const keep = () => { if (!s.st[i]) { s.val[i] = u.get(); saveSession(s); hint.textContent = ''; } };
    q.addEventListener('input', keep); q.addEventListener('change', keep); q.addEventListener('st-change', keep);
    async function reveal(st, fresh) {
      const nodes = await u.reveal(st);
      if (!alive()) return;
      s.st[i] = st; saveSession(s); u.lock();
      if (fresh) setPracticed(e, st);
      const ok = el('button', { type: 'button', class: 'btn btn-sm btn-outline', 'aria-pressed': String(!!e.saved.ok), onclick: () => { setRemembered(e, !e.saved.ok); paintOk(); } });
      const paintOk = () => { ok.setAttribute('aria-pressed', String(!!e.saved.ok)); ok.textContent = e.saved.ok ? '✓ Đã nhớ (bấm để bỏ)' : 'Đánh dấu đã nhớ'; };
      paintOk();
      const res = el('p', { class: 'st-result ' + (st === 'correct' ? 'is-ok' : 'is-bad') }, st === 'correct' ? '✓ Lần này em trả lời đúng' : st === 'wrong' ? '✗ Lần này vẫn chưa đúng' : 'Em đã xem đáp án');
      answer.replaceChildren(...[res, ...nodes, el('div', { class: 'btn-row' }, ok, e.href ? el('a', { class: 'btn btn-sm btn-ghost', href: e.href }, 'Mở lượt gốc') : null)].filter(Boolean));
      main.hidden = peek.hidden = true; next.className = 'btn';
      if (fresh) { focusOnly(res); }
    }
    const act = async (fn) => { main.disabled = peek.disabled = true; hint.textContent = ''; try { await fn(); } catch (err) { console.warn('[Sổ tay]', err); if (!alive()) return; hint.textContent = err instanceof StaleError ? 'Đáp án của đề này đã được cập nhật nên trang không đối chiếu với bài cũ.' : 'Chưa tải được đáp án. Em kiểm tra mạng rồi bấm lại. Câu trả lời của em vẫn còn.'; } if (alive()) main.disabled = peek.disabled = false; };
    main.onclick = () => { if (u.empty()) { hint.textContent = 'Em trả lời trước, hoặc bấm Xem đáp án.'; return; } s.val[i] = u.get(); act(async () => reveal(await u.check(), true)); };
    peek.onclick = () => act(() => reveal('seen', true));
    main.disabled = peek.disabled = false;
    u.work.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('input') && !s.st[i]) { ev.preventDefault(); main.click(); } });
    if (s.st[i]) await act(() => reveal(s.st[i], false));
    if (focus) focusOn(title);
  }
  show(true);
}
function focusOnly(n) { n.tabIndex = -1; n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest' }); }

window.App.Courses.renderNav('');
load();
window.addEventListener('pageshow', (e) => { if (e.persisted) load(); });
