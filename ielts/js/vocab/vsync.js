// Gửi báo cáo tổng hợp một phiên từ vựng lên tab Vocabulary_Progress (chỉ khi chủ dự án đã cấu hình riêng).
// Hàng đợi riêng ttb:ielts:v2:vsyncq:<sessionId>, thử lại có giới hạn, cùng sessionId để máy chủ chống trùng.
// Chỉ coi là đã lưu khi đọc được JSON {ok:true, sessionId:<đúng id>}.
import { VOCAB_CONFIG as CFG, vocabSyncConfigured } from './config.js';
import * as S from '../store.js';

const QP = S.PREFIX + 'vsyncq:';
export const enabled = () => vocabSyncConfigured();

export function buildPayload(profile, s) {
  const r = s.report || {};
  return {
    action: 'ielts_vocab_progress', v: 3, sessionId: s.sessionId, at: s.finishedAt || new Date().toISOString(),
    name: profile.name, classCode: profile.classCode, lessonId: s.lessonId, mode: s.mode,
    studied: r.studied | 0, total: r.total | 0, score: r.score == null ? '' : r.score | 0,
    remembered: r.remembered | 0, needReview: r.needReview | 0, durationSec: Math.max(0, Math.round(r.durationSec || 0)),
  };
}

export function enqueue(profile, s) {
  if (!enabled()) return { state: 'local' };
  const k = QP + s.sessionId;
  if (S.readJSON(k)) return S.readJSON(k);
  const item = { state: 'pending', tries: 0, nextAt: 0, payload: buildPayload(profile, s) };
  S.writeJSON(k, item);
  setTimeout(flush, 0);
  return item;
}
export const stateOf = (sessionId) => S.readJSON(QP + sessionId) || { state: 'local' };

let busy = false, timer = 0;
export async function flush() {
  if (!enabled() || busy) return;
  busy = true;
  try {
    for (const k of S.keys(QP)) {
      const it = S.readJSON(k);
      if (!it || it.state === 'confirmed' || it.state === 'failed' || (it.nextAt && Date.now() < it.nextAt)) continue;
      if (navigator.onLine === false) { it.state = 'error'; it.lastError = 'Đang ngoại tuyến'; it.nextAt = Date.now() + CFG.SYNC_BACKOFF_MS; S.writeJSON(k, it); continue; }
      await sendOne(k, it);
    }
  } finally { busy = false; schedule(); }
}
async function sendOne(k, it) {
  it.state = 'sending'; it.tries++; S.writeJSON(k, it);
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), CFG.SYNC_TIMEOUT_MS);
  let data = null, err = '';
  try {
    const res = await fetch(CFG.VOCAB_SYNC_ENDPOINT, { method: 'POST', mode: 'cors', credentials: 'omit', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(it.payload), signal: ctrl.signal });
    if (res.type === 'opaque' || res.type === 'opaqueredirect') err = 'Phản hồi không đọc được (CORS)';
    else if (!res.ok) err = 'Máy chủ trả về lỗi ' + res.status;
    else { try { data = await res.json(); } catch (e) { err = 'Phản hồi không phải JSON'; } }
  } catch (e) { err = e.name === 'AbortError' ? 'Hết thời gian chờ' : 'Không kết nối được máy chủ'; }
  finally { clearTimeout(t); }
  if (!err && data && data.ok === true && data.sessionId === it.payload.sessionId) Object.assign(it, { state: 'confirmed', duplicate: !!data.duplicate, lastError: '' });
  else {
    it.lastError = err || (data && data.error ? String(data.error).slice(0, 80) : 'Máy chủ chưa xác nhận');
    if ((data && data.ok === false && data.retry === false) || it.tries >= CFG.SYNC_MAX_TRIES) it.state = 'failed';
    else { it.state = 'error'; it.nextAt = Date.now() + CFG.SYNC_BACKOFF_MS * 2 ** (it.tries - 1); }
  }
  S.writeJSON(k, it);
}
function schedule() {
  clearTimeout(timer);
  const due = S.keys(QP).map((k) => S.readJSON(k)).filter((x) => x && x.state === 'error').map((x) => x.nextAt || 0);
  if (due.length) timer = setTimeout(flush, Math.max(1000, Math.min(...due) - Date.now()));
}
let started = false;
export function start() { if (started || !enabled()) return; started = true; window.addEventListener('online', () => flush()); flush(); }
export function label(st) {
  switch (st.state) {
    case 'pending': case 'sending': return 'Đã lưu trên thiết bị · Đang gửi báo cáo…';
    case 'confirmed': return 'Đã lưu trên thiết bị · Google Sheets đã xác nhận báo cáo';
    case 'error': return 'Đã lưu trên thiết bị · Chưa gửi được báo cáo (' + (st.lastError || 'lỗi') + '), sẽ tự thử lại';
    case 'failed': return 'Đã lưu trên thiết bị · Gửi báo cáo thất bại (' + (st.lastError || 'lỗi') + ')';
    default: return 'Đã lưu trên thiết bị này';
  }
}
