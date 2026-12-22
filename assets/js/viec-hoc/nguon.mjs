/*
 * LỚP ĐỌC DỮ LIỆU HỌC TẬP TRÊN THIẾT BỊ – dùng chung cho "Việc học của tôi" (viec-hoc.html) và "Sổ tay câu sai" (so-tay.html).
 * ----------------------------------------------------------------------------------------------------------------
 * CHỈ ĐỌC localStorage / IndexedDB của từng khóa. Không ghi, không chuyển đổi, không chấm lại, không gửi đi đâu.
 *
 *   identities()            hồ sơ ĐANG DÙNG của từng nhóm khóa: [{ src, id, name, className }]
 *   collect(identity)       dữ liệu của đúng hồ sơ đó: { items, vocab, notes }
 *
 * Mỗi mục (item) theo mô hình chung:
 *   { course, courseLabel, lessonId, title, attemptId, kind: "draft" | "attempt", practice (luyện lại?), modeLabel,
 *     status: "doing" | "expired" | "graded" | "partial" | "waiting" | "ungraded", at (ISO hoặc ""),
 *     answered, total, correct, wrong, blank, band, words, sync: "" | "wait" | "fail", href, raw }
 * Trường không có trong dữ liệu gốc là null (giao diện ghi "chưa có", không thay bằng 0).
 *
 * Nguồn thật theo khóa:
 *   src "lesson"  25 chuyên đề, 12 thì     tb-lesson-profiles-v1, tb-lesson-draft-v1-*, tb-lesson-history-v1-*  (hồ sơ có mã riêng)
 *   src "toeic"   TOEIC Part 1–7           tb-toeic-student-v1, tb-toeic-draft-v1-*, tb-toeic-history-v1-*      (chỉ có tên + lớp; lượt cũ
 *                                          không ghi tên người làm nên KHÔNG hiện, chỉ báo là có)
 *   src "ielts"   Reading, Listening,      ttb:ielts:v2:*, ieltsReadingFull:v1:*, ieltsListening:v1:*, ieltsListeningFull:v1:*,
 *                 Writing, Từ vựng         ielts:writing:v1:*, IndexedDB ttb-ielts-vocab-v3                      (hồ sơ có mã riêng)
 *   src "nghe"    Luyện nghe A1–B2         listening-a1-b2:*                                                     (hồ sơ có mã riêng)
 * Bài làm ở chế độ khách ("khach") không gắn với ai nên không được đọc.
 */
import * as I from '../../../ielts/js/store.js';
import * as LN from '../../../luyen-nghe/js/store.js?v=20261220u';
import { createAttemptStore } from '../../../ielts/js/full-test/attempt-store.mjs';

export const ROOT = new URL('../../../', import.meta.url);
const CFG = window.SITE_CONFIG || {};
const Lesson = window.App.LessonStore;
const enc = (s) => encodeURIComponent(String(s ?? '')).replace(/:/g, '%3A');
const q = encodeURIComponent;
const norm = (s) => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
const read = I.readJSON;
const filled = (v) => (Array.isArray(v) ? v.length > 0 : v != null && String(v).trim() !== '');
const countFilled = (o) => (o && typeof o === 'object' ? Object.values(o).filter(filled).length : null);
const int = (v) => (Number.isFinite(v) ? v : null);
const iso = (v) => { const t = typeof v === 'number' ? v : Date.parse(v || ''); return Number.isFinite(t) ? new Date(t).toISOString() : ''; };
export const pad2 = (n) => String(n).padStart(2, '0');

const jsonCache = new Map();
/** Đọc một tệp danh mục nhỏ của khóa (không đọc đề, đáp án, audio). */
export function getJson(path) {
  const url = new URL(path, ROOT).href;
  if (!jsonCache.has(url)) jsonCache.set(url, fetch(url, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .catch((e) => { jsonCache.delete(url); throw e; }));
  return jsonCache.get(url);
}
/** Danh mục lỗi hoặc mất mạng: vẫn hiện bài bằng mã, không chặn cả trang. */
const catalog = (path) => getJson(path).catch(() => null);

// ---------------------------------------------------------------- người học
export const SRC_LABEL = { lesson: '25 chuyên đề, 12 thì', toeic: 'Luyện đề TOEIC', ielts: 'IELTS', nghe: 'Luyện nghe A1–B2' };
export function identities() {
  const out = [];
  const l = Lesson && Lesson.active();
  if (l) out.push({ src: 'lesson', id: l.id, name: l.name, className: l.className });
  const t = read('tb-toeic-student-v1');
  if (t && typeof t.name === 'string' && t.name.trim() && t.className) out.push({ src: 'toeic', id: '', name: t.name, className: t.className });
  const i = I.activeProfile();
  if (i && i.id) out.push({ src: 'ielts', id: i.id, name: i.name, className: i.classCode });
  const n = LN.activeProfile();
  if (n && n.id) out.push({ src: 'nghe', id: n.id, name: n.name, className: n.classCode });
  return out;
}
/** Khóa so sánh một người giữa các khóa: chỉ dùng để gợi ý gộp trên màn hình xác nhận, không phải định danh. */
export const personKey = (x) => norm(x.name) + '|' + norm(x.className);
export const identityKey = (x) => x.src + ':' + (x.id || personKey(x));

const queueState = (prefix, id) => { const s = read(prefix + id); return !s || s.state === 'confirmed' ? '' : s.state === 'failed' ? 'fail' : 'wait'; };
const base = (o) => ({ practice: false, modeLabel: '', at: '', answered: null, total: null, correct: null, wrong: null, blank: null, band: null, words: null, sync: '', href: '', ...o });

// ---------------------------------------------------------------- 25 chuyên đề, 12 thì
async function lessonItems(me) {
  const items = [];
  for (const c of Object.values(CFG.COURSES || {})) {
    if ((c.TYPE || 'lessons') !== 'lessons') continue;
    const ids = new Set();
    for (const k of I.keys('tb-lesson-draft-v1-' + c.ID + '-')) ids.add(k.slice(('tb-lesson-draft-v1-' + c.ID + '-').length));
    const h = 'tb-lesson-history-v1-' + c.ID + '-', tail = '-' + me.id;
    for (const k of I.keys(h)) if (k.endsWith(tail)) ids.add(k.slice(h.length, -tail.length));
    if (!ids.size) continue;
    const list = await catalog(c.DATA_ROOT + '/danh_sach_buoi.json');
    for (const id of ids) {
      const meta = Array.isArray(list) ? list.find((l) => l.lesson_id === id) : null;
      const common = { course: c.KEY || Object.keys(CFG.COURSES).find((k) => CFG.COURSES[k] === c), courseLabel: c.NAV_LABEL || c.TITLE, lessonId: id,
        title: meta ? `Buổi ${pad2(meta.number)} – ${meta.title}` : `Buổi ${id}` };
      const url = (x) => `bai-tap.html?course=${q(common.course)}${x}#${q(id)}`;
      const d = Lesson.draft(c.ID, id);
      if (d && norm(d.student.name) === norm(me.name) && d.student.className === me.className) {
        items.push(base({ ...common, kind: 'draft', attemptId: d.attemptCode || '', status: 'doing', at: iso(d.savedAt), answered: d.answered, total: d.total, href: url('&tiep=1'), raw: d }));
      }
      for (const a of Lesson.attempts(c.ID, id, me.id)) {
        const s = a.scores || {}, p = s.provisional || {};
        const its = a.items || null;
        items.push(base({ ...common, kind: 'attempt', attemptId: a.attemptId, modeLabel: a.formatLabel || '', status: s.pending ? 'partial' : p.total ? 'graded' : 'ungraded', at: iso(a.submittedAt),
          correct: p.total ? int(p.correct) : null, total: p.total ? int(p.total) : null, waiting: s.pending || 0,
          wrong: its ? its.filter((x) => x.status === 'wrong').length : null, blank: its ? its.filter((x) => x.status === 'blank').length : int(s.unanswered),
          href: its ? url('&xem=' + q(a.attemptId)) : '', raw: a }));
      }
    }
  }
  return { items, notes: [] };
}

// ---------------------------------------------------------------- TOEIC Part 1–7
const PARTS = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ n, id: `TOEIC_${n < 5 ? 'L' : 'R'}_P${n}` }));
const sameStudent = (s, me) => !!s && norm(s.name) === norm(me.name) && s.className === me.className;
async function toeicItems(me) {
  const items = [], notes = [];
  const pending = read('tb-toeic-pending-submissions-v1');
  const waiting = new Set((Array.isArray(pending) ? pending : []).map((x) => x && x.payload && x.payload.submissionId));
  let unowned = false;
  for (const { n, id } of PARTS) {
    const hist = read('tb-toeic-history-v1-' + id) || {};
    const slugOf = (t) => (/(\d{2})\D*$/.exec(t) || [])[1] || '';
    const common = (t) => ({ course: 'toeic-p' + n, courseLabel: 'TOEIC Part ' + n, lessonId: t, title: `Part ${n} · Test ${slugOf(t) || t}` });
    const url = (t, x) => (slugOf(t) ? `toeic-part.html?part=${n}#test-${slugOf(t)}${x}` : '');
    for (const [t, raw] of Object.entries(hist)) {
      const list = (Array.isArray(raw) ? raw : []).filter((a) => a && a.attemptId);
      list.forEach((a) => {
        if (!a.student) { unowned = true; return; }
        if (!sameStudent(a.student, me)) return;
        // Trang Part đánh số lượt trên các lượt cùng phiên bản đề nên ở đây đếm giống như vậy.
        const peers = n <= 4 ? list.filter((x) => x.dataVersion === a.dataVersion) : list;
        const at = peers.indexOf(a) + 1, retry = a.mode === 'retry';
        const latestP1 = n === 1 && peers.filter((x) => x.mode === a.mode).pop() === a;
        const s = a.score || (n === 1 ? a : null);
        items.push(base({ ...common(t), kind: 'attempt', attemptId: a.attemptId, practice: retry, modeLabel: retry ? 'Luyện lại câu sai' : 'Cả đề',
          status: s && Number.isFinite(s.correct) ? 'graded' : 'ungraded', at: iso(a.submittedAt),
          correct: s ? int(s.correct) : null, total: s ? int(s.total) : int(a.total), wrong: s ? int(s.wrong) : null, blank: s ? int(s.blank) : int(a.blank),
          sync: waiting.has(a.attemptId) ? 'wait' : '',
          href: n === 1 ? (latestP1 ? url(t, (retry ? '-luyen-lai' : '') + '-ket-qua') : '') : url(t, '-luot-' + at), raw: a }));
      });
    }
    const dp = 'tb-toeic-draft-v1-' + id + '-';
    for (const k of I.keys(dp)) {
      const d = read(k);
      if (!d || !d.testId || !d.attemptId) continue;
      const retry = d.mode === 'retry' || k.endsWith('-retry');
      let owner = d.student;
      if (!owner && retry) {
        const all = (Array.isArray(hist[d.testId]) ? hist[d.testId] : []).filter((a) => a && a.attemptId);
        const src = (d.settings && d.settings.from && all.find((a) => a.attemptId === d.settings.from)) || all.filter((a) => a.mode !== 'retry').pop();
        owner = src && src.student;
      }
      if (!owner) { unowned = true; continue; }
      if (!sameStudent(owner, me)) continue;
      const ids = d.order || d.scope || d.ids;
      items.push(base({ ...common(d.testId), kind: 'draft', attemptId: d.attemptId, practice: retry, modeLabel: retry ? 'Luyện lại câu sai' : 'Cả đề', status: 'doing', at: iso(d.updatedAt || d.savedAt || d.startedAt),
        answered: countFilled(d.picks || d.answers), total: Array.isArray(ids) ? ids.length : null, href: url(d.testId, retry ? '-luyen-lai' : ''), raw: d }));
    }
  }
  if (unowned) notes.push({ text: 'Luyện đề TOEIC có bài cũ không ghi tên người làm nên không hiện ở đây. Em xem trong trang của từng Part.', href: 'toeic.html', label: 'Mở Luyện đề TOEIC' });
  return { items, notes };
}

// ---------------------------------------------------------------- IELTS
const P_INDEX = { 'passage-1': 'ielts/data/reading/passage-1/index.json', 'passage-2': 'ielts/reading-p2/data/reading/passage-2/index.json', 'passage-3': 'ielts/reading-p3/data/reading/passage-3/index.json' };
const ieltsMode = (m) => (m === 'test' || m === 'mock' ? 'Thi thử' : m === 'practice' ? 'Luyện tập' : '');
const fullStores = {
  reading: createAttemptStore({ prefix: 'ieltsReadingFull:v1:' }),
  listening: createAttemptStore({ prefix: 'ieltsListeningFull:v1:' }),
};
async function readingItems(me, p) {
  const items = [], scope = `${enc(p.id)}:${enc(p.classCode)}:`;
  const title = async (pid, lid) => { const c = P_INDEX[pid] && await catalog(P_INDEX[pid]); const l = c && (c.lessons || []).find((x) => x.id === lid); return l ? l.title : lid; };
  const common = (o, t) => ({ course: 'ielts-reading', courseLabel: 'IELTS Reading', lessonId: o.lessonId, title: `${String(o.passageId || '').replace('passage-', 'Passage ')} · ${t}` });
  for (const k of I.keys(I.PREFIX + 'attempt:' + scope)) {
    const a = read(k);
    if (!a || !a.attemptId || !a.lessonId || !a.passageId) continue;
    const r = a.result || null, rows = r && Array.isArray(r.rows) ? r.rows : null, retry = a.kind === 'retry';
    items.push(base({ ...common(a, a.lessonTitle || await title(a.passageId, a.lessonId)), kind: 'attempt', attemptId: a.attemptId, practice: retry, modeLabel: retry ? 'Luyện lại câu sai' : ieltsMode(a.mode),
      status: r ? 'graded' : 'ungraded', at: iso(a.submittedAt), correct: r ? int(r.correct) : null, total: r ? int(r.total) : null,
      wrong: rows ? rows.filter((x) => x.status !== 'correct' && x.status !== 'blank').length : null, blank: rows ? rows.filter((x) => x.status === 'blank').length : null,
      sync: queueState(I.PREFIX + 'syncq:', a.attemptId), href: retry ? '' : `ielts/lesson.html?p=${q(a.passageId)}&l=${q(a.lessonId)}&view=review&a=${q(a.attemptId)}`, raw: a }));
  }
  for (const k of I.keys(I.PREFIX + 'draft:' + scope)) {
    const d = read(k);
    if (!d || !d.attemptId) continue;
    const lessonId = d.lessonId || decodeURIComponent(k.slice((I.PREFIX + 'draft:' + scope).length).split(':')[0]);
    let passageId = d.passageId || (/^ielts-r-(p[123])/.exec(lessonId) || [])[1] || '';
    if (/^p\d$/.test(passageId)) passageId = 'passage-' + passageId[1];
    const retry = d.mode === 'retry', out = d.mode === 'test' && Number.isFinite(d.deadline) && Date.now() >= d.deadline;
    items.push(base({ ...common({ lessonId, passageId }, await title(passageId, lessonId)), kind: 'draft', attemptId: d.attemptId, practice: retry, modeLabel: retry ? 'Luyện lại câu sai' : ieltsMode(d.mode),
      status: out ? 'expired' : 'doing', at: iso(d.updatedAt || d.startedAt), answered: countFilled(d.answers), total: retry && Array.isArray(d.include) ? d.include.length : null,
      href: passageId ? `ielts/lesson.html?p=${q(passageId)}&l=${q(lessonId)}${retry && d.parentAttemptId ? '&view=review&a=' + q(d.parentAttemptId) : ''}` : '', raw: d }));
  }
  return items;
}
function fullItems(kind, p) {
  const st = fullStores[kind], who = { key: p.id }, items = [], reading = kind === 'reading';
  const dir = reading ? 'ielts/reading-full/' : 'ielts/listening/full-test-';
  const common = (o) => ({ course: 'ielts-' + kind + '-full', courseLabel: reading ? 'IELTS Reading Full Test' : 'IELTS Listening Full Test', lessonId: o.fullTestId, title: o.title || (o.book ? `Cambridge ${o.book} · Test ${o.test}` : o.fullTestId) });
  for (const a of st.history(who)) {
    const ok = a.status === 'scored';
    items.push(base({ ...common(a), kind: 'attempt', attemptId: a.attemptId, modeLabel: ieltsMode(a.mode), status: ok ? 'graded' : 'ungraded', at: iso(a.submittedAt),
      correct: ok ? int(a.rawScore) : null, total: ok ? int(a.maxScore) : null, wrong: Array.isArray(a.wrongNumbers) ? a.wrongNumbers.length : null, blank: Array.isArray(a.blankNumbers) ? a.blankNumbers.length : null,
      band: ok ? a.bandLabel || a.bandScore || null : null, sync: queueState(st.prefix + 'syncq:', a.attemptId), href: `${dir}result.html?id=${q(a.fullTestId)}&a=${q(a.attemptId)}`, raw: a }));
  }
  const pre = `${st.prefix}${enc(p.id)}:`;
  for (const k of I.keys(pre)) {
    if (!k.endsWith(':draft')) continue;
    const d = st.getDraft(who, decodeURIComponent(k.slice(pre.length, -':draft'.length)));
    if (!d) continue;
    const out = d.mode === 'mock' && (d.locked || (Number.isFinite(d.deadline) && Date.now() >= d.deadline));
    items.push(base({ ...common(d), kind: 'draft', attemptId: d.attemptId, modeLabel: ieltsMode(d.mode), status: out ? 'expired' : 'doing', at: iso(d.updatedAt || d.lastSavedAt || d.startedAt),
      answered: countFilled(d.responses), total: reading ? 40 : null, href: `${dir}exam.html?id=${q(d.fullTestId)}${d.mode ? '&mode=' + q(d.mode) : ''}`, raw: d }));
  }
  return items;
}
async function listeningItems(p) {
  const P = 'ieltsListening:v1:', pre = P + enc(p.id) + ':', items = [];
  for (const k of I.keys(pre)) {
    const m = /^(.+):(draft|history)$/.exec(k.slice(pre.length));
    const v = m && read(k);
    if (!v) continue;
    const testId = decodeURIComponent(m[1]);
    for (const a of Array.isArray(v) ? v : [v]) {
      if (!a || a.testId !== testId) continue;
      const sid = a.sectionId || (/S0?(\d)$/.test(testId) ? 'section-' + RegExp.$1 : '');
      let title = a.title;
      if (!title && sid) { const c = await catalog(`ielts/data/ielts-listening/${sid}/index.json`); title = c && ((c.tests || []).find((t) => t.id === testId) || {}).title; }
      const common = { course: 'ielts-listening', courseLabel: 'IELTS Listening', lessonId: testId, title: `Section ${sid.slice(-1)} · ${title || testId}${a.book ? ` (Cambridge ${a.book} Test ${a.test})` : ''}` };
      const url = (page, x) => (sid ? `ielts/listening/${page}.html?s=${q(sid)}&t=${q(testId)}${x}` : '');
      if (m[2] === 'draft') {
        if (a.status !== 'in_progress') continue;
        items.push(base({ ...common, kind: 'draft', attemptId: '', status: 'doing', modeLabel: 'Luyện tập', at: iso(a.updatedAt || a.startedAt), answered: null, href: url('practice', ''), raw: a }));
      } else if (a.attemptId) {
        const ok = a.status === 'scored';
        items.push(base({ ...common, kind: 'attempt', attemptId: a.attemptId, modeLabel: 'Luyện tập', status: ok ? 'graded' : 'ungraded', at: iso(a.submittedAt), correct: ok ? int(a.correctCount) : null, total: ok ? int(a.maxScore) : null,
          wrong: Array.isArray(a.wrongQuestions) ? a.wrongQuestions.length : null, blank: Array.isArray(a.unansweredQuestions) ? a.unansweredQuestions.length : null,
          sync: queueState(P + 'syncq:', a.attemptId), href: url('result', '&a=' + q(a.attemptId)), raw: a }));
      }
    }
  }
  return items;
}
async function writingItems(p) {
  const NS = 'ielts:writing:v1:', items = [];
  const keys = [...I.keys(`${NS}attempt:${enc(p.id)}:`), ...I.keys(`${NS}draft:${enc(p.id)}:`)];
  if (!keys.length) return items;
  const cat = await catalog('ielts/writing/data/catalog.json');
  const lessons = ((cat && cat.tasks) || []).flatMap((t) => t.lessons || []);
  const words = (s) => (String(s || '').trim().match(/\S+/g) || []).length;
  for (const k of keys) {
    const o = read(k);
    if (!o || !o.lessonId) continue;
    const l = lessons.find((x) => x.id === o.lessonId);
    const common = { course: 'ielts-writing', courseLabel: 'IELTS Writing', lessonId: o.lessonId, title: `Task 2 · ${o.lessonTitle || (l && l.title) || o.lessonId}` };
    if (k.startsWith(NS + 'attempt:')) {
      if (!o.attemptId) continue;
      items.push(base({ ...common, kind: 'attempt', attemptId: o.attemptId, status: 'waiting', at: iso(o.submittedAt), words: int(o.wordCount), sync: queueState(NS + 'syncq:', o.attemptId), href: `ielts/writing/index.html#${q(o.lessonId)}/lich-su`, raw: o }));
    } else if (String(o.essay || '').trim() || Object.values(o.outline || {}).some(filled)) {
      items.push(base({ ...common, kind: 'draft', attemptId: o.draftId || '', status: 'doing', at: iso(o.updatedAt || o.savedAt || o.createdAt), words: words(o.essay), href: `ielts/writing/index.html#${q(o.lessonId)}`, raw: o }));
    }
  }
  return items;
}
/** Từ vựng IELTS nằm trong IndexedDB. Máy chưa từng mở phần từ vựng thì không tạo CSDL mới. */
async function vocabSummary(p) {
  const { DB_NAME, cardsOf } = await import('../../../ielts/js/vocab/db.js');
  if (!window.indexedDB) return null;
  if (indexedDB.databases) { const l = await indexedDB.databases().catch(() => null); if (l && !l.some((d) => d.name === DB_NAME)) return null; }
  const cards = [...(await cardsOf(p.id)).values()];
  const now = Date.now();
  return cards.length ? { cards, due: cards.filter((c) => c.dueAt != null && c.dueAt <= now).length, href: 'ielts/vocab.html?mode=flash&status=due' } : null;
}
async function ieltsItems(me) {
  const p = I.profiles().find((x) => x.id === me.id);
  if (!p) return { items: [], notes: [] };
  const notes = [], items = [];
  const part = async (label, fn) => { try { items.push(...await fn()); } catch (e) { console.warn('[Việc học]', label, e); notes.push({ text: `Không đọc được dữ liệu ${label} trên máy này. Bài làm không bị thay đổi.` }); } };
  await part('IELTS Reading', () => readingItems(me, p));
  await part('IELTS Reading Full Test', () => fullItems('reading', p));
  await part('IELTS Listening', () => listeningItems(p));
  await part('IELTS Listening Full Test', () => fullItems('listening', p));
  await part('IELTS Writing', () => writingItems(p));
  let vocab = null;
  try { vocab = await vocabSummary(p); } catch (e) { notes.push({ text: 'Không đọc được tiến độ từ vựng IELTS trên máy này.' }); }
  return { items, notes, vocab };
}

// ---------------------------------------------------------------- Luyện nghe A1–B2
async function ngheItems(me) {
  const items = [], P = 'listening-a1-b2:', byKey = [];
  for (const k of LN.keys(P)) {
    const m = k.slice(P.length).split(':');           // <version>:<sid>:<bài>[:history]; bản nháp luyện sai có mã "<bài>%3Awrong"
    if (m.length < 3 || decodeURIComponent(m[1]) !== me.id || m[2] === 'vocab') continue;
    byKey.push({ k, version: decodeURIComponent(m[0]), id: decodeURIComponent(m[2]), history: m[3] === 'history' });
  }
  if (!byKey.length) return { items, notes: [] };
  const man = await catalog('data/listening-a1-b2/manifest.json');
  const levels = new Map();
  for (const { k, version, id, history } of byKey) {
    const retry = /:wrong$/.test(id), lessonId = id.replace(/:wrong$/, ''), lv = lessonId.split('-')[0];
    if (!levels.has(lv)) { const L = man && (man.levels || []).find((x) => x.id === lv && x.course); levels.set(lv, L ? await catalog('data/listening-a1-b2/' + L.course) : null); }
    const course = levels.get(lv), current = !course || course.version === version;
    let meta = null;
    for (const u of (course && course.units) || []) meta = meta || (u.lessons || []).find((x) => x.id === lessonId) || null;
    const common = { course: 'nghe-' + lv, courseLabel: 'Luyện nghe ' + lv.toUpperCase(), lessonId, title: meta ? meta.titleVi || meta.title : lessonId };
    const url = (x) => (current ? `luyen-nghe/index.html#/${q(lv)}/bai/${q(lessonId)}${x}` : '');
    const v = read(k);
    if (!v) continue;
    if (history) {
      for (const a of Array.isArray(v) ? v : []) {
        if (!a || !a.submissionId) continue;
        const wrongMode = a.mode === 'wrong', ids = Array.isArray(a.wrongIds) ? a.wrongIds : null;
        const blank = ids && a.responses ? ids.filter((x) => !filled(a.responses[x])).length : null;
        items.push(base({ ...common, kind: 'attempt', attemptId: a.submissionId, practice: wrongMode, modeLabel: wrongMode ? 'Luyện lại câu sai' : 'Cả bài', status: Number.isFinite(a.correct) ? 'graded' : 'ungraded', at: iso(a.submittedAt),
          correct: int(a.correct), total: int(a.total), wrong: ids && blank != null ? ids.length - blank : null, blank, sync: queueState(P + 'syncq:', a.submissionId), href: url('/ket-qua?lan=' + q(a.submissionId)), raw: a, version }));
      }
    } else if (countFilled(v.responses)) {
      items.push(base({ ...common, kind: 'draft', attemptId: '', practice: retry, modeLabel: retry ? 'Luyện lại câu sai' : 'Cả bài', status: 'doing', at: iso(v.updatedAt || v.startedAt), answered: countFilled(v.responses), href: url(retry ? '/luyen-sai' : ''), raw: v, version }));
    }
  }
  return { items, notes: [] };
}

const ADAPTERS = { lesson: lessonItems, toeic: toeicItems, ielts: ieltsItems, nghe: ngheItems };
/** Dữ liệu của một hồ sơ. Lỗi ở một nguồn không làm mất các nguồn khác. Mục trùng mã lượt chỉ giữ một. */
export async function collect(me) {
  let r;
  try { r = await ADAPTERS[me.src](me); }
  catch (e) { console.warn('[Việc học]', me.src, e); return { items: [], vocab: null, notes: [{ text: `Không đọc được dữ liệu ${SRC_LABEL[me.src]} trên máy này. Bài làm không bị thay đổi.` }] }; }
  const seen = new Set();
  const items = r.items.filter((it) => { if (!it.attemptId) return true; const k = it.course + '|' + it.kind + '|' + it.lessonId + '|' + it.attemptId; if (seen.has(k)) return false; seen.add(k); return true; });
  return { items, vocab: r.vocab || null, notes: r.notes || [] };
}
/** Khóa khai báo trên website nhưng lớp đọc này chưa hỗ trợ. */
export const unsupported = () => Object.values(CFG.COURSES || {}).filter((c) => c.TYPE && c.TYPE !== 'lessons' && c.TYPE !== 'parts').map((c) => c.TITLE);
