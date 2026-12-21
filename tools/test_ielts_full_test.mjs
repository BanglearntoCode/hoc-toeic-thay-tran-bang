// Kiểm thử đơn vị IELTS Full Test (Band Score, tổng hợp đề, gộp điểm 4 Section).
// Chạy: node --test tools/test_ielts_full_test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getIELTSBand, formatBand, bandResult, bandTable, IELTS_BAND_THRESHOLDS } from '../ielts/js/full-test/band-score.mjs';
import { aggregateFullTests, groupByBook } from '../ielts/listening/js/full/full-aggregate.mjs';
import { combineSectionResults, answerListOf } from '../ielts/listening/js/full/full-combine.mjs';
import { overallStats, testSummary, bestAndWeakest } from '../ielts/js/full-test/stats.mjs';
import { buildFullTestPayload } from '../ielts/js/full-test/full-sync.mjs';

const ROOT = new URL('../ielts/data/ielts-listening/', import.meta.url);
const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, ROOT), 'utf8'));

// ---------- 1. Band Score: đủ 41 trường hợp 0–40 theo bảng của giáo viên ----------
const EXPECTED = {
  0: null, 1: null, 2: null, 3: 2.5, 4: 2.5, 5: 3.0, 6: 3.0, 7: 3.5, 8: 3.5, 9: 3.5, 10: 4.0, 11: 4.0, 12: 4.0,
  13: 4.5, 14: 4.5, 15: 4.5, 16: 5.0, 17: 5.0, 18: 5.0, 19: 5.0, 20: 5.5, 21: 5.5, 22: 5.5,
  23: 6.0, 24: 6.0, 25: 6.0, 26: 6.0, 27: 6.5, 28: 6.5, 29: 6.5, 30: 7.0, 31: 7.0, 32: 7.0,
  33: 7.5, 34: 7.5, 35: 8.0, 36: 8.0, 37: 8.5, 38: 8.5, 39: 9.0, 40: 9.0,
};
for (let raw = 0; raw <= 40; raw++) {
  test(`band rawScore ${raw}`, () => {
    assert.equal(getIELTSBand(raw), EXPECTED[raw]);
    const r = bandResult(raw);
    assert.equal(r.rawScore, raw); assert.equal(r.maxScore, 40);
    assert.equal(r.bandLabel, EXPECTED[raw] === null ? 'Below 2.5' : EXPECTED[raw].toFixed(1));
  });
}
test('mốc bắt buộc', () => {
  const must = [[32, 7.0], [33, 7.5], [26, 6.0], [27, 6.5], [19, 5.0], [20, 5.5], [9, 3.5], [10, 4.0], [6, 3.0], [7, 3.5], [4, 2.5], [5, 3.0]];
  for (const [raw, band] of must) assert.equal(getIELTSBand(raw), band, `raw ${raw}`);
});
test('hiển thị một chữ số thập phân', () => {
  assert.equal(formatBand(7), '7.0'); assert.equal(formatBand(7.5), '7.5'); assert.equal(formatBand(8), '8.0'); assert.equal(formatBand(null), 'Below 2.5');
});
test('giá trị không hợp lệ không bị coi là Below 2.5', () => {
  for (const bad of [-1, 41, 2.5, NaN, null, undefined, '30', Infinity]) assert.throws(() => getIELTSBand(bad), RangeError);
});
test('bảng quy đổi phủ kín 0–40, không chồng lấn', () => {
  const t = bandTable();
  assert.equal(t[0].max, 40); assert.equal(t[t.length - 1].min, 0);
  for (let i = 1; i < t.length; i++) assert.equal(t[i].max, t[i - 1].min - 1);
  assert.equal(IELTS_BAND_THRESHOLDS.length, 14);
});
test('không dùng công thức correct/40*9 (khác nhau ở nhiều mốc)', () => {
  const diff = Object.keys(EXPECTED).filter((r) => EXPECTED[r] !== null && Math.round((r / 40) * 9 * 2) / 2 !== EXPECTED[r]);
  assert.ok(diff.length > 5);
});

// ---------- 2. Tổng hợp 20 đề từ index.json của 4 Section ----------
const lists = [1, 2, 3, 4].map((s) => ({ section: s, tests: readJson(`section-${s}/index.json`).tests }));
test('đủ 20 Full Test, đúng thứ tự, mỗi đề đủ 4 Section cùng book + test', () => {
  const { tests, orphans } = aggregateFullTests(lists);
  assert.equal(orphans.length, 0);
  assert.equal(tests.length, 20);
  const want = [];
  for (const b of [15, 16, 18, 19, 20]) for (let t = 1; t <= 4; t++) want.push(`CAM${b}-T0${t}`);
  assert.deepEqual(tests.map((t) => t.id), want);
  tests.forEach((t, i) => {
    assert.equal(t.displayOrder, i + 1);
    assert.equal(t.status, 'ready', t.id + ' ' + t.problems.join(' '));
    assert.equal(t.questionCount, 40);
    assert.deepEqual(t.sections.map((s) => s.sourceId), [1, 2, 3, 4].map((s) => `${t.id}-S0${s}`));
    assert.deepEqual(t.sections.map((s) => s.questionRange), [[1, 10], [11, 20], [21, 30], [31, 40]]);
    for (const s of t.sections) { assert.equal(s.ref.book, t.book); assert.equal(s.ref.test, t.test); }
  });
  assert.deepEqual(groupByBook(tests).map((g) => [g.book, g.tests.length]), [[15, 4], [16, 4], [18, 4], [19, 4], [20, 4]]);
  assert.equal(tests.reduce((s, t) => s + t.questionCount, 0), 800);
});
test('thiếu Section → Đang cập nhật, không lấy Section đề khác', () => {
  const cut = lists.map((l) => (l.section === 3 ? { ...l, tests: l.tests.filter((t) => t.id !== 'CAM16-T02-S03') } : l));
  const { tests } = aggregateFullTests(cut);
  const t = tests.find((x) => x.id === 'CAM16-T02');
  assert.equal(t.status, 'updating');
  assert.match(t.problems.join(' '), /Thiếu Section 3/);
  assert.ok(!t.sections.some((s) => s.sourceId && !s.sourceId.startsWith('CAM16-T02')));
  assert.equal(tests.filter((x) => x.status === 'ready').length, 19);
});
test('Section sai book/test hoặc chưa xác minh → Đang cập nhật', () => {
  const bad = lists.map((l) => (l.section === 2 ? { ...l, tests: l.tests.map((t) => (t.id === 'CAM18-T01-S02' ? { ...t, test: 2 } : t.id === 'CAM19-T03-S02' ? { ...t, status: 'needs_review' } : t)) } : l));
  const { tests } = aggregateFullTests(bad);
  assert.equal(tests.find((x) => x.id === 'CAM18-T01').status, 'updating');
  assert.equal(tests.find((x) => x.id === 'CAM19-T03').status, 'updating');
});
test('quyển mới (vd Cambridge 17) tự xuất hiện đúng vị trí khi đủ 4 Section', () => {
  const add = lists.map((l) => ({ ...l, tests: l.tests.concat({ ...l.tests[0], id: `CAM17-T01-S0${l.section}`, fullTestId: 'CAM17-T01', book: 17, test: 1 }) }));
  const { tests } = aggregateFullTests(add);
  assert.equal(tests.length, 21);
  assert.equal(tests[8].id, 'CAM17-T01');
  assert.equal(tests[8].status, 'ready');
});

// ---------- 3. Chấm: gộp kết quả 4 Section bằng bộ chấm của database ----------
const { scoreTest } = await import(new URL('section-1/tools/score.mjs', ROOT));
function loadParts(fid) {
  const book = fid.slice(3, 5), t = fid.slice(7, 9);
  return [1, 2, 3, 4].map((s) => ({ section: s, questions: readJson(`section-${s}/cam${book}/test-${t}/questions.json`), answers: readJson(`section-${s}/cam${book}/test-${t}/answers.json`) }));
}
/** Câu trả lời đúng hoàn toàn từ answers.json (đáp án đầu tiên được chấp nhận). */
function perfect(parts) {
  const r = {};
  for (const p of parts) for (const it of p.answers.items) {
    const g = p.questions.groups.find((x) => x.questionNumbers.includes(it.questionNumbers[0]));
    if (it.mode === 'unordered_set') r[g.id] = it.acceptedAnswers.slice();
    else r[g.questions.find((q) => q.number === it.questionNumbers[0]).id] = it.acceptedAnswers[0];
  }
  return r;
}
const grade = (parts, r) => combineSectionResults(parts.map((p) => ({ section: p.section, questions: p.questions, result: scoreTest(p.questions, p.answers, r) })));
const ALL = aggregateFullTests(lists).tests.map((t) => t.id);

test('cả 20 đề: làm đúng hết = 40/40, band 9.0; bỏ trống hết = 0/40, Below 2.5', () => {
  for (const fid of ALL) {
    const parts = loadParts(fid);
    const full = grade(parts, perfect(parts));
    assert.equal(full.status, 'scored', fid + ' ' + (full.problems || []).join(' '));
    assert.equal(full.rawScore, 40, fid); assert.equal(full.bandLabel, '9.0');
    assert.deepEqual(full.parts.map((p) => p.correct), [10, 10, 10, 10]);
    const empty = grade(parts, {});
    assert.equal(empty.rawScore, 0); assert.equal(empty.bandScore, null); assert.equal(empty.bandLabel, 'Below 2.5');
    assert.equal(empty.blankNumbers.length, 40); assert.equal(empty.counts.blank, 40);
  }
});
test('chấm đúng từng Section độc lập (chỉ làm đúng Section 3 → 0/10/… )', () => {
  const parts = loadParts('CAM15-T01');
  const all = perfect(parts);
  const only3 = Object.fromEntries(Object.entries(all).filter(([k]) => k.includes('-S03-')));
  const r = grade(parts, only3);
  assert.deepEqual(r.parts.map((p) => p.correct), [0, 0, 10, 0]);
  assert.equal(r.rawScore, 10); assert.equal(r.bandLabel, '4.0');
  assert.deepEqual(r.blankNumbers, [...Array(40).keys()].map((i) => i + 1).filter((n) => n < 21 || n > 30));
});
test('partial credit nhóm chọn 2 đáp án: đúng 2 → 2, đúng 1 → 1, đúng 0 → 0, không tính trùng', () => {
  const fid = ALL.find((id) => loadParts(id).some((p) => p.answers.items.some((i) => i.mode === 'unordered_set')));
  const parts = loadParts(fid);
  const p = parts.find((x) => x.answers.items.some((i) => i.mode === 'unordered_set'));
  const it = p.answers.items.find((i) => i.mode === 'unordered_set');
  const g = p.questions.groups.find((x) => x.questionNumbers.includes(it.questionNumbers[0]));
  const letters = (g.options || []).map((o) => o.id);
  const wrongs = letters.filter((x) => !it.acceptedAnswers.includes(x));
  const base = perfect(parts);
  const score = (picks) => grade(parts, { ...base, [g.id]: picks });
  assert.equal(score(it.acceptedAnswers.slice()).rawScore, 40);
  assert.equal(score([it.acceptedAnswers[0], wrongs[0]]).rawScore, 39);
  assert.equal(score([wrongs[0], wrongs[1]]).rawScore, 38);
  assert.equal(score([it.acceptedAnswers[0], it.acceptedAnswers[0]]).rawScore, 39, 'trùng lựa chọn chỉ tính một lần');
  assert.equal(score([it.acceptedAnswers[1]]).rawScore, 39);
  const multi = score([it.acceptedAnswers[0], wrongs[0]]).multiResults.find((m) => m.groupId === g.id);
  assert.equal(multi.correct, 1); assert.equal(multi.max, 2);
  assert.equal(score(letters.slice(0, 3)).status, 'invalid', 'chọn quá số lượng → không chấm, giữ bài');
});
test('không chấp nhận gần đúng; chuẩn hóa hoa thường / khoảng trắng như bộ chấm Section', () => {
  const parts = loadParts('CAM15-T01');
  const base = perfect(parts);
  const q1 = parts[0].questions.groups[0].questions[0].id;
  const key = base[q1];
  assert.equal(grade(parts, { ...base, [q1]: '  ' + key.toUpperCase().replace(/ /g, '   ') + ' ' }).rawScore, 40);
  assert.equal(grade(parts, { ...base, [q1]: key + 'x' }).rawScore, 39);
});
test('đáp án lỗi dữ liệu → needs_review, KHÔNG gán 0 và không có band', () => {
  const parts = loadParts('CAM20-T04');
  parts[1].answers = { ...parts[1].answers, items: parts[1].answers.items.map((i, k) => (k === 0 ? { ...i, verificationStatus: 'unverified' } : i)) };
  const r = grade(parts, perfect(parts));
  assert.equal(r.status, 'needs_review'); assert.equal(r.rawScore, null); assert.equal(r.bandLabel, null);
});
test('ví dụ trong đề bài: 9 + 8 + 6 + 7 = 30/40 → 7.0', () => {
  const parts = loadParts('CAM15-T01');
  const base = perfect(parts);
  // bỏ trống 1 câu S1, 2 câu S2, 4 câu S3, 3 câu S4 (chọn câu đơn để không đụng nhóm chọn hai)
  const singles = (s, k) => parts[s - 1].questions.groups.flatMap((g) => g.questions.filter((q) => q.inputType !== 'checkbox_group').map((q) => q.id)).slice(0, k);
  const r0 = { ...base };
  [[1, 1], [2, 2], [3, 4], [4, 3]].forEach(([s, k]) => singles(s, k).forEach((id) => { delete r0[id]; }));
  const r = grade(parts, r0);
  assert.deepEqual(r.parts.map((p) => p.correct), [9, 8, 6, 7]);
  assert.equal(r.rawScore, 30); assert.equal(r.bandLabel, '7.0');
  const list = answerListOf(parts.map((p) => ({ questions: p.questions })), r0);
  assert.equal(list.length, 40); assert.equal(list.filter((x) => !x).length, 10);
});

// ---------- 4. Thống kê và payload ----------
test('thống kê: không trộn chế độ, lượt chưa chấm không thành 0', () => {
  const mk = (id, raw, mode, at) => ({ attemptId: id, fullTestId: 'CAM15-T01', status: 'scored', rawScore: raw, maxScore: 40, bandScore: getIELTSBand(raw), bandLabel: formatBand(getIELTSBand(raw)), mode, submittedAt: at, parts: [{ part: 1, correct: 9, max: 10 }] });
  const list = [mk('a', 30, 'mock', '2026-01-01'), mk('b', 34, 'practice', '2026-01-02'), { attemptId: 'c', fullTestId: 'CAM15-T02', status: 'needs_review', rawScore: null, maxScore: 40, mode: 'mock', submittedAt: '2026-01-03' }];
  const all = overallStats(list), mock = overallStats(list, { mode: 'mock' });
  assert.equal(all.scoredAttempts, 2); assert.equal(all.avgRaw, 32); assert.equal(all.best.attemptId, 'b');
  assert.equal(mock.scoredAttempts, 1); assert.equal(mock.attempts, 2); assert.equal(mock.avgRaw, 30);
  assert.equal(testSummary(list, 'CAM15-T02', null).state, 'submitted');
  assert.equal(testSummary(list, 'CAM15-T01', { attemptId: 'x' }).state, 'in_progress');
  const bw = bestAndWeakest([{ part: 1, correct: 9, max: 10 }, { part: 2, correct: 6, max: 10 }]);
  assert.equal(bw.best.part, 1); assert.equal(bw.weakest.part, 2);
});
test('payload Google Sheets: một bản tổng hợp, có điểm từng Section và band', () => {
  const p = buildFullTestPayload({ attemptId: 'Ftest123456', fullTestId: 'CAM15-T01', skill: 'listening', title: 'Cambridge IELTS 15 – Test 1', book: 15, test: 1, mode: 'mock', submittedAt: '2026-12-21T10:00:00Z', startedAt: '2026-12-21T09:30:00Z', durationSeconds: 1900.4, parts: [{ part: 1, correct: 9, max: 10 }, { part: 2, correct: 8, max: 10 }, { part: 3, correct: 6, max: 10 }, { part: 4, correct: 7, max: 10 }], rawScore: 30, maxScore: 40, bandScore: 7, bandLabel: '7.0', wrongNumbers: [3, 12], blankNumbers: [40], multiResults: [{ from: 29, to: 30, correct: 1, max: 2 }], answerList: ['a'] }, { name: 'Nguyễn Văn A', classCode: 'IELTS K1' }, { kind: 'IELTS_LISTENING_FULL_TEST' });
  assert.equal(p.action, 'ielts_full_test_submit'); assert.equal(p.kind, 'IELTS_LISTENING_FULL_TEST');
  assert.deepEqual(p.parts.map((x) => x.correct), [9, 8, 6, 7]);
  assert.equal(p.correct, 30); assert.equal(p.total, 40); assert.equal(p.band, 7); assert.equal(p.bandLabel, '7.0'); assert.equal(p.accuracy, 75);
  assert.equal(p.durationSec, 1900); assert.deepEqual(p.multiResults, ['29–30: 1/2']);
});
