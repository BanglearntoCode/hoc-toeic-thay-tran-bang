// Chấm IELTS Reading FULL TEST: chấm TỪNG Passage bằng ĐÚNG hàm score() mà trang luyện từng Passage đang dùng
// (chọn qua ielts/js/scoring-select.mjs: P1 cũ → grading.mjs, P1 Cambridge → grading-p1c.mjs, P2/P3 → grading-p23.mjs),
// rồi cộng thành điểm /40. Module thuần, chạy được trong Node để kiểm thử.
// - Không thêm biến thể đáp án, không chấp nhận gần đúng, không đổi YES/TRUE.
// - Đáp án thiếu / lỗi → status 'needs_review' (giữ bài làm, KHÔNG ghi 0, không có band).
import { graderOf } from '../../js/scoring-select.mjs';
import { getIELTSBand, formatBand, IELTS_RAW_MAX } from '../../js/full-test/band-score.mjs';

/** Cùng quy tắc chọn bộ chấm với page-lesson.js (scoring-select.mjs). */
export const scorerFor = (lesson) => graderOf(lesson).score;

/** Câu trả lời của riêng một bài (khóa = id câu gốc). */
export function answersFor(lesson, responses) {
  const out = {};
  for (const g of lesson.questionGroups) for (const q of g.questions) if (typeof responses[q.id] === 'string') out[q.id] = responses[q.id];
  return out;
}

/**
 * @param {Array<{passage:number, passageId:string, lesson:object}>} items
 * @param {object} responses  { [idCâuGốc]: chuỗi trả lời }
 * @param {{byId:Map}} map    ánh xạ số câu (buildNumberMap)
 */
export function gradeFullTest(items, responses, map) {
  const problems = [];
  const passages = [];
  const rows = [];
  for (const it of items) {
    let r;
    try {
      for (const g of it.lesson.questionGroups) for (const q of g.questions) {
        if (!Array.isArray(q.acceptedAnswers) || !q.acceptedAnswers.length) throw new Error(`câu ${q.number} thiếu đáp án`);
      }
      r = scorerFor(it.lesson)(it.lesson, answersFor(it.lesson, responses || {}));
    } catch (e) {
      problems.push(`Passage ${it.passage} (${it.lesson.id}): ${e.message || 'lỗi dữ liệu đáp án'}.`);
      passages.push({ part: it.passage, label: `Passage ${it.passage}`, sourceId: it.lesson.id, status: 'needs_review', correct: null, max: null });
      continue;
    }
    passages.push({ part: it.passage, label: `Passage ${it.passage}`, sourceId: it.lesson.id, status: 'scored', correct: r.correct, max: r.total, wrong: r.wrong, blank: r.blank });
    for (const row of r.rows) {
      const m = map.byId.get(row.id);
      rows.push({ id: row.id, passage: it.passage, sourceNumber: row.number, number: m ? m.fullTestQuestionNumber : row.number, type: row.type, status: row.status });
    }
  }
  if (problems.length) {
    return { status: 'needs_review', rawScore: null, maxScore: IELTS_RAW_MAX, bandScore: null, bandLabel: null, parts: passages, rows: [], problems };
  }
  rows.sort((a, b) => a.number - b.number);
  const rawScore = passages.reduce((s, p) => s + p.correct, 0);
  const maxScore = passages.reduce((s, p) => s + p.max, 0);
  if (maxScore !== IELTS_RAW_MAX) {
    return { status: 'needs_review', rawScore: null, maxScore, bandScore: null, bandLabel: null, parts: passages, rows, problems: [`Tổng số câu chấm được là ${maxScore}, không phải ${IELTS_RAW_MAX}.`] };
  }
  const bandScore = getIELTSBand(rawScore);
  const wrongNumbers = rows.filter((r) => r.status === 'incorrect' || r.status === 'over_limit').map((r) => r.number);
  const blankNumbers = rows.filter((r) => r.status === 'blank').map((r) => r.number);
  return {
    status: 'scored', rawScore, maxScore, bandScore, bandLabel: formatBand(bandScore),
    accuracy: Math.round((1000 * rawScore) / maxScore) / 10,
    parts: passages, rows, wrongNumbers, blankNumbers,
    counts: { correct: rawScore, wrong: wrongNumbers.length, blank: blankNumbers.length },
    typeStats: typeStats(rows), problems: [],
  };
}

/** Thống kê theo dạng câu hỏi (questionGroups[].type của database – không suy luận thêm). */
export function typeStats(rows) {
  const m = new Map();
  for (const r of rows) {
    if (!r.type) continue;
    const t = m.get(r.type) || { type: r.type, correct: 0, total: 0 };
    t.total++; if (r.status === 'correct') t.correct++;
    m.set(r.type, t);
  }
  return [...m.values()].map((t) => ({ ...t, pct: Math.round((1000 * t.correct) / t.total) / 10 }));
}

/** Trạng thái đã trả lời của một câu: chuỗi khác rỗng (cùng quy tắc với trang luyện từng Passage). */
export const isAnswered = (v) => typeof v === 'string' && v.trim() !== '';
