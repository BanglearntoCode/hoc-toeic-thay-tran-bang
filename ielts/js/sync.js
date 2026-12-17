// Gửi kết quả IELTS lên Google Sheets qua Apps Script RIÊNG của IELTS. Tách hoàn toàn khỏi hệ thống gửi điểm cũ.
// - Mặc định tắt (config.js). Chưa cấu hình → chỉ "Đã lưu trên thiết bị", không gửi gì.
// - Chỉ lần nộp MỚI sau khi bật mới vào hàng đợi; lịch sử cũ không tự gửi.
// - Chỉ coi là đã lưu khi đọc được phản hồi JSON {ok:true, attemptId:<đúng id>} (không chấp nhận opaque/no-cors).
// - Hàng đợi riêng theo attemptId, thử lại có giới hạn và khoảng nghỉ, cùng attemptId để máy chủ chống trùng.
import { IELTS_CONFIG as CFG, syncConfigured } from './config.js';
import * as S from './store.js';

const QKEY = (id) => S.PREFIX + 'syncq:' + id;
const listeners = new Set();
export const onSyncChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (id, st) => listeners.forEach((fn) => { try { fn(id, st); } catch (e) { /* bỏ qua */ } });

/** Payload tối thiểu: không gồm ghi chú, highlight hay văn bản bài đọc. */
export function buildPayload(attempt, lesson) {
  const byId = {};
  lesson.questionGroups.forEach((g) => g.questions.forEach((q) => { byId[q.id] = q.number; }));
  const answers = {};
  for (const r of attempt.result.rows) answers[String(r.number)] = String(attempt.answers[r.id] || '').slice(0, 100);
  return {
    action: 'ielts_submit', v: 2,
    attemptId: attempt.attemptId, revision: attempt.revision,
    submittedAt: attempt.submittedAt,
    name: attempt.name, classCode: attempt.classCode,
    skill: 'reading', passage: attempt.passageId, lessonId: attempt.lessonId, lessonTitle: attempt.lessonTitle,
    mode: attempt.mode, attemptNo: attempt.attemptNo,
    correct: attempt.result.correct, total: attempt.result.total, durationSec: Math.round(attempt.durationSec || 0),
    wrongNumbers: attempt.result.rows.filter((r) => r.status === 'incorrect' || r.status === 'over_limit').map((r) => r.number),
    blankNumbers: attempt.result.rows.filter((r) => r.status === 'blank').map((r) => r.number),
    answers,
  };
}

export const syncEnabled = () => syncConfigured();

/** Trạng thái hiển thị cho một lần nộp. */
export function syncState(attemptId) {
  const q = S.readJSON(QKEY(attemptId));
  if (!q) return { state: 'local' };
  return q;
}

/** Đưa một lần nộp mới vào hàng đợi (chỉ khi đã bật) rồi gửi ngay, không chặn giao diện. */
export function enqueue(attempt, lesson) {
  if (!syncEnabled() || attempt.kind !== 'full') return { state: 'local' };
  const item = { state: 'pending', tries: 0, nextAt: 0, createdAt: new Date().toISOString(), payload: buildPayload(attempt, lesson) };
  const w = S.writeJSON(QKEY(attempt.attemptId), item);
  if (!w.ok) item.unsaved = true;
  setTimeout(() => flush(), 0);
  return item;
}

let flushing = false;
let timer = 0;
/** Gửi các mục đến hạn. Gọi khi tải trang, khi có mạng trở lại, sau mỗi lần nộp. */
export async function flush() {
  if (!syncEnabled() || flushing) return;
  flushing = true;
  try {
    for (const k of S.keys(S.PREFIX + 'syncq:')) {
      const item = S.readJSON(k);
      if (!item || item.state === 'confirmed' || item.state === 'failed') continue;
      if (item.nextAt && Date.now() < item.nextAt) continue;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { item.state = 'error'; item.lastError = 'Đang ngoại tuyến'; S.writeJSON(k, item); emit(item.payload.attemptId, item); continue; }
      await sendOne(k, item);
    }
  } finally { flushing = false; schedule(); }
}

async function sendOne(k, item) {
  const id = item.payload.attemptId;
  item.state = 'sending'; item.tries += 1; S.writeJSON(k, item); emit(id, item);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), CFG.SYNC_TIMEOUT_MS);
  let data = null, err = '';
  try {
    const res = await fetch(CFG.SYNC_ENDPOINT, {
      method: 'POST', mode: 'cors', credentials: 'omit', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // yêu cầu "simple", tránh preflight với Apps Script
      body: JSON.stringify(item.payload), signal: ctrl.signal,
    });
    if (res.type === 'opaque' || res.type === 'opaqueredirect') err = 'Phản hồi không đọc được (CORS)';
    else if (!res.ok) err = 'Máy chủ trả về lỗi ' + res.status;
    else { try { data = await res.json(); } catch (e) { err = 'Phản hồi không phải JSON'; } }
  } catch (e) { err = e.name === 'AbortError' ? 'Hết thời gian chờ' : 'Không kết nối được máy chủ'; }
  finally { clearTimeout(t); }

  if (!err && data && data.ok === true && data.attemptId === id) {
    Object.assign(item, { state: 'confirmed', confirmedAt: new Date().toISOString(), duplicate: !!data.duplicate, lastError: '' });
    delete item.payload.answers; // đã lưu trên Sheets: không cần giữ bản sao câu trả lời trong hàng đợi
  } else {
    if (!err) err = (data && data.error) ? String(data.error).slice(0, 80) : 'Máy chủ chưa xác nhận';
    const permanent = data && data.ok === false && data.retry === false; // máy chủ từ chối dữ liệu (lớp không hợp lệ…)
    item.lastError = err;
    if (permanent || item.tries >= CFG.SYNC_MAX_TRIES) item.state = 'failed';
    else { item.state = 'error'; item.nextAt = Date.now() + CFG.SYNC_BACKOFF_MS * 2 ** (item.tries - 1); }
  }
  S.writeJSON(k, item); emit(id, item);
}

function schedule() {
  clearTimeout(timer);
  const due = S.keys(S.PREFIX + 'syncq:').map((k) => S.readJSON(k)).filter((x) => x && x.state === 'error').map((x) => x.nextAt || 0);
  if (!due.length) return;
  timer = setTimeout(() => flush(), Math.max(1000, Math.min(...due) - Date.now()));
}

/** Học sinh bấm "Gửi lại" sau khi đã hết lượt tự thử lại: cấp thêm một vòng thử với CÙNG attemptId. */
export function retryNow(attemptId) {
  const k = QKEY(attemptId), item = S.readJSON(k);
  if (!item || item.state === 'confirmed') return;
  Object.assign(item, { state: 'error', tries: Math.min(item.tries, CFG.SYNC_MAX_TRIES - 1), nextAt: 0 });
  S.writeJSON(k, item); flush();
}

let started = false;
export function startSync() {
  if (started || !syncEnabled()) return;
  started = true;
  window.addEventListener('online', () => flush());
  flush();
}

export function syncLabel(st) {
  switch (st.state) {
    case 'pending': case 'sending': return { cls: 'is-pending', text: 'Đã lưu trên thiết bị · Đang gửi lên Google Sheets…' };
    case 'confirmed': return { cls: 'is-ok', text: 'Đã lưu trên thiết bị · Google Sheets đã xác nhận' + (st.duplicate ? ' (đã có từ trước)' : '') };
    case 'error': return { cls: 'is-warn', text: 'Đã lưu trên thiết bị · Chưa gửi được (' + (st.lastError || 'lỗi') + '), sẽ tự thử lại' };
    case 'failed': return { cls: 'is-error', text: 'Đã lưu trên thiết bị · Gửi lên Google Sheets thất bại (' + (st.lastError || 'lỗi') + ')' };
    default: return { cls: 'is-local', text: 'Đã lưu trên thiết bị' };
  }
}
