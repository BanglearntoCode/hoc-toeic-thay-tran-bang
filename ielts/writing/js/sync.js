// Gửi bài IELTS Writing đã nộp tới giáo viên (Google Sheets, tab lớp K1–K5) bằng action riêng ielts_writing_submit.
// - Tách khỏi việc lưu: bài đã được lưu trên máy TRƯỚC khi vào hàng đợi; gửi lỗi không ảnh hưởng bản đã nộp.
// - Cờ riêng WRITING_CONFIG.SYNC_ENABLED (mặc định tắt); URL /exec dùng chung đọc từ assets/js/config.js.
// - Chỉ coi là đã gửi khi đọc được JSON {ok:true, attemptId:<đúng id>} (không no-cors).
// - Gửi lại dùng CÙNG attemptId (máy chủ chống ghi trùng), không tạo lần làm mới.
// - Payload KHÔNG gồm dàn ý, bài mẫu, bản nháp hay lịch sử cũ. Chế độ khách không gửi.
import { WRITING_CONFIG as CFG, writingSyncOn } from './config.js?v=20261220w3';
import { NS } from './store.js?v=20261220w3';
import { countWords } from './words.mjs?v=20261220w3';
import { createResultQueue } from '../../../assets/js/result-queue.mjs';

const queue = createResultQueue({
  prefix: NS + 'syncq:', idField: 'attemptId', flagOn: writingSyncOn,
  timeoutMs: CFG.SYNC_TIMEOUT_MS, maxTries: CFG.SYNC_MAX_TRIES, backoffMs: CFG.SYNC_BACKOFF_MS,
});

export const onSyncChange = (fn) => queue.onChange(fn);
export const startSync = () => queue.start();
export const retryNow = (id) => queue.retryNow(id);
export const syncActive = () => queue.active();

/** Payload tối thiểu từ bản chụp lần nộp (giá trị thực tế, số từ tự tính lại từ essay). */
export function buildPayload(a) {
  return {
    action: 'ielts_writing_submit', v: 1,
    attemptId: a.attemptId, parentAttemptId: a.parentAttemptId || null,
    studentId: a.studentId, name: a.name, classCode: a.classCode,
    skill: 'Writing', task: a.task, lessonId: a.lessonId, lessonTitle: a.lessonTitle,
    topic: a.topic, questionType: a.questionType, contentVersion: a.contentVersion,
    attemptNo: a.attemptNo, essay: a.essay, wordCount: countWords(a.essay),
    durationSec: Math.max(0, Math.round(a.durationSec || 0)), submittedAt: a.submittedAt, status: 'pending_review',
  };
}

/** Đưa MỘT lần nộp mới vào hàng đợi (await: mục đã ghi localStorage khi trả về). */
export async function enqueueAttempt(a) {
  if (!a || a.guest) return { state: 'guest' };
  if (a.essay.length > CFG.ESSAY_MAX_CHARS) return { state: 'too_long' };
  try { return await queue.enqueue(buildPayload(a)); } catch (e) { return { state: 'off' }; }
}

/** Trạng thái gửi của một lần nộp (đọc hàng đợi + thông tin lúc nộp). */
export function syncStateOf(a) {
  if (a.guest) return { state: 'guest' };
  const st = queue.state(a.attemptId);
  if (st.state !== 'none') return st;
  return { state: a.essay.length > CFG.ESSAY_MAX_CHARS ? 'too_long' : 'off' };
}
export const isDelivered = (st) => st && st.state === 'confirmed';

export function syncLabel(st) {
  switch (st && st.state) {
    case 'pending': case 'sending': return { cls: 'is-pending', text: 'Đã lưu trên thiết bị · Đang gửi tới giáo viên…' };
    case 'confirmed': return { cls: 'is-ok', text: 'Giáo viên đã nhận bài' + (st.duplicate ? ' (đã có từ trước)' : '') };
    case 'error': return { cls: 'is-warn', text: 'Đã lưu trên thiết bị · Chưa gửi tới giáo viên (' + (st.lastError || 'lỗi') + '), sẽ tự thử lại', retry: true };
    case 'failed': return { cls: 'is-error', text: 'Đã lưu trên thiết bị · Chưa gửi tới giáo viên (' + (st.lastError || 'lỗi') + ')', retry: true };
    case 'guest': return { cls: 'is-local', text: 'Chế độ khách: chỉ lưu trên thiết bị này, không gửi tới giáo viên' };
    case 'too_long': return { cls: 'is-error', text: 'Đã lưu trên thiết bị · Bài dài quá ' + CFG.ESSAY_MAX_CHARS.toLocaleString('vi-VN') + ' ký tự nên chưa gửi được. Hãy tải .txt gửi giáo viên' };
    default: return { cls: 'is-local', text: 'Đã lưu trên thiết bị, chưa gửi tới giáo viên' };
  }
}
