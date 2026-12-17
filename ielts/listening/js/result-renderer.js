// Vẽ kết quả một lần nộp: tổng quan điểm, bảng chữa bài 10 câu, xem lại đề với bố cục gốc, nghe lại audio.
// Dùng chung cho result.html và cho trường hợp không lưu được lịch sử (vẽ ngay trên practice.html).
import { el } from '../../js/ui.js';
import { renderTest } from './question-renderer.js';
import { questionStates, keyMap } from './scoring.js';
import { createAudioPlayer, fmtTime } from './audio-player.js';
import { ring, fmtPct, fmtDateTime, sectionHref, practiceHref, resultHref, bookLabel } from './common.js';
import { allQuestions } from './data-loader.js';

const RLABEL = { correct: 'Đúng', wrong: 'Sai', blank: 'Bỏ trống', unknown: 'Chưa chấm' };

/**
 * @param {object} o  { sec, meta, questions, answers, attempt, audioUrl, history, notice }
 * @returns {HTMLElement}
 */
export function renderResult(o) {
  const { sec, meta, questions, answers, attempt } = o;
  const sid = sec.section.id;
  const scoredOk = attempt.status === 'scored';
  const states = questionStates(questions, scoredOk ? attempt : null);
  const keys = keyMap(answers);
  const items = allQuestions(questions);
  const nCorrect = [...states.values()].filter((s) => s === 'correct').length;
  const nWrong = [...states.values()].filter((s) => s === 'wrong').length;
  const nBlank = [...states.values()].filter((s) => s === 'blank').length;
  const idx = sec.tests.findIndex((t) => t.id === meta.id);
  const next = idx >= 0 ? sec.tests.slice(idx + 1).find((t) => t.status === 'ready') : null;

  // ---------- Phần đầu ----------
  const head = el('section', { class: 'il-res-head ie-card', 'aria-labelledby': 'il-res-h' },
    el('div', { class: 'il-res-info' },
      el('p', { class: 'ie-eyebrow' }, 'Kết quả luyện tập'),
      el('h1', { id: 'il-res-h', class: 'il-res-title' }, bookLabel(meta.book)),
      el('p', { class: 'il-res-sub' }, `Test ${meta.test} – Section ${meta.section}`),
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
    el('a', { class: 'btn btn-ghost', href: sectionHref(sid) }, 'Quay về danh sách đề'),
    el('a', { class: 'btn btn-ghost', href: 'index.html' }, 'Quay về IELTS Listening'));
  const finished = next ? null : el('p', { class: 'ie-alert ie-alert-ok' }, `Em đã đi hết danh sách bài của ${sec.section.title}. Em có thể quay lại danh sách để làm lại các bài muốn luyện thêm.`);

  // ---------- Bảng chữa bài ----------
  const respOf = (g, q) => {
    const isSet = g.questions.every((x) => x.inputType === 'checkbox_group');
    const v = isSet ? attempt.responses[g.id] : attempt.responses[q.id];
    return Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v.trim() : '';
  };
  const table = el('section', { class: 'il-res-table-sec ie-card', 'aria-labelledby': 'il-tbl-h' },
    el('h2', { id: 'il-tbl-h' }, 'Bảng chữa bài chi tiết'),
    el('div', { class: 'il-table-wrap', role: 'region', 'aria-label': 'Bảng chữa bài', tabindex: 0 },
      el('table', { class: 'il-res-table' },
        el('thead', {}, el('tr', {}, ['Câu', 'Đáp án của bạn', 'Đáp án đúng', 'Kết quả'].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, items.map(({ g, q }) => {
          const st = states.get(q.number) || 'unknown';
          const mine = respOf(g, q);
          const k = keys.get(q.number) || [];
          return el('tr', { class: 'is-' + st },
            el('th', { scope: 'row' }, el('a', { href: '#il-q-' + q.number, class: 'il-res-qlink' }, String(q.number))),
            el('td', { lang: 'en' }, mine || el('em', { class: 'ie-muted' }, '(bỏ trống)')),
            el('td', { lang: 'en' }, k.length ? k.map((x, i) => [i ? el('span', { class: 'il-or' }, ' / ') : null, el('span', { class: 'il-keyv' }, x)]) : '–',
              k.length > 1 ? el('span', { class: 'il-variants' }, ` (${k.length} cách viết được chấp nhận)`) : null),
            el('td', {}, el('span', { class: 'il-rbadge is-' + st }, RLABEL[st])));
        })))));

  // ---------- Xem lại đề ----------
  const view = renderTest(questions, {
    mode: 'review', baseUrl: meta.questionsUrl, responses: attempt.responses || {},
    review: { stateOf: (n) => states.get(n), keyOf: (n) => keys.get(n) || [] },
  });
  const onlyBad = el('input', { type: 'checkbox', id: 'il-only-bad' });
  const reviewSec = el('section', { class: 'il-review ie-card', id: 'il-review', 'aria-labelledby': 'il-review-h' },
    el('div', { class: 'il-review-head' },
      el('h2', { id: 'il-review-h' }, 'Xem lại đề'),
      scoredOk ? el('label', { class: 'il-switch', for: 'il-only-bad' }, onlyBad, el('span', {}, 'Chỉ xem câu sai và câu bỏ trống')) : null),
    el('p', { class: 'ie-muted ie-small' }, 'Bài đã nộp không sửa được. Em có thể nghe lại audio để đối chiếu đáp án.'),
    el('div', { class: 'il-review-player', id: 'il-review-player' }),
    meta.transcriptUrl ? el('p', {}, el('a', { href: String(meta.transcriptUrl), target: '_blank', rel: 'noopener' }, 'Xem bản ghi lời thoại (transcript)')) : null,
    el('article', { class: 'il-paper' }, view.el));
  onlyBad.addEventListener('change', () => applyFilter(view.el, states, onlyBad.checked));

  // Audio nghe lại (chỉ tạo khi trang kết quả mở; không tự phát)
  const player = createAudioPlayer({ src: o.audioUrl, durationHint: meta.durationSeconds, title: `${bookLabel(meta.book)} Test ${meta.test}` });
  reviewSec.querySelector('#il-review-player').append(player.el);

  // ---------- Lịch sử ----------
  const hist = (o.history || []).slice().reverse();
  const histSec = hist.length > 1 ? el('section', { class: 'il-history ie-card', 'aria-labelledby': 'il-hist-h' },
    el('h2', { id: 'il-hist-h' }, 'Các lần làm bài này trên thiết bị'),
    el('ol', { class: 'il-hist-list', reversed: true }, hist.map((a) => el('li', { class: a.attemptId === attempt.attemptId ? 'is-current' : '' },
      el('a', { href: resultHref(sid, meta.id, a.attemptId), 'aria-current': a.attemptId === attempt.attemptId ? 'page' : null },
        fmtDateTime(a.submittedAt), ' · ', a.status === 'scored' ? `${a.correctCount}/${a.maxScore} (${fmtPct(a.percentage)})` : 'chưa chấm', ' · ', fmtTime(a.durationSeconds)))))) : null;

  return el('div', { class: 'il-result' }, o.notice || null, head, actions, finished, table, reviewSec, histSec);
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
    const any = [...g.querySelectorAll('.il-rgap')].some((x) => x.classList.contains('is-wrong') || x.classList.contains('is-blank'));
    g.classList.toggle('il-hide', on && !any);
  }
}
