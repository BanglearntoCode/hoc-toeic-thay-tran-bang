// Kiểm thử đơn vị IELTS ACADEMIC READING FULL TEST (tổng hợp đề, ánh xạ số câu, chấm điểm, Band Score).
// Chạy: node --test tools/test_ielts_reading_full_test.mjs
// Không sửa database. Chạy toàn bộ chuỗi tổng hợp → ánh xạ → chấm trên 20 đề thật (Passage 1 Cambridge + Passage 2/3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getIELTSBand, bandResult } from '../ielts/js/full-test/band-score.mjs';
import { aggregateReadingFullTests, buildNumberMap, viewLesson, groupByBook, dataVersionOf, fullIdOf, crossCheckFullIndex } from '../ielts/reading-full/js/rf-aggregate.mjs';
import { gradeFullTest, scorerFor, answersFor, typeStats } from '../ielts/reading-full/js/rf-grading.mjs';
import { score as scoreP1 } from '../ielts/js/grading.mjs';
import { score as scoreP23 } from '../ielts/js/grading-p23.mjs';
import { buildFullTestPayload } from '../ielts/js/full-test/full-sync.mjs';

const DATA = new URL('../ielts/data/', import.meta.url);
const readJson = (u) => JSON.parse(readFileSync(u, 'utf8'));
const course = readJson(new URL('index.json', DATA));
const reading = course.skills.find((s) => s.id === 'reading');
const P = {};
for (const p of reading.passages.filter((x) => x.index)) {
  const n = Number(p.id.split('-')[1]);
  const idxUrl = new URL(p.index, new URL('index.json', DATA));
  const idx = readJson(idxUrl);
  P[n] = { passageId: p.id, idx: idx.lessons, lesson: (l) => readJson(new URL(l.file, idxUrl)) };
}
const realLists = () => [1, 2, 3].map((n) => ({ passage: n, passageId: P[n].passageId, lessons: P[n].idx }));

// ---------- 1. Band Score: 41 giá trị 0–40 (module dùng chung với Listening Full Test) ----------
const EXPECTED = { 0: null, 1: null, 2: null, 3: 2.5, 4: 2.5, 5: 3.0, 6: 3.0, 7: 3.5, 8: 3.5, 9: 3.5, 10: 4.0, 11: 4.0, 12: 4.0,
  13: 4.5, 14: 4.5, 15: 4.5, 16: 5.0, 17: 5.0, 18: 5.0, 19: 5.0, 20: 5.5, 21: 5.5, 22: 5.5, 23: 6.0, 24: 6.0, 25: 6.0, 26: 6.0,
  27: 6.5, 28: 6.5, 29: 6.5, 30: 7.0, 31: 7.0, 32: 7.0, 33: 7.5, 34: 7.5, 35: 8.0, 36: 8.0, 37: 8.5, 38: 8.5, 39: 9.0, 40: 9.0 };
for (let raw = 0; raw <= 40; raw++) test(`Band Academic Reading ${raw}/40`, () => {
  assert.equal(getIELTSBand(raw), EXPECTED[raw]);
  assert.equal(bandResult(raw).bandLabel, EXPECTED[raw] === null ? 'Below 2.5' : EXPECTED[raw].toFixed(1));
});
test('Band: các mốc bắt buộc', () => {
  for (const [raw, band] of [[32, 7.0], [33, 7.5], [26, 6.0], [27, 6.5], [19, 5.0], [20, 5.5], [9, 3.5], [10, 4.0], [6, 3.0], [7, 3.5], [4, 2.5], [5, 3.0]]) assert.equal(getIELTSBand(raw), band, `raw ${raw}`);
});
test('Band: dữ liệu chưa chấm không thành Below 2.5', () => { for (const bad of [null, undefined, -1, 41, 30.5, '30']) assert.throws(() => getIELTSBand(bad), RangeError); });

// ---------- 2. Tổng hợp đề từ database thật ----------
test('database thật: 20 đề Cambridge 15/16/18/19/20 × Test 1–4, đúng thứ tự', () => {
  const { tests } = aggregateReadingFullTests(realLists());
  const want = [];
  for (const b of [15, 16, 18, 19, 20]) for (let t = 1; t <= 4; t++) want.push(fullIdOf(b, t));
  assert.deepEqual(tests.map((t) => t.id), want);
  assert.deepEqual(tests.map((t) => t.displayOrder), want.map((_, i) => i + 1));
  assert.deepEqual(groupByBook(tests).map((g) => [g.book, g.tests.length]), [[15, 4], [16, 4], [18, 4], [19, 4], [20, 4]]);
  assert.ok(!tests.some((t) => t.book === 17), 'không tự tạo Cambridge 17');
});
test('database thật: đủ Passage 1 Cambridge → 20 đề "ready", 3 Passage cùng quyển + test, 8 bài P1 cũ không bị ghép', () => {
  const { tests, orphans } = aggregateReadingFullTests(realLists());
  assert.equal(tests.length, 20);
  for (const t of tests) {
    assert.equal(t.status, 'ready', `${t.id}: ${t.problems.join(' ')}`);
    assert.deepEqual(t.passages.map((p) => p.passage), [1, 2, 3]);
    assert.deepEqual(t.passages.map((p) => p.questionCount), [13, 13, 14]);
    for (const p of t.passages) { assert.equal(p.ref.book, t.book); assert.equal(p.ref.test, t.test); }
  }
  const oldIds = P[1].idx.filter((l) => !Number.isInteger(l.book)).map((l) => l.id);
  assert.equal(oldIds.length, 8);
  assert.deepEqual(orphans.map((o) => o.id).sort(), oldIds.slice().sort());
  assert.ok(orphans.every((o) => o.passage === 1 && /không xác định được nguồn Cambridge/.test(o.problem)));
});
test('danh mục Full Test khai báo sẵn (full-test/index.json): 20 đề khớp file thật; trỏ sai bài / sai đường dẫn → "updating"', () => {
  const fullUrl = new URL(reading.passages.find((x) => x.id === 'full-test').tests, new URL('index.json', DATA));
  const decl = readJson(fullUrl);
  const withUrls = () => [1, 2, 3].map((n) => {
    const idxUrl = new URL(reading.passages.find((x) => x.id === 'passage-' + n).index, new URL('index.json', DATA));
    return { passage: n, passageId: 'passage-' + n, lessons: P[n].idx.map((l) => ({ ...l, url: new URL(l.file, idxUrl) })) };
  });
  let { tests } = aggregateReadingFullTests(withUrls());
  assert.equal(crossCheckFullIndex(tests, decl, fullUrl), 20);
  assert.ok(tests.every((t) => t.status === 'ready' && t.indexId), tests.filter((t) => t.status !== 'ready').map((t) => t.problems).join(' | '));
  const bad = structuredClone(decl);
  bad.tests[0].parts[0].lessonId = 'ielts-r-p1-01';                 // ghép nhầm bài luyện cũ vào đề Cambridge
  bad.tests[1].parts[1].file = '../passage-2/lesson-01.json';         // đường dẫn trỏ sai file
  bad.tests = bad.tests.filter((t) => !(t.book === 20 && t.test === 4)); // thiếu một đề
  ({ tests } = aggregateReadingFullTests(withUrls()));
  crossCheckFullIndex(tests, bad, fullUrl);
  assert.equal(tests[0].status, 'updating'); assert.match(tests[0].problems.join(), /trỏ tới ielts-r-p1-01/);
  assert.equal(tests[1].status, 'updating'); assert.match(tests[1].problems.join(), /không trỏ tới file bài/);
  assert.equal(tests[19].status, 'updating'); assert.match(tests[19].problems.join(), /chưa khai báo Cambridge 20 Test 4/);
  assert.equal(tests.filter((t) => t.status === 'ready').length, 17);
});

// ---------- 3. Tổng hợp: các trường hợp lỗi ----------
const L = (id, book, test, n, extra = {}) => ({ id, book, test, questionCount: n, status: 'published', file: id + '.json', ...extra });
const lists3 = (a, b, c) => [{ passage: 1, passageId: 'passage-1', lessons: a }, { passage: 2, passageId: 'passage-2', lessons: b }, { passage: 3, passageId: 'passage-3', lessons: c }];
test('đủ 3 Passage, 13 + 13 + 14 = 40 → ready', () => {
  const { tests } = aggregateReadingFullTests(lists3([L('a', 15, 1, 13)], [L('b', 15, 1, 13)], [L('c', 15, 1, 14)]));
  assert.equal(tests[0].status, 'ready'); assert.equal(tests[0].questionCount, 40);
  assert.deepEqual(tests[0].passages.map((p) => p.sourceId), ['a', 'b', 'c']);
});
test('không hardcode 13 + 13 + 14: 14 + 13 + 13 vẫn hợp lệ', () => {
  const { tests } = aggregateReadingFullTests(lists3([L('a', 15, 1, 14)], [L('b', 15, 1, 13)], [L('c', 15, 1, 13)]));
  assert.equal(tests[0].status, 'ready');
});
test('39 câu / 41 câu → updating với lỗi tổng số câu', () => {
  for (const [n, total] of [[12, 39], [14, 41]]) {
    const { tests } = aggregateReadingFullTests(lists3([L('a', 15, 1, n)], [L('b', 15, 1, 13)], [L('c', 15, 1, 14)]));
    assert.equal(tests[0].status, 'updating');
    assert.ok(tests[0].problems.some((p) => p.includes(`= ${total}, không phải 40`)), tests[0].problems.join());
  }
});
test('trùng Passage → updating, không chọn bừa', () => {
  const { tests } = aggregateReadingFullTests(lists3([L('a', 15, 1, 13), L('a2', 15, 1, 13)], [L('b', 15, 1, 13)], [L('c', 15, 1, 14)]));
  assert.equal(tests[0].status, 'updating'); assert.match(tests[0].problems.join(), /Trùng Passage 1/);
});
test('Passage của Test khác không được ghép bù', () => {
  const { tests } = aggregateReadingFullTests(lists3([L('a', 15, 2, 13)], [L('b', 15, 1, 13)], [L('c', 15, 1, 14)]));
  const t1 = tests.find((t) => t.id === 'CAM15-T01'), t2 = tests.find((t) => t.id === 'CAM15-T02');
  assert.equal(t1.status, 'updating'); assert.match(t1.problems.join(), /Thiếu Passage 1/);
  assert.equal(t2.status, 'updating'); assert.match(t2.problems.join(), /Thiếu Passage 2/);
});
test('bài nháp / passageNumber sai / thiếu book-test', () => {
  const { tests, orphans } = aggregateReadingFullTests(lists3([L('a', 15, 1, 13, { status: 'review' })], [L('b', 15, 1, 13, { passageNumber: 3 })], [L('c', 15, 1, 14), { id: 'x', questionCount: 14, status: 'published', file: 'x' }]));
  assert.equal(tests[0].status, 'updating');
  assert.match(tests[0].problems.join(), /chưa xuất bản/);
  assert.ok(orphans.some((o) => o.id === 'b' && /passageNumber/.test(o.problem)));
  assert.ok(orphans.some((o) => o.id === 'x' && /nguồn Cambridge/.test(o.problem)));
});
test('quyển mới (Cambridge 17) tự xuất hiện đúng thứ tự khi database có', () => {
  const { tests } = aggregateReadingFullTests(lists3([L('a', 17, 1, 13), L('a0', 16, 1, 13)], [L('b', 17, 1, 13), L('b0', 16, 1, 13)], [L('c', 17, 1, 14), L('c0', 16, 1, 14)]));
  assert.deepEqual(tests.map((t) => t.id), ['CAM16-T01', 'CAM17-T01']);
});

// ---------- 4. Ánh xạ số câu ----------
function fakeLesson(id, passageNumber, numbers, type = 'sentence_completion') {
  return { id, passageNumber, revision: 1, schemaVersion: 2, paragraphs: [{ id: 'p1', label: 'A', text: 'Lorem ipsum 1990 dolor.' }],
    questionGroups: [{ id: id + '-g', type, range: [numbers[0], numbers[numbers.length - 1]], instruction: 'Answer.', sections: [{ title: 'S', numbers: numbers.slice(0, 2) }],
      questions: numbers.map((n) => ({ id: `${id}-q${n}`, number: n, prompt: `Q ${n} ____ in 1990.`, acceptedAnswers: [`ans${n}`] })) }] };
}
test('ánh xạ: database đánh số từ 1 cho từng Passage → 1–13, 14–26, 27–40; giữ id gốc; không sửa nguồn', () => {
  const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
  const items = [fakeLesson('A', 1, range(13)), fakeLesson('B', 2, range(13)), fakeLesson('C', 3, range(14))].map((lesson, i) => ({ passage: i + 1, passageId: 'passage-' + (i + 1), lesson }));
  const before = JSON.stringify(items.map((x) => x.lesson));
  const map = buildNumberMap(items);
  assert.ok(map.ok, map.problems.join());
  assert.equal(map.identity, false);
  assert.deepEqual(map.ranges, [[1, 13], [14, 26], [27, 40]]);
  const r = map.byId.get('B-q1');
  assert.deepEqual([r.sourceQuestionId, r.sourceQuestionNumber, r.fullTestQuestionNumber, r.passageId], ['B-q1', 1, 14, 'passage-2']);
  const v = viewLesson(items[2].lesson, map);
  assert.deepEqual(v.questionGroups[0].range, [27, 40]);
  assert.deepEqual(v.questionGroups[0].sections[0].numbers, [27, 28]);
  assert.equal(v.questionGroups[0].questions[0].number, 27);
  assert.equal(v.questionGroups[0].questions[0].prompt, 'Q 1 ____ in 1990.', 'không thay số trong văn bản');
  assert.equal(v.paragraphs, items[2].lesson.paragraphs, 'đoạn văn dùng chung tham chiếu');
  assert.equal(JSON.stringify(items.map((x) => x.lesson)), before, 'database nguồn không đổi');
});
test('ánh xạ: báo lỗi trùng số câu, trùng id, thiếu đáp án, thiếu câu', () => {
  const a = fakeLesson('A', 1, [1, 2, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  const b = fakeLesson('B', 2, Array.from({ length: 13 }, (_, i) => 14 + i));
  const c = fakeLesson('C', 3, Array.from({ length: 13 }, (_, i) => 27 + i));
  c.questionGroups[0].questions[0].acceptedAnswers = [];
  const map = buildNumberMap([a, b, c].map((lesson, i) => ({ passage: i + 1, passageId: 'p' + i, lesson })));
  assert.equal(map.ok, false);
  const txt = map.problems.join(' ');
  assert.match(txt, /trùng số câu 2/); assert.match(txt, /Trùng mã câu/); assert.match(txt, /thiếu đáp án/); assert.match(txt, /Tổng số câu là 39/);
});

// ---------- 5. Mô phỏng chuỗi đầy đủ trên 20 cặp Passage 2/3 THẬT ----------
const p1Lessons = P[1].idx.map((m) => ({ meta: m, lesson: P[1].lesson(m) }));
function simulatedItems(t) {
  return [
    { passage: 1, passageId: 'passage-1', lesson: P[1].lesson(t.passages.find((p) => p.passage === 1).ref) },
    { passage: 2, passageId: 'passage-2', lesson: P[2].lesson(t.passages.find((p) => p.passage === 2).ref) },
    { passage: 3, passageId: 'passage-3', lesson: P[3].lesson(t.passages.find((p) => p.passage === 3).ref) },
  ];
}
function correctAnswers(items) {
  const out = {};
  for (const it of items) for (const g of it.lesson.questionGroups) {
    const pool = g.type === 'choose_two' && g.unorderedAnswers ? [...g.unorderedAnswers].reverse() : null;   // cặp chọn hai: đảo thứ tự
    g.questions.forEach((q, k) => { out[q.id] = pool ? pool[k] : q.acceptedAnswers[q.acceptedAnswers.length - 1]; });
  }
  return out;
}
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
test('20 đề thật: 40 câu, số câu 1–40, đúng hết 40/40, trống 0/40, bằng tổng 3 Passage chấm riêng', () => {
  const { tests } = aggregateReadingFullTests(realLists());
  tests.forEach((t, i) => {
    const items = simulatedItems(t);
    const map = buildNumberMap(items);
    assert.ok(map.ok, `${t.id}: ${map.problems.join()}`);
    assert.deepEqual(map.rows.map((r) => r.fullTestQuestionNumber), Array.from({ length: 40 }, (_, k) => k + 1));
    assert.equal(map.identity, true, 'database hiện tại đã đánh số 1–13 / 14–26 / 27–40');
    const all = gradeFullTest(items, correctAnswers(items), map);
    assert.equal(all.status, 'scored'); assert.equal(all.rawScore, 40, t.id); assert.equal(all.bandLabel, '9.0');
    const none = gradeFullTest(items, {}, map);
    assert.equal(none.rawScore, 0); assert.equal(none.bandLabel, 'Below 2.5'); assert.equal(none.blankNumbers.length, 40);
    // Bộ trả lời ngẫu nhiên (đúng / sai / trống trộn lẫn): Full Test = tổng 3 Passage riêng lẻ, theo đúng bộ chấm của từng Passage
    for (let k = 0; k < 5; k++) {
      const ans = {}; const good = correctAnswers(items);
      for (const [id, v] of Object.entries(good)) { const x = rnd(); if (x < 0.55) ans[id] = '  ' + v.toUpperCase() + ' '; else if (x < 0.8) ans[id] = 'zzz'; }
      const g = gradeFullTest(items, ans, map);
      const sep = items.map((it) => scorerFor(it.lesson)(it.lesson, answersFor(it.lesson, ans)));
      assert.equal(g.rawScore, sep.reduce((s, r) => s + r.correct, 0));
      assert.deepEqual(g.parts.map((p) => p.correct), sep.map((r) => r.correct));
      assert.deepEqual(g.parts.map((p) => p.max), sep.map((r) => r.total));
      assert.equal(g.rawScore + g.wrongNumbers.length + g.blankNumbers.length, 40);
      assert.equal(g.bandScore, getIELTSBand(g.rawScore));
      assert.equal(typeStats(g.rows).reduce((s, x) => s + x.total, 0), 40);
    }
    assert.match(dataVersionOf(items), /^rf1-[0-9a-f]{8}$/);
  });
});

// ---------- 6. Quy tắc chấm (giữ nguyên bộ chấm hiện có) ----------
function oneTestWith(groupP2) {
  const p1 = structuredClone(p1Lessons[0].lesson);
  const p3 = P[3].lesson(P[3].idx[0]);
  const p2 = { id: 'X2', passageNumber: 2, revision: 1, schemaVersion: 2, paragraphs: [{ id: 'p1', label: 'A', text: 'x' }], questionGroups: [groupP2] };
  const items = [{ passage: 1, passageId: 'passage-1', lesson: p1 }, { passage: 2, passageId: 'passage-2', lesson: p2 }, { passage: 3, passageId: 'passage-3', lesson: p3 }];
  return { items, map: buildNumberMap(items) };
}
const nums = (a, n) => Array.from({ length: n }, (_, i) => a + i);
test('YES/NO/NOT GIVEN không bị đổi thành TRUE/FALSE', () => {
  const g = { id: 'g', type: 'yes_no_not_given', range: [14, 26], instruction: 'i', options: ['YES', 'NO', 'NOT GIVEN'],
    questions: nums(14, 13).map((n) => ({ id: 'y' + n, number: n, prompt: 'p', acceptedAnswers: ['YES'] })) };
  const { items, map } = oneTestWith(g);
  assert.ok(map.ok);
  const r = gradeFullTest(items, { y14: 'YES', y15: 'TRUE', y16: 'yes' }, map);
  const st = (id) => r.rows.find((x) => x.id === id).status;
  assert.equal(st('y14'), 'correct'); assert.equal(st('y15'), 'incorrect'); assert.equal(st('y16'), 'correct');
});
test('chọn hai đáp án: thứ tự bất kỳ, không tính trùng', () => {
  const g = { id: 'g', type: 'choose_two', range: [14, 15], instruction: 'i', options: ['A', 'B', 'C', 'D', 'E'], unorderedAnswers: ['B', 'D'],
    optionLabels: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' },
    questions: [{ id: 'c14', number: 14, prompt: 'p', acceptedAnswers: ['B'] }, { id: 'c15', number: 15, prompt: 'p', acceptedAnswers: ['D'] }] };
  const g2 = { id: 'g2', type: 'true_false_not_given', range: [16, 26], instruction: 'i', options: ['TRUE', 'FALSE', 'NOT GIVEN'], questions: nums(16, 11).map((n) => ({ id: 't' + n, number: n, prompt: 'p', acceptedAnswers: ['TRUE'] })) };
  const p1 = structuredClone(p1Lessons[0].lesson), p3 = P[3].lesson(P[3].idx[0]);
  const p2 = { id: 'X2', passageNumber: 2, revision: 1, schemaVersion: 2, paragraphs: [{ id: 'p1', label: 'A', text: 'x' }], questionGroups: [g, g2] };
  const items = [{ passage: 1, passageId: 'passage-1', lesson: p1 }, { passage: 2, passageId: 'passage-2', lesson: p2 }, { passage: 3, passageId: 'passage-3', lesson: p3 }];
  const map = buildNumberMap(items);
  const st = (ans, id) => gradeFullTest(items, ans, map).rows.find((x) => x.id === id).status;
  assert.equal(st({ c14: 'D', c15: 'B' }, 'c14'), 'correct'); assert.equal(st({ c14: 'D', c15: 'B' }, 'c15'), 'correct');
  assert.equal(st({ c14: 'B', c15: 'B' }, 'c15'), 'incorrect');
  assert.equal(st({ c14: 'A', c15: 'D' }, 'c14'), 'incorrect');
});
test('biến thể đáp án, khoảng trắng, hoa thường, giới hạn số từ', () => {
  const g = { id: 'g', type: 'sentence_completion', range: [14, 26], instruction: 'i', limits: { maxWords: 2, maxNumbers: 1 },
    questions: nums(14, 13).map((n) => ({ id: 's' + n, number: n, prompt: 'a ____ b', acceptedAnswers: ['car sharing', 'car-sharing'] })) };
  const { items, map } = oneTestWith(g);
  const r = gradeFullTest(items, { s14: 'Car   Sharing', s15: 'car-sharing', s16: 'car share', s17: 'the car sharing scheme' }, map);
  const st = (id) => r.rows.find((x) => x.id === id).status;
  assert.equal(st('s14'), 'correct'); assert.equal(st('s15'), 'correct'); assert.equal(st('s16'), 'incorrect'); assert.equal(st('s17'), 'over_limit');
  assert.ok(r.wrongNumbers.includes(17), 'vượt giới hạn tính là sai');
});
test('đáp án thiếu → needs_review, không gán 0, không có band', () => {
  const g = { id: 'g', type: 'sentence_completion', range: [14, 26], instruction: 'i',
    questions: nums(14, 13).map((n) => ({ id: 'm' + n, number: n, prompt: 'a ____', acceptedAnswers: n === 20 ? [] : ['x'] })) };
  const { items, map } = oneTestWith(g);
  const r = gradeFullTest(items, { m14: 'x' }, map);
  assert.equal(r.status, 'needs_review'); assert.equal(r.rawScore, null); assert.equal(r.bandLabel, null);
  assert.match(r.problems.join(), /câu 20 thiếu đáp án/);
});
test('chọn đúng bộ chấm theo passageNumber như trang luyện từng Passage', () => {
  assert.equal(scorerFor({ passageNumber: 1 }), scoreP1);
  assert.equal(scorerFor({ passageNumber: 2 }), scoreP23);
  assert.equal(scorerFor({ passageNumber: 3 }), scoreP23);
});

// ---------- 7. Payload Google Sheets ----------
test('payload: một bản tổng hợp, kind IELTS_READING_FULL_TEST, 3 phần', () => {
  const attempt = { attemptId: 'Rabc12345', submittedAt: '2026-12-21T10:00:00Z', startedAt: '2026-12-21T09:00:00Z', skill: 'reading', fullTestId: 'CAM15-T01', title: 'Cambridge IELTS 15 – Test 1',
    book: 15, test: 1, mode: 'mock', attemptNo: 1, durationSeconds: 3600, parts: [{ part: 1, correct: 12, max: 13 }, { part: 2, correct: 10, max: 13 }, { part: 3, correct: 8, max: 14 }],
    rawScore: 30, maxScore: 40, bandScore: 7, bandLabel: '7.0', wrongNumbers: [1], blankNumbers: [2], multiResults: [], answerList: Array(40).fill('') };
  const p = buildFullTestPayload(attempt, { name: 'Học Sinh', classCode: 'IELTS K1' }, { kind: 'IELTS_READING_FULL_TEST' });
  assert.equal(p.action, 'ielts_full_test_submit'); assert.equal(p.kind, 'IELTS_READING_FULL_TEST'); assert.equal(p.skill, 'reading');
  assert.deepEqual(p.parts, [{ part: 1, correct: 12, total: 13 }, { part: 2, correct: 10, total: 13 }, { part: 3, correct: 8, total: 14 }]);
  assert.equal(p.correct, 30); assert.equal(p.total, 40); assert.equal(p.band, 7); assert.equal(p.bandLabel, '7.0'); assert.equal(p.accuracy, 75);
});

// ---------- Gói Passage 1 Cambridge 15–20 (kiểm tra tương đương tools/check.mjs của gói, chạy trên dữ liệu đã nhập vào repo) ----------
import { grade as gradeP1c } from '../ielts/js/grading-p1c.mjs';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
test('P1 Cambridge: 20 đề → 800 id câu duy nhất, 1.000 thẻ từ vựng, offset thẻ khớp văn bản, hình Cam 16 Test 4 có thật', () => {
  const { tests } = aggregateReadingFullTests(realLists());
  const ids = new Set(), cards = new Set();
  const p1Url = new URL(reading.passages.find((x) => x.id === 'passage-1').index, new URL('index.json', DATA));
  for (const t of tests) {
    const items = simulatedItems(t);
    for (const it of items) for (const g of it.lesson.questionGroups) {
      for (const q of g.questions) { assert.ok(!ids.has(q.id), q.id); ids.add(q.id); }
      if (g.diagram) assert.ok(existsSync(fileURLToPath(new URL(g.diagram, new URL(t.passages[0].ref.file, p1Url)))), g.diagram);
    }
    for (const v of items[0].lesson.vocabulary) {
      const txt = items[0].lesson.paragraphs.find((p) => p.id === v.paragraphId).text;
      assert.equal(txt.slice(v.offset, v.offset + v.surfaceForm.length), v.surfaceForm, v.id);
      cards.add(v.id);
    }
  }
  assert.equal(ids.size, 800); assert.equal(cards.size, 1000);
});
test('P1 Cambridge: chọn hai đảo thứ tự = 2 điểm, chọn lặp một đáp án = 1 điểm; câu hai ô Cam 15 Test 4 câu 7 tính một điểm', () => {
  const { tests } = aggregateReadingFullTests(realLists());
  let pairs = 0;
  for (const t of tests) {
    const items = simulatedItems(t), map = buildNumberMap(items), good = correctAnswers(items);
    for (const it of items) for (const g of it.lesson.questionGroups) if (g.type === 'choose_two') {
      const [a, b] = g.questions.map((q) => q.id); pairs++;
      assert.equal(gradeFullTest(items, { [a]: good[b], [b]: good[a] }, map).rawScore, 2, t.id + ' ' + g.id);
      assert.equal(gradeFullTest(items, { [a]: good[a], [b]: good[a] }, map).rawScore, 1, t.id + ' ' + g.id);
    }
  }
  assert.ok(pairs > 0);
  const t = tests.find((x) => x.book === 15 && x.test === 4);
  const l = simulatedItems(t)[0].lesson, g = l.questionGroups[1], q = g.questions[1];
  assert.equal(q.number, 7); assert.equal(q.splitFields, 2);
  for (const input of ['bark and leaves', 'LEAVES, BARK', 'leaves bark', 'leaves and bark']) assert.equal(gradeP1c(g, q, input), 'correct', input);
  assert.equal(gradeP1c(g, q, 'leaves'), 'incorrect'); assert.equal(gradeP1c(g, q, 'leaves leaves'), 'incorrect');
  assert.equal(gradeP1c(g, q, 'leaves bark tree'), 'over_limit');
  assert.equal(scorerFor(l)(l, { [q.id]: 'leaves and bark' }).correct, 1);
});
test('Chọn bộ chấm: 8 bài P1 cũ vẫn dùng grading.mjs, P1 Cambridge dùng grading-p1c.mjs, P2/P3 dùng grading-p23.mjs', () => {
  const old = P[1].lesson(P[1].idx.find((l) => !Number.isInteger(l.book)));
  const cam = P[1].lesson(P[1].idx.find((l) => Number.isInteger(l.book)));
  assert.equal(scorerFor(old), scoreP1);
  assert.notEqual(scorerFor(cam), scoreP1); assert.notEqual(scorerFor(cam), scoreP23);
  assert.equal(scorerFor(P[2].lesson(P[2].idx[0])), scoreP23);
});
