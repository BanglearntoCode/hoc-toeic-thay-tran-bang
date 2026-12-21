// Kiểm tra toàn vẹn dữ liệu IELTS Listening FULL TEST (tổng hợp từ database 4 Section, không sửa dữ liệu nào).
// Chạy: node tools/kiem_tra_listening_full_test.mjs [--out bao-cao.json]
// Với mỗi đề: đủ 4 Section, mỗi Section 10 câu, 40 số câu duy nhất theo thứ tự 1–40, đúng book/test/fullTestId,
// audio tồn tại và đọc được (ffprobe nếu có), câu hỏi/nhóm hợp lệ (validateQuestions của website), đáp án hợp lệ
// (bộ chấm của database chấm được 10/10 với đáp án chuẩn), hình ảnh tồn tại. Transcript/timestamp chỉ ảnh hưởng chữa bài.
// Mã thoát 1 nếu có đề lỗi.
import { readFileSync, existsSync, statSync, openSync, readSync, closeSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { aggregateFullTests } from '../ielts/listening/js/full/full-aggregate.mjs';
import { validateQuestions, safeRelative } from '../ielts/listening/js/data-loader.js';

const DATA = new URL('../ielts/data/ielts-listening/', import.meta.url);
const SYNC = new URL('../ielts/listening/review-sync/', import.meta.url);
const readJson = (u) => JSON.parse(readFileSync(u, 'utf8'));
const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null;

let ffprobe = true;
try { execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); } catch (e) { ffprobe = false; }
function probe(path) {
  if (!ffprobe) return null;
  try {
    const s = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', path], { encoding: 'utf8' });
    return Number(s.trim());
  } catch (e) { return NaN; }
}
function headerOk(path) {
  const fd = openSync(path, 'r'); const b = Buffer.alloc(12); readSync(fd, b, 0, 12, 0); closeSync(fd);
  return b.slice(4, 8).toString('latin1') === 'ftyp' || b.slice(0, 3).toString('latin1') === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
}

const indexes = [1, 2, 3, 4].map((s) => ({ s, url: new URL(`section-${s}/index.json`, DATA) }));
const lists = indexes.map(({ s, url }) => ({ section: s, tests: readJson(url).tests.map((t) => ({ ...t, _indexUrl: url })) }));
const { tests, orphans } = aggregateFullTests(lists);
const { scoreTest } = await import(new URL('section-1/tools/score.mjs', DATA));
const syncIdx = existsSync(new URL('index.json', SYNC)) ? readJson(new URL('index.json', SYNC)) : { lessons: [] };

const report = { generatedAt: new Date().toISOString(), ffprobe, totals: {}, tests: [], orphans };
let totalQuestions = 0, audioCount = 0, failed = 0;
for (const ft of tests) {
  const row = { id: ft.id, displayOrder: ft.displayOrder, title: ft.title, book: ft.book, test: ft.test, status: ft.status, errors: [...ft.problems], warnings: [], sections: [] };
  const numbers = [];
  for (const s of ft.sections) {
    const t = s.ref, base = t._indexUrl;
    const sec = { section: s.section, sourceId: s.sourceId, questionRange: s.questionRange, durationSeconds: t.durationSeconds, review: 'không có' };
    const err = (m) => row.errors.push(`${s.sourceId}: ${m}`);
    if (t.fullTestId !== ft.id) err(`fullTestId "${t.fullTestId}" khác ${ft.id}`);
    if (![t.questionsPath, t.answersPath, t.audioPath].every(safeRelative)) { err('đường dẫn không hợp lệ'); row.sections.push(sec); continue; }
    // Câu hỏi
    let q = null;
    try { q = readJson(new URL(t.questionsPath, base)); validateQuestions(q, t); } catch (e) { err('questions.json: ' + e.message); }
    if (q) {
      const nums = q.groups.flatMap((g) => g.questions.map((x) => x.number)).sort((a, b) => a - b);
      numbers.push(...nums);
      const [lo, hi] = s.questionRange;
      if (nums.length !== 10 || nums.some((n, i) => n !== lo + i)) err(`số câu ${nums.join(',')} không đúng ${lo}–${hi}`);
      sec.groups = q.groups.length; sec.types = [...new Set(q.groups.map((g) => g.type))];
      // Hình ảnh
      for (const g of q.groups) for (const b of g.blocks || []) if (b && b.type === 'image') {
        if (!safeRelative(b.src)) { err(`ảnh ${b.src} sai đường dẫn`); continue; }
        const iu = new URL(b.src, new URL(t.questionsPath, base));
        if (!existsSync(iu) || statSync(iu).size === 0) err(`thiếu ảnh ${b.src}`);
        else sec.images = (sec.images || 0) + 1;
      }
      // Audio
      const au = q.audio && safeRelative(q.audio) ? new URL(q.audio, new URL(t.questionsPath, base)) : new URL(t.audioPath, base);
      const ap = fileURLToPath(au);
      if (!existsSync(au) || statSync(au).size === 0) err('thiếu file audio');
      else if (!headerOk(ap)) err('file audio không đúng định dạng');
      else {
        audioCount++;
        sec.audioBytes = statSync(au).size;
        const d = probe(ap);
        if (d !== null) {
          sec.probedSeconds = Math.round(d * 1000) / 1000;
          if (!Number.isFinite(d)) err('ffprobe không đọc được audio');
          else if (Math.abs(d - t.durationSeconds) > 0.5) err(`thời lượng thật ${d.toFixed(2)}s khác index ${t.durationSeconds}s`);
        }
      }
      // Đáp án: chấm thử bằng đáp án chuẩn phải được 10/10
      try {
        const a = readJson(new URL(t.answersPath, base));
        if (a.testId !== t.id) err('answers.json testId không khớp');
        const r = {};
        for (const it of a.items) {
          const g = q.groups.find((x) => x.questionNumbers.includes(it.questionNumbers[0]));
          if (!g) continue;
          if (it.mode === 'unordered_set') r[g.id] = it.acceptedAnswers.slice();
          else { const qq = g.questions.find((x) => x.number === it.questionNumbers[0]); if (qq) r[qq.id] = it.acceptedAnswers[0]; }
        }
        const res = scoreTest(q, a, r);
        if (res.status !== 'scored') err(`đáp án chưa chấm được (${res.status})`);
        else if (res.correctCount !== 10 || res.maxScore !== 10) err(`đáp án chuẩn chỉ được ${res.correctCount}/${res.maxScore}`);
        const empty = scoreTest(q, a, {});
        if (empty.status === 'scored' && empty.correctCount !== 0) err('bỏ trống vẫn có điểm');
      } catch (e) { err('answers.json: ' + e.message); }
    }
    // Chữa bài (không chặn thi): transcript + timestamp đồng bộ
    const L = (syncIdx.lessons || []).find((x) => x.id === s.sourceId);
    if (!L) { sec.review = 'không có'; row.warnings.push(`${s.sourceId}: chưa có lời thoại đồng bộ (chỉ tắt nghe lại theo câu).`); }
    else {
      try {
        const d = readJson(new URL(L.file, SYNC));
        const cueNums = new Set((d.cues || []).map((c) => c.number));
        const miss = [];
        for (let n = s.questionRange[0]; n <= s.questionRange[1]; n++) if (!cueNums.has(n)) miss.push(n);
        const audioOk = typeof d.audio?.path === 'string' && d.audio.path.endsWith(`section-${s.section}/${t.audioPath}`);
        const durOk = Math.abs(d.audio?.durationMs - t.durationSeconds * 1000) <= 500;
        sec.review = !audioOk || !durOk ? 'lời thoại không khớp audio' : miss.length ? `thiếu mốc câu ${miss.join(',')}` : 'đủ';
        sec.reviewStatus = d.status || '';
        if (sec.review !== 'đủ') row.warnings.push(`${s.sourceId}: ${sec.review}.`);
      } catch (e) { sec.review = 'lỗi dữ liệu'; row.warnings.push(`${s.sourceId}: lời thoại lỗi (${e.message}).`); }
    }
    row.sections.push(sec);
  }
  const uniq = new Set(numbers);
  if (ft.status === 'ready') {
    if (numbers.length !== 40 || uniq.size !== 40 || [...uniq].sort((a, b) => a - b).some((n, i) => n !== i + 1)) row.errors.push(`số câu không đủ 40 câu duy nhất 1–40 (${numbers.length})`);
    totalQuestions += numbers.length;
  }
  row.audioSeconds = Math.round(row.sections.reduce((a, x) => a + (x.durationSeconds || 0), 0) * 10) / 10;
  row.verdict = row.errors.length ? 'LỖI – Đang cập nhật' : 'Sẵn sàng';
  if (row.errors.length) failed++;
  report.tests.push(row);
}
report.totals = { fullTests: tests.length, ready: tests.length - failed, failed, questions: totalQuestions, audioFiles: audioCount };
for (const r of report.tests) {
  console.log(`${String(r.displayOrder).padStart(2, '0')} ${r.id}  ${r.verdict}  audio ${r.audioSeconds}s  chữa bài: ${r.sections.map((x) => 'S' + x.section + '=' + x.review).join(' ')}`);
  for (const e of r.errors) console.log('   ✗ ' + e);
}
console.log(`\nTổng: ${report.totals.fullTests} đề · ${report.totals.ready} sẵn sàng · ${report.totals.questions} câu · ${report.totals.audioFiles} audio${ffprobe ? ' (đã đọc bằng ffprobe)' : ''}`);
if (orphans.length) console.log('Mục không xếp được vào đề nào:', orphans);
if (out) writeFileSync(out, JSON.stringify(report, null, 1));
process.exit(failed ? 1 : 0);
