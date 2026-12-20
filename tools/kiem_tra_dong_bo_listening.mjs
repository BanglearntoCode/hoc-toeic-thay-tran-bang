// Kiểm tra dữ liệu đồng bộ lời thoại IELTS Listening (chỉ dùng khi soạn, không chạy trên web).
// Tra audio QUA MANIFEST đang chạy trên web (ielts/data/index.json → index.json của Section → questions.json),
// theo bộ ba book/test/section, rồi so SHA-256 từng file với audio.sha256 trong ielts/listening/review-sync/data.
// Không so bằng tên file hay thời lượng đơn thuần. Thời lượng (ffprobe) chỉ in thêm để đối chiếu.
// Chạy: node tools/kiem_tra_dong_bo_listening.mjs [bao-cao.csv]
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(REPO, 'ielts/data');
const SYNC = path.join(REPO, 'ielts/listening/review-sync');
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const sha = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const probe = (f) => { try { return Math.round(1000 * Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim())); } catch (e) { return null; } };

const course = readJson(path.join(DATA, 'index.json'));
const sections = course.skills.find((s) => s.id === 'listening').sections;
const manifest = new Map();   // "book-test-section" → { id, file }
for (const sec of sections) {
  const idxFile = path.join(DATA, sec.index);
  const idx = readJson(idxFile);
  for (const t of idx.tests) {
    const qFile = path.join(path.dirname(idxFile), t.questionsPath);
    const q = readJson(qFile);
    // Giống data-loader.js: questions.json có "audio" thì ưu tiên, không thì audioPath trong index.json
    const audio = q.audio ? path.join(path.dirname(qFile), q.audio) : path.join(path.dirname(idxFile), t.audioPath);
    const k = `${t.book}-${t.test}-${t.section}`;
    if (manifest.has(k)) throw Error('Trùng bộ ba trong manifest: ' + k);
    manifest.set(k, { id: t.id, file: audio, durationSeconds: t.durationSeconds });
  }
}

const index = readJson(path.join(SYNC, 'index.json'));
const rows = [['id', 'book', 'test', 'section', 'manifestId', 'manifestAudio', 'syncPath', 'samePath', 'sha256Match', 'durationMs(sync)', 'durationMs(ffprobe)', 'durationMs(manifest)', 'segments', 'cues', 'status']];
let ok = 0, bad = 0, cues = 0;
const { active } = await import(pathToFileURL(path.join(SYNC, 'player.mjs')));
for (const m of index.lessons) {
  const d = readJson(path.join(SYNC, m.file));
  const k = `${d.book}-${d.test}-${d.section}`;
  const man = manifest.get(k);
  const problems = [];
  if (d.id !== m.id) problems.push('id_index');
  if (!man) problems.push('no_manifest');
  else if (man.id !== d.id) problems.push('id_manifest');
  // Cấu trúc: segments tăng dần, không chồng, [start,end); cues đúng số gốc của Section
  let end = 0;
  for (const s of d.segments) {
    if (!(s.text && s.startMs >= end && s.endMs > s.startMs && s.endMs <= d.audio.durationMs)) problems.push('segment_' + s.id);
    else if (active(d.segments, s.startMs) !== s || active(d.segments, s.endMs) === s) problems.push('active_' + s.id);
    end = s.endMs;
  }
  const want = Array.from({ length: 10 }, (_, j) => j + 1 + 10 * (d.section - 1));
  if (JSON.stringify(d.cues.map((c) => c.number)) !== JSON.stringify(want)) problems.push('cue_numbers');
  const segIds = new Set(d.segments.map((s) => s.id));
  for (const c of d.cues) {
    if (!(c.startMs >= 0 && c.endMs > c.startMs && c.endMs <= d.audio.durationMs && c.segmentIds.includes(c.anchorId) && c.segmentIds.every((x) => segIds.has(x)))) problems.push('cue_' + c.number);
    cues++;
  }
  let match = false, durProbe = null;
  if (man && fs.existsSync(man.file)) {
    match = sha(man.file) === d.audio.sha256;
    durProbe = probe(man.file);
    if (!match) problems.push('sha256');
  } else problems.push('audio_missing');
  const rel = man ? path.relative(DATA, man.file).split(path.sep).join('/') : '';
  if (problems.length) bad++; else ok++;
  rows.push([d.id, d.book, d.test, d.section, man ? man.id : '', rel, d.audio.path, rel === d.audio.path, match, d.audio.durationMs, durProbe ?? '', man ? Math.round(man.durationSeconds * 1000) : '', d.segments.length, d.cues.length, problems.length ? problems.join(' ') : 'ok']);
}
const csv = rows.map((r) => r.map((v) => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(',')).join('\n') + '\n';
if (process.argv[2]) fs.writeFileSync(process.argv[2], csv);
console.log({ lessons: index.lessons.length, ok, bad, cues });
if (bad || index.lessons.length !== 80 || cues !== 800) process.exitCode = 1;
