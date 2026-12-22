// Trang kết quả: result.html?s=<section>&t=<testId>[&a=<attemptId>] – không có a thì mở lần nộp gần nhất.
import { el } from '../../js/ui.js';
import { loadTest, loadAnswers, DataError } from './data-loader.js';
import * as PS from './progress-storage.js';
import { renderResult } from './result-renderer.js?v=20261222a';
import { guard, qp, sectionHref, practiceHref, bookLabel } from './common.js';
import * as Sync from './result-sync.js';
import { LS } from './focus-ui.js';

const root = document.getElementById('il-root');

async function page() {
  const sid = qp('s'), tid = qp('t'), aid = new URLSearchParams(location.search).get('a') || '';
  if (!sid || !tid) throw new DataError('Đường dẫn kết quả không hợp lệ.');
  const T = await loadTest(sid, tid);
  const { meta, questions, section } = T;
  document.title = `Kết quả ${bookLabel(meta.book)} Test ${meta.test} – IELTS Listening ${section.title}`;
  const crumbSec = document.getElementById('il-crumb-section');
  if (crumbSec) { crumbSec.textContent = section.title; crumbSec.setAttribute('href', sectionHref(sid)); }
  const learner = PS.currentLearner();
  const history = PS.getHistory(learner, meta.id);
  const attempt = (aid && history.find((a) => a.attemptId === aid)) || (!aid ? history[history.length - 1] : null);
  if (!attempt) {
    root.replaceChildren(el('div', { class: 'ie-card' },
      el('p', { class: 'ie-error-title' }, 'Không tìm thấy kết quả này trên thiết bị'),
      el('p', {}, learner.guest ? 'Kết quả được lưu trên trình duyệt đã làm bài.' : `Kết quả được lưu theo hồ sơ học sinh trên trình duyệt đã làm bài (đang dùng hồ sơ ${learner.name}).`),
      el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn', href: practiceHref(sid, meta.id) }, 'Làm bài này'), el('a', { class: 'btn btn-ghost', href: sectionHref(sid) }, 'Về danh sách đề'))));
    return;
  }
  const answers = await loadAnswers(meta);    // đáp án chỉ tải khi xem kết quả
  Sync.startSync();                           // tiếp tục gửi lần nộp vừa xếp hàng ở trang làm bài (nếu đã bật)
  const notice = attempt.status === 'scored' ? syncStatusEl(attempt.attemptId, learner) : null;
  root.replaceChildren(renderResult({ sec: T, meta, questions, answers, attempt, audioUrl: T.audioUrl, history, notice }));
  if (location.hash === '#il-review') LS.scrollQuestionIntoVisibleArea(document.getElementById('il-review'), { smooth: false });
}

/** Trạng thái gửi kết quả của lần nộp đang xem: đã gửi / đang chờ / chỉ lưu máy / lỗi (có nút Gửi lại). */
function syncStatusEl(attemptId, learner) {
  const p = el('p', { class: 'ie-sync', role: 'status' });
  const paint = () => {
    const st = Sync.syncState(attemptId, learner), lab = Sync.syncLabel(st);
    p.className = 'ie-sync ' + lab.cls;
    p.replaceChildren(lab.text, st.state === 'failed' || st.state === 'error'
      ? el('button', { type: 'button', class: 'ie-linkbtn', onclick: () => Sync.retryNow(attemptId) }, ' Gửi lại') : '');
  };
  paint();
  Sync.onSyncChange((id) => { if (id === attemptId) paint(); });
  return p;
}

guard(root, page);
