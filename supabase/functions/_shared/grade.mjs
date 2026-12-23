// Chấm một bài nộp trên máy chủ bằng đúng các bộ chấm của website (thư mục site/ do tools/lms/sync-graders.mjs chép).
import { scoreLesson } from './site/ielts/js/scoring-select.mjs';
import { gradeFullTest as gradeReadingFull } from './site/ielts/reading-full/js/rf-grading.mjs';
import { buildNumberMap } from './site/ielts/reading-full/js/rf-aggregate.mjs';
import { scoreTest } from './site/ielts/data/ielts-listening/section-1/tools/score.mjs';
import { collectResponses, questionStates } from './site/ielts/listening/js/scoring.js';
import { combineSectionResults, answerListOf } from './site/ielts/listening/js/full/full-combine.mjs';
import { grade as gradeNghe } from './site/data/listening-a1-b2/grade.mjs';
import { checkItems, gradeLesson, normalizeFill } from './lesson-grade.mjs';

export class GradeError extends Error {}
const str = (o) => { const r = {}; for (const [k, v] of Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 400)) if (typeof v === 'string') r[k] = v.slice(0, 1000); else if (Array.isArray(v)) r[k] = v.filter((x) => typeof x === 'string').slice(0, 10).map((x) => x.slice(0, 200)); return r; };
const pct = (c, t) => (t ? Math.round((c / t) * 10000) / 100 : null);
const byRole = (docs, role) => docs.filter((d) => d.role === role).map((d) => d.body);
export const wordCount = (s) => (String(s || '').match(/[\p{L}\p{N}]+(?:['’\-–][\p{L}\p{N}]+)*/gu) || []).length;

/**
 * x: { exercise:{id,kind,title}, docs:[{path,role,body}], keys }, answers: dữ liệu thô của học sinh.
 * Trả { correct,total,score,scale,band,wrong[],blank[],answered,answers,result, translations?, writing?, extra }
 */
export function gradeExercise(x, answers) {
  const { exercise: ex, docs } = x;
  switch (ex.kind) {
    case 'toeic': {
      const picks = str(answers), l = byRole(docs, 'toeic-l')[0];
      const qs = (l || byRole(docs, 'questions')[0]).questions;
      const key = l ? Object.fromEntries(l.questions.map((q) => [q.id, q.correctAnswer])) : Object.fromEntries(Object.entries(byRole(docs, 'key')[0].answers).map(([k, v]) => [k, v.correctAnswer]));
      const rows = qs.map((q, i) => {
        if (!key[q.id]) throw new GradeError('Đề thiếu đáp án câu ' + q.id);
        const m = /_Q(\d+)$/.exec(q.id), a = picks[q.id] || '';
        return { id: q.id, number: Number.isInteger(q.number) ? q.number : m ? Number(m[1]) : i + 1, status: !a ? 'blank' : a === key[q.id] ? 'correct' : 'wrong' };
      });
      return finish(rows, picks);
    }
    case 'reading': {
      const a = str(answers), r = scoreLesson(byRole(docs, 'reading')[0], a);
      return finish(r.rows.map((q) => ({ ...q, status: q.status === 'incorrect' || q.status === 'over_limit' ? 'wrong' : q.status })), a);
    }
    case 'reading_full': {
      const a = str(answers);
      const items = byRole(docs, 'reading').map((lesson, i) => ({ passage: i + 1, passageId: 'passage-' + (i + 1), lesson }));
      if (items.length !== 3) throw new GradeError('Đề Full Test thiếu Passage.');
      const map = buildNumberMap(items), g = gradeReadingFull(items, a, map);
      if (g.status !== 'scored') throw new GradeError(g.problems.join(' '));
      const nums = items.flatMap((it) => it.lesson.questionGroups.flatMap((gr) => gr.questions.map((q) => [map.byId.get(q.id).fullTestQuestionNumber, a[q.id] || '']))).sort((p, q) => p[0] - q[0]);
      return { ...full(g, a), extra: { parts: g.parts, bandLabel: g.bandLabel, typeStats: g.typeStats, answerList: nums.map((n) => n[1]), multi: [] } };
    }
    case 'listening': {
      const q = byRole(docs, 'questions')[0], a = collectResponses(q, str(answers)), r = listen(q, byRole(docs, 'key')[0], a);
      return finish([...questionStates(q, r)].map(([number, status]) => ({ number, status })), a, r.correctCount);
    }
    case 'listening_full': {
      const a = str(answers), keys = byRole(docs, 'key');
      const items = byRole(docs, 'questions').map((q) => ({ section: q.section, questions: q, result: listen(q, keys.find((k) => k.testId === q.id), collectResponses(q, a)) }));
      if (items.length !== 4) throw new GradeError('Đề Full Test thiếu Section.');
      const g = combineSectionResults(items);
      if (g.status !== 'scored') throw new GradeError(g.problems.join(' '));
      return { ...full(g, a), extra: { parts: g.parts, bandLabel: g.bandLabel, answerList: answerListOf(items, a), multi: g.multiResults } };
    }
    case 'nghe': {
      const l = byRole(docs, 'nghe')[0], a = str(answers), r = gradeNghe(l, a), bad = new Set(r.wrong), many = l.groups.length > 1;
      return finish(l.groups.flatMap((g, gi) => g.questions.map((q) => ({ id: q.id, number: many ? `G${gi + 1}-Q${String(q.number).padStart(2, '0')}` : String(q.number), status: !String(a[q.id] ?? '').trim() ? 'blank' : bad.has(q.id) ? 'wrong' : 'correct' }))), a);
    }
    case 'lesson': {
      const items = checkItems(answers, byRole(docs, 'questions')[0]), g = gradeLesson(items, x.keys);
      const num = (id) => id.replace(/^[^-]+-/, '');
      const auto = g.items.filter((i) => ['correct', 'incorrect', 'blank'].includes(i.status));
      const tr = g.items.filter((i) => i.status === 'pending');
      const skipped = g.items.filter((i) => i.status === 'skipped');
      const correct = g.scores.provisional.correct, total = items.length;
      return { correct, total, score: pct(correct, total), scale: 'count', band: null, answered: g.scores.answered,
        wrong: auto.filter((i) => i.status === 'incorrect').map((i) => num(i.id)), blank: [...auto.filter((i) => i.status === 'blank'), ...skipped].map((i) => num(i.id)),
        answers: { format: answers.format, items: items.map(({ id, answer }) => ({ id, answer })) }, result: { items: g.items, scores: g.scores },
        translations: tr.map((i, n) => ({ question_id: i.id, number: n + 1, source_vi: i.prompt, reference: i.samples, answer: i.answer })) };
    }
    case 'writing': {
      const id = ex.id, cat = byRole(docs, 'study')[0], task = cat.tasks.find((t) => (t.lessons || []).some((l) => l.id === id)), l = task && task.lessons.find((q) => q.id === id);
      if (!l) throw new GradeError('Không có đề viết này.');
      const essay = String(answers && answers.essay || '').replace(/\u0000/g, '').slice(0, 20000), wc = wordCount(essay);
      if (!wc) throw new GradeError('Bài viết đang trống.');
      return { correct: null, total: null, score: null, scale: 'band', band: null, wrong: [], blank: [], answered: 1, answers: {}, result: {}, writing: { task: task.id, prompt: l.prompt, image_path: l.image || null, essay, word_count: wc }, extra: { lesson: { title: l.title, topic: l.topic, type: l.type }, contentVersion: cat.version } };
    }
    default: throw new GradeError('Loại bài chưa hỗ trợ.');
  }
}
function listen(q, a, r) {
  const res = scoreTest(q, a, r);
  if (res.status === 'invalid') throw new GradeError('Một số câu có số lựa chọn vượt quá quy định.');
  if (res.status !== 'scored') throw new GradeError('Bài này chưa đủ đáp án đã xác minh để chấm.');
  return res;
}
function finish(rows, answers, correct = rows.filter((r) => r.status === 'correct').length) {
  const blank = rows.filter((r) => r.status === 'blank'), wrong = rows.filter((r) => r.status === 'wrong');
  if (correct + blank.length + wrong.length !== rows.length) throw new GradeError('Số câu đúng, sai, bỏ trống không khớp tổng.');
  return { correct, total: rows.length, score: pct(correct, rows.length), scale: 'count', band: null, wrong: wrong.map((r) => r.number), blank: blank.map((r) => r.number), answered: rows.length - blank.length, answers, result: { rows } };
}
const full = (g, a) => ({ correct: g.rawScore, total: g.maxScore, score: g.bandScore ?? 0, scale: 'band', band: g.bandScore, wrong: g.wrongNumbers, blank: g.blankNumbers, answered: g.maxScore - g.blankNumbers.length, answers: a, result: { parts: g.parts } });
export { normalizeFill };
