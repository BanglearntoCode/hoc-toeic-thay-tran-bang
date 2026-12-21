// Chấm một lượt Full Test: chấm TỪNG Section bằng logic hiện có (scoring.js → tools/score.mjs của Section), rồi gộp.
// Lỗi tải đáp án / bộ chấm → ScoreError (không trả về điểm 0, bài làm được giữ nguyên).
import { gradeAttempt, ScoreError } from '../scoring.js';
import { combineSectionResults, answerListOf } from './full-combine.mjs';

export { ScoreError };

/** parts: kết quả loadFullTestParts().parts. Trả về { combined, items:[{section,questions,result,answers}] } */
export async function gradeFullTest(parts, responses) {
  const items = await Promise.all(parts.map(async (p) => {
    const { result, answers } = await gradeAttempt({ meta: p.meta, questions: p.questions, scorerUrl: p.scorerUrl, responses });
    return { section: p.section, questions: p.questions, result, answers };
  }));
  return { combined: combineSectionResults(items), items, answerList: answerListOf(items, responses) };
}
