// Nối Highlight & Ghi chú dùng chung (ielts/js/annotations) với IELTS Listening. Mỗi Section là một phần riêng, tính theo
// Section chứa nội dung được tô, không phải Section đang phát. Không đụng tới audio và đồng hồ.
const listed = (questions) => questions.groups.flatMap((g) => g.questionNumbers).sort((a, b) => a - b);

export const sectionMeta = (learner, meta, attemptId) => ({ skill: 'listening', learner: learner.key, cls: learner.classCode || '', mode: 'practice', book: meta.book, test: meta.id, part: String(meta.section), attemptId });
export const fullMeta = (learner, ft, mode, attemptId) => ({ skill: 'listening-full', learner: learner.key, cls: learner.classCode || '', mode, book: ft.book, test: ft.id, part: null, attemptId });
/** parts: [{section, questions}] */
export const annOptions = (meta, parts, extra) => ({
  meta, partWord: 'Section', parts: parts.map((p) => ({ id: String(p.section), label: `Section ${p.section}`, questions: listed(p.questions) })),
  topSel: '.ls-head, .ls-player, .ls-notice', bottomSel: '.ls-bottom, .ls-aside', ...extra,
});
/** Câu ứng với một ghi chú: theo số câu, hoặc câu đầu của nhóm chứa nó. */
export function numberOf(questions, item) {
  if (item.q) return Number(String(item.q).split(',')[0]);
  const t = item.ranges && item.ranges[0].t;
  const g = t && questions.groups.find((x) => t.startsWith(x.id + '/'));
  return g ? Math.min(...g.questionNumbers) : null;
}
