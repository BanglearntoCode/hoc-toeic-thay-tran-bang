// Lưu tiến trình IELTS Listening trên thiết bị (localStorage), tách biệt với mọi khóa khác.
//
//  ieltsListening:v1:<hồ sơ>:<testId>:draft     bài đang làm (đáp án đang nhập, câu đánh dấu, vị trí/tốc độ audio, thời gian)
//  ieltsListening:v1:<hồ sơ>:<testId>:history   các lần đã nộp (mảng, cũ nhất trước)
//  ieltsListening:v1:prefs                      âm lượng, tắt tiếng
//
// <hồ sơ> = id hồ sơ học sinh IELTS đang dùng trên máy (ttb:ielts:v2:active-profile, chỉ ĐỌC),
//           hoặc "khach" nếu chưa chọn hồ sơ. Không bao giờ gọi localStorage.clear().
import { LISTENING_CONFIG as CFG } from './config.js';
import { activeProfile } from '../../js/store.js';

const P = CFG.STORAGE_PREFIX;
const enc = (s) => encodeURIComponent(String(s ?? '')).replace(/:/g, '%3A');

function ls() { try { const s = window.localStorage; return s; } catch (e) { return null; } }
function read(key) {
  const s = ls(); if (!s) return null;
  try { const v = s.getItem(key); return v == null ? null : JSON.parse(v); } catch (e) { return null; }
}
/** Trả về { ok:true } hoặc { ok:false, reason:'quota'|'denied' } */
function write(key, value) {
  const s = ls(); if (!s) return { ok: false, reason: 'denied' };
  try { s.setItem(key, JSON.stringify(value)); return { ok: true }; }
  catch (e) { return { ok: false, reason: e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014) ? 'quota' : 'denied' }; }
}
function del(key) { const s = ls(); try { s && s.removeItem(key); } catch (e) { /* bỏ qua */ } }

export function storageAvailable() {
  const s = ls(); if (!s) return false;
  try { const k = P + '__probe'; s.setItem(k, '1'); s.removeItem(k); return true; } catch (e) { return false; }
}

export function currentLearner() {
  let p = null;
  try { p = activeProfile(); } catch (e) { p = null; }
  return p ? { key: p.id, name: p.name, classCode: p.classCode, guest: false } : { key: 'khach', name: '', classCode: '', guest: true };
}
const base = (learner, testId) => `${P}${enc(learner.key)}:${enc(testId)}:`;
export const draftKey = (learner, testId) => base(learner, testId) + 'draft';
export const historyKey = (learner, testId) => base(learner, testId) + 'history';

// ---------- Bản nháp ----------
export function getDraft(learner, testId) {
  const d = read(draftKey(learner, testId));
  return d && d.testId === testId && d.status === 'in_progress' ? d : null;
}
export function saveDraft(learner, draft) {
  return write(draftKey(learner, draft.testId), { ...draft, updatedAt: new Date().toISOString() });
}
export function clearDraft(learner, testId) { del(draftKey(learner, testId)); }

// ---------- Lịch sử ----------
export function getHistory(learner, testId) {
  const h = read(historyKey(learner, testId));
  return Array.isArray(h) ? h.filter((a) => a && a.attemptId && a.testId === testId) : [];
}
export function findAttempt(learner, testId, attemptId) {
  return getHistory(learner, testId).find((a) => a.attemptId === attemptId) || null;
}
/** Thêm một lần nộp. Hết dung lượng thì bỏ bớt lần cũ nhất rồi thử lại. */
export function addAttempt(learner, attempt) {
  let list = getHistory(learner, attempt.testId).concat(attempt).slice(-CFG.HISTORY_MAX_PER_TEST);
  let r = write(historyKey(learner, attempt.testId), list);
  while (!r.ok && r.reason === 'quota' && list.length > 1) {
    list = list.slice(1);
    r = write(historyKey(learner, attempt.testId), list);
  }
  return r;
}

// ---------- Tùy chọn ----------
export function prefs() { return read(P + 'prefs') || {}; }
export function setPref(k, v) { const p = prefs(); p[k] = v; return write(P + 'prefs', p); }

// ---------- Thống kê ----------
const scored = (a) => a && a.status === 'scored' && Number.isFinite(a.correctCount) && a.maxScore > 0;

/** Tình trạng của một bài cho người học hiện tại. */
export function testSummary(learner, testId) {
  const draft = getDraft(learner, testId);
  const history = getHistory(learner, testId);
  const done = history.filter(scored);
  const latest = done[done.length - 1] || null;
  let best = null;
  for (const a of done) if (!best || a.correctCount / a.maxScore > best.correctCount / best.maxScore) best = a;
  const lastAny = history[history.length - 1] || null;
  const state = draft ? 'in_progress' : done.length ? 'completed' : history.length ? 'needs_review' : 'not_started';
  return { draft, history, attempts: history.length, scoredAttempts: done.length, latest, best, lastAny, state };
}

/**
 * Thống kê cả Section: một bài nộp nhiều lần chỉ tính một bài hoàn thành;
 * điểm trung bình = trung bình điểm LẦN GẦN NHẤT của các bài đã hoàn thành (bỏ bài chưa làm và bài needs_review).
 */
export function sectionStats(learner, tests) {
  const per = tests.map((t) => ({ t, s: testSummary(learner, t.id) }));
  const completed = per.filter((x) => x.s.latest);
  const avgPct = completed.length ? completed.reduce((s, x) => s + (100 * x.s.latest.correctCount) / x.s.latest.maxScore, 0) / completed.length : null;
  const avgCorrect = completed.length ? completed.reduce((s, x) => s + x.s.latest.correctCount, 0) / completed.length : null;
  const drafts = per.filter((x) => x.s.draft).sort((a, b) => (b.s.draft.updatedAt || '').localeCompare(a.s.draft.updatedAt || ''));
  return { per, total: tests.length, completed: completed.length, inProgress: drafts.length, avgPct, avgCorrect, resume: drafts[0] || null, anyActivity: per.some((x) => x.s.draft || x.s.attempts) };
}

export function newId() {
  const a = new Uint8Array(6);
  try { crypto.getRandomValues(a); } catch (e) { a.forEach((_, i) => { a[i] = Math.floor(Math.random() * 256); }); }
  return 'L' + Date.now().toString(36) + [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
