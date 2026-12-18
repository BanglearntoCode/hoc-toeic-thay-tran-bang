// Logic thuần của Vocabulary v3 (không DOM, không lưu trữ) để kiểm thử được bằng Node.
import { shuffle } from '../vocabulary.mjs';

export const MASTERY_LEVEL = 6;
export const RATINGS = ['again', 'hard', 'good', 'easy'];

/** Học đủ: chia theo item.set (thứ tự file). Học nhanh: quick=true theo thứ tự file, nhóm setSize. */
export function learnGroups(items, kind, setSize = 10) {
  if (kind === 'full') {
    const sets = [...new Set(items.map((x) => x.set))].sort((a, b) => a - b);
    return sets.map((s) => items.filter((x) => x.set === s).map((x) => x.wordId));
  }
  const q = items.filter((x) => x.quick).map((x) => x.wordId);
  const out = [];
  for (let i = 0; i < q.length; i += setSize) out.push(q.slice(i, i + setSize));
  return out;
}

/** Mini quiz sau mỗi nhóm: n từ khác nhau trong nhóm, dạng xoay vòng, trộn phương án. */
export function miniQuiz(groupWordIds, bank, n = 5, rand = Math.random) {
  const types = shuffle(['en_vi', 'vi_en', 'paraphrase', 'context'], rand);
  return shuffle(groupWordIds, rand).slice(0, n).map((w, i) => {
    const q = bank.find((x) => x.wordId === w && x.type === types[i % 4]) || bank.find((x) => x.wordId === w);
    if (!q) throw new Error('Thiếu câu quiz cho ' + w);
    return { qid: q.id, order: shuffle(q.options, rand).map((o) => o.id) };
  });
}

/** Lưu thứ tự một lần cho phiên (chỉ id), để khôi phục đúng sau khi tải lại. */
export const freezeQuiz = (qs) => qs.map((q) => ({ qid: q.id, order: q.options.map((o) => o.id) }));
export function thaw(frozen, bank) {
  const byId = new Map(bank.map((q) => [q.id, q]));
  return frozen.map((f) => {
    const q = byId.get(f.qid);
    if (!q) return null;
    const opts = new Map(q.options.map((o) => [o.id, o]));
    return { ...q, options: f.order.map((id) => opts.get(id)).filter(Boolean) };
  }).filter(Boolean);
}
/** Chấm theo option.id === answerId, không bao giờ theo vị trí. */
export const isCorrect = (q, optionId) => !!optionId && optionId === q.answerId;

/** Vị trí của surfaceForm trong sourceSentence (dựa trên offset trong đoạn). */
export function sentenceSpan(paragraphText, item) {
  const s = item.sourceSentence;
  let start = -1, from = 0;
  for (;;) {
    const i = paragraphText.indexOf(s, from);
    if (i < 0) break;
    if (i <= item.offset && item.offset < i + s.length) { start = i; break; }
    from = i + 1;
  }
  const rel = start >= 0 ? item.offset - start : s.indexOf(item.surfaceForm);
  return { sentenceStart: start, wordStart: rel, wordEnd: rel + item.surfaceForm.length };
}
/** Tách câu nguồn thành [trước, từ, sau] mà không cần đoạn văn (dự phòng). */
export function splitSentence(item, paragraphText) {
  const sp = paragraphText ? sentenceSpan(paragraphText, item) : { wordStart: item.sourceSentence.indexOf(item.surfaceForm) };
  const a = sp.wordStart >= 0 ? sp.wordStart : item.sourceSentence.indexOf(item.surfaceForm);
  const b = a + item.surfaceForm.length;
  return [item.sourceSentence.slice(0, a), item.sourceSentence.slice(a, b), item.sourceSentence.slice(b)];
}

/** Câu ví dụ khuyết từ (cho phần gõ lemma). Trả về null nếu không che được hết → không hiển thị câu. */
export function blankExample(example, lemma) {
  const stem = /[ey]$/.test(lemma) && lemma.length > 3 ? lemma.slice(0, -1) : lemma;
  const re = new RegExp('\\b' + stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\p{L}]*', 'giu');
  if (!re.test(example)) return null;
  const out = example.replace(re, '____');
  return out.toLowerCase().includes(lemma.toLowerCase()) ? null : out;
}

/** Số ô trống trong review.prompt (một lần nhập áp dụng cho mọi ô). */
export const blanksIn = (prompt) => String(prompt).split('____').length - 1;

// ---------- Trạng thái thẻ ----------
export const isMastered = (c) => !!c && c.level >= MASTERY_LEVEL && (c.lastRating === 'good' || c.lastRating === 'easy');
export const isSeen = (c) => !!c && ((c.views || 0) > 0 || (c.seen || 0) > 0);
export const isHard = (c) => !!c && (c.lastRating === 'again' || c.lastRating === 'hard' || c.known === 'unknown' || c.known === 'unsure' || (c.quizFails || 0) > 0 && !(c.quizOkAt > c.quizFailedAt));
export const isDue = (c, now = Date.now()) => !!c && c.dueAt != null && c.dueAt <= now;
export const isLearning = (c) => !!c && !isMastered(c) && (c.level != null || c.known === 'unsure' || c.known === 'unknown');

/** Thống kê một tập mục (wordIds) theo thẻ của học sinh. */
export function summarize(wordIds, cards, now = Date.now()) {
  const endOfDay = new Date(now); endOfDay.setHours(23, 59, 59, 999);
  const s = { total: wordIds.length, seen: 0, known: 0, unsure: 0, learning: 0, mastered: 0, due: 0, dueToday: 0, fav: 0 };
  for (const w of wordIds) {
    const c = cards.get(w);
    if (!c) continue;
    if (isSeen(c)) s.seen++;
    if (c.known === 'known') s.known++;
    if (isHard(c)) s.unsure++;
    if (isLearning(c)) s.learning++;
    if (isMastered(c)) s.mastered++;
    if (isDue(c, now)) s.due++;
    if (c.dueAt != null && c.dueAt <= endOfDay.getTime()) s.dueToday++;
    if (c.fav) s.fav++;
  }
  return s;
}

/** Bộ lọc flashcard, độc lập với nhau. */
export function filterDeck(entries, cards, f, now = Date.now()) {
  return entries.filter(({ word }) => {
    const c = cards.get(word.id);
    if (f.status === 'due' && !isDue(c, now)) return false;
    if (f.status === 'hard' && !isHard(c)) return false;
    if (f.status === 'fav' && !(c && c.fav)) return false;
    if (f.topic && !(word.topics || []).includes(f.topic)) return false;
    if (f.level && word.levelEstimate !== f.level) return false;
    if (f.pos && word.pos !== f.pos) return false;
    return true;
  });
}

export const POS_LABEL = { N: 'danh từ', V: 'động từ', Adj: 'tính từ', Adv: 'trạng từ' };
export const posLabel = (p) => POS_LABEL[p] || p;
