// Audio và lời thoại của phần chữa bài: MỘT thẻ <audio> dùng cho mọi Section, nên không bao giờ phát chồng.
// Đổi Section: hủy vòng lặp, listener và lệnh tải của Section cũ, rồi mới gắn audio mới và chờ metadata.
// Mốc thời gian lấy nguyên từ review-sync/data/<ID>.json, tính trong file audio của chính Section đó (không cộng Section trước).
// Lỗi của phần này không ảnh hưởng điểm, lịch sử hay việc gửi Google Sheets.
import { el } from '../../../js/ui.js';

const BASE = new URL('../../review-sync/', import.meta.url);
const ID_RE = /^CAM\d{2}-T\d{2}-S\d{2}$/;
const SEG_RE = /^[A-Za-z0-9_-]{1,20}$/;
const DUR_TOL_MS = 500;   // giống player.mjs
const safeRel = (p) => typeof p === 'string' && /^[A-Za-z0-9_./-]{1,200}$/.test(p) && !p.startsWith('/') && !p.split('/').some((x) => x === '..' || x === '' || x === '.');

class LessonError extends Error {}

async function getJson(url, signal, what) {
  let res;
  try { res = await fetch(url, { cache: 'no-cache', signal }); }
  catch (e) { if (e && e.name === 'AbortError') throw e; throw new LessonError(`Mất kết nối mạng khi tải ${what}.`); }
  if (!res.ok) throw new LessonError(`Máy chủ trả về lỗi ${res.status} khi tải ${what}.`);
  try { return await res.json(); }
  catch (e) { if (e && e.name === 'AbortError') throw e; throw new LessonError(`Tệp ${what} bị lỗi định dạng.`); }
}

/** Kiểm tra lời thoại của MỘT bài. Câu có mốc hỏng hoặc thiếu thì không có trong cues (không tự tạo mốc thay thế). */
export function validateLesson(d, meta) {
  const fail = (m) => { throw new LessonError('Dữ liệu lời thoại không hợp lệ: ' + m); };
  if (!d || typeof d !== 'object') fail('không đọc được.');
  if (d.id !== meta.id || d.book !== meta.book || d.test !== meta.test || d.section !== meta.section) fail('không đúng bài.');
  if (!Array.isArray(d.segments) || !d.segments.length) fail('thiếu lời thoại.');
  if (!d.audio || !Number.isFinite(d.audio.durationMs)) fail('thiếu thông tin audio.');
  let end = 0;
  const ids = new Set();
  for (const s of d.segments) {
    if (!s || !SEG_RE.test(s.id || '') || ids.has(s.id) || typeof s.text !== 'string' || !s.text.trim()) fail('đoạn lời hỏng.');
    if (!(Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.startMs >= end && s.endMs > s.startMs && s.endMs <= d.audio.durationMs)) fail(`mốc thời gian đoạn ${s.id} sai.`);
    ids.add(s.id); end = s.endMs;
  }
  const cues = new Map();
  for (const c of Array.isArray(d.cues) ? d.cues : []) {
    if (!c || !Number.isInteger(c.number) || cues.has(c.number)) continue;
    const ok = Number.isFinite(c.startMs) && Number.isFinite(c.endMs) && c.startMs >= 0 && c.endMs > c.startMs && c.endMs <= d.audio.durationMs
      && Array.isArray(c.segmentIds) && c.segmentIds.length && c.segmentIds.every((x) => ids.has(x));
    if (ok) cues.set(c.number, { ...c, anchorId: ids.has(c.anchorId) ? c.anchorId : null });
  }
  return cues;
}

/** Audio trong danh sách bài có đúng file mà lời thoại được căn theo không. Trả về lý do nếu lệch. */
export function audioMatches(d, audioUrl, durationSeconds) {
  const path = decodeURIComponent(new URL(String(audioUrl), location.href).pathname);
  if (!safeRel(d.audio.path) || !path.endsWith('/' + d.audio.path)) return 'Audio của bài khác với bản dùng để căn lời thoại.';
  if (Number.isFinite(durationSeconds) && Math.abs(durationSeconds * 1000 - d.audio.durationMs) > DUR_TOL_MS) return 'Thời lượng audio khác với dữ liệu lời thoại.';
  return '';
}

let indexPromise = null;   // danh sách lời thoại dùng chung cho 4 Section
function lessonIndex() {
  if (!indexPromise) { indexPromise = getJson(new URL('index.json', BASE), undefined, 'danh sách lời thoại'); indexPromise.catch(() => { indexPromise = null; }); }
  return indexPromise;
}

/**
 * @param {object} o { volume, muted, onChange(): trạng thái đổi, onTime(giây), onLine(segId|null) }
 *
 * Trạng thái lời thoại (lesson.state):
 *   'loading' | 'ready' (có mốc, nghe lại được) | 'readonly' (chỉ đọc vì audio không khớp) | 'none' (chưa có) | 'error'
 */
export function createReviewAudio(o) {
  const audio = el('audio', { preload: 'metadata', class: 'il-audio-el' });
  audio.volume = Number.isFinite(o.volume) ? Math.max(0, Math.min(1, o.volume)) : 1;
  audio.muted = !!o.muted;
  try { audio.preservesPitch = true; } catch (e) { /* bỏ qua */ }

  let part = null, session = null, rp = null, loop = false, clip = null, pending = null, audioError = '', disposed = false;
  let lesson = { state: 'loading', segments: [], cues: new Map(), message: '', data: null };
  const changed = () => { if (!disposed) o.onChange(); };
  const fail = (e) => {
    if (e && e.name === 'AbortError') return;
    audioError = e && e.name === 'NotAllowedError' ? 'Trình duyệt chưa cho phát. Em bấm nghe lại lần nữa.' : 'Chưa phát được audio. Em thử lại nhé.';
    changed();
  };

  function closeSession() {
    if (session) session.abort();        // hủy lệnh tải và mọi listener của Section cũ
    session = null; pending = null; clip = null;
    if (rp) { rp.destroy(); rp = null; } else audio.pause();
  }

  /** Mở audio + lời thoại của một Section. Đang mở đúng Section đó rồi thì giữ nguyên, không tải lại. */
  function open(p) {
    if (part === p) return;
    closeSession();
    part = p; audioError = '';
    lesson = { state: 'loading', segments: [], cues: new Map(), message: '', data: null };
    const ac = session = new AbortController();
    const on = (ev, fn) => audio.addEventListener(ev, fn, { signal: ac.signal });
    on('loadedmetadata', () => { audioError = ''; attach(); });
    for (const ev of ['play', 'pause', 'ended']) on(ev, changed);
    on('timeupdate', () => o.onTime(audio.currentTime));
    on('seeked', () => o.onTime(audio.currentTime));
    on('error', () => { audioError = 'Không tải được audio.'; changed(); });
    audio.src = String(p.audioUrl);
    audio.load();
    loadLesson(p, ac);
    changed();
  }

  async function loadLesson(p, ac) {
    const live = () => session === ac && !disposed;
    const set = (state, extra = {}) => { lesson = { ...lesson, state, message: '', ...extra }; attach(); changed(); };
    try {
      const idx = await lessonIndex();
      if (!live()) return;
      const m = p.meta;
      const row = Array.isArray(idx.lessons) ? idx.lessons.find((x) => x && x.id === m.id && x.book === m.book && x.test === m.test && x.section === m.section) : null;
      if (!row || !ID_RE.test(row.id) || !safeRel(row.file)) { set('none'); return; }
      const data = await getJson(new URL(row.file, new URL('index.json', BASE)), ac.signal, 'lời thoại');
      const cues = validateLesson(data, m);
      const { reviewPlayer } = await import(new URL('player.mjs', BASE));
      if (!live()) return;
      const mismatch = audioMatches(data, p.audioUrl, m.durationSeconds);
      set(mismatch ? 'readonly' : 'ready', { data, segments: data.segments, cues: mismatch ? new Map() : cues, message: mismatch, reviewPlayer });
    } catch (e) {
      if (!live() || (e && e.name === 'AbortError')) return;
      set('error', { message: e instanceof LessonError ? e.message : 'Không tải được lời thoại.' });
    }
  }

  /** Đủ cả hai (metadata của audio và lời thoại) mới bật nghe theo mốc. */
  function attach() {
    if (disposed || rp || lesson.state !== 'ready' || audio.readyState < 1) return;
    if (!Number.isFinite(audio.duration) || Math.abs(audio.duration * 1000 - lesson.data.audio.durationMs) > DUR_TOL_MS) {
      lesson = { ...lesson, state: 'readonly', cues: new Map(), message: 'Audio tải về có thời lượng khác dữ liệu lời thoại.' };
      pending = null; changed(); return;
    }
    rp = lesson.reviewPlayer(audio, lesson.data, (s) => o.onLine(s ? s.id : null), fail);
    rp.setLoop(loop);
    const go = pending; pending = null;
    changed();
    if (go) go();
  }

  const api = {
    audio,
    get lesson() { return lesson; },
    get part() { return part; },
    get error() { return audioError; },
    get clip() { return clip; },
    get loop() { return loop; },
    get ready() { return !!rp; },
    get playing() { return !audio.paused && !audio.ended; },
    get duration() { return Number.isFinite(audio.duration) ? audio.duration : (part && part.meta.durationSeconds) || 0; },
    open,
    cue: (n) => lesson.cues.get(n) || null,
    /** Nghe đoạn của câu n: tua tới startMs, tự dừng (hoặc lặp) ở endMs. Đang tải thì phát ngay khi sẵn sàng. */
    playCue(n) {
      if (!rp) { if (lesson.state === 'loading' || lesson.state === 'ready') pending = () => api.playCue(n); return; }
      const c = api.cue(n);
      if (!c) return;
      clip = c; audioError = '';
      rp.question(n).catch(fail);
      changed();
    },
    /** Phát liên tục từ một dòng lời thoại. */
    playLine(id) { if (!rp) return; clip = null; audioError = ''; rp.segment(id).catch(fail); changed(); },
    /** Nghe tự do: bỏ giới hạn đoạn, phát tiếp từ chỗ đang đứng. */
    playFree() { clip = null; pending = null; audioError = ''; if (rp) rp.continuous(); audio.play().catch(fail); changed(); },
    pause() { pending = null; audio.pause(); },
    /** Chuyển câu: dừng đoạn hoặc vòng lặp của câu cũ. Đang nghe tự do thì để phát tiếp. */
    release() { pending = null; if (!clip) return; clip = null; audio.pause(); if (rp) rp.continuous(); },
    seek(t) { clip = null; if (rp) rp.continuous(); if (audio.readyState >= 1) audio.currentTime = Math.max(0, Math.min(api.duration, t)); changed(); },
    skip(d) { if (audio.readyState >= 1) audio.currentTime = Math.max(clip ? clip.startMs / 1000 : 0, Math.min(api.duration, audio.currentTime + d)); },
    setLoop(v) { loop = v; if (rp) rp.setLoop(v); changed(); },
    setRate(r) { audio.defaultPlaybackRate = r; audio.playbackRate = r; },
    retry() { const p = part; part = null; if (p) open(p); },
    destroy() { closeSession(); disposed = true; audio.removeAttribute('src'); audio.load(); },
  };
  return api;
}
