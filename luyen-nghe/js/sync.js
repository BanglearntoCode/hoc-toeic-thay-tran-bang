// Bộ gửi kết quả của khóa Luyện nghe, TÁCH khỏi việc chấm (chấm luôn chạy trên trình duyệt bằng grade.mjs).
// - Tắt mặc định (LN_CONFIG.SYNC_ENABLED). Gửi bằng action listening_a1_b2_submit tới CÙNG Web App /exec của website
//   (URL chỉ đọc từ assets/js/config.js). Cờ tắt hoặc URL trống → chỉ lưu trên thiết bị, không tạo request.
// - Quyền gửi NHẬT KÝ LUYỆN TẬP: mọi bài đang được phép làm (lessonAccess().playable: practiceEnabled + có audio),
//   gồm auto_matched và supplement. Không đòi officialScoring/verified; hai cờ đó chỉ quyết định cột "Loại điểm".
// - Mỗi lần nộp (cả bài "full" hoặc luyện câu sai "wrong") có submissionId riêng = một dòng; gửi lại giữ nguyên id.
// - Lỗi mạng không chặn học sinh xem điểm; tự thử lại có giới hạn; có nút Gửi lại.
// - Không gửi câu trả lời, transcript, audio: chỉ số đúng/tổng và nhãn câu sai / bỏ trống (giống giao diện).
import { LN_CONFIG as CFG, syncConfigured, lessonAccess } from './config.js?v=20261220u';
import * as S from './store.js?v=20261220u';
import { createResultQueue, queueLabel } from '../../assets/js/result-queue.mjs';

const queue = createResultQueue({
  prefix: S.SYNC_PREFIX, idField: 'submissionId', flagOn: syncConfigured,
  timeoutMs: CFG.SYNC_TIMEOUT_MS, maxTries: CFG.SYNC_MAX_TRIES, backoffMs: CFG.SYNC_BACKOFF_MS,
});

/** Bài này có được GỬI kết quả luyện tập không (cờ bật + bài đang được phép làm). Chưa xét URL. */
export const canSend = (lessonMeta) => syncConfigured() && !!lessonMeta && lessonAccess(lessonMeta).playable === true;

const pad2 = (n) => String(n).padStart(2, '0');
/** Nhãn câu giống giao diện: "3" khi bài một phần; "G2-Q03" (Phần 2 · Câu 3) khi bài nhiều phần. */
export function itemLabels(lesson) {
  const many = lesson.groups.length > 1;
  const map = new Map();
  lesson.groups.forEach((g, gi) => g.questions.forEach((q) => { map.set(q.id, many ? `G${gi + 1}-Q${pad2(q.number)}` : String(q.number)); }));
  return map;
}

/**
 * Payload listening_a1_b2_submit. a = lần nộp đã lưu (chụp họ tên + lớp TẠI THỜI ĐIỂM NỘP).
 * ctx = { lesson, meta, unit }. Câu bỏ trống KHÔNG tính hai lần: wrongLabels chỉ gồm câu có trả lời nhưng sai.
 */
export function buildPayload(a, ctx) {
  const labels = itemLabels(ctx.lesson);
  const blankSet = new Set(a.blankIds || []);
  const lab = (id) => labels.get(id) || null;
  const wrongLabels = (a.wrongIds || []).filter((id) => !blankSet.has(id)).map(lab);
  const blankLabels = (a.blankIds || []).filter((id) => (a.wrongIds || []).includes(id)).map(lab);
  if (wrongLabels.includes(null) || blankLabels.includes(null)) return null;
  const meta = ctx.meta || {};
  return {
    action: 'listening_a1_b2_submit', v: 2,
    submissionId: a.submissionId, submittedAt: a.submittedAt,
    name: a.name, classCode: a.classCode,
    level: a.level, unitId: a.unitId, unitNumber: ctx.unit && Number.isInteger(ctx.unit.number) ? ctx.unit.number : null,
    lessonId: a.lessonId, lessonTitle: ctx.lesson.titleVi || meta.titleVi || '', version: a.version,
    mode: a.mode, attempt: a.attemptNo,
    correct: a.correct, total: a.total,
    wrongLabels, blankLabels,
    durationSec: a.durationSec, playCount: a.playCount,
    mappingStatus: meta.mappingStatus || a.mappingStatus || '', officialScoring: meta.officialScoring === true,
  };
}

/** Trạng thái hiển thị dưới bảng điểm. */
export function syncState(submissionId, lessonMeta) {
  if (!canSend(lessonMeta)) return { state: 'off' };
  const st = queue.state(submissionId);
  return st.state === 'none' ? { state: 'local' } : st;
}

/** Đưa lần nộp vừa chấm vào hàng đợi (PHẢI await trước khi chuyển màn hình). */
export async function enqueue(attempt, ctx) {
  if (!ctx || !canSend(ctx.meta)) return { state: 'off' };
  const payload = buildPayload(attempt, ctx);
  if (!payload) return { state: 'local' };
  try { return await queue.enqueue(payload); }
  catch (e) { return { state: 'local' }; }
}

export const onSync = (fn) => queue.onChange(fn);
export const flush = () => queue.flush();
export const retryNow = (id) => queue.retryNow(id);
/** Gửi tiếp các lần nộp còn chờ; listener 'online' chỉ gắn một lần. */
export const startSync = () => queue.start();

export function syncLabel(st) {
  switch (st.state) {
    case 'off': return 'Đã lưu trên máy này. Khóa này chưa bật gửi điểm cho giáo viên.';
    case 'local': return 'Đã lưu trên máy này.';
    default: return queueLabel(st).text + '.';
  }
}
