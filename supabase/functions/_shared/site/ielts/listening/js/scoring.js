// Chấm bài: dùng NGUYÊN bộ chấm đi kèm database (tools/score.mjs → scoreTest(questions, answers, responses)).
// Module này chỉ chuẩn bị responses theo ID câu/nhóm, kiểm tra testId và suy ra trạng thái từng câu để hiển thị.
const loadAnswers = null, loadScorer = null; class DataError extends Error {}

export class ScoreError extends Error {}

/** Chỉ giữ các khóa là id câu / id nhóm của đề; giá trị là chuỗi (text/radio/select) hoặc mảng (checkbox_group). */
export function collectResponses(questions, raw) {
  const out = {};
  for (const g of questions.groups) {
    if (isSetGroup(g)) {
      if (Array.isArray(raw[g.id])) out[g.id] = raw[g.id].filter((v) => typeof v === 'string');
      continue;
    }
    for (const q of g.questions) if (typeof raw[q.id] === 'string') out[q.id] = raw[q.id];
  }
  return out;
}

/** Số câu đã trả lời (theo số câu gốc). */
export function answeredNumbers(questions, raw) {
  const set = new Set();
  for (const g of questions.groups) {
    if (isSetGroup(g)) {
      const k = Array.isArray(raw[g.id]) ? new Set(raw[g.id].filter((v) => typeof v === 'string' && v.trim())).size : 0;
      g.questionNumbers.slice().sort((a, b) => a - b).slice(0, k).forEach((n) => set.add(n));
      continue;
    }
    for (const q of g.questions) if (typeof raw[q.id] === 'string' && raw[q.id].trim()) set.add(q.number);
  }
  return set;
}

export const isSetGroup = (g) => g.questions.length > 0 && g.questions.every((q) => q.inputType === 'checkbox_group');

/**
 * Tình trạng điền bài theo đơn vị hiển thị:
 *   blanks: số câu đơn còn trống; sets: [{ g, nums, picked, need }] cho nhóm chọn nhiều đáp án;
 *   partial: Set các số câu thuộc nhóm mới chọn một phần (cả cặp cùng hiển thị “một phần”).
 */
export function fillStatus(questions, raw) {
  const blanks = [], sets = [], partial = new Set();
  for (const g of questions.groups) {
    if (isSetGroup(g)) {
      const nums = g.questionNumbers.slice().sort((a, b) => a - b);
      const need = Number.isInteger(g.constraints && g.constraints.selectCount) ? g.constraints.selectCount : nums.length;
      const picked = Array.isArray(raw[g.id]) ? new Set(raw[g.id].filter((v) => typeof v === 'string' && v.trim())).size : 0;
      sets.push({ g, nums, picked, need });
      if (picked > 0 && picked < need) nums.forEach((n) => partial.add(n));
      continue;
    }
    for (const q of g.questions) if (!(typeof raw[q.id] === 'string' && raw[q.id].trim())) blanks.push(q.number);
  }
  return { blanks, sets, partial };
}

/**
 * Đếm đúng / sai / bỏ trống từ kết quả scoreTest (README của database):
 *  - wrongQuestions, unansweredQuestions chỉ gồm câu đơn;
 *  - mỗi groupResults: bỏ trống += unanswered, sai += missing − unanswered.
 * Tổng luôn phải bằng maxScore.
 */
export function tally(result) {
  if (!result || result.status !== 'scored') return null;
  const gr = result.groupResults || [];
  const correct = result.correctCount;
  const blank = (result.unansweredQuestions || []).length + gr.reduce((s, g) => s + (g.unanswered || 0), 0);
  const wrong = (result.wrongQuestions || []).length + gr.reduce((s, g) => s + ((g.missing || 0) - (g.unanswered || 0)), 0);
  const ok = correct + wrong + blank === result.maxScore;
  if (!ok) console.warn('[IELTS Listening] Tổng đúng + sai + trống không bằng điểm tối đa', { correct, wrong, blank, max: result.maxScore });
  return { correct, wrong, blank, ok };
}

/**
 * Tải answers.json đúng bài, kiểm tra testId, gọi scoreTest.
 * Lỗi tải/khớp mã → ném ScoreError (KHÔNG trả về điểm 0).
 */
export async function gradeAttempt({ meta, questions, scorerUrl, responses }) {
  let answers, scoreTest;
  try { [answers, scoreTest] = await Promise.all([loadAnswers(meta), loadScorer(scorerUrl)]); }
  catch (e) { throw new ScoreError(e instanceof DataError ? e.message : 'Không tải được đáp án hoặc bộ chấm điểm.'); }
  if (answers.testId !== questions.id) throw new ScoreError('Đáp án không khớp với bài đang làm.');
  let result;
  try { result = scoreTest(questions, answers, collectResponses(questions, responses)); }
  catch (e) { throw new ScoreError('Bộ chấm điểm gặp lỗi với dữ liệu bài này.'); }
  if (!result || !['scored', 'needs_review', 'invalid'].includes(result.status)) throw new ScoreError('Bộ chấm điểm trả về kết quả không hợp lệ.');
  return { result, answers };
}

/** Trạng thái từng câu sau khi chấm: 'correct' | 'wrong' | 'blank' | 'unknown' */
export function questionStates(questions, result) {
  const map = new Map();
  const all = questions.groups.flatMap((g) => g.questionNumbers);
  if (!result || result.status !== 'scored') { all.forEach((n) => map.set(n, 'unknown')); return map; }
  const wrong = new Set(result.wrongQuestions || []), blank = new Set(result.unansweredQuestions || []);
  const setGroups = new Map((result.groupResults || []).map((r) => [r.groupId, r]));
  for (const g of questions.groups) {
    const gr = setGroups.get(g.id);
    if (gr) {   // nhóm chọn nhiều đáp án: đánh dấu theo số lượng đúng, không phụ thuộc thứ tự
      const ns = g.questionNumbers.slice().sort((a, b) => a - b);
      ns.forEach((n, i) => map.set(n, i < gr.correctCount ? 'correct' : i < gr.correctCount + (gr.missing - gr.unanswered) ? 'wrong' : 'blank'));
      continue;
    }
    for (const n of g.questionNumbers) map.set(n, blank.has(n) ? 'blank' : wrong.has(n) ? 'wrong' : 'correct');
  }
  return map;
}

/** Đáp án được chấp nhận của từng số câu (để hiển thị sau khi nộp). */
export function keyMap(answers) {
  const m = new Map();
  for (const it of (answers && answers.items) || []) for (const n of it.questionNumbers || []) m.set(n, (it.acceptedAnswers || []).slice());
  return m;
}
