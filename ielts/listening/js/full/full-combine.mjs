// Gộp kết quả chấm của 4 Section thành kết quả Full Test (thuần, chạy được trong Node để kiểm thử).
// Mỗi Section được chấm bằng NGUYÊN bộ chấm của database Section (tools/score.mjs qua scoring.js) – không chấm lại ở đây.
import { questionStates, isSetGroup } from '../scoring.js';
import { getIELTSBand, formatBand, IELTS_RAW_MAX } from '../../../js/full-test/band-score.mjs';

/**
 * @param {Array<{section:number, questions:object, result:object}>} items  kết quả scoreTest của từng Section (theo thứ tự 1–4)
 * @returns {{ status:'scored'|'needs_review'|'invalid', rawScore, maxScore, bandScore, bandLabel, parts, wrongNumbers, blankNumbers,
 *            multiResults, counts, problems[] }}
 */
export function combineSectionResults(items) {
  const problems = [];
  const parts = items.map(({ section, result }) => ({
    part: section, label: `Section ${section}`,
    status: result && result.status, correct: result && Number.isInteger(result.correctCount) ? result.correctCount : null,
    max: result && Number.isInteger(result.maxScore) ? result.maxScore : null,
  }));
  const invalid = items.filter((x) => !x.result || x.result.status === 'invalid').map((x) => x.section);
  if (invalid.length) return { status: 'invalid', invalidSections: invalid, parts, problems: [`Section ${invalid.join(', ')} có số lựa chọn vượt quy định.`] };
  const pending = items.filter((x) => x.result.status !== 'scored').map((x) => x.section);
  if (pending.length) {
    return { status: 'needs_review', rawScore: null, maxScore: IELTS_RAW_MAX, bandScore: null, bandLabel: null, parts, wrongNumbers: [], blankNumbers: [], multiResults: [], counts: null,
      problems: [`Section ${pending.join(', ')} chưa đủ dữ liệu đáp án đã xác minh để chấm.`] };
  }
  const wrong = [], blank = [], multi = [];
  let correctByState = 0;
  for (const { section, questions, result } of items) {
    const st = questionStates(questions, result);
    for (const [n, s] of st) { if (s === 'wrong') wrong.push(n); else if (s === 'blank') blank.push(n); else if (s === 'correct') correctByState++; }
    const gr = new Map((result.groupResults || []).map((r) => [r.groupId, r]));
    for (const g of questions.groups) {
      if (!isSetGroup(g)) continue;
      const r = gr.get(g.id); if (!r) continue;
      const ns = g.questionNumbers.slice().sort((a, b) => a - b);
      multi.push({ section, groupId: g.id, from: ns[0], to: ns[ns.length - 1], correct: r.correctCount, max: ns.length, picked: ns.length - r.unanswered });
    }
  }
  wrong.sort((a, b) => a - b); blank.sort((a, b) => a - b);
  const rawScore = parts.reduce((s, p) => s + p.correct, 0);
  const maxScore = parts.reduce((s, p) => s + p.max, 0);
  if (maxScore !== IELTS_RAW_MAX) problems.push(`Tổng số câu là ${maxScore}, không phải ${IELTS_RAW_MAX}.`);
  if (correctByState !== rawScore || rawScore + wrong.length + blank.length !== maxScore) problems.push('Số câu đúng / sai / bỏ trống không khớp tổng.');
  if (problems.length) {
    return { status: 'needs_review', rawScore: null, maxScore, bandScore: null, bandLabel: null, parts, wrongNumbers: [], blankNumbers: [], multiResults: [], counts: null, problems };
  }
  const bandScore = getIELTSBand(rawScore);
  return {
    status: 'scored', rawScore, maxScore, bandScore, bandLabel: formatBand(bandScore), parts,
    wrongNumbers: wrong, blankNumbers: blank, multiResults: multi,
    counts: { correct: rawScore, wrong: wrong.length, blank: blank.length }, problems: [],
  };
}

/** 40 chuỗi câu trả lời theo số câu (nhóm chọn nhiều đáp án: các lựa chọn ghép "A, C" ở mọi số của nhóm). */
export function answerListOf(items, responses) {
  const out = [];
  for (const { questions } of items) {
    for (const g of questions.groups) {
      if (isSetGroup(g)) {
        const raw = Array.isArray(responses[g.id]) ? [...new Set(responses[g.id].map((v) => String(v).trim().toUpperCase()).filter(Boolean))].sort() : [];
        for (const n of g.questionNumbers) out[n - 1] = raw.join(', ');
        continue;
      }
      for (const q of g.questions) out[q.number - 1] = typeof responses[q.id] === 'string' ? responses[q.id].trim() : '';
    }
  }
  return Array.from({ length: out.length }, (_, i) => out[i] ?? '');
}
