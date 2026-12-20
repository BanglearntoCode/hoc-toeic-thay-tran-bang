// Bộ gửi điểm của khóa Luyện nghe, TÁCH khỏi việc chấm (chấm luôn chạy trên trình duyệt bằng grade.mjs).
// - Tắt mặc định. Chỉ gửi khi config.js có SYNC_ENABLED = true + SYNC_ENDPOINT riêng VÀ bài có officialScoring === true, mappingStatus "verified".
// - Chưa cấu hình → chỉ lưu trên thiết bị, không gọi endpoint của khóa khác.
// - Mỗi lần nộp có submissionId duy nhất; hàng đợi theo submissionId để chống gửi trùng, máy chủ cũng nên chống trùng theo id này.
// - Lỗi mạng không chặn học sinh xem điểm; tự thử lại có giới hạn.
import { LN_CONFIG as CFG, syncConfigured } from './config.js?v=20261220a';
import * as S from './store.js?v=20261220a';

const qkey = (id) => S.SYNC_PREFIX + id;

// Chỉ bài đã được giáo viên duyệt cho chấm chính thức: officialScoring === true VÀ mappingStatus === "verified".
export const canSend = (lessonMeta) => syncConfigured() && !!lessonMeta && lessonMeta.officialScoring === true && lessonMeta.mappingStatus === 'verified';

export function buildPayload(a) {
  return {
    action: 'listening_a1_b2_submit',
    submissionId: a.submissionId, submittedAt: a.submittedAt,
    name: a.name, classCode: a.classCode,
    level: a.level, unitId: a.unitId, lessonId: a.lessonId, version: a.version,
    attempt: a.attemptNo, correct: a.correct, total: a.total, score: a.score,
    wrongIds: a.wrongIds, durationSec: a.durationSec, playCount: a.playCount, mode: a.mode,
  };
}

/** Trạng thái hiển thị dưới bảng điểm. */
export function syncState(submissionId, lessonMeta) {
  if (!syncConfigured()) return { state: 'off' };
  if (!canSend(lessonMeta)) return { state: 'practice' };
  return S.readJSON(qkey(submissionId)) || { state: 'local' };
}

export function enqueue(attempt, lessonMeta) {
  if (!canSend(lessonMeta)) return syncState(attempt.submissionId, lessonMeta);
  if (S.readJSON(qkey(attempt.submissionId))) return S.readJSON(qkey(attempt.submissionId)); // đã có: không thêm lần nữa
  const item = { state: 'pending', tries: 0, nextAt: 0, payload: buildPayload(attempt) };
  S.writeJSON(qkey(attempt.submissionId), item);
  setTimeout(flush, 0);
  return item;
}

const listeners = new Set();
export const onSync = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (id, st) => listeners.forEach((fn) => { try { fn(id, st); } catch (e) { /* bỏ qua */ } });

let flushing = false, timer = 0;
export async function flush() {
  if (!syncConfigured() || flushing) return;
  flushing = true;
  try {
    await S.withLock('sync', async () => {
      for (const k of S.keys(S.SYNC_PREFIX)) {
        const item = S.readJSON(k);
        if (!item || item.state === 'confirmed' || item.state === 'failed') continue;
        if (item.nextAt && Date.now() < item.nextAt) continue;
        if (navigator.onLine === false) { item.state = 'error'; item.lastError = 'Đang ngoại tuyến'; S.writeJSON(k, item); emit(item.payload.submissionId, item); continue; }
        await sendOne(k, item);
      }
    });
  } finally { flushing = false; schedule(); }
}

async function sendOne(k, item) {
  const id = item.payload.submissionId;
  item.state = 'sending'; item.tries += 1; S.writeJSON(k, item); emit(id, item);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), CFG.SYNC_TIMEOUT_MS);
  let data = null, err = '';
  try {
    const res = await fetch(CFG.SYNC_ENDPOINT, { method: 'POST', mode: 'cors', credentials: 'omit', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(item.payload), signal: ctrl.signal });
    if (!res.ok) err = 'Máy chủ trả về lỗi ' + res.status;
    else { try { data = await res.json(); } catch (e) { err = 'Phản hồi không phải JSON'; } }
  } catch (e) { err = e.name === 'AbortError' ? 'Hết thời gian chờ' : 'Không kết nối được máy chủ'; }
  finally { clearTimeout(t); }
  if (!err && data && data.ok === true && data.submissionId === id) {
    Object.assign(item, { state: 'confirmed', confirmedAt: new Date().toISOString(), duplicate: !!data.duplicate, lastError: '' });
  } else {
    item.lastError = err || (data && data.error ? String(data.error).slice(0, 80) : 'Máy chủ chưa xác nhận');
    const permanent = data && data.ok === false && data.retry === false;
    if (permanent || item.tries >= CFG.SYNC_MAX_TRIES) item.state = 'failed';
    else { item.state = 'error'; item.nextAt = Date.now() + CFG.SYNC_BACKOFF_MS * 2 ** (item.tries - 1); }
  }
  S.writeJSON(k, item); emit(id, item);
}

function schedule() {
  clearTimeout(timer);
  const due = S.keys(S.SYNC_PREFIX).map((k) => S.readJSON(k)).filter((x) => x && x.state === 'error').map((x) => x.nextAt || 0);
  if (due.length) timer = setTimeout(flush, Math.max(1000, Math.min(...due) - Date.now()));
}

export function startSync() {
  if (!syncConfigured()) return;
  window.addEventListener('online', () => flush());
  flush();
}

export function syncLabel(st) {
  switch (st.state) {
    case 'off': return 'Đã lưu trên máy này. Khóa này chưa bật gửi điểm cho giáo viên.';
    case 'practice': return 'Đã lưu trên máy này. Đây là bài luyện tập (chưa được giáo viên duyệt cho chấm chính thức) nên không gửi điểm.';
    case 'pending': case 'sending': return 'Đã lưu trên máy này · Đang gửi điểm cho giáo viên…';
    case 'confirmed': return 'Đã lưu trên máy này · Giáo viên đã nhận điểm' + (st.duplicate ? ' (đã có từ trước)' : '') + '.';
    case 'error': return 'Đã lưu trên máy này · Chưa gửi được (' + (st.lastError || 'lỗi') + '), sẽ tự thử lại.';
    case 'failed': return 'Đã lưu trên máy này · Gửi điểm thất bại (' + (st.lastError || 'lỗi') + ').';
    default: return 'Đã lưu trên máy này.';
  }
}
