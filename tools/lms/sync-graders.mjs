// Chép NGUYÊN các bộ chấm đang chạy trên website sang Edge Function, để máy chủ chấm đúng như trình duyệt.
//   node tools/lms/sync-graders.mjs          ghi lại bản chép
//   node tools/lms/sync-graders.mjs --check  báo lỗi nếu bản chép lệch bản gốc (dùng trong kiểm thử)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = 'supabase/functions/_shared/site/';
const FILES = {
  'ielts/js/scoring-select.mjs': null, 'ielts/js/grading.mjs': null, 'ielts/js/grading-p23.mjs': null, 'ielts/js/grading-p1c.mjs': null,
  'ielts/js/full-test/band-score.mjs': null, 'ielts/reading-full/js/rf-grading.mjs': null, 'ielts/reading-full/js/rf-aggregate.mjs': null,
  // scoring.js trên website tải dữ liệu qua data-loader.js (cần trình duyệt). Trên máy chủ chỉ dùng các hàm thuần nên bỏ đúng dòng import đó.
  'ielts/listening/js/scoring.js': (s) => s.replace(/^import \{ loadAnswers.*data-loader\.js';$/m, 'const loadAnswers = null, loadScorer = null; class DataError extends Error {}'),
  'ielts/listening/js/full/full-combine.mjs': null,
  'ielts/data/ielts-listening/section-1/tools/score.mjs': null,
  'data/listening-a1-b2/grade.mjs': null,
};
const check = process.argv.includes('--check');
let bad = 0;
for (const [f, fix] of Object.entries(FILES)) {
  const src = readFileSync(join(ROOT, f), 'utf8');
  const want = fix ? fix(src) : src;
  if (fix && want === src) { console.error('Không tìm thấy đoạn cần thay trong ' + f); bad++; }
  const dst = join(ROOT, OUT, f);
  if (check) { let cur = ''; try { cur = readFileSync(dst, 'utf8'); } catch { /* thiếu tệp */ } if (cur !== want) { console.error('LỆCH: ' + f); bad++; } } else { mkdirSync(dirname(dst), { recursive: true }); writeFileSync(dst, want); }
}
// Chiều ngược lại: bộ chấm bài theo buổi gốc nằm ở máy chủ, website dùng bản chép khi giáo viên làm thử.
{
  const src = readFileSync(join(ROOT, 'supabase/functions/_shared/lesson-grade.mjs'), 'utf8'), dst = join(ROOT, 'assets/js/lms/lib/lesson-grade.mjs');
  if (check) { let cur = ''; try { cur = readFileSync(dst, 'utf8'); } catch { /* thiếu tệp */ } if (cur !== src) { console.error('LỆCH: assets/js/lms/lib/lesson-grade.mjs'); bad++; } } else writeFileSync(dst, src);
}
const one = readFileSync(join(ROOT, 'ielts/data/ielts-listening/section-1/tools/score.mjs'), 'utf8');
for (const n of [2, 3, 4]) if (readFileSync(join(ROOT, `ielts/data/ielts-listening/section-${n}/tools/score.mjs`), 'utf8') !== one) { console.error(`Bộ chấm Section ${n} khác Section 1`); bad++; }
if (bad) process.exit(1);
console.log(check ? 'Bộ chấm trên máy chủ khớp website.' : 'Đã chép bộ chấm.');
