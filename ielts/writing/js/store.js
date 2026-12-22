// Lưu trữ cục bộ của IELTS Writing. Mọi khóa có tiền tố riêng ielts:writing:v1: (không đụng dữ liệu khóa khác,
// không bao giờ gọi localStorage.clear()).
//
//  ielts:writing:v1:draft:<hồ sơ>:<task>:<bài>:v<phiên bản nội dung>      bản nháp (bài viết + dàn ý + đồng hồ)
//  ielts:writing:v1:attempt:<hồ sơ>:<task>:<bài>:<attemptId>              một lần nộp (bản chụp độc lập, không sửa)
//  ielts:writing:v1:syncq:<attemptId>                                     hàng đợi gửi giáo viên (assets/js/result-queue.mjs)
//  ielts:writing:v1:ui                                                   tùy chọn hiển thị của thiết bị (cỡ chữ)
//  sessionStorage ielts:writing:v1:list-ui                                bộ lọc + vị trí cuộn của danh sách
//
// <hồ sơ> = id hồ sơ IELTS ổn định (ttb:ielts:v2:profiles) hoặc "khach" ở chế độ khách.
import { WRITING_CONFIG as CFG } from './config.js?v=20261220w3';

export const NS = CFG.STORAGE_NS;
const enc = (s) => encodeURIComponent(String(s ?? '')).replace(/:/g, '%3A');

let forceFail = false; // chỉ dùng khi kiểm thử lỗi lưu máy: window.__iwForceStoreFail = true
function ls() { try { return window.localStorage; } catch (e) { return null; } }
export function readJSON(key) {
  const s = ls(); if (!s) return null;
  try { const v = s.getItem(key); return v == null ? null : JSON.parse(v); } catch (e) { return null; }
}
/** {ok:true} | {ok:false, reason:'quota'|'denied'} */
export function writeJSON(key, value) {
  const s = ls(); if (!s) return { ok: false, reason: 'denied' };
  if (forceFail || globalThis.__iwForceStoreFail) return { ok: false, reason: 'quota' };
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
export function storageAvailable() {
  const s = ls(); if (!s) return false;
  try { const k = NS + '__probe'; s.setItem(k, '1'); s.removeItem(k); return true; } catch (e) { return false; }
}

export function uid(prefix = '') {
  const a = new Uint8Array(9);
  if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(a); else a.forEach((_, i) => { a[i] = Math.random() * 256; });
  return prefix + Date.now().toString(36) + '-' + [...a].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
}

// ---------- Người học ----------
/** profile (ttb:ielts:v2) hoặc null → người học Writing. */
export function learnerOf(profile) {
  return profile ? { key: profile.id, id: profile.id, name: profile.name, classCode: profile.classCode, guest: false }
    : { key: 'khach', id: '', name: '', classCode: '', guest: true };
}

// ---------- Bản nháp ----------
export const draftKey = (learnerKey, task, lessonId, version) => `${NS}draft:${enc(learnerKey)}:${enc(task)}:${enc(lessonId)}:v${Number(version) || 1}`;
export const readDraft = (k) => { const d = readJSON(k); return d && typeof d === 'object' && typeof d.draftId === 'string' ? d : null; };
export const EMPTY_OUTLINE = Object.freeze({ introduction: '', body1: '', body2: '', conclusion: '' });
export function draftHasContent(d) {
  if (!d) return false;
  return !!(String(d.essay || '').trim() || Object.values(d.outline || {}).some((v) => String(v || '').trim()));
}
/** Bản nháp của mọi bài (phiên bản hiện tại) của một người học: Map lessonId → draft. */
export function draftsOf(learnerKey, task, version) {
  const pre = `${NS}draft:${enc(learnerKey)}:${enc(task)}:`;
  const suffix = `:v${Number(version) || 1}`;
  const out = new Map();
  for (const k of keys(pre)) {
    if (!k.endsWith(suffix)) continue;
    const d = readDraft(k);
    if (d && d.lessonId && draftHasContent(d)) out.set(d.lessonId, d);
  }
  return out;
}

// ---------- Lần nộp ----------
export const attemptKey = (learnerKey, task, lessonId, attemptId) => `${NS}attempt:${enc(learnerKey)}:${enc(task)}:${enc(lessonId)}:${enc(attemptId)}`;
function validAttempt(a) { return a && typeof a === 'object' && typeof a.attemptId === 'string' && typeof a.essay === 'string' && a.lessonId; }
/** Mọi lần nộp của người học trong một task (cũ nhất trước). lessonId tùy chọn. */
export function attemptsOf(learnerKey, task, lessonId) {
  const pre = `${NS}attempt:${enc(learnerKey)}:${enc(task)}:` + (lessonId ? enc(lessonId) + ':' : '');
  return keys(pre).map(readJSON).filter(validAttempt).sort((a, b) => String(a.submittedAt).localeCompare(String(b.submittedAt)));
}
/**
 * Ghi bản chụp lần nộp và ĐỌC LẠI để chắc chắn đã lưu bền vững. Không ghi đè lần nộp đã có.
 * Trả về {ok:true} hoặc {ok:false, reason}.
 */
export function saveAttemptSnapshot(learnerKey, snap) {
  const k = attemptKey(learnerKey, snap.task, snap.lessonId, snap.attemptId);
  if (readJSON(k)) return { ok: false, reason: 'exists' };
  const r = writeJSON(k, snap);
  if (!r.ok) return r;
  const back = readJSON(k);
  if (!back || back.attemptId !== snap.attemptId || back.essay !== snap.essay) { remove(k); return { ok: false, reason: 'verify' }; }
  return { ok: true };
}

// ---------- Trạng thái danh sách (theo phiên trình duyệt) ----------
const UI_KEY = NS + 'list-ui';
export function listUi() { try { return JSON.parse(sessionStorage.getItem(UI_KEY) || 'null') || {}; } catch (e) { return {}; } }
export function setListUi(patch) { try { sessionStorage.setItem(UI_KEY, JSON.stringify({ ...listUi(), ...patch })); } catch (e) { /* bỏ qua */ } }
// Cỡ chữ trang viết: tùy chọn hiển thị của thiết bị, không thuộc bài làm.
const PREF_KEY = NS + 'ui';
export const uiPrefs = () => readJSON(PREF_KEY) || {};
export const setUiPrefs = (patch) => writeJSON(PREF_KEY, { ...uiPrefs(), ...patch });
const GUEST_KEY = NS + 'guest-ok';
export const guestChosen = () => { try { return sessionStorage.getItem(GUEST_KEY) === '1'; } catch (e) { return false; } };
export const setGuestChosen = () => { try { sessionStorage.setItem(GUEST_KEY, '1'); } catch (e) { /* bỏ qua */ } };

/** Khóa giữa các tab (navigator.locks nếu có). */
export async function withLock(name, fn) {
  const locks = typeof navigator !== 'undefined' && navigator.locks;
  if (locks && locks.request) return locks.request(NS + 'lock:' + name, { mode: 'exclusive' }, fn);
  return fn();
}
