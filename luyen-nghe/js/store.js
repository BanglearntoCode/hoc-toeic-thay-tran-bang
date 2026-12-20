// Lưu trữ cục bộ của khóa Luyện nghe A1–B2. Mọi khóa đều bắt đầu bằng "listening-a1-b2:", không đụng khóa của khóa học khác.
// Không bao giờ gọi localStorage.clear().
//
//  listening-a1-b2:profiles                                  hồ sơ học sinh (tên + lớp) trên máy
//  listening-a1-b2:active-profile                            id hồ sơ đang dùng
//  listening-a1-b2:<version>:<studentId>:<lessonId>          bản nháp đang làm (câu trả lời, vị trí audio, số lượt nghe…)
//  listening-a1-b2:<version>:<studentId>:<lessonId>:history  lịch sử các lần nộp (toàn bài và luyện câu sai)
//  listening-a1-b2:<version>:<studentId>:vocab:<topicId>     từ khó / từ đã thuộc của một chủ đề
//  listening-a1-b2:syncq:<submissionId>                      hàng đợi gửi điểm (chỉ khi đã bật gửi điểm)
// <version> là version của course cấp độ (a1/course.json), dự phòng bằng version của manifest.
import { LN_CONFIG } from './config.js?v=20261220u';

const P = LN_CONFIG.STORAGE_PREFIX;
const enc = (s) => encodeURIComponent(String(s ?? '')).replace(/:/g, '%3A');
function ls() { try { return window.localStorage; } catch (e) { return null; } }

export function readJSON(key) {
  const s = ls(); if (!s) return null;
  try { const v = s.getItem(key); return v == null ? null : JSON.parse(v); } catch (e) { return null; }
}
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
  if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(a); else a.forEach((_, i) => { a[i] = Math.random() * 256; });
  return prefix + Date.now().toString(36) + '-' + [...a].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
}

// ---------- Hồ sơ học sinh ----------
export function profiles() { const p = readJSON(P + ':profiles'); return Array.isArray(p) ? p : []; }
export function activeProfile() { const id = readJSON(P + ':active-profile'); return profiles().find((p) => p.id === id) || null; }
export function setActiveProfile(id) { return writeJSON(P + ':active-profile', id); }
export function upsertProfile(name, classCode) {
  const list = profiles();
  const norm = (s) => String(s).normalize('NFC').toLowerCase();
  let p = list.find((x) => norm(x.name) === norm(name) && norm(x.classCode) === norm(classCode));
  if (!p) { p = { id: uid('hs-'), name, classCode, createdAt: new Date().toISOString() }; list.push(p); }
  const r = writeJSON(P + ':profiles', list);
  setActiveProfile(p.id);
  return { profile: p, saved: r.ok };
}

// ---------- Bản nháp / lịch sử ----------
export const draftKey = (ver, sid, lessonId) => `${P}:${enc(ver)}:${enc(sid)}:${enc(lessonId)}`;
export const historyKey = (ver, sid, lessonId) => draftKey(ver, sid, lessonId) + ':history';
export const vocabKey = (ver, sid, topicId) => `${P}:${enc(ver)}:${enc(sid)}:vocab:${enc(topicId)}`;

export function readDraft(ver, sid, lessonId) { const d = readJSON(draftKey(ver, sid, lessonId)); return d && typeof d === 'object' ? d : null; }
export function saveDraft(ver, sid, lessonId, d) { return writeJSON(draftKey(ver, sid, lessonId), { ...d, updatedAt: new Date().toISOString() }); }
export function clearDraft(ver, sid, lessonId) { remove(draftKey(ver, sid, lessonId)); }

export function history(ver, sid, lessonId) { const h = readJSON(historyKey(ver, sid, lessonId)); return Array.isArray(h) ? h : []; }
export function addAttempt(ver, sid, lessonId, a) {
  const h = history(ver, sid, lessonId);
  if (h.some((x) => x.submissionId === a.submissionId)) return { ok: true, duplicate: true };
  h.push(a);
  return writeJSON(historyKey(ver, sid, lessonId), h);
}

/** Tóm tắt điểm toàn bài: lần đầu, cao nhất, gần nhất (không tính lần luyện câu sai). */
export function summary(hist) {
  const full = hist.filter((a) => a.mode === 'full');
  if (!full.length) return { count: 0, first: null, best: null, last: null, retries: hist.length };
  const best = full.reduce((b, a) => (a.score > b.score ? a : b), full[0]);
  return { count: full.length, first: full[0], best, last: full[full.length - 1], retries: hist.length - full.length };
}

// ---------- Từ vựng ----------
export function vocabState(ver, sid, topicId) { const v = readJSON(vocabKey(ver, sid, topicId)); return v && typeof v === 'object' ? { hard: v.hard || [], known: v.known || [], skipped: !!v.skipped } : { hard: [], known: [], skipped: false }; }
export function saveVocab(ver, sid, topicId, v) { return writeJSON(vocabKey(ver, sid, topicId), v); }

/**
 * Lịch sử của các version dữ liệu KHÁC version hiện tại (ví dụ V1 1.0.0) cho một bài: chỉ để XEM.
 * Không bao giờ nạp câu trả lời cũ vào đề mới, không tính vào tiến độ hay điểm của version hiện tại.
 */
export function legacyHistories(currentVer, sid, lessonId) {
  const tail = `:${enc(sid)}:${enc(lessonId)}:history`;
  const cur = `${P}:${enc(currentVer)}:`;
  const out = [];
  for (const k of keys(P + ':')) {
    if (!k.endsWith(tail) || k.startsWith(cur)) continue;
    const ver = k.slice(P.length + 1, k.length - tail.length);
    if (!ver || ver.includes(':')) continue;
    const h = readJSON(k);
    if (Array.isArray(h) && h.length) out.push({ version: decodeURIComponent(ver), history: h });
  }
  return out.sort((a, b) => a.version.localeCompare(b.version, 'en', { numeric: true }));
}

export const SYNC_PREFIX = P + ':syncq:';

export async function withLock(name, fn) {
  const locks = typeof navigator !== 'undefined' && navigator.locks;
  if (locks && locks.request) return locks.request(P + ':lock:' + name, { mode: 'exclusive' }, fn);
  return fn();
}
