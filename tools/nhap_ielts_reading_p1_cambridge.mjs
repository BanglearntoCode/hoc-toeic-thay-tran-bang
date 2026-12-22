// Nhập gói "IELTS Reading Passage 1 Cambridge 15–20 + Full Test" vào repo một cách an toàn (chạy lại nhiều lần không tạo bản sao).
//   node tools/nhap_ielts_reading_p1_cambridge.mjs <thư-mục-IELTS-của-gói> [--dry]
// Việc làm:
//  1. Passage 1: chép các file bài (cam-XX-test-Y.json) và assets/ vào ielts/data/reading/passage-1/; gộp index.json THEO ID
//     (đối chiếu thêm book + test + passageNumber). Giữ nguyên 8 bài cũ, thứ tự cũ, tên, ID, file.
//     Cùng tên file nhưng khác nội dung → lưu thành <tên>.goi-<băm>.json và trỏ index tới file đó (không ghi đè).
//  2. Passage 2/3: đối chiếu bản đi kèm với dữ liệu đang chạy (ielts/reading-pN/data/reading/passage-N/). Bài thiếu → nhập.
//     Bài có sẵn → giữ bản của repo; riêng đoạn văn mà bản repo bị cụt "[…]" ở cuối (và bản gói là phần nối dài của chính đoạn đó)
//     thì cập nhật đúng đoạn đó (Cambridge 20 Test 4 Passage 2, đoạn C). Không đụng câu hỏi, đáp án, từ vựng.
//  3. Full Test: ghi ielts/data/reading/full-test/index.json từ bản của gói, đổi parts[].file sang đường dẫn tương đối thật của repo
//     (tính bằng URL, không bắt đầu bằng "/"), kiểm tra lessonId / book / test / passageNumber / range với file thật.
// Không chép answers.csv, README, prompt hay script của gói vào web.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, relative, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.argv[2] && resolve(process.argv[2]);
const DRY = process.argv.includes('--dry');
if (!SRC || !existsSync(join(SRC, 'data/reading/passage-1/index.json'))) {
  console.error('Cách dùng: node tools/nhap_ielts_reading_p1_cambridge.mjs <thư-mục IELTS của gói> [--dry]');
  process.exit(2);
}
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const sha = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 10);
const log = [];
const say = (s) => { log.push(s); console.log(s); };
const write = (p, data) => { if (DRY) return; mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); };
const json = (o) => JSON.stringify(o, null, 2) + '\n';

const DST = {
  1: join(ROOT, 'ielts/data/reading/passage-1'),
  2: join(ROOT, 'ielts/reading-p2/data/reading/passage-2'),
  3: join(ROOT, 'ielts/reading-p3/data/reading/passage-3'),
  full: join(ROOT, 'ielts/data/reading/full-test'),
};
const PKG = (n) => join(SRC, 'data/reading/passage-' + n);
const sameLesson = (a, b) => a.id === b.id || (Number.isInteger(a.book) && a.book === b.book && a.test === b.test && (a.passageNumber ?? null) === (b.passageNumber ?? null));

/** Chép một file bài: trả về tên file dùng trong index (có thể là tên mới nếu trùng tên khác nội dung). */
function placeFile(srcDir, dstDir, file) {
  const buf = readFileSync(join(srcDir, file));
  const dst = join(dstDir, file);
  if (!existsSync(dst)) { write(dst, buf); return { file, action: 'mới' }; }
  if (Buffer.compare(readFileSync(dst), buf) === 0) return { file, action: 'đã có, giống hệt' };
  const alt = file.replace(/\.json$/, `.goi-${sha(buf)}.json`);
  if (!existsSync(join(dstDir, alt))) write(join(dstDir, alt), buf);
  return { file: alt, action: `trùng tên khác nội dung → lưu ${alt}` };
}

// ---------- 1. Passage 1 ----------
const idx1 = read(join(DST[1], 'index.json'));
const pkg1 = read(join(PKG(1), 'index.json'));
const before = idx1.lessons.length;
let added = 0;
for (const e of pkg1.lessons) {
  const hit = idx1.lessons.find((x) => sameLesson(x, e));
  if (hit && hit.id !== e.id) { say(`P1 ${e.id}: BỎ QUA – trùng Cambridge ${e.book} Test ${e.test} với bài ${hit.id} đã có.`); continue; }
  const placed = placeFile(PKG(1), DST[1], e.file);
  if (hit) {
    if (hit.file !== placed.file) say(`P1 ${e.id}: đã có trong index (file ${hit.file}); file gói ${placed.action}. Giữ mục index hiện có.`);
    else say(`P1 ${e.id}: đã có, giữ nguyên (${placed.action}).`);
    continue;
  }
  idx1.lessons.push({ ...e, file: placed.file });
  added++;
  say(`P1 ${e.id}: thêm (${placed.action}).`);
}
const assetsDir = join(PKG(1), 'assets');
if (existsSync(assetsDir)) for (const f of readdirSync(assetsDir)) {
  const r = placeFile(assetsDir, join(DST[1], 'assets'), f);
  say(`P1 assets/${f}: ${r.action}`);
}
if (added) write(join(DST[1], 'index.json'), json(idx1));
say(`Passage 1: ${before} bài → ${before + added} bài (thêm ${added}).`);

// ---------- 2. Passage 2 / 3 ----------
for (const n of [2, 3]) {
  const pidx = read(join(PKG(n), 'index.json'));
  const ridx = read(join(DST[n], 'index.json'));
  let changedIndex = false;
  for (const e of pidx.lessons) {
    const hit = ridx.lessons.find((x) => sameLesson(x, e));
    if (!hit) {
      const placed = placeFile(PKG(n), DST[n], e.file);
      ridx.lessons.push({ ...e, file: placed.file }); changedIndex = true;
      say(`P${n} ${e.id}: thiếu trong repo → nhập (${placed.action}).`);
      continue;
    }
    const mine = read(join(DST[n], hit.file)), theirs = read(join(PKG(n), e.file));
    if (JSON.stringify(mine) === JSON.stringify(theirs)) continue;
    let patched = 0;
    for (const p of mine.paragraphs) {
      const q = theirs.paragraphs.find((x) => x.id === p.id);
      if (!q || q.text === p.text) continue;
      const cut = p.text.replace(/\s*\[…\]\s*$|\s*\[\.\.\.\]\s*$/u, '');
      if (cut !== p.text && q.text.startsWith(cut) && q.text.length > cut.length) { p.text = q.text; patched++; say(`P${n} ${hit.id} đoạn ${p.label || p.id}: bổ sung phần bị cụt từ gói.`); }
      else say(`P${n} ${hit.id} đoạn ${p.label || p.id}: khác gói nhưng KHÔNG phải phần cụt → giữ bản repo.`);
    }
    const otherDiff = Object.keys({ ...mine, ...theirs }).filter((k) => k !== 'paragraphs' && JSON.stringify(mine[k]) !== JSON.stringify(theirs[k]));
    if (otherDiff.length) say(`P${n} ${hit.id}: các trường khác gói (${otherDiff.join(', ')}) → giữ bản repo.`);
    if (patched) write(join(DST[n], hit.file), serializeLike(join(DST[n], hit.file), mine));
  }
  if (changedIndex) write(join(DST[n], 'index.json'), json(ridx));
}
function serializeLike(path, obj) {
  // Giữ kiểu thụt lề của file gốc (2 dấu cách, không escape Unicode)
  return JSON.stringify(obj, null, 2) + (readFileSync(path, 'utf8').endsWith('\n') ? '\n' : '');
}

// ---------- 3. Full Test ----------
const fpkg = read(join(SRC, 'data/reading/full-test/index.json'));
const fullIndexPath = join(DST.full, 'index.json');
const fullUrl = pathToFileURL(fullIndexPath);
const where = { 1: DST[1], 2: DST[2], 3: DST[3] };
const lookups = { 1: read(join(DST[1], 'index.json')), 2: read(join(DST[2], 'index.json')), 3: read(join(DST[3], 'index.json')) };
const tests = [], problems = [];
for (const t of fpkg.tests) {
  const parts = t.parts.map((p) => {
    const n = p.passageNumber;
    const e = lookups[n].lessons.find((x) => x.id === p.lessonId);
    if (!e) { problems.push(`${t.id}: không có bài ${p.lessonId} trong Passage ${n}.`); return null; }
    const abs = join(where[n], e.file);
    let rel = relative(DST.full, abs).split('\\').join('/');
    if (!rel.startsWith('.')) rel = './' + rel;
    const back = fileURLToPath(new URL(rel, fullUrl));
    if (back !== abs) problems.push(`${t.id}: đường dẫn ${rel} không trỏ đúng file.`);
    const l = read(abs);
    const qs = l.questionGroups.flatMap((g) => g.questions);
    const nums = qs.map((q) => q.number);
    if (l.id !== p.lessonId || (l.book ?? e.book) !== t.book || (l.test ?? e.test) !== t.test || (l.passageNumber ?? e.passageNumber) !== n
      || Math.min(...nums) !== p.range[0] || Math.max(...nums) !== p.range[1] || nums.length !== p.range[1] - p.range[0] + 1) problems.push(`${t.id}: Passage ${n} (${p.lessonId}) không khớp quyển / test / số câu.`);
    return { ...p, file: rel };
  });
  tests.push({ ...t, parts });
}
if (problems.length) { say('LỖI FULL TEST:\n  ' + problems.join('\n  ')); process.exitCode = 1; }
else {
  write(fullIndexPath, json({ schemaVersion: fpkg.schemaVersion, note: 'Danh mục 20 đề Full Test: parts[].file tương đối với chính file này. Tạo bằng tools/nhap_ielts_reading_p1_cambridge.mjs.', tests }));
  say(`Full Test: ${tests.length} đề → ${relative(ROOT, fullIndexPath)}`);
}
if (DRY) say('(--dry: chưa ghi file nào)');
