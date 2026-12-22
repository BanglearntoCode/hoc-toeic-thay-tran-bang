// Tải dữ liệu Vocabulary v3. Các nhánh (mỗi nhánh một index.json, tính từ URL của module này):
//   Passage 1: ../../data/vocabulary/index.json   Passage 2/3: ../../reading-pN/data/vocabulary/index.json
//   Passage 1 Cambridge 15–20: ../../data/vocabulary-p1c/index.json – bài dạng "reading-embedded": bộ từ đọc từ mảng
//   vocabulary của chính file bài Reading (adapter bên dưới), quiz tạo trong trình duyệt từ bộ từ của bài.
// Mọi đường dẫn (lesson, quiz, dictionary, config) tính tương đối với index.json của CHÍNH nhánh đó.
// Nhánh nào thiếu hoặc lỗi thì bỏ qua (các nhánh còn lại vẫn chạy). Join theo lessonId, không theo tên bài.
// Kho từ gộp theo wordId (các dictionary không mâu thuẫn: cùng wordId = cùng nghĩa, cùng từ loại).
// Chỉ tải tài nguyên khi cần: dictionary + config, bài và quiz tải theo từng bài.

export const VOCAB_VERSION = 3;
export const INDEX_URL = new URL('../../data/vocabulary/index.json', import.meta.url);
export const BRANCH_URLS = [
  INDEX_URL,
  new URL('../../reading-p2/data/vocabulary/index.json', import.meta.url),
  new URL('../../reading-p3/data/vocabulary/index.json', import.meta.url),
  new URL('../../data/vocabulary-p1c/index.json', import.meta.url),
];

export class VocabError extends Error {}

async function getJson(url) {
  let res;
  try { res = await fetch(url, { cache: 'no-cache' }); }
  catch (e) { throw new VocabError('Mất kết nối mạng hoặc máy chủ không phản hồi khi tải dữ liệu từ vựng.'); }
  if (!res.ok) throw new VocabError(`Máy chủ trả về lỗi ${res.status} khi tải ${url.pathname.split('/').slice(-2).join('/')}.`);
  try { return await res.json(); }
  catch (e) { throw new VocabError('Tệp dữ liệu từ vựng bị lỗi định dạng JSON.'); }
}
const need = (c, m) => { if (!c) throw new VocabError('Dữ liệu từ vựng không hợp lệ: ' + m); };
const memo = new Map();
function once(key, fn) {
  if (!memo.has(key)) memo.set(key, fn().catch((e) => { memo.delete(key); throw e; }));
  return memo.get(key);
}

async function loadBranch(url) {
  const idx = await getJson(url);
  need(idx && idx.version === VOCAB_VERSION, `version của index phải là ${VOCAB_VERSION}.`);
  need(Array.isArray(idx.lessons) && idx.dictionary && idx.config, 'thiếu lessons, dictionary hoặc config.');
  const dictionaryUrl = new URL(idx.dictionary, url), configUrl = new URL(idx.config, url);
  const lessons = idx.lessons.filter((l) => l && l.lessonId && l.lesson && (l.quiz || l.format === 'reading-embedded'))
    .map((l) => ({ ...l, lessonUrl: new URL(l.lesson, url), quizUrl: l.quiz ? new URL(l.quiz, url) : null, dictionaryUrl, configUrl }));
  return { ...idx, url, lessons, dictionaryUrl, configUrl };
}

export function loadIndex() {
  return once('index', async () => {
    const settled = await Promise.allSettled(BRANCH_URLS.map(loadBranch));
    const ok = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    if (!ok.length) throw settled[0].reason instanceof VocabError ? settled[0].reason : new VocabError('Không tải được dữ liệu từ vựng.');
    const seen = new Set(), lessons = [];
    for (const b of ok) for (const l of b.lessons) if (!seen.has(l.lessonId)) { seen.add(l.lessonId); lessons.push(l); }
    const first = ok[0];
    return { ...first, lessons, branches: ok, failedBranches: settled.filter((r) => r.status === 'rejected').length,
      dictionaryUrl: first.dictionaryUrl, configUrl: first.configUrl };
  });
}

export function loadDictionary() {
  return once('dict', async () => {
    const idx = await loadIndex();
    const urls = [...new Set(idx.branches.map((b) => b.dictionaryUrl.href))];
    const parts = await Promise.allSettled(urls.map((u) => getJson(new URL(u))));
    const good = parts.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    if (!good.length) throw parts[0].reason;
    const out = {};
    for (const d of good) {
      need(d && typeof d === 'object' && !Array.isArray(d), 'dictionary phải là object khóa wordId.');
      for (const [k, v] of Object.entries(d)) if (!out[k]) out[k] = v; // cùng wordId = cùng nghĩa → giữ một mục
    }
    return out;
  });
}

export function loadConfig() {
  return once('config', async () => {
    const idx = await loadIndex();
    const c = await getJson(idx.configUrl);
    need(Array.isArray(c.intervalMinutes) && c.intervalMinutes.length >= 4, 'thiếu intervalMinutes.');
    return c;
  });
}

export async function lessonMeta(lessonId) {
  const idx = await loadIndex();
  return idx.lessons.find((l) => l.lessonId === lessonId) || null;
}

export function loadLessonVocab(lessonId) {
  return once('lesson:' + lessonId, async () => {
    const meta = await lessonMeta(lessonId);
    if (!meta) throw new VocabError('Bài này chưa có bộ từ vựng.');
    const [raw, dict] = await Promise.all([getJson(meta.lessonUrl), loadDictionary()]);
    const d = meta.format === 'reading-embedded' ? embeddedToV3(raw, lessonId) : raw;
    need(d && d.lessonId === lessonId, 'lessonId của bộ từ không khớp.');
    need(Array.isArray(d.items) && d.items.length, 'thiếu items.');
    for (const x of d.items) need(dict[x.wordId], `không có mục ${x.wordId} trong dictionary.`);
    return { meta, items: d.items };
  });
}

export function loadQuiz(lessonId) {
  return once('quiz:' + lessonId, async () => {
    const meta = await lessonMeta(lessonId);
    if (!meta) throw new VocabError('Bài này chưa có bộ từ vựng.');
    if (!meta.quizUrl) {
      const [{ items }, dict] = await Promise.all([loadLessonVocab(lessonId), loadDictionary()]);
      return buildQuiz(lessonId, items, dict);
    }
    const q = await getJson(meta.quizUrl);
    need(q && q.lessonId === lessonId && Array.isArray(q.questions), 'tệp quiz không hợp lệ.');
    return q.questions;
  });
}

/** Mọi bài có từ vựng (dùng cho Kho từ vựng và Flashcard "Tất cả"). Bài nào lỗi tải thì bỏ qua. */
export async function loadAllLessons() {
  const idx = await loadIndex();
  const r = await Promise.allSettled(idx.lessons.map((l) => loadLessonVocab(l.lessonId)));
  const ok = r.filter((x) => x.status === 'fulfilled').map((x) => x.value);
  if (!ok.length && r.length) throw r[0].reason;
  return ok;
}

// ---------- Adapter "reading-embedded" (Passage 1 Cambridge 15–20) ----------
/** File bài Reading có mảng vocabulary [{id, term, meaningVi, meaningEn, paragraphId, offset, surfaceForm, sourceSentence, review, set}] → bộ từ v3. */
export function embeddedToV3(lesson, lessonId) {
  need(lesson && lesson.id === lessonId, 'file bài không khớp lessonId.');
  need(Array.isArray(lesson.vocabulary) && lesson.vocabulary.length, 'bài chưa có vocabulary.');
  const items = lesson.vocabulary.map((v) => {
    need(v.id && v.term && v.review && v.review.prompt && v.review.answer, `thẻ ${v.id || '?'} thiếu dữ liệu.`);
    return {
      wordId: v.id, quick: Number(v.set) <= 2, paragraphId: v.paragraphId, offset: v.offset, surfaceForm: v.surfaceForm,
      sourceSentence: v.sourceSentence, linkedQuestionIds: [], exampleEn: v.sourceSentence, exampleVi: '',
      review: { prompt: String(v.review.prompt).replace(/_{3,}/g, '____'), answer: v.review.answer }, set: Number(v.set) || 1,
    };
  });
  return { lessonId, items };
}

/** Quiz 4 dạng (en_vi, vi_en, paraphrase, context) từ bộ từ của bài; phương án nhiễu lấy trong cùng bài, cố định theo id thẻ. */
export function buildQuiz(lessonId, items, dict) {
  const words = items.map((x) => dict[x.wordId]).filter(Boolean);
  const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const pick = (w, key, n) => {
    const seen = new Set([String(w[key]).toLowerCase()]);
    const pool = words.filter((x) => x.id !== w.id && x[key] && !seen.has(String(x[key]).toLowerCase()))
      .sort((a, b) => hash(w.id + key + a.id) - hash(w.id + key + b.id));
    const out = [];
    for (const x of pool) { const k = String(x[key]).toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push(x); if (out.length === n) break; }
    return out;
  };
  const opts = (w, key, textOf) => {
    const list = [w, ...pick(w, key, 3)].map((x) => ({ id: x.id, text: textOf(x) }));
    return list.sort((a, b) => hash(w.id + a.id) - hash(w.id + b.id));
  };
  const out = [];
  for (const item of items) {
    const w = dict[item.wordId]; if (!w) continue;
    out.push({ id: `${lessonId}-${w.id}-en_vi`, type: 'en_vi', wordId: w.id, prompt: w.lemma, options: opts(w, 'meaningVi', (x) => x.meaningVi), answerId: w.id });
    out.push({ id: `${lessonId}-${w.id}-vi_en`, type: 'vi_en', wordId: w.id, prompt: w.meaningVi, options: opts(w, 'lemma', (x) => x.lemma), answerId: w.id });
    if (w.definitionEn) out.push({ id: `${lessonId}-${w.id}-paraphrase`, type: 'paraphrase', wordId: w.id, prompt: w.lemma, options: opts(w, 'definitionEn', (x) => x.definitionEn), answerId: w.id });
    out.push({ id: `${lessonId}-${w.id}-context`, type: 'context', wordId: w.id, prompt: `${item.review.prompt} (${w.meaningVi})`, options: opts(w, 'lemma', (x) => x.lemma), answerId: w.id });
  }
  return out;
}
