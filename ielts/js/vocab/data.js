// Tải dữ liệu Vocabulary v3. Điểm vào duy nhất: ../../data/vocabulary/index.json (tính từ URL của module này).
// Mọi đường dẫn trong index tính tương đối với chính index. Join theo lessonId, không theo tên bài.
// Chỉ tải tài nguyên khi cần: dictionary + config dùng chung, bài và quiz tải theo từng bài.

export const VOCAB_VERSION = 3;
export const INDEX_URL = new URL('../../data/vocabulary/index.json', import.meta.url);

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

export function loadIndex() {
  return once('index', async () => {
    const idx = await getJson(INDEX_URL);
    need(idx && idx.version === VOCAB_VERSION, `version của index phải là ${VOCAB_VERSION}.`);
    need(Array.isArray(idx.lessons) && idx.dictionary && idx.config, 'thiếu lessons, dictionary hoặc config.');
    const lessons = idx.lessons.filter((l) => l && l.lessonId && l.lesson && l.quiz)
      .map((l) => ({ ...l, lessonUrl: new URL(l.lesson, INDEX_URL), quizUrl: new URL(l.quiz, INDEX_URL) }));
    return { ...idx, lessons, dictionaryUrl: new URL(idx.dictionary, INDEX_URL), configUrl: new URL(idx.config, INDEX_URL) };
  });
}

export function loadDictionary() {
  return once('dict', async () => {
    const idx = await loadIndex();
    const d = await getJson(idx.dictionaryUrl);
    need(d && typeof d === 'object' && !Array.isArray(d), 'dictionary phải là object khóa wordId.');
    return d;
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
    const [d, dict] = await Promise.all([getJson(meta.lessonUrl), loadDictionary()]);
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
    const q = await getJson(meta.quizUrl);
    need(q && q.lessonId === lessonId && Array.isArray(q.questions), 'tệp quiz không hợp lệ.');
    return q.questions;
  });
}

/** Mọi bài có từ vựng (dùng cho Kho từ vựng và Flashcard "Tất cả"). */
export async function loadAllLessons() {
  const idx = await loadIndex();
  return Promise.all(idx.lessons.map((l) => loadLessonVocab(l.lessonId)));
}
