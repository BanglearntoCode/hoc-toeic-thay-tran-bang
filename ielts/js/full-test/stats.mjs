// Thống kê lượt làm Full Test (thuần, không DOM) – dùng chung Listening / Reading.
// Lượt hợp lệ để thống kê: status 'scored' và rawScore là số nguyên. Lượt chưa chấm (needs_review) không bị coi là 0 điểm.
// Lượt luyện lại câu sai nằm ở danh sách riêng nên không bao giờ vào đây.

export const isScored = (a) => !!a && a.status === 'scored' && Number.isInteger(a.rawScore) && Number.isInteger(a.maxScore) && a.maxScore > 0;

const better = (a, b) => (!b || a.rawScore > b.rawScore || (a.rawScore === b.rawScore && String(a.submittedAt) > String(b.submittedAt)));

/** Tình trạng một đề cho học sinh: not_started | in_progress | completed (+ latest/best/attempts). */
export function testSummary(attempts, testId, draft) {
  const mine = attempts.filter((a) => a.fullTestId === testId);
  const scored = mine.filter(isScored);
  let best = null;
  for (const a of scored) if (better(a, best)) best = a;
  const latest = scored[scored.length - 1] || null;
  const lastAny = mine[mine.length - 1] || null;
  const state = draft ? 'in_progress' : scored.length ? 'completed' : mine.length ? 'submitted' : 'not_started';
  return { state, attempts: mine.length, scoredAttempts: scored.length, latest, best, lastAny, draft: draft || null };
}

/**
 * Thống kê tổng hợp. mode: 'practice' | 'mock' | undefined (tất cả).
 * Trả về { attempts, scoredAttempts, completedTests, latest, best, avgRaw, avgAccuracy, sectionAccuracy[], series[] }.
 */
export function overallStats(attempts, { mode } = {}) {
  const list = attempts.filter((a) => !mode || a.mode === mode);
  const scored = list.filter(isScored);
  let best = null;
  for (const a of scored) if (better(a, best)) best = a;
  const latest = scored[scored.length - 1] || null;
  const completedTests = new Set(scored.map((a) => a.fullTestId)).size;
  const avgRaw = scored.length ? scored.reduce((s, a) => s + a.rawScore, 0) / scored.length : null;
  const avgAccuracy = scored.length ? scored.reduce((s, a) => s + (100 * a.rawScore) / a.maxScore, 0) / scored.length : null;
  // Độ chính xác từng phần (Section / Passage): tổng đúng / tổng câu qua mọi lượt đã chấm
  const partAcc = [];
  for (const a of scored) for (const p of a.parts || []) {
    if (!Number.isInteger(p.correct) || !Number.isInteger(p.max) || p.max <= 0) continue;
    const i = p.part - 1;
    partAcc[i] = partAcc[i] || { part: p.part, correct: 0, max: 0 };
    partAcc[i].correct += p.correct; partAcc[i].max += p.max;
  }
  const sectionAccuracy = partAcc.filter(Boolean).map((x) => ({ ...x, pct: (100 * x.correct) / x.max }));
  const series = scored.map((a) => ({ at: a.submittedAt, raw: a.rawScore, max: a.maxScore, band: a.bandScore, bandLabel: a.bandLabel, mode: a.mode, testId: a.fullTestId }));
  return { attempts: list.length, scoredAttempts: scored.length, completedTests, latest, best, avgRaw, avgAccuracy, sectionAccuracy, series };
}

/** Phần tốt nhất / cần cải thiện nhất trong một lượt (theo tỷ lệ đúng; bằng nhau lấy phần đầu tiên). */
export function bestAndWeakest(parts) {
  const ok = (parts || []).filter((p) => Number.isInteger(p.correct) && p.max > 0);
  if (!ok.length) return { best: null, weakest: null };
  let best = ok[0], weakest = ok[0];
  for (const p of ok) {
    if (p.correct / p.max > best.correct / best.max) best = p;
    if (p.correct / p.max < weakest.correct / weakest.max) weakest = p;
  }
  return { best, weakest: weakest === best && ok.every((p) => p.correct / p.max === best.correct / best.max) ? null : weakest };
}
