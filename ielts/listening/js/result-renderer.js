// Vẽ kết quả một lần nộp: tổng quan điểm, bảng chữa bài 10 câu, xem lại đề với bố cục gốc, nghe lại audio.
// Dùng chung cho result.html và cho trường hợp không lưu được lịch sử (vẽ ngay trên practice.html).
import { el } from '../../js/ui.js';
import { renderTest } from './question-renderer.js';
import { questionStates, keyMap, tally, isSetGroup } from './scoring.js';
import { createAudioPlayer, fmtTime } from './audio-player.js';
import { LS, jumpToQuestion } from './focus-ui.js';
import { ring, fmtPct, fmtDateTime, sectionHref, practiceHref, resultHref, bookLabel } from './common.js';

const RLABEL = { correct: 'Đúng', wrong: 'Sai', blank: 'Bỏ trống', unknown: 'Chưa chấm' };

/**
 * @param {object} o  { sec, meta, questions, answers, attempt, audioUrl, history, notice }
 * @returns {HTMLElement} khung chữa bài toàn màn hình (listening-ui.js)
 */
export function renderResult(o) {
  const { sec, meta, questions, answers, attempt } = o;
  const sid = sec.section.id;
  const scoredOk = attempt.status === 'scored';
  const states = questionStates(questions, scoredOk ? attempt : null);
  const keys = keyMap(answers);
  // Đúng / sai / bỏ trống theo README database: câu đơn từ wrong/unansweredQuestions, nhóm từ groupResults
  const t = scoredOk ? tally(attempt) : null;
  const nCorrect = t ? t.correct : 0, nWrong = t ? t.wrong : 0, nBlank = t ? t.blank : 0;
  const groupRes = new Map(((scoredOk && attempt.groupResults) || []).map((r) => [r.groupId, r]));
  const idx = sec.tests.findIndex((t) => t.id === meta.id);
  const next = idx >= 0 ? sec.tests.slice(idx + 1).find((t) => t.status === 'ready') : null;

  // ---------- Phần đầu ----------
  const head = el('section', { class: 'il-res-head ie-card', 'aria-label': 'Kết quả luyện tập' },
    el('div', { class: 'il-res-info' },
      el('p', { class: 'il-res-name', lang: 'en' }, meta.title),
      el('p', { class: 'ie-muted ie-small' }, 'Nộp lúc ' + fmtDateTime(attempt.submittedAt) + ' · Thời gian làm bài: ', el('strong', {}, fmtTime(attempt.durationSeconds)))),
    scoredOk
      ? el('div', { class: 'il-res-score' },
        ring(attempt.percentage, [el('strong', { class: 'il-res-big' }, `${attempt.correctCount}/${attempt.maxScore}`), el('span', {}, 'câu đúng')]),
        el('div', { class: 'il-res-nums' },
          el('p', { class: 'il-res-pct' }, fmtPct(attempt.percentage), ' chính xác'),
          el('ul', { class: 'il-res-counts' },
            el('li', { class: 'is-correct' }, el('strong', {}, String(nCorrect)), ' câu đúng'),
            el('li', { class: 'is-wrong' }, el('strong', {}, String(nWrong)), ' câu sai'),
            el('li', { class: 'is-blank' }, el('strong', {}, String(nBlank)), ' câu bỏ trống'))))
      : el('div', { class: 'il-res-score is-pending', role: 'note' },
        el('p', { class: 'il-res-pct' }, 'Chưa hiển thị điểm'),
        el('p', {}, 'Bài này chưa đủ dữ liệu đáp án để chấm. Bài làm của em đã được lưu nhưng không tính vào thống kê điểm.')));

  // ---------- Nút chức năng ----------
  const actions = el('nav', { class: 'il-res-actions', 'aria-label': 'Chức năng sau khi nộp' },
    el('a', { class: 'btn', href: practiceHref(sid, meta.id, '&new=1') }, 'Làm lại bài này'),
    el('a', { class: 'btn btn-outline', href: '#il-review' }, 'Xem lại bài'),
    next ? el('a', { class: 'btn btn-outline', href: practiceHref(sid, next.id) }, `Làm bài tiếp theo (Cambridge ${next.book} Test ${next.test})`) : null,
    el('a', { class: 'btn btn-ghost', href: 'index.html' }, 'Quay về IELTS Listening'));
  const finished = next ? null : el('p', { class: 'ie-alert ie-alert-ok' }, `Em đã đi hết danh sách bài của ${sec.section.title}. Em có thể quay lại danh sách để làm lại các bài muốn luyện thêm.`);

  // ---------- Bảng chữa bài ----------
  const respOf = (q) => { const v = attempt.responses[q.id]; return typeof v === 'string' ? v.trim() : ''; };
  const keyCell = (k) => el('td', { lang: 'en' }, k.length ? k.map((x, i) => [i ? el('span', { class: 'il-or' }, ' / ') : null, el('span', { class: 'il-keyv' }, x)]) : '–',
    k.length > 1 ? el('span', { class: 'il-variants' }, ` (${k.length} cách viết được chấp nhận)`) : null);
  // Nhóm chọn nhiều đáp án: MỘT dòng cho cả cặp (vd “17–18 · 1/2”), không khẳng định riêng câu nào sai
  const setRow = (g) => {
    const nums = g.questionNumbers.slice().sort((a, b) => a - b);
    const lbl = `${nums[0]}–${nums[nums.length - 1]}`;
    const raw = attempt.responses[g.id];
    const mine = [...new Set((Array.isArray(raw) ? raw : []).map((v) => String(v).trim().toUpperCase()).filter(Boolean))];
    const k = keys.get(nums[0]) || [];
    const gr = groupRes.get(g.id);
    const got = gr ? gr.correctCount : null;
    const st = got == null ? 'unknown' : got === nums.length ? 'correct' : mine.length === 0 ? 'blank' : got === 0 ? 'wrong' : 'partial';
    const missing = k.filter((x) => !mine.includes(x));
    return el('tr', { class: 'is-' + st, 'data-set': g.id },
      el('th', { scope: 'row' }, el('a', { href: '#il-q-' + nums[0], class: 'il-res-qlink il-res-qlink-set' }, lbl)),
      el('td', { lang: 'en' }, mine.length ? mine.join(', ') : el('em', { class: 'ie-muted', lang: 'vi' }, '(bỏ trống)')),
      el('td', {}, el('span', { class: 'il-keyv', lang: 'en' }, k.join(', ')), el('span', { class: 'il-variants' }, ' (bộ đúng, không phân biệt thứ tự)')),
      el('td', {}, el('span', { class: 'il-rbadge is-' + st }, got == null ? RLABEL.unknown : `${lbl} · ${got}/${nums.length}`),
        got != null && got < nums.length && missing.length ? el('span', { class: 'il-missing' }, ' Còn thiếu: ', el('strong', { lang: 'en' }, missing.join(', '))) : null));
  };
  const table = el('section', { class: 'il-res-table-sec ie-card', 'aria-labelledby': 'il-tbl-h' },
    el('h2', { id: 'il-tbl-h' }, 'Bảng chữa bài chi tiết'),
    el('div', { class: 'il-table-wrap', role: 'region', 'aria-label': 'Bảng chữa bài', tabindex: 0 },
      el('table', { class: 'il-res-table' },
        el('thead', {}, el('tr', {}, ['Câu', 'Đáp án của bạn', 'Đáp án đúng', 'Kết quả'].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, questions.groups.flatMap((g) => (isSetGroup(g) ? [setRow(g)] : g.questions.map((q) => {
          const st = states.get(q.number) || 'unknown';
          const mine = respOf(q);
          const k = keys.get(q.number) || [];
          return el('tr', { class: 'is-' + st },
            el('th', { scope: 'row' }, el('a', { href: '#il-q-' + q.number, class: 'il-res-qlink' }, String(q.number))),
            el('td', { lang: 'en' }, mine || el('em', { class: 'ie-muted' }, '(bỏ trống)')),
            keyCell(k),
            el('td', {}, el('span', { class: 'il-rbadge is-' + st }, RLABEL[st])));
        })))))));

  // ---------- Xem lại đề ----------
  const view = renderTest(questions, {
    mode: 'review', baseUrl: meta.questionsUrl, responses: attempt.responses || {},
    review: { stateOf: (n) => states.get(n), keyOf: (n) => keys.get(n) || [], groupOf: (gid) => groupRes.get(gid) || null },
  });
  const paper = el('article', { class: 'il-paper' }, view.el);
  const onlyBad = el('input', { type: 'checkbox', id: 'il-only-bad' });
  const reviewSec = el('section', { class: 'il-review ie-card', id: 'il-review', 'aria-labelledby': 'il-review-h' },
    el('div', { class: 'il-review-head' },
      el('h2', { id: 'il-review-h' }, 'Xem lại đề'),
      scoredOk ? el('label', { class: 'il-switch', for: 'il-only-bad' }, onlyBad, el('span', {}, 'Chỉ xem câu sai và câu bỏ trống')) : null),
    meta.transcriptUrl ? el('p', {}, el('a', { href: String(meta.transcriptUrl), target: '_blank', rel: 'noopener' }, 'Xem bản ghi lời thoại (transcript)')) : null,
    paper);
  onlyBad.addEventListener('change', () => applyFilter(view.el, states, onlyBad.checked));

  // Audio nghe lại (chỉ tạo khi trang kết quả mở; không tự phát)
  const player = createAudioPlayer({ src: o.audioUrl, durationHint: meta.durationSeconds, title: `${bookLabel(meta.book)} Test ${meta.test}` });
  const playerBox = el('div', { class: 'il-review-player', id: 'il-review-player' }, player.el);

  // Lời thoại đồng bộ + nút nghe lại từng câu: chỉ tải SAU khi lần nộp này đã được chấm (đúng bài, có điểm).
  // Lỗi của phần này không ảnh hưởng kết quả đang hiển thị.
  if (scoredOk && attempt.attemptId && attempt.testId === meta.id && Number.isFinite(attempt.correctCount)) {
    const questionNumbers = questions.groups.flatMap((g) => g.questions.map((x) => x.number));
    import('./review-sync.js?v=20261222a')
      .then((m) => m.mountReviewSync({ reviewSec, playerBox, paper, player, meta, attempt, questionNumbers }))
      .catch((e) => console.warn('[IELTS Listening] Không bật được lời thoại đồng bộ:', e && e.message));
  }

  // ---------- Lịch sử ----------
  const hist = (o.history || []).slice().reverse();
  const histSec = hist.length > 1 ? el('section', { class: 'il-history ie-card', 'aria-labelledby': 'il-hist-h' },
    el('h2', { id: 'il-hist-h' }, 'Các lần làm bài này trên thiết bị'),
    el('ol', { class: 'il-hist-list', reversed: true }, hist.map((a) => el('li', { class: a.attemptId === attempt.attemptId ? 'is-current' : '' },
      el('a', { href: resultHref(sid, meta.id, a.attemptId), 'aria-current': a.attemptId === attempt.attemptId ? 'page' : null },
        fmtDateTime(a.submittedAt), ' · ', a.status === 'scored' ? `${a.correctCount}/${a.maxScore} (${fmtPct(a.percentage)})` : 'chưa chấm', ' · ', fmtTime(a.durationSeconds)))))) : null;

  const main = el('div', { class: 'il-result' }, o.notice || null, head, actions, finished, table, reviewSec, histSec);
  // Bấm số câu trong bảng / "Xem lại bài": đưa đúng câu vào vùng nhìn thấy (không để trình duyệt tự nhảy theo #).
  main.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#il-"]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (a.getAttribute('href') === '#il-review') { LS.scrollQuestionIntoVisibleArea(reviewSec); return; }
    const t = document.getElementById(a.getAttribute('href').slice(1));
    if (!t) return;
    if (t.closest('.il-hide')) { onlyBad.checked = false; applyFilter(view.el, states, false); }   // câu đang bị bộ lọc ẩn
    const grid = main.querySelector('.ilr-grid[data-view="t"]');
    if (grid && !t.offsetParent) main.closest('.ls-app').querySelector('.ilr-tab').click();         // điện thoại đang mở tab Transcript
    jumpToQuestion(t);
  });
  return LS.createApp({
    className: 'is-result', mainId: 'il-result-main',
    header: LS.createHeader({
      back: { href: sectionHref(sid), text: 'Danh sách', label: 'Về danh sách đề' },
      title: [`Cambridge ${meta.book}`, `Test ${meta.test}`, `Section ${meta.section}`], shortTitle: `C${meta.book} · T${meta.test} · S${meta.section}`,
      badge: el('span', { class: 'ls-badge' }, 'Kết quả'),
      status: scoredOk ? el('span', { class: 'ls-count' }, `${attempt.correctCount}/${attempt.maxScore}`) : null,
      settings: LS.createSettings({ guide: ['Bài đã nộp không sửa được. Em có thể nghe lại audio để đối chiếu đáp án.', 'Bấm số câu trong bảng chữa bài để tới câu đó trong đề.'] }),
    }),
    player: playerBox, main,
  }).el;
}

/** Lọc chỉ câu sai/bỏ trống: ẩn các dòng/khối không chứa câu sai hoặc bỏ trống (giữ tiêu đề và hàng tiêu đề bảng). */
function applyFilter(root, states, on) {
  root.classList.toggle('is-filtered', on);
  for (const n of root.querySelectorAll('[data-gaps]')) {
    if (n.closest('thead')) continue;
    const nums = (n.getAttribute('data-gaps') || '').split(',').filter(Boolean).map(Number);
    const bad = nums.some((x) => ['wrong', 'blank'].includes(states.get(x)));
    n.classList.toggle('il-hide', on && !bad);
  }
  for (const p of root.querySelectorAll('.il-b-para')) {
    const has = [...p.querySelectorAll('.il-rgap')].some((g) => g.classList.contains('is-wrong') || g.classList.contains('is-blank'));
    p.classList.toggle('il-hide', on && !has);
  }
  for (const g of root.querySelectorAll('.il-group')) {
    const any = g.querySelector('.il-rset.is-bad') || [...g.querySelectorAll('.il-rgap')].some((x) => x.classList.contains('is-wrong') || x.classList.contains('is-blank'));
    g.classList.toggle('il-hide', on && !any);
  }
}
