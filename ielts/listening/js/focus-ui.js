// Cầu nối giữa các trang IELTS Listening (ES module) và khung giao diện tập trung dùng chung với TOEIC Listening
// (assets/js/listening/listening-ui.js là script thường, tạo window.ListeningUI).
import '../../../assets/js/listening/listening-ui.js?v=20261222a';

export const LS = window.ListeningUI;

// Trang HTML cũ còn trong bộ nhớ đệm có thể chưa có thẻ CSS này: tự nạp để không vỡ bố cục.
if (!document.querySelector('link[href*="listening-ui.css"]')) {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('../../../assets/css/listening-ui.css?v=20261222e', import.meta.url).href;
  document.head.append(l);
}

/** Các khối của một câu, từ rộng tới hẹp: [đề bài của nhóm → câu, dòng/ô chứa câu, chính ô trả lời]. */
export function questionBlocks(node) {
  const gap = node.closest('.il-choice, .il-gap') || node;
  const row = node.closest('.il-choice, .il-qrow, .il-b-bullet, .il-b-para, .il-flow-step, tr') || gap;
  const group = node.closest('.il-group'), head = group && group.querySelector('.il-group-head');
  return [head ? { from: head, to: row } : null, row, gap];
}
/** Đưa câu vào vùng nhìn thấy rồi đặt con trỏ (không cuộn lần hai). Không đụng tới audio. */
export function jumpToQuestion(node, { focus = true } = {}) {
  if (!node) return;
  LS.scrollQuestionIntoVisibleArea(questionBlocks(node));
  if (focus) node.focus({ preventScroll: true });
}
