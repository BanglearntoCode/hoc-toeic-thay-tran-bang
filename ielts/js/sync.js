// Gửi kết quả IELTS Reading lên Google Sheets (tab lớp K1–K5) qua CÙNG Web App /exec của website.
// - Cờ riêng IELTS_CONFIG.SYNC_ENABLED (mặc định tắt); URL đọc từ assets/js/config.js (chỉ đọc). URL trống → không gửi.
// - Chỉ lần nộp MỚI sau khi bật mới vào hàng đợi; lịch sử cũ không tự gửi.
// - Chỉ coi là đã lưu khi đọc được phản hồi JSON {ok:true, attemptId:<đúng id>} (không chấp nhận opaque/no-cors).
// - Hàng đợi riêng theo attemptId (ttb:ielts:v2:syncq:), thử lại có giới hạn, cùng attemptId để máy chủ chống trùng.
// - Payload KHÔNG gồm câu trả lời, ghi chú, highlight hay văn bản bài đọc (câu trả lời vẫn giữ trên máy để chữa bài).
import { IELTS_CONFIG as CFG, syncFlagOn } from './config.js';
import * as S from './store.js';
import { createResultQueue, queueLabel } from '../../assets/js/result-queue.mjs';

const queue = createResultQueue({
  prefix: S.PREFIX + 'syncq:', idField: 'attemptId', flagOn: syncFlagOn,
  timeoutMs: CFG.SYNC_TIMEOUT_MS, maxTries: CFG.SYNC_MAX_TRIES, backoffMs: CFG.SYNC_BACKOFF_MS,
});

export const onSyncChange = (fn) => queue.onChange(fn);

/** Số passage từ id "passage-1" → 1 (để trống nếu không nhận ra). */
const passageNo = (id) => { const m = /^passage-([1-3])$/.exec(String(id || '')); return m ? Number(m[1]) : null; };

/**
 * Payload tối thiểu cho action ielts_submit (skill reading). Dùng cho lần làm cả bài (kind 'full')
 * và lần luyện lại câu sai (kind 'retry': mẫu số = số câu luyện lại, chế độ "retry", không ghi đè điểm toàn bài).
 */
export function buildPayload(attempt) {
  const rows = attempt.result.rows;
  const nums = (pred) => rows.filter(pred).map((r) => r.number).sort((a, b) => a - b);
  return {
    action: 'ielts_submit', v: 3,
    attemptId: attempt.attemptId, submittedAt: attempt.submittedAt,
    name: attempt.name, classCode: attempt.classCode,
    skill: 'reading', status: 'scored',
    passage: passageNo(attempt.passageId), lessonId: attempt.lessonId, lessonTitle: attempt.lessonTitle,
    // Passage 2/3 (đề Cambridge) có Book/Test; Passage 1 không có nên payload giữ nguyên như cũ.
    ...(Number.isInteger(attempt.book) ? { book: attempt.book } : {}), ...(Number.isInteger(attempt.test) ? { test: attempt.test } : {}),
    mode: attempt.kind === 'retry' ? 'retry' : attempt.mode, attemptNo: attempt.attemptNo || null,
    correct: attempt.result.correct, total: attempt.result.total, durationSec: Math.max(0, Math.round(attempt.durationSec || 0)),
    wrongNumbers: nums((r) => r.status === 'incorrect' || r.status === 'over_limit'),
    blankNumbers: nums((r) => r.status === 'blank'),
  };
}

export const syncEnabled = () => syncFlagOn();

/** Trạng thái hiển thị cho một lần nộp. */
export function syncState(attemptId) {
  const st = queue.state(attemptId);
  return st.state === 'none' ? { state: 'local' } : st;
}

/** Đưa một lần nộp mới (cả bài hoặc luyện lại câu sai) vào hàng đợi rồi gửi ngay. */
export async function enqueue(attempt) {
  if (!attempt || !attempt.result || (attempt.kind !== 'full' && attempt.kind !== 'retry')) return { state: 'local' };
  try { return await queue.enqueue(buildPayload(attempt)); }
  catch (e) { return { state: 'local' }; }
}

export const flush = () => queue.flush();
export const retryNow = (attemptId) => queue.retryNow(attemptId);
export const startSync = () => queue.start();

export function syncLabel(st) {
  return queueLabel(st, { off: 'Đã lưu trên thiết bị' });
}
