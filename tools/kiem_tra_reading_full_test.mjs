// Kiểm tra dữ liệu IELTS ACADEMIC READING FULL TEST (đọc trực tiếp database 3 Passage trên đĩa – không sửa gì).
// Chạy:  node tools/kiem_tra_reading_full_test.mjs [--out bao-cao.json] [--targets 15,16,18,19,20]
// Báo cáo từng đề mục tiêu (mặc định Cambridge 15, 16, 18, 19, 20 × Test 1–4):
//   có đủ 3 Passage không, số câu từng Passage, tổng 40, số câu toàn đề 1–40 liên tục, id không trùng, đủ đáp án,
//   validateLesson (cùng bộ kiểm tra của trang luyện từng Passage), chấm thử: đúng hết = 40/40, bỏ trống hết = 0/40,
//   điểm Full Test = tổng điểm 3 Passage chấm riêng; dẫn chứng có thật trong đoạn văn; giải thích; từ vựng.
// Mã thoát 0 khi chạy xong (kể cả có đề "Đang cập nhật"); 1 khi đề "ready" nào đó không qua kiểm tra.
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { aggregateReadingFullTests, buildNumberMap, viewLesson, fullIdOf, passageNoOf, FULL_QUESTION_COUNT } from '../ielts/reading-full/js/rf-aggregate.mjs';
import { gradeFullTest, scorerFor, answersFor } from '../ielts/reading-full/js/rf-grading.mjs';
import { validateLesson } from '../ielts/js/catalog.js';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const tIdx = args.indexOf('--targets');
const TARGET_BOOKS = tIdx >= 0 ? args[tIdx + 1].split(',').map(Number) : [15, 16, 18, 19, 20];
const ROOT = new URL('../ielts/data/', import.meta.url);
const readJson = (u) => JSON.parse(readFileSync(u, 'utf8'));

const course = readJson(new URL('index.json', ROOT));
const reading = course.skills.find((s) => s.id === 'reading');
const lists = [];
const lessonCache = new Map();
const vocabIds = new Set();
for (const rel of ['vocabulary/index.json', '../reading-p2/data/vocabulary/index.json', '../reading-p3/data/vocabulary/index.json']) {
  const u = new URL(rel, ROOT); if (!existsSync(u)) continue;
  for (const l of readJson(u).lessons || []) vocabIds.add(l.lessonId);
}
for (const p of reading.passages) {
  const n = passageNoOf(p.id);
  if (!n || p.status !== 'available' || !p.index) continue;
  const idxUrl = new URL(p.index, new URL('index.json', ROOT));
  const idx = readJson(idxUrl);
  const lessons = idx.lessons.filter((l) => l && l.id && l.file && l.status !== 'draft').map((l) => ({ ...l, url: new URL(l.file, idxUrl) }));
  lists.push({ passage: n, passageId: p.id, lessons });
  for (const l of lessons) lessonCache.set(l.id, l);
}
const { tests, orphans } = aggregateReadingFullTests(lists);

// Đề mục tiêu: luôn đủ 20 dòng (đề không có bài nào trong database cũng được liệt kê là thiếu).
const targets = [];
for (const b of TARGET_BOOKS) for (let t = 1; t <= 4; t++) targets.push(fullIdOf(b, t));
const rows = [];
let hardFail = 0;
const missingData = { evidence: [], explanation: [] };
let order = 0;
for (const id of targets) {
  order++;
  const ft = tests.find((x) => x.id === id);
  const row = { order, id, status: ft ? ft.status : 'updating', passages: [], questionCount: ft ? ft.questionCount : null, problems: ft ? [...ft.problems] : ['Không có Passage nào trong database cho đề này.'], checks: {} };
  if (ft) for (const p of ft.passages) {
    // Kiểm tra từng bài nguồn đang có (kể cả khi đề còn thiếu Passage khác): validateLesson, đáp án, dẫn chứng.
    const info = { passage: p.passage, sourceId: p.sourceId, title: p.title, questionCount: p.questionCount, vocabulary: vocabIds.has(p.sourceId) };
    try {
      const meta = lessonCache.get(p.sourceId); const lesson = readJson(meta.url); validateLesson(lesson, meta);
      const qs = lesson.questionGroups.flatMap((g) => g.questions);
      const nums = qs.map((q) => q.number).sort((a, b) => a - b);
      info.sourceNumbers = `${nums[0]}–${nums[nums.length - 1]}`;
      info.answers = qs.filter((q) => Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length).length;
      info.evidence = qs.filter((q) => { const e = q.evidence; const para = e && lesson.paragraphs.find((x) => x.id === e.paragraphId); return e && e.quote && para && para.text.includes(e.quote); }).length;
      info.explanation = qs.filter((q) => q.explanationVi).length;
      info.types = [...new Set(lesson.questionGroups.map((g) => g.type))];
      info.valid = true;
    } catch (e) { info.valid = false; info.error = e.message; row.problems.push(`Passage ${p.passage} (${p.sourceId}): ${e.message}`); hardFail++; }
    row.passages.push(info);
  }
  if (ft && ft.status === 'ready') {
    try {
      const items = ft.passages.map((p) => {
        const meta = lessonCache.get(p.sourceId);
        const lesson = readJson(meta.url);
        validateLesson(lesson, meta);
        if (lesson.book !== undefined && (lesson.book !== ft.book || lesson.test !== ft.test)) throw new Error(`${p.sourceId}: book/test trong bài khác danh mục`);
        return { passage: p.passage, passageId: p.passageId, lesson, expectedCount: p.questionCount };
      });
      const map = buildNumberMap(items);
      if (!map.ok) throw new Error(map.problems.join(' '));
      const nums = map.rows.map((r) => r.fullTestQuestionNumber);
      if (nums.join(',') !== Array.from({ length: FULL_QUESTION_COUNT }, (_, i) => i + 1).join(',')) throw new Error('số câu toàn đề không phải 1–40 liên tục');
      row.checks.numbering = map.identity ? 'giữ nguyên số câu gốc' : 'có ánh xạ số câu';
      row.checks.ranges = map.ranges.map((r) => `${r[0]}–${r[1]}`).join(' · ');
      for (const it of items) viewLesson(it.lesson, map);
      // Chấm thử: đúng hết
      const all = {};
      for (const it of items) for (const g of it.lesson.questionGroups) {
        const pool = g.type === 'choose_two' && Array.isArray(g.unorderedAnswers) ? [...g.unorderedAnswers] : null;
        g.questions.forEach((q, k) => { all[q.id] = pool ? pool[k] : q.acceptedAnswers[0]; });
      }
      const full = gradeFullTest(items, all, map);
      const empty = gradeFullTest(items, {}, map);
      // Đối chiếu với chấm riêng từng Passage (cùng câu trả lời)
      const per = items.map((it) => scorerFor(it.lesson)(it.lesson, answersFor(it.lesson, all)).correct);
      row.checks.allCorrect = `${full.rawScore}/${full.maxScore}`;
      row.checks.allBlank = `${empty.rawScore}/${empty.maxScore}`;
      row.checks.sumOfPassages = per.reduce((a, b) => a + b, 0);
      if (full.rawScore !== 40 || empty.rawScore !== 0 || row.checks.sumOfPassages !== full.rawScore) throw new Error('chấm thử không khớp');
      // Dẫn chứng / giải thích
      let evOk = 0, evMiss = 0, exMiss = 0;
      for (const it of items) for (const g of it.lesson.questionGroups) for (const q of g.questions) {
        const fullNo = map.byId.get(q.id).fullTestQuestionNumber;
        const ev = q.evidence; const para = ev && it.lesson.paragraphs.find((x) => x.id === ev.paragraphId);
        if (ev && ev.quote && para && para.text.includes(ev.quote)) evOk++; else { evMiss++; missingData.evidence.push(`${id} câu ${fullNo} (${q.id})`); }
        if (!q.explanationVi) { exMiss++; missingData.explanation.push(`${id} câu ${fullNo} (${q.id})`); }
      }
      row.checks.evidence = `${evOk}/40`; row.checks.explanationMissing = exMiss;
    } catch (e) {
      row.status = 'error'; row.problems.push(e.message); hardFail++;
    }
  }
  rows.push(row);
}
const extra = tests.filter((t) => !targets.includes(t.id)).map((t) => ({ id: t.id, status: t.status, problems: t.problems }));

// ---------- In báo cáo ----------
const pad = (s, n) => String(s).padEnd(n);
console.log('IELTS ACADEMIC READING FULL TEST – KIỂM TRA DỮ LIỆU');
console.log(`Database: Passage ${lists.map((l) => `${l.passage} (${l.lessons.length} bài)`).join(', ')}`);
console.log('');
console.log(pad('STT', 4) + pad('Mã đề', 11) + pad('Trạng thái', 15) + pad('P1', 6) + pad('P2', 6) + pad('P3', 6) + pad('Tổng', 6) + 'Ghi chú');
for (const r of rows) {
  const q = (n) => { const p = r.passages.find((x) => x.passage === n); return p ? String(p.questionCount) : '—'; };
  const st = r.status === 'ready' ? 'Sẵn sàng' : r.status === 'error' ? 'LỖI' : 'Đang cập nhật';
  const srcs = r.passages.map((p) => `P${p.passage} ${p.sourceId} (câu ${p.sourceNumbers || '?'}, đáp án ${p.answers ?? '?'}/${p.questionCount}, dẫn chứng ${p.evidence ?? '?'})`).join('; ');
  const note = (r.status === 'ready' ? `${r.checks.ranges}; đúng hết ${r.checks.allCorrect}; trống ${r.checks.allBlank}; dẫn chứng ${r.checks.evidence}` : r.problems.join(' ')) + (srcs ? '\n' + ' '.repeat(4) + srcs : '');
  console.log(pad(String(r.order).padStart(2, '0'), 4) + pad(r.id, 11) + pad(st, 15) + pad(q(1), 6) + pad(q(2), 6) + pad(q(3), 6) + pad(r.questionCount ?? '—', 6) + note);
}
console.log('');
console.log(`Sẵn sàng: ${rows.filter((r) => r.status === 'ready').length}/${rows.length} · Đang cập nhật: ${rows.filter((r) => r.status === 'updating').length} · Lỗi: ${hardFail}`);
if (orphans.length) {
  console.log(`\nBài chưa ghép được vào Full Test (${orphans.length}):`);
  for (const o of orphans) console.log(`  Passage ${o.passage} · ${o.id} · ${o.title}: ${o.problem}`);
}
if (extra.length) console.log(`\nĐề ngoài danh sách mục tiêu: ${extra.map((x) => `${x.id} (${x.status})`).join(', ')}`);
if (missingData.evidence.length || missingData.explanation.length) console.log(`\nThiếu dẫn chứng: ${missingData.evidence.length} câu · Thiếu giải thích: ${missingData.explanation.length} câu (đề sẵn sàng).`);

if (outIdx >= 0) writeFileSync(args[outIdx + 1], JSON.stringify({ generatedAt: new Date().toISOString(), rows, orphans, extra, missingData }, null, 2));
process.exit(hardFail ? 1 : 0);
