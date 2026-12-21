// Tải dữ liệu Vocabulary v3. Các nhánh (mỗi nhánh một index.json, tính từ URL của module này):
//   Passage 1: ../../data/vocabulary/index.json   Passage 2/3: ../../reading-pN/data/vocabulary/index.json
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
  const lessons = idx.lessons.filter((l) => l && l.lessonId && l.lesson && l.quiz)
    .map((l) => ({ ...l, lessonUrl: new URL(l.lesson, url), quizUrl: new URL(l.quiz, url), dictionaryUrl, configUrl }));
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

/** Mọi bài có từ vựng (dùng cho Kho từ vựng và Flashcard "Tất cả"). Bài nào lỗi tải thì bỏ qua. */
export async function loadAllLessons() {
  const idx = await loadIndex();
  const r = await Promise.allSettled(idx.lessons.map((l) => loadLessonVocab(l.lessonId)));
  const ok = r.filter((x) => x.status === 'fulfilled').map((x) => x.value);
  if (!ok.length && r.length) throw r[0].reason;
  return ok;
}
