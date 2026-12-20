// Gửi kết quả IELTS Listening lên Google Sheets (tab lớp K1–K5, chung với IELTS Reading, cột Kỹ năng = Listening).
// - action ielts_submit, skill listening, CÙNG Web App /exec của website (URL chỉ đọc từ assets/js/config.js).
// - Cờ riêng LISTENING_CONFIG.SYNC.ENABLED (mặc định tắt). Tắt hoặc URL trống → không tạo request nào.
// - Chỉ lượt ĐÃ CHẤM (status "scored"); bài needs_review không gửi, không ghi thành 0.
// - Chế độ khách (chưa có hồ sơ) → chỉ lưu tại máy, không gửi dòng rỗng.
// - attemptId là chính id sinh lúc nộp; hàng đợi riêng ieltsListening:v1:syncq:<attemptId>, được ghi TRƯỚC khi chuyển trang.
// - Không gửi câu trả lời, đề, transcript hay audio: chỉ số câu đúng/tổng và số thứ tự câu sai / bỏ trống.
import { LISTENING_CONFIG as CFG } from './config.js';
import { questionStates } from './scoring.js';
import { createResultQueue, queueLabel } from '../../../assets/js/result-queue.mjs';

const flagOn = () => CFG.SYNC.ENABLED === true;
const queue = createResultQueue({
  prefix: CFG.STORAGE_PREFIX + 'syncq:', idField: 'attemptId', flagOn,
  timeoutMs: CFG.SYNC.TIMEOUT_MS, maxTries: CFG.SYNC.MAX_TRIES, backoffMs: CFG.SYNC.BACKOFF_MS,
});

export const syncFlagOn = flagOn;
/** Promise<boolean>: cờ bật VÀ có URL /exec dùng chung. */
export const syncActive = () => queue.active();
export const onSyncChange = (fn) => queue.onChange(fn);
export const startSync = () => queue.start();
/** Gửi ngay các mục đang chờ (dùng khi ở lại trang, không chuyển sang trang kết quả). */
export const flushNow = () => queue.flush();
export const retryNow = (id) => queue.retryNow(id);

/**
 * Số câu sai / bỏ trống theo SỐ CÂU CỦA ĐỀ (Section 2 là 11–20…), suy từ kết quả chấm giống bảng chữa bài.
 * Nhóm chọn nhiều đáp án: theo số lượng đúng (không phụ thuộc thứ tự), như thanh điều hướng.
 * Trả về null nếu tổng đúng + sai + trống không khớp điểm tối đa (không gửi số liệu sai).
 */
export function numbersOf(questions, attempt) {
  const st = questionStates(questions, attempt);
  const wrong = [], blank = [];
  let correct = 0;
  for (const [n, s] of st) { if (s === 'wrong') wrong.push(n); else if (s === 'blank') blank.push(n); else if (s === 'correct') correct++; }
  wrong.sort((a, b) => a - b); blank.sort((a, b) => a - b);
  if (correct !== attempt.correctCount || correct + wrong.length + blank.length !== attempt.maxScore) return null;
  return { wrong, blank };
}

/** Payload ielts_submit (skill listening). learner = hồ sơ TẠI THỜI ĐIỂM NỘP. */
export function buildPayload(attempt, learner, questions) {
  const nums = numbersOf(questions, attempt);
  if (!nums) return null;
  return {
    action: 'ielts_submit', v: 3,
    attemptId: attempt.attemptId, submittedAt: attempt.submittedAt,
    name: learner.name, classCode: learner.classCode,
    skill: 'listening', status: 'scored', mode: 'practice', attemptNo: attempt.attemptNo || null,
    testId: attempt.testId, title: attempt.title || '', book: attempt.book, test: attempt.test, section: attempt.section,
    correct: attempt.correctCount, total: attempt.maxScore, durationSec: Math.max(0, Math.round(attempt.durationSeconds || 0)),
    wrongNumbers: nums.wrong, blankNumbers: nums.blank,
  };
}

/**
 * Đưa lần nộp vừa chấm vào hàng đợi. PHẢI await trước location.replace.
 * Trả về trạng thái: {state:'guest'|'off'|'not_scored'|'invalid'} hoặc mục hàng đợi.
 */
export async function enqueueAttempt(attempt, learner, questions, { send = false } = {}) {
  if (!attempt || attempt.status !== 'scored') return { state: 'not_scored' };
  if (!learner || learner.guest || !learner.name || !learner.classCode) return { state: 'guest' };
  if (!flagOn()) return { state: 'off' };
  const payload = buildPayload(attempt, learner, questions);
  if (!payload) return { state: 'invalid' };
  // Trang làm bài chuyển ngay sang trang kết quả: chỉ ghi hàng đợi, trang kết quả (startSync) mới gửi.
  try { return await queue.enqueue(payload, { send: !!send }); }
  catch (e) { return { state: 'off' }; }
}

/** Trạng thái hiển thị của một lần nộp đã lưu. */
export function syncState(attemptId, learner) {
  const st = queue.state(attemptId);
  if (st.state !== 'none') return st;
  if (learner && learner.guest) return { state: 'guest' };
  return { state: 'local' };
}

export function syncLabel(st) {
  if (st.state === 'guest') return { cls: 'is-local', text: 'Chế độ khách: kết quả chỉ lưu trên máy này, không gửi cho giáo viên.' };
  return queueLabel(st, { off: 'Đã lưu trên thiết bị' });
}
