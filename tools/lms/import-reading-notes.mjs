// Nhập lời giải, bản dịch và từ vựng TOEIC Reading vào Supabase. Mặc định CHỈ KIỂM TRA, không ghi gì.
//   node tools/lms/import-reading-notes.mjs <thư mục có goi/>          kiểm tra
//   node tools/lms/import-reading-notes.mjs <thư mục có goi/> --run    nhập thật, chạy lại nhiều lần an toàn
// Gói lời giải để NGOÀI thư mục website vì repo công khai. Biến trong .env: SUPABASE_URL, SUPABASE_SECRET_KEY.
// Lời giải được ghép vào answers.json của từng đề khi ghi vào cơ sở dữ liệu, tệp trong repo giữ nguyên.
// sha256 giữ theo catalog để import-content.mjs coi là đã nhập và không ghi đè. Nếu answers.json đổi và được nhập lại thì chạy lại công cụ này.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROOT } from './catalog.mjs';
import { env } from './env.mjs';
import { redact } from '../../supabase/functions/_shared/redact.mjs';

const args = process.argv.slice(2), run = args.includes('--run'), dir = args.find((a) => !a.startsWith('--'));
const stop = (m) => { console.error(m); process.exit(1); };
if (!dir) stop('Cách dùng: node tools/lms/import-reading-notes.mjs <thư mục có goi/> [--run]');
if ((resolve(dir) + '/').startsWith(resolve(ROOT) + '/')) stop('Gói lời giải đang nằm trong thư mục website công khai. Hãy chuyển ra ngoài rồi chạy lại.');
const from = existsSync(join(dir, 'goi')) ? join(dir, 'goi') : dir, files = readdirSync(from).filter((f) => /^P[567]_T\d{2}\.json$/.test(f)).sort();
if (!files.length) stop('Không thấy tệp P5_T01.json, P6_T01.json... trong ' + from);

const catalog = new Map(JSON.parse(readFileSync(join(ROOT, 'supabase/seed/catalog.json'), 'utf8')).docs.map((d) => [d[0], d]));
const text = (s) => typeof s === 'string' && s.trim() !== '', errors = [], rows = []; let count = 0;
for (const f of files) {
  const bad = (m) => errors.push(`${f}: ${m}`);
  try {
    const [, part, test] = f.match(/^P(\d)_T(\d{2})/), base = `data/KHOA_LUYEN_DE_TOEIC/READING/PART_${part}/test_${test}/`, path = base + 'answers.json';
    const pack = JSON.parse(readFileSync(join(from, f), 'utf8')), key = JSON.parse(readFileSync(join(ROOT, path), 'utf8')), doc = catalog.get(path);
    if (!doc) { bad('không có trong danh mục'); continue; }
    if (pack.testId !== key.testId || pack.version !== key.version) { bad('không khớp mã đề hoặc phiên bản'); continue; }
    const want = Object.keys(key.answers), got = Object.keys(pack.answers);
    if (want.length !== got.length || want.some((id) => !pack.answers[id])) { bad(`cần ${want.length} câu, gói có ${got.length} câu hoặc sai mã câu`); continue; }
    for (const id of want) {
      const a = pack.answers[id];
      if (!text(a.explanation) || !text(a.translation) || !Array.isArray(a.vocabulary) || a.vocabulary.some((v) => !text(v.word) || !text(v.meaning))) { bad(id + ' thiếu giải thích, bản dịch hoặc từ vựng'); continue; }
      Object.assign(key.answers[id], { explanation: a.explanation, translation: a.translation, vocabulary: a.vocabulary, needsReview: a.needsReview === true });
    }
    if (pack.passages) key.passageNotes = pack.passages;
    const [, module_id, kind, role, bytes, sha256, links] = doc;
    rows.push({ path, module_id, kind, sha256, bytes, body: key, body_locked: redact(role, key), links: links.map(([id, ord]) => ({ exercise_id: id, role, ord })) }); count += want.length;
  } catch (e) { bad(e.message); }
}
if (errors.length) stop(`Có ${errors.length} lỗi, chưa ghi gì:\n  ` + errors.slice(0, 20).join('\n  '));
console.log(`Hợp lệ: ${rows.length} đề, ${count} câu.`);
if (!run) { console.log('Chưa ghi gì. Thêm --run để nhập.'); process.exit(0); }
const url = env('SUPABASE_URL'), secret = env('SUPABASE_SECRET_KEY'); if (!url || !secret) stop('Thiếu SUPABASE_URL hoặc SUPABASE_SECRET_KEY trong .env');
for (const r of rows) {
  const res = await fetch(url + '/rest/v1/rpc/svc_put_docs', { method: 'POST', headers: { apikey: secret, 'Content-Type': 'application/json', ...(secret.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + secret }) }, body: JSON.stringify({ p_rows: [r] }) });
  if (!res.ok) stop(`Lỗi khi nhập ${r.path}: ${res.status} ${(await res.text()).slice(0, 200)}\nChạy lại lệnh để tiếp tục.`);
  console.log('Đã nhập ' + r.body.testId);
}
console.log('Xong.');
