// Kết quả một lần nộp Section riêng lẻ. Dùng cho result.html và cho trường hợp không lưu được lịch sử (vẽ ngay trên practice.html).
import { el } from '../../js/ui.js';
import { tally } from './scoring.js';
import { fmtTime } from './audio-player.js';
import { fmtPct, fmtDateTime, sectionHref, practiceHref, resultHref } from './common.js';
import { mountResult } from './review/result-shell.js?v=20261222h';
import { sectionMeta } from './listening-annotations.js?v=20261222h';

/** @param {object} o { root, sec, meta, questions, answers, attempt, learner, audioUrl, history, notice } */
export function renderResult(o) {
  const { sec, meta, questions, answers, attempt } = o;
  const sid = sec.section.id;
  const scored = attempt.status === 'scored';
  const idx = sec.tests.findIndex((t) => t.id === meta.id);
  const next = idx >= 0 ? sec.tests.slice(idx + 1).find((t) => t.status === 'ready') : null;

  const info = el('dl', { class: 'rs-info' },
    [['Bài', meta.title], ['Nộp lúc', fmtDateTime(attempt.submittedAt)], ['Thời gian làm bài', fmtTime(attempt.durationSeconds)], ['Lần làm', String(attempt.attemptNo || 1)]]
      .map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))));
  const hist = (o.history || []).slice().reverse();
  const histList = hist.length > 1 ? el('ol', { class: 'il-hist-list', reversed: true }, hist.map((a) => el('li', { class: a.attemptId === attempt.attemptId ? 'is-current' : '' },
    el('a', { href: resultHref(sid, meta.id, a.attemptId), 'aria-current': a.attemptId === attempt.attemptId ? 'page' : null },
      fmtDateTime(a.submittedAt), ' · ', a.status === 'scored' ? `${a.correctCount}/${a.maxScore} (${fmtPct(a.percentage)})` : 'chưa chấm', ' · ', fmtTime(a.durationSeconds))))) : null;

  return mountResult({
    root: o.root, scored, responses: attempt.responses || {}, flags: attempt.flags, notice: o.notice,
    annotations: { meta: sectionMeta(o.learner, meta, attempt.attemptId), fallback: attempt.annotations },
    parts: [{ section: meta.section, meta, questions, answers, result: scored ? attempt : null, audioUrl: o.audioUrl, scorerUrl: sec.scorerUrl }],
    back: { href: sectionHref(sid), label: 'Về danh sách đề' },
    titleParts: [`Cambridge ${meta.book}`, `Test ${meta.test}`, `Section ${meta.section}`], shortTitle: `C${meta.book} · T${meta.test} · S${meta.section}`,
    score: scored ? { main: `${attempt.correctCount}/${attempt.maxScore}`, sub: fmtPct(attempt.percentage), extra: el('p', { class: 'rs-time' }, 'Thời gian ', el('strong', {}, fmtTime(attempt.durationSeconds))) } : null,
    counts: scored ? tally(attempt) : null,
    pending: el('p', { class: 'ie-alert ie-alert-warn', role: 'note' }, 'Bài này chưa đủ dữ liệu đáp án để chấm nên chưa có điểm và không tính vào thống kê.'),
    actions: [
      el('a', { class: 'btn btn-sm btn-outline', 'data-act': 'again', href: practiceHref(sid, meta.id, '&new=1') }, 'Làm lại'),
      scored ? el('a', { class: 'btn btn-sm btn-ghost', 'data-act': 'notebook', href: '../../so-tay.html?khoa=ielts-listening&bai=' + encodeURIComponent(meta.id) }, 'Sổ tay câu sai') : null,
      next ? el('a', { class: 'btn btn-sm btn-ghost', 'data-act': 'next', href: practiceHref(sid, next.id) }, `Bài tiếp theo: Cambridge ${next.book} Test ${next.test}`) : null],
    panels: [{ id: 'info', title: 'Thông tin lượt làm', node: info }, histList ? { id: 'history', title: `Lịch sử làm bài (${hist.length} lượt trên thiết bị này)`, node: histList } : null].filter(Boolean),
  });
}
