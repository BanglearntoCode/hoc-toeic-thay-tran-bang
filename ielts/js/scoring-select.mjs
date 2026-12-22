// Chọn bộ chấm cho một bài Reading (dùng chung trang luyện từng Passage và Full Test).
//  - Passage 2/3 (passageNumber >= 2): grading-p23.mjs (gói P2/P3).
//  - Passage 1 Cambridge (có book + test): grading-p1c.mjs (gói P1 Cambridge 15–20).
//  - 8 bài Passage 1 cũ: grading.mjs (giữ nguyên như trước).
import { score as scoreP1, grade as gradeP1 } from './grading.mjs';
import { score as scoreP23, grade as gradeP23 } from './grading-p23.mjs';
import { score as scoreP1c, grade as gradeP1c } from './grading-p1c.mjs';

export function graderOf(lesson) {
  if (Number(lesson && lesson.passageNumber) >= 2) return { score: scoreP23, grade: gradeP23, name: 'p23' };
  if (lesson && Number.isInteger(lesson.book) && Number.isInteger(lesson.test)) return { score: scoreP1c, grade: gradeP1c, name: 'p1c' };
  return { score: scoreP1, grade: gradeP1, name: 'p1' };
}
export const scoreLesson = (lesson, answers) => graderOf(lesson).score(lesson, answers);
