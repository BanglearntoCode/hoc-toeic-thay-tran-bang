// Dựng danh mục bài học và bảng kê nội dung cần bảo vệ từ các tệp có sẵn. Chỉ chứa METADATA: không có câu hỏi, đáp án, nội dung.
//   node tools/lms/catalog.mjs            ghi supabase/seed/catalog.json và supabase/seed/catalog.sql
//   node tools/lms/catalog.mjs --check    báo lỗi nếu danh mục đã cũ so với dữ liệu
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { redact } from '../../supabase/functions/_shared/redact.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const json = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const pad = (n) => String(n).padStart(2, '0');
const rel = (base, p) => posix.normalize(posix.join(posix.dirname(base), p));
const walk = (d) => (existsSync(join(ROOT, d)) ? readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name])) : []);

export function build() {
  const courses = [], modules = [], exercises = [], docs = new Map();
  const course = (id, title, ord) => courses.push({ id, title, ord });
  const module = (id, course_id, title) => modules.push({ id, course_id, title, ord: modules.length + 1 });
  /** Đăng ký một tệp nội dung; exs là các bài dùng tệp đó. */
  const doc = (path, module_id, kind, role, exs = [], ord = 0) => {
    if (!existsSync(join(ROOT, path))) throw new Error('Thiếu tệp ' + path);
    let d = docs.get(path);
    if (!d) { const b = readFileSync(join(ROOT, path)); docs.set(path, (d = { path, module_id, kind, role, bytes: b.length, sha256: createHash('sha256').update(b).digest('hex'), links: [] })); }
    for (const e of exs) if (!d.links.some((l) => l[0] === e)) d.links.push([e, ord]);
  };
  const ex = (e) => { exercises.push({ ord: exercises.filter((x) => x.module_id === e.module_id).length + 1, version: '1', ...e }); return e.id; };

  course('grammar', '25 chuyên đề ngữ pháp', 1); course('tenses', 'Luyện 12 thì', 2); course('toeic', 'Luyện đề TOEIC', 3); course('ielts', 'IELTS', 4); course('nghe', 'Luyện nghe A1–B2', 5);

  // ---- Khóa theo buổi
  for (const [cid, dir, mod, pre, key] of [['grammar', 'KHOA_NGU_PHAP_25_BUOI', 'grammar', 'gr:', 'grammar'], ['tenses', 'KHOA_LUYEN_12_THI', 'tenses', 't12:', 'tenses']]) {
    module(mod, cid, cid === 'grammar' ? '25 chuyên đề' : '12 thì');
    for (const l of json(`data/${dir}/danh_sach_buoi.json`)) {
      const id = ex({ id: pre + l.lesson_id, module_id: mod, title: `Buổi ${l.number}: ${l.title}`, kind: 'lesson', question_count: l.question_count, url: `bai-tap.html?course=${key}#${l.lesson_id}` });
      for (const f of walk(`data/${dir}/${l.folder}`)) doc(f, mod, f.endsWith('de_bai.json') ? 'exam' : 'media', f.endsWith('de_bai.json') ? 'questions' : 'media', [id]);
    }
    doc(`data/goi_y_ghi_de/${dir}.json`, mod, 'study', 'study');
  }
  // ---- TOEIC
  const T = 'data/KHOA_LUYEN_DE_TOEIC/';
  for (const p of json(T + 'danh_sach_part.json').parts) {
    const mod = 'toeic-p' + p.part, base = T + p.dataRoot; module(mod, 'toeic', `TOEIC Part ${p.part}: ${p.titleVi || p.title}`);
    for (const t of json(base + 'index.json').tests) {
      const id = ex({ id: t.id || t.testId, module_id: mod, title: `TOEIC Part ${p.part} – Test ${pad(t.test)}`, kind: 'toeic', question_count: t.totalQuestions, version: t.version || '1', url: `toeic-part.html?part=${p.part}#test-${pad(t.test)}` });
      for (const f of walk(base + 'test_' + pad(t.test))) {
        if (f.endsWith('/data.json')) doc(f, mod, 'exam', 'toeic-l', [id]); else if (f.endsWith('/questions.json')) doc(f, mod, 'exam', 'questions', [id]); else if (f.endsWith('/answers.json')) doc(f, mod, 'key', 'key', [id]); else doc(f, mod, 'media', 'media', [id]);
      }
    }
  }
  // ---- IELTS Listening
  const L = 'ielts/data/ielts-listening/', lf = new Map();
  for (const s of [1, 2, 3, 4]) {
    const mod = 'ielts-l-s' + s, base = `${L}section-${s}/`; module(mod, 'ielts', `IELTS Listening Section ${s}`);
    for (const t of json(base + 'index.json').tests) {
      const id = ex({ id: t.id, module_id: mod, title: `Cambridge ${t.book} Test ${t.test} – Section ${s}: ${t.title}`, kind: 'listening', question_count: t.questionCount, url: `ielts/listening/practice.html?s=section-${s}&t=${t.id}` });
      if (!lf.has(t.fullTestId)) lf.set(t.fullTestId, { book: t.book, test: t.test, parts: [] });
      lf.get(t.fullTestId).parts.push({ s, id, base, t });
    }
  }
  module('ielts-l-full', 'ielts', 'IELTS Listening Full Test');
  for (const [fid, f] of [...lf].sort((a, b) => a[0].localeCompare(b[0]))) {
    const fullId = f.parts.length === 4 ? ex({ id: 'LF:' + fid, module_id: 'ielts-l-full', title: `Listening Full Test – Cambridge ${f.book} Test ${f.test}`, kind: 'listening_full', question_count: 40, url: `ielts/listening/full-test-exam.html?id=${fid}` }) : null;
    for (const { s, id, base, t } of f.parts) {
      const mod = 'ielts-l-s' + s, exs = [id, fullId].filter(Boolean);
      for (const p of walk(base + posix.dirname(t.questionsPath))) doc(p, mod, p.endsWith('questions.json') ? 'exam' : p.endsWith('answers.json') ? 'key' : 'media', p.endsWith('questions.json') ? 'questions' : p.endsWith('answers.json') ? 'key' : 'media', exs, s);
      const sync = `ielts/listening/review-sync/data/${t.id}.json`;
      if (existsSync(join(ROOT, sync))) doc(sync, mod, 'key', 'key-review', exs, s);
    }
  }
  // ---- IELTS Reading
  const lessonFile = new Map();
  for (const [n, idx] of [[1, 'ielts/data/reading/passage-1/index.json'], [2, 'ielts/reading-p2/data/reading/passage-2/index.json'], [3, 'ielts/reading-p3/data/reading/passage-3/index.json']]) {
    const mod = 'ielts-r-p' + n; module(mod, 'ielts', `IELTS Reading Passage ${n}`);
    for (const l of json(idx).lessons.filter((x) => x.status !== 'draft')) {
      const id = ex({ id: l.id, module_id: mod, title: (l.book ? `Cambridge ${l.book} Test ${l.test} – ` : '') + l.title, kind: 'reading', question_count: l.questionCount, url: `ielts/lesson.html?p=passage-${n}&l=${l.id}` });
      lessonFile.set(id, rel(idx, l.file)); doc(rel(idx, l.file), mod, 'exam', 'reading', [id], n);
    }
    for (const f of walk(posix.dirname(idx))) if (!f.endsWith('.json')) doc(f, mod, 'media', 'media');
  }
  module('ielts-r-full', 'ielts', 'IELTS Reading Full Test');
  for (const t of json('ielts/data/reading/full-test/index.json').tests) {
    const id = ex({ id: `RF:CAM${pad(t.book)}-T${pad(t.test)}`, module_id: 'ielts-r-full', title: `Reading Full Test – Cambridge ${t.book} Test ${t.test}`, kind: 'reading_full', question_count: t.questionCount, url: `ielts/reading-full/exam.html?id=CAM${pad(t.book)}-T${pad(t.test)}` });
    for (const p of t.parts) doc(lessonFile.get(p.lessonId), 'ielts-r-p' + p.passageNumber, 'exam', 'reading', [id], p.passageNumber);
  }
  // ---- IELTS Writing (Task 1 chưa có bài nên không mở)
  module('ielts-w-2', 'ielts', 'IELTS Writing Task 2');
  const wt = json('ielts/writing/data/catalog.json').tasks.flatMap((t) => (t.status === 'available' ? t.lessons : []));
  const wids = wt.map((l) => ex({ id: l.id, module_id: 'ielts-w-2', title: `Writing Task 2 – ${l.title}`, kind: 'writing', question_count: 1, url: `ielts/writing/index.html#${l.id}` }));
  doc('ielts/writing/data/catalog.json', 'ielts-w-2', 'study', 'study', wids); doc('ielts/writing/data/structures.json', 'ielts-w-2', 'study', 'study', wids);
  // ---- Từ vựng IELTS: tài liệu học, không phải bài nộp
  module('ielts-vocab', 'ielts', 'Từ vựng IELTS');
  for (const d of ['ielts/data/vocabulary', 'ielts/data/vocabulary-p1c', 'ielts/reading-p2/data/vocabulary', 'ielts/reading-p3/data/vocabulary']) for (const f of walk(d)) if (/(dictionary|lesson-\d+)\.json$/.test(f)) doc(f, 'ielts-vocab', 'study', 'study');
  // ---- Luyện nghe A1
  module('nghe-a1', 'nghe', 'Luyện nghe A1');
  const A = 'data/listening-a1-b2/a1/';
  for (const u of json(A + 'course.json').units) for (const l of u.lessons) {
    const d = json(A + l.file);
    if (d.practiceEnabled === false || !Object.keys(d.answers || {}).length) continue;
    const id = ex({ id: l.id, module_id: 'nghe-a1', title: `Unit ${u.number} – ${l.titleVi}`, kind: 'nghe', question_count: l.itemCount, version: d.version || '1', url: `luyen-nghe/index.html#/a1/bai/${l.id}` });
    doc(A + l.file, 'nghe-a1', 'exam', 'nghe', [id]);
    doc(A + d.audio, 'nghe-a1', 'media', 'media', [id]);
    for (const p of d.bookPages || []) doc(A + p, 'nghe-a1', 'media', 'media', [id]);
    for (const p of [...(d.transcriptPages || []), ...(d.keyPages || [])]) doc(A + p, 'nghe-a1', 'key', 'key-page', [id]);
  }
  for (const f of walk('data/listening-a1-b2/a1')) if (!docs.has(f) && !f.endsWith('course.json')) doc(f, 'nghe-a1', 'key', 'staff-only');
  return { courses, modules, exercises, docs: [...docs.values()].sort((a, b) => a.path.localeCompare(b.path)) };
}

const lit = (v) => (v == null ? 'null' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'");
const rows = (list, cols) => list.map((x) => '(' + cols.map((c) => lit(x[c])).join(',') + ')').join(',\n');
export function toSql(c) {
  return `-- Sinh bởi tools/lms/catalog.mjs. Không sửa tay. Chạy lại nhiều lần an toàn.
insert into public.courses (id, title, ord) values\n${rows(c.courses, ['id', 'title', 'ord'])}\non conflict (id) do update set title = excluded.title, ord = excluded.ord;
insert into public.course_modules (id, course_id, title, ord) values\n${rows(c.modules, ['id', 'course_id', 'title', 'ord'])}\non conflict (id) do update set title = excluded.title, ord = excluded.ord;
insert into public.exercises (id, module_id, title, ord, kind, question_count, url, version) values\n${rows(c.exercises, ['id', 'module_id', 'title', 'ord', 'kind', 'question_count', 'url', 'version'])}\non conflict (id) do update set title = excluded.title, ord = excluded.ord, question_count = excluded.question_count, url = excluded.url, version = excluded.version;
`;
}
export function redactAll(c) {
  let n = 0;
  for (const d of c.docs) if (d.path.endsWith('.json') && ['toeic-l', 'reading', 'nghe', 'questions', 'study'].includes(d.role)) { redact(d.role, json(d.path)); n++; }
  return n;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const c = build(), out = JSON.stringify({ courses: c.courses, modules: c.modules, exercises: c.exercises, docs: c.docs.map((d) => [d.path, d.module_id, d.kind, d.role, d.bytes, d.sha256, d.links]) }).replace(/\],\[/g, '],\n[').replace(/\},\{/g, '},\n{') + '\n', sql = toSql(c);
  const files = { 'supabase/seed/catalog.json': out, 'supabase/seed/catalog.sql': sql };
  if (process.argv.includes('--check')) { for (const [f, s] of Object.entries(files)) if (!existsSync(join(ROOT, f)) || readFileSync(join(ROOT, f), 'utf8') !== s) { console.error(f + ' đã cũ. Chạy: node tools/lms/catalog.mjs'); process.exit(1); } }
  else for (const [f, s] of Object.entries(files)) writeFileSync(join(ROOT, f), s);
  const by = {}; for (const d of c.docs) { const k = by[d.kind] ||= { files: 0, mb: 0 }; k.files++; k.mb += d.bytes / 1e6; }
  console.log(`${c.exercises.length} bài, ${c.modules.length} module, ${c.docs.length} tệp nội dung, ${redactAll(c)} đề đã qua bước bỏ đáp án.`);
  for (const [k, v] of Object.entries(by)) console.log(`  ${k}: ${v.files} tệp, ${v.mb.toFixed(1)} MB`);
}
