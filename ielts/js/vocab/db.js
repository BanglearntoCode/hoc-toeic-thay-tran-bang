// Lưu tiến độ từ vựng trong IndexedDB riêng "ttb-ielts-vocab-v3" (không đụng localStorage hay CSDL khác).
//   cards    khóa [profileId, wordId]              trạng thái thẻ của một học sinh cho một mục từ
//   sessions khóa [profileId, lessonId, sessionId] một phiên học/quiz/ôn (lessonId "*" = mọi bài)
// Khi IndexedDB bị chặn hoặc lỗi: chuyển sang bộ nhớ tạm, báo cho giao diện để cảnh báo, vẫn cho học.
// Không bao giờ xóa dữ liệu cũ.

export const DB_NAME = 'ttb-ielts-vocab-v3';
const VERSION = 1;
const mem = { cards: new Map(), sessions: new Map() };
const k = (arr) => JSON.stringify(arr);
let dbp = null;
const state = { mode: 'unknown', lastError: '' };
const listeners = new Set();
export const onStorageIssue = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
function fail(e) {
  state.lastError = (e && (e.name || e.message)) || 'lỗi';
  if (state.mode !== 'memory') { state.mode = 'memory'; listeners.forEach((f) => { try { f(state); } catch (x) { /* bỏ qua */ } }); }
}
export const storageState = () => ({ ...state });

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    let req;
    try { req = indexedDB.open(DB_NAME, VERSION); } catch (e) { fail(e); return resolve(null); }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('cards')) db.createObjectStore('cards', { keyPath: ['profileId', 'wordId'] }).createIndex('profile', 'profileId');
      if (!db.objectStoreNames.contains('sessions')) {
        const s = db.createObjectStore('sessions', { keyPath: ['profileId', 'lessonId', 'sessionId'] });
        s.createIndex('profile', 'profileId'); s.createIndex('profileLesson', ['profileId', 'lessonId']);
      }
    };
    req.onsuccess = () => { state.mode = 'idb'; resolve(req.result); };
    req.onerror = () => { fail(req.error); resolve(null); };
    req.onblocked = () => { /* phiên bản khác đang mở: chờ */ };
    setTimeout(() => { if (state.mode === 'unknown') { fail(new Error('timeout')); resolve(null); } }, 4000);
  });
  return dbp;
}

function tx(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    let out;
    try {
      const t = db.transaction(store, mode);
      out = fn(t.objectStore(store));
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('abort'));
    } catch (e) { reject(e); }
  });
}

async function put(store, value, keyArr) {
  const copy = JSON.parse(JSON.stringify(value));
  mem[store].set(k(keyArr), copy);
  const db = await open();
  if (!db) return { ok: false };
  try { await tx(db, store, 'readwrite', (s) => s.put(copy)); return { ok: true }; }
  catch (e) { fail(e); return { ok: false }; }
}
async function getAll(store, index, query, filter) {
  const db = await open();
  if (db) {
    try { return await tx(db, store, 'readonly', (s) => s.index(index).getAll(query)); }
    catch (e) { fail(e); }
  }
  return [...mem[store].values()].filter(filter);
}

// ---------- Thẻ ----------
export const putCard = (c) => put('cards', c, [c.profileId, c.wordId]);
/** Map wordId → thẻ của một học sinh. */
export async function cardsOf(profileId) {
  const list = await getAll('cards', 'profile', profileId, (c) => c.profileId === profileId);
  return new Map(list.map((c) => [c.wordId, c]));
}

// ---------- Phiên ----------
export const putSession = (s) => { s.updatedAt = new Date().toISOString(); return put('sessions', s, [s.profileId, s.lessonId, s.sessionId]); };
export async function sessionsOf(profileId, lessonId) {
  const list = lessonId == null
    ? await getAll('sessions', 'profile', profileId, (s) => s.profileId === profileId)
    : await getAll('sessions', 'profileLesson', [profileId, lessonId], (s) => s.profileId === profileId && s.lessonId === lessonId);
  return list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
}
export async function getSession(profileId, lessonId, sessionId) {
  return (await sessionsOf(profileId, lessonId)).find((s) => s.sessionId === sessionId) || null;
}

/** Chỉ dùng trong kiểm thử: đặt lại trạng thái kết nối của module. */
export function _reset() { dbp = null; state.mode = 'unknown'; }
