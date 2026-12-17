// Lưu trữ cục bộ của khóa IELTS. Mọi khóa đều có tiền tố ttb:ielts:v2: và không đụng tới khóa của khóa học khác.
// Không bao giờ gọi localStorage.clear().
//
//  ttb:ielts:v2:profiles                                   danh sách hồ sơ học sinh trên máy
//  ttb:ielts:v2:active-profile                             id hồ sơ đang dùng
//  ttb:ielts:v2:prefs                                      cỡ chữ…
//  ttb:ielts:v2:draft:<hồ sơ>:<lớp>:<bài>:r<revision>:<chế độ>                 bài đang làm (chứa attemptId)
//  ttb:ielts:v2:attempt:<hồ sơ>:<lớp>:<bài>:r<revision>:<chế độ>:<attemptId>   một lần đã chấm
//  ttb:ielts:v2:syncq:<attemptId>                          hàng đợi gửi Google Sheets (chỉ khi đã bật)

export const PREFIX = 'ttb:ielts:v2:';
const enc = (s) => encodeURIComponent(String(s ?? '')).replace(/:/g, '%3A');

function ls() { try { return window.localStorage; } catch (e) { return null; } }

export function readJSON(key) {
  const s = ls(); if (!s) return null;
  try { const v = s.getItem(key); return v == null ? null : JSON.parse(v); } catch (e) { return null; }
}
/** Ghi; trả về {ok:true} hoặc {ok:false, reason:'quota'|'denied'} để giao diện cảnh báo. */
export function writeJSON(key, value) {
  const s = ls(); if (!s) return { ok: false, reason: 'denied' };
  try { s.setItem(key, JSON.stringify(value)); return { ok: true }; }
  catch (e) { return { ok: false, reason: e && (e.name === 'QuotaExceededError' || e.code === 22) ? 'quota' : 'denied' }; }
}
export function remove(key) { const s = ls(); try { s && s.removeItem(key); } catch (e) { /* bỏ qua */ } }
export function keys(prefix) {
  const s = ls(); if (!s) return [];
  const out = [];
  try { for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && k.startsWith(prefix)) out.push(k); } } catch (e) { /* bỏ qua */ }
  return out;
}

export function uid(prefix = '') {
  const a = new Uint8Array(9);
  (globalThis.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => { a[i] = Math.random() * 256; });
  return prefix + Date.now().toString(36) + '-' + [...a].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
}

// ---------- Hồ sơ ----------
export function profiles() { const p = readJSON(PREFIX + 'profiles'); return Array.isArray(p) ? p : []; }
export function activeProfile() {
  const id = readJSON(PREFIX + 'active-profile');
  return profiles().find((p) => p.id === id) || null;
}
export function setActiveProfile(id) { return writeJSON(PREFIX + 'active-profile', id); }
export function upsertProfile(name, classCode) {
  const list = profiles();
  const norm = (s) => s.normalize('NFC').toLowerCase();
  let p = list.find((x) => norm(x.name) === norm(name) && x.classCode === classCode);
  if (!p) { p = { id: uid('hs-'), name, classCode, createdAt: new Date().toISOString() }; list.push(p); }
  const r = writeJSON(PREFIX + 'profiles', list);
  setActiveProfile(p.id);
  return { profile: p, saved: r.ok, reason: r.reason };
}

// ---------- Bài đang làm / lần nộp ----------
const base = (p, lessonId, rev, mode) => `${enc(p.id)}:${enc(p.classCode)}:${enc(lessonId)}:r${Number(rev) || 0}:${enc(mode)}`;
export const draftKey = (p, lessonId, rev, mode) => PREFIX + 'draft:' + base(p, lessonId, rev, mode);
export const attemptKey = (p, lessonId, rev, mode, attemptId) => PREFIX + 'attempt:' + base(p, lessonId, rev, mode) + ':' + enc(attemptId);
const lessonPrefix = (kind, p, lessonId) => `${PREFIX}${kind}:${enc(p.id)}:${enc(p.classCode)}:${enc(lessonId)}:`;

/** Các bản nháp của hồ sơ cho một bài (mọi revision, mọi chế độ), mới nhất trước. */
export function draftsFor(p, lessonId) {
  return keys(lessonPrefix('draft', p, lessonId)).map((k) => ({ key: k, d: readJSON(k) }))
    .filter((x) => x.d && x.d.attemptId).sort((a, b) => (b.d.updatedAt || '').localeCompare(a.d.updatedAt || ''));
}
/** Các lần đã chấm của hồ sơ cho một bài, cũ nhất trước. kind: 'full' | 'retry' | undefined (tất cả). */
export function attemptsFor(p, lessonId, kind) {
  return keys(lessonPrefix('attempt', p, lessonId)).map((k) => readJSON(k)).filter((a) => a && a.attemptId && (!kind || a.kind === kind))
    .sort((a, b) => (a.submittedAt || '').localeCompare(b.submittedAt || ''));
}
export function allAttempts(p, kind = 'full') {
  return keys(`${PREFIX}attempt:${enc(p.id)}:${enc(p.classCode)}:`).map((k) => readJSON(k))
    .filter((a) => a && a.attemptId && a.kind === kind);
}
export function findAttempt(p, lessonId, attemptId) {
  return attemptsFor(p, lessonId).find((a) => a.attemptId === attemptId) || null;
}
export function saveAttempt(p, a) { return writeJSON(attemptKey(p, a.lessonId, a.revision, a.mode, a.attemptId), a); }

/** Điểm tốt nhất trong các lần làm đầy đủ (không tính nháp, không tính luyện lại câu sai). */
export function bestOf(attempts) {
  let best = null;
  for (const a of attempts) {
    if (a.kind !== 'full' || !a.result) continue;
    if (!best || a.result.correct / a.result.total > best.result.correct / best.result.total) best = a;
  }
  return best;
}

/** Thống kê của một hồ sơ trên mọi bài đầy đủ đã chấm. */
export function statsFor(p) {
  const list = allAttempts(p, 'full').filter((a) => a.result);
  const lessonsDone = new Set(list.map((a) => a.lessonId));
  const graded = list.reduce((s, a) => s + a.result.total, 0);
  const correct = list.reduce((s, a) => s + a.result.correct, 0);
  const time = list.reduce((s, a) => s + (a.durationSec || 0), 0);
  return { attempts: list.length, lessonsDone: lessonsDone.size, lessonIds: lessonsDone, graded, correct, accuracy: graded ? correct / graded : 0, avgSec: list.length ? time / list.length : 0 };
}

// ---------- Tùy chọn ----------
export function prefs() { return readJSON(PREFIX + 'prefs') || {}; }
export function setPref(k, v) { const p = prefs(); p[k] = v; return writeJSON(PREFIX + 'prefs', p); }

// ---------- Khóa chống nộp trùng giữa các tab ----------
export async function withLock(name, fn) {
  const locks = navigator.locks;
  if (locks && locks.request) return locks.request(PREFIX + 'lock:' + name, { mode: 'exclusive' }, fn);
  return fn();
}
