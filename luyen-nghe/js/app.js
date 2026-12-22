// Điểm vào của khóa Luyện nghe A1–B2: định tuyến bằng hash để deep link chạy được khi tải lại trên GitHub Pages.
//  #/                                 4 thẻ cấp độ (đọc từ manifest)
//  #/<level>[?unit=<unitId>]          danh sách Unit của cấp độ
//  #/<level>/tu-vung/<topicId>        học từ trước theo chủ đề (?bai=<lessonId> để quay lại bài)
//  #/<level>/bai/<lessonId>           làm bài
//  #/<level>/bai/<lessonId>/luyen-sai chỉ luyện câu sai của lần nộp gần nhất
//  #/<level>/bai/<lessonId>/ket-qua   kết quả + chữa bài của lần nộp gần nhất (?lan=<submissionId> để xem một lần nộp cũ)
// Mọi ID trên URL chỉ dùng để TRA trong dữ liệu, không bao giờ ghép thành đường dẫn tệp.
import { LN_CONFIG as CFG, lessonAccess, isSupplement } from './config.js?v=20261220u';
import { loadManifest, loadCourse, loadLesson, loadGrader, levelOpen } from './data.js?v=20261220u';
import * as S from './store.js?v=20261220u';
import { ensureProfile, profileBar } from './profile.js?v=20261220u';
import { renderWork, renderResult, renderLocked } from './lesson.js?v=20261222s';
import { renderVocab } from './vocab.js?v=20261220u';
import { stopActivePlayer } from './player.js?v=20261222q';
import { startSync } from './sync.js?v=20261220u';
import { el, icon, mmss, fmtScore, errorCard, sessGet, sessSet, closeModals } from './dom.js?v=20261222r';

const root = document.getElementById('ln-root');
const main = document.getElementById('ln-main');
let current = null;      // view đang hiển thị (có dispose())
let renderSeq = 0;
let firstRender = true;

const nav = window.TTBNav;   // điều hướng dùng chung: breadcrumb và số bài trên tab cấp độ
const unitCrumb = (level, unit, last) => { if (nav) nav.setCrumbs([{ text: 'Unit ' + pad2(unit.number), href: `#/${level.id}?unit=${encodeURIComponent(unit.id)}` }, ...(last ? [{ text: last }] : [])]); };
const pad2 = (n) => String(n).padStart(2, '0');
const versionOf = (manifest, course) => (course && course.version) || manifest.version || '1';

function parseHash() {
  const raw = location.hash.replace(/^#/, '');
  const [path, qs] = raw.split('?');
  const parts = (path || '').split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch (e) { return ''; } });
  return { parts, query: new URLSearchParams(qs || '') };
}

export function go(hash, force) {
  if (location.hash === hash || (!location.hash && hash === '#/')) { if (force) route(); return; }
  location.hash = hash;
}

function show(node, title) {
  if (current && current.dispose) { try { current.dispose(); } catch (e) { console.error(e); } }
  closeModals();
  current = node;
  document.body.classList.toggle('tn-focus', node.classList.contains('ln-work'));   // làm bài: cất đầu trang và menu
  root.replaceChildren(node);
  document.title = (title ? title + ' – ' : '') + 'Luyện nghe A1–B2 – Học TIẾNG ANH cùng thầy Trần Bằng';
  if (!firstRender) main.focus({ preventScroll: true });
  firstRender = false;
}

function loading(msg = 'Đang tải…') { show(el('p', { class: 'ln-loading' }, msg)); }

async function route() {
  const seq = ++renderSeq;
  const { parts, query } = parseHash();
  stopActivePlayer();
  try {
    const manifest = await loadManifest();
    if (seq !== renderSeq) return;
    if (!parts.length) return viewLevels(manifest, seq);
    const level = manifest.levels.find((l) => l.id === parts[0]);
    if (!level) return show(notFound('Không tìm thấy cấp độ này.'));
    if (!levelOpen(level)) return show(comingSoon(level), level.title);
    if (!firstRender || parts.length > 1) loading();
    const course = await loadCourse(level);
    if (seq !== renderSeq) return;
    const version = versionOf(manifest, course);
    if (parts.length === 1) return viewUnits(manifest, level, course, version, query.get('unit'));
    if (parts[1] === 'tu-vung' && parts[2]) return viewVocab(level, course, version, parts[2], query.get('bai'));
    if (parts[1] === 'bai' && parts[2]) return viewLesson(level, course, version, parts[2], parts[3] || '', seq, query.get('lan'));
    show(notFound('Đường dẫn không hợp lệ.'));
  } catch (e) {
    if (seq !== renderSeq) return;
    console.error(e);
    show(errorCard('Không tải được dữ liệu khóa học', 'Kiểm tra kết nối mạng rồi thử lại. Bài làm dở của em vẫn được giữ trên máy. (' + e.message + ')', () => route()));
  }
}

function notFound(msg) {
  return el('div', { class: 'ln-card' }, el('p', { class: 'ln-strong' }, msg), el('a', { class: 'btn btn-outline', href: '#/' }, icon('back'), ' Về Luyện nghe'));
}
function comingSoon(level) {
  return el('div', { class: 'ln-card ln-locked', 'data-level': level.id }, icon('lock'),
    el('div', {}, el('p', { class: 'ln-strong' }, level.title + ' · Sắp ra mắt'), el('p', {}, 'Cấp độ này đang được biên soạn.'),
      el('a', { class: 'btn btn-outline', href: '#/' }, icon('back'), ' Về Luyện nghe')));
}

// ---------- Tiến độ ----------
function lessonProgress(version, profile, meta) {
  const acc = lessonAccess(meta);
  if (!acc.playable) return { acc, state: 'locked' };
  if (!profile) return { acc, state: 'new' };
  const hist = S.history(version, profile.id, meta.id);
  const sum = S.summary(hist);
  const draft = S.readDraft(version, profile.id, meta.id);
  const hasDraft = !!(draft && draft.responses && Object.values(draft.responses).some((v) => String(v).trim()));
  if (!sum.count) return { acc, state: hasDraft ? 'draft' : 'new', sum, hasDraft };
  return { acc, state: sum.best.score < CFG.REVIEW_BELOW ? 'review' : 'done', sum, hasDraft };
}
function courseProgress(course, version, profile) {
  let playable = 0, done = 0, scoreSum = 0;
  for (const u of course.units) for (const m of u.lessons) {
    const p = lessonProgress(version, profile, m);
    if (p.state === 'locked') continue;
    playable++;
    if (p.sum && p.sum.count) { done++; scoreSum += p.sum.best.score; }
  }
  return { playable, done, avg: done ? scoreSum / done : 0 };
}

// ---------- 4 thẻ cấp độ ----------
async function viewLevels(manifest, seq) {
  const profile = S.activeProfile();
  const grid = el('div', { class: 'ln-levels' });
  const box = el('div', {},
    el('div', { class: 'ln-hero' },
      el('p', { class: 'ln-eyebrow' }, 'Khóa học trực tuyến'),
      el('h1', { class: 'ln-h1' }, 'Luyện nghe A1–B2'),
      el('p', { class: 'ln-lead' }, 'Học từ trước, nghe audio gốc, làm bài và chữa ngay theo từng Unit.')),
    profileBar(() => route()),
    grid);
  for (const lv of manifest.levels) {
    const open = levelOpen(lv);
    const card = el(open ? 'a' : 'div', { class: 'ln-level' + (open ? '' : ' is-soon'), 'data-level': lv.id, href: open ? `#/${lv.id}` : null, 'aria-disabled': open ? null : 'true' },
      el('span', { class: 'ln-level-code' }, String(lv.id).toUpperCase()),
      el('span', { class: 'ln-level-title' }, lv.title),
      el('span', { class: 'ln-badge ' + (open ? 'is-open' : 'is-soon') }, open ? (lv.status === 'preview' ? 'Luyện thử' : 'Đang mở · Luyện tập') : 'Sắp ra mắt'),
      el('span', { class: 'ln-level-info' }, open ? '' : 'Đang biên soạn'));
    grid.append(card);
  }
  show(box);
  // Chỉ tải course của cấp độ đã mở (không bao giờ fetch course null) để hiện tiến độ.
  for (const lv of manifest.levels.filter(levelOpen)) {
    loadCourse(lv).then((course) => {
      if (seq !== renderSeq) return;
      const pr = courseProgress(course, versionOf(manifest, course), profile);
      const info = grid.querySelector(`[data-level="${CSS.escape(lv.id)}"] .ln-level-info`);
      if (info) info.textContent = `${course.units.length} Unit · ${pr.playable} bài luyện được` + (profile ? ` · đã làm ${pr.done}` : '');
    }).catch(() => {});
  }
}

// ---------- Danh sách Unit ----------
function viewUnits(manifest, level, course, version, focusUnit) {
  const profile = S.activeProfile();
  const uiKey = 'ln-ui:' + level.id;
  const ui = { open: [], filter: 'all', scrollY: null, hideSupp: false, ...(sessGet(uiKey) || {}) };
  if (focusUnit && course.units.some((u) => u.id === focusUnit) && !ui.open.includes(focusUnit)) ui.open.push(focusUnit);
  const pr = courseProgress(course, version, profile);
  if (nav) nav.note('nghe-' + level.id, profile && pr.done ? `${pr.done}/${pr.playable} bài` : `${pr.playable} bài`);

  const rows = new Map();
  for (const u of course.units) for (const m of u.lessons) rows.set(m.id, lessonProgress(version, profile, m));
  const hasSupp = course.units.some((u) => u.lessons.some(isSupplement));
  const counts = { all: 0, new: 0, done: 0, review: 0 };
  const recount = () => { Object.keys(counts).forEach((k) => { counts[k] = 0; }); for (const u of course.units) for (const m of u.lessons) {
    if (ui.hideSupp && isSupplement(m)) continue;
    const p = rows.get(m.id);
    counts.all++;
    if (p.state === 'locked') return;
    if (p.state === 'new' || p.state === 'draft') counts.new++;
    if (p.state === 'done' || p.state === 'review') counts.done++;
    if (p.state === 'review') counts.review++;
  } };
  const match = (p, f) => f === 'all' || (p.state !== 'locked' && (f === 'new' ? (p.state === 'new' || p.state === 'draft') : f === 'done' ? (p.state === 'done' || p.state === 'review') : p.state === 'review'));

  const list = el('div', { class: 'ln-units' });
  const filters = el('div', { class: 'ln-filters', role: 'group', 'aria-label': 'Lọc bài' });
  const FILTERS = [['all', 'Tất cả'], ['new', 'Chưa làm'], ['done', 'Đã làm'], ['review', 'Cần ôn']];
  const save = () => sessSet(uiKey, ui);

  function drawList() {
    recount();
    filters.replaceChildren(...FILTERS.map(([k, label]) => el('button', { type: 'button', class: 'ln-filter', 'aria-pressed': String(ui.filter === k), onclick: () => { ui.filter = k; save(); drawList(); } }, label, el('span', { class: 'ln-count' }, counts[k]))),
      hasSupp ? el('label', { class: 'ln-filter ln-filter-check' },
        el('input', { type: 'checkbox', checked: ui.hideSupp, onchange: (e) => { ui.hideSupp = e.target.checked; save(); drawList(); } }), ' Ẩn bài bổ sung (giọng máy)') : null);
    list.replaceChildren();
    let shown = 0;
    for (const u of course.units) {
      const lessons = u.lessons.filter((m) => !(ui.hideSupp && isSupplement(m)) && match(rows.get(m.id), ui.filter));
      if (!lessons.length) continue;
      shown++;
      const playable = u.lessons.filter((m) => rows.get(m.id).state !== 'locked');
      const doneN = playable.filter((m) => rows.get(m.id).sum && rows.get(m.id).sum.count).length;
      const open = ui.open.includes(u.id) || ui.filter !== 'all';
      const bodyId = 'ln-unit-' + u.id;
      const head = el('button', { type: 'button', class: 'ln-unit-head', 'aria-expanded': String(open), 'aria-controls': bodyId },
        el('span', { class: 'ln-unit-no' }, 'Unit ' + pad2(u.number)),
        el('span', { class: 'ln-unit-title' }, u.title),
        el('span', { class: 'ln-unit-prog' }, `${doneN}/${playable.length}`),
        icon('caret', 'ln-ico ln-caret'));
      const body = el('div', { class: 'ln-unit-body', id: bodyId, hidden: !open });
      head.addEventListener('click', () => {
        const isOpen = head.getAttribute('aria-expanded') === 'true';
        head.setAttribute('aria-expanded', String(!isOpen)); body.hidden = isOpen;
        ui.open = isOpen ? ui.open.filter((x) => x !== u.id) : [...ui.open, u.id]; save();
      });
      const topicsById = new Map((u.topics || []).map((t) => [t.id, t]));
      // Nhóm theo chủ đề CỦA UNIT NÀY, giữ thứ tự bài trong dữ liệu
      let lastTopic = null;
      for (const m of lessons) {
        const t = topicsById.get(m.topicId);
        if (m.topicId !== lastTopic) {
          lastTopic = m.topicId;
          body.append(el('div', { class: 'ln-topic-row' },
            el('span', { class: 'ln-topic-name' }, t ? t.title : m.topicId, t && t.titleVi ? el('span', { class: 'ln-muted' }, ' · ' + t.titleVi) : null),
            t && (t.vocabulary || []).length ? el('a', { class: 'ln-topic-vocab', href: `#/${level.id}/tu-vung/${encodeURIComponent(t.id)}` }, icon('book'), ' Học từ') : null));
        }
        body.append(lessonRow(level, m, t, rows.get(m.id)));
      }
      list.append(el('section', { class: 'ln-unit', 'data-unit': u.id }, head, body));
    }
    if (!shown) list.append(el('p', { class: 'ln-card ln-muted' }, 'Không có bài nào trong bộ lọc này.'));
  }

  const box = el('div', { class: 'ln-unitpage', 'data-level': level.id },
    el('div', { class: 'ln-hero' },
      el('p', { class: 'ln-eyebrow' }, String(level.id).toUpperCase(), level.status === 'preview' ? ' · Luyện thử' : ' · Luyện tập', course.version ? ' · Bản ' + course.version : ''),
      el('h1', { class: 'ln-h1' }, level.title, course.title ? el('span', { class: 'ln-muted ln-h1-sub' }, ' · ' + course.title) : null),
      course.source ? el('p', { class: 'ln-muted ln-small' }, 'Nguồn: ', course.source) : null,
      el('div', { class: 'ln-progress', role: 'group', 'aria-label': 'Tiến độ' },
        el('div', { class: 'ln-bar' }, el('span', { style: `width:${pr.playable ? Math.round((pr.done / pr.playable) * 100) : 0}%` })),
        el('p', { class: 'ln-small' }, profile ? `Đã làm ${pr.done}/${pr.playable} bài luyện được` + (pr.done ? ` · điểm cao nhất trung bình ${fmtScore(pr.avg)}/10` : '') : `${pr.playable} bài luyện được. Nhập thông tin học sinh để lưu tiến độ.`),
        el('p', { class: 'ln-muted ln-small' }, 'Tiến độ chỉ tính các bài làm được; bài đang khóa không tính.')),
      el('p', { class: 'ln-alert ln-alert-info ln-check-note' }, el('strong', {}, 'Lưu ý: '),
        'Đề, đáp án và audio của khóa đã được đối chiếu tự động bằng máy (nhận dạng giọng nói, so với sách). Đây là KIỂM TRA BẰNG MÁY, chưa phải bản giáo viên đã nghe duyệt từng câu, nên chỉ dùng để luyện tập, không dùng để thi. ',
        hasSupp ? 'Bài gắn nhãn “Giọng máy • Bài bổ sung” được đọc lại bằng giọng máy vì chưa có bản ghi gốc.' : '')),
    profileBar(() => route()),
    filters, list);
  drawList();
  show(box, level.title);

  // Khôi phục vị trí cuộn khi quay lại; nếu không có thì cuộn tới Unit được yêu cầu.
  requestAnimationFrame(() => {
    if (Number.isFinite(ui.scrollY) && ui.scrollY > 0) window.scrollTo(0, ui.scrollY);
    else if (focusUnit) { const n = list.querySelector(`[data-unit="${CSS.escape(focusUnit)}"]`); if (n) n.scrollIntoView({ block: 'start' }); }
    else window.scrollTo(0, 0);
  });
  const onScroll = () => { ui.scrollY = window.scrollY; };
  window.addEventListener('scroll', onScroll, { passive: true });
  box.dispose = () => { window.removeEventListener('scroll', onScroll); save(); };
}

function lessonRow(level, m, t, p) {
  const locked = p.state === 'locked';
  const STATE = { new: 'Chưa làm', draft: 'Đang làm dở', done: 'Đã làm', review: 'Cần ôn', locked: 'Tạm khóa' };
  const best = p.sum && p.sum.count ? p.sum.best.score : null;
  const btnLabel = locked ? 'Xem' : p.state === 'draft' || p.hasDraft ? 'Tiếp tục' : best != null ? 'Làm lại' : 'Bắt đầu';
  return el('article', { class: 'ln-lesson' + (locked ? ' is-locked' : ''), 'data-lesson': m.id, 'data-state': p.state },
    el('div', { class: 'ln-lesson-main' },
      el('h3', { class: 'ln-lesson-title' }, m.titleVi),
      el('ul', { class: 'ln-meta ln-meta-sm' },
        el('li', {}, 'Activity ', m.activity),
        el('li', {}, m.itemCount, ' câu'),
        el('li', {}, mmss(m.durationSec)),
        el('li', {}, el('span', { class: 'ln-state is-' + p.state }, STATE[p.state])),
        (p.acc.badges || []).map((b) => el('li', {}, el('span', { class: 'ln-badge ' + b.cls }, b.text))),
        p.acc.label ? el('li', {}, el('span', { class: 'ln-badge is-locked' }, p.acc.label)) : null,
        best != null ? el('li', {}, 'Cao nhất ', el('strong', {}, fmtScore(best)), '/10') : null),
      locked ? el('p', { class: 'ln-muted ln-small ln-lock-note' }, icon('lock'), ' ', p.acc.note) : null),
    el('a', { class: 'btn btn-sm ' + (locked ? 'btn-ghost' : best != null && !p.hasDraft ? 'btn-outline' : ''), href: `#/${level.id}/bai/${encodeURIComponent(m.id)}` + (!locked && best != null && !p.hasDraft ? '/ket-qua' : ''),
      'aria-label': btnLabel + ': ' + m.titleVi }, btnLabel === 'Làm lại' ? 'Xem kết quả' : btnLabel));
}

// ---------- Từ vựng ----------
async function viewVocab(level, course, version, topicId, backLesson) {
  const hit = course.__index.topics.get(topicId);
  if (!hit) return show(notFound('Không tìm thấy chủ đề.'));
  unitCrumb(level, hit.unit, 'Từ vựng');
  const profile = S.activeProfile();
  const back = backLesson && course.__index.lessons.has(backLesson) ? `#/${level.id}/bai/${encodeURIComponent(backLesson)}` : `#/${level.id}?unit=${encodeURIComponent(hit.unit.id)}`;
  const node = el('div', {},
    renderVocab({ topic: hit.topic, unit: hit.unit, version, profile, onDone: () => go(back), doneLabel: backLesson ? 'Vào bài nghe' : 'Về Unit' }));
  show(node, 'Từ vựng ' + hit.topic.title);
  window.scrollTo(0, 0);
}

// ---------- Bài ----------
async function viewLesson(level, course, version, lessonId, sub, seq, view) {
  const entry = course.__index.lessons.get(lessonId);
  if (!entry) return show(notFound('Không tìm thấy bài này.'));
  const order = course.__index.order;
  const nextId = order.slice(order.indexOf(lessonId) + 1).find((id) => lessonAccess(course.__index.lessons.get(id).meta).playable) || null;
  const base = { course, level, entry, version, nextId, go };
  window.scrollTo(0, 0);
  unitCrumb(level, entry.unit, sub === 'ket-qua' ? 'Kết quả' : 'Activity ' + entry.meta.activity);
  if (!lessonAccess(entry.meta).playable) return show(renderLocked(base), entry.meta.titleVi);

  const profile = await ensureProfile('Nhập họ tên và lớp để lưu bài làm, tiến độ và điểm của riêng em.');
  if (seq !== renderSeq) return;
  if (!profile) {
    return show(el('div', { class: 'ln-card' }, el('p', {}, 'Cần thông tin học sinh để làm bài và lưu kết quả.'),
      el('div', { class: 'ln-actions' }, el('button', { type: 'button', class: 'btn', onclick: () => route() }, 'Nhập thông tin'),
        el('a', { class: 'btn btn-ghost', href: `#/${level.id}?unit=${encodeURIComponent(entry.unit.id)}` }, 'Về Unit'))), entry.meta.titleVi);
  }
  let lesson, grade;
  try {
    [lesson, { grade }] = await Promise.all([loadLesson(course, lessonId), loadGrader(version)]);
  } catch (e) {
    if (seq !== renderSeq) return;
    return show(errorCard('Không tải được bài', 'Có thể mạng đang yếu hoặc thiếu tệp dữ liệu. Bài làm dở của em vẫn được giữ, bấm thử tải lại. (' + e.message + ')', () => route()), entry.meta.titleVi);
  }
  if (seq !== renderSeq) return;
  const ctx = { ...base, lesson, profile, grade, view };
  if (sub === 'ket-qua') return show(renderResult(ctx), 'Kết quả · ' + lesson.titleVi);
  if (sub === 'luyen-sai') return show(renderWork(ctx, 'wrong'), 'Luyện câu sai · ' + lesson.titleVi);
  show(renderWork(ctx, 'full'), lesson.titleVi);
}

window.addEventListener('hashchange', route);
startSync();
route();
