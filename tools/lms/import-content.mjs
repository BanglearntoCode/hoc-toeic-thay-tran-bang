// Nhập nội dung bài học vào Supabase. Mặc định CHỈ XEM TRƯỚC.
//   node tools/lms/import-content.mjs                               xem trước, không ghi gì
//   node tools/lms/import-content.mjs --run --only json             nhập đề, đáp án, từ vựng vào cơ sở dữ liệu
//   node tools/lms/import-content.mjs --run --only media --module nghe-a1   tải audio/hình của một module lên Storage riêng tư
//   node tools/lms/import-content.mjs --run --keys <thư mục CSV đáp án>
//   node tools/lms/import-content.mjs --verify                      đối chiếu SHA-256 đã nhập với danh mục
// Biến môi trường (đặt trong .env trên máy của thầy, không commit): SUPABASE_URL, SUPABASE_SECRET_KEY
// Chạy lại an toàn: tệp đã nhập đúng SHA-256 thì bỏ qua. Không xóa tệp nguồn. Lỗi ghi vào import-errors.log.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './catalog.mjs';
import { importDocs } from '../../supabase/functions/_shared/importer.mjs';
import { parseCsv } from './csv.mjs';
import { env } from './env.mjs';

const arg = (k) => { const i = process.argv.indexOf('--' + k); return i < 0 ? null : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true; };
const cat = JSON.parse(readFileSync(join(ROOT, 'supabase/seed/catalog.json'), 'utf8'));
let docs = cat.docs;
if (arg('module')) docs = docs.filter((d) => d[1] === arg('module'));
if (arg('only') === 'json') docs = docs.filter((d) => d[0].endsWith('.json')); else if (arg('only') === 'media') docs = docs.filter((d) => !d[0].endsWith('.json'));
const mb = (l) => (l.reduce((s, d) => s + d[4], 0) / 1e6).toFixed(1) + ' MB';

const url = env('SUPABASE_URL'), key = env('SUPABASE_SECRET_KEY');
const head = () => ({ apikey: key, 'Content-Type': 'application/json', ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }) });
async function call(path, opt) { for (let i = 0; ; i++) { try { const r = await fetch(url + path, opt); if (r.ok) return r; const t = await r.text(); if (r.status < 500 && r.status !== 429) throw Object.assign(new Error(`${r.status} ${t.slice(0, 200)}`), { final: true }); throw new Error('HTTP ' + r.status); } catch (e) { if (e.final || i >= 3) throw e; await new Promise((z) => setTimeout(z, 1000 * 2 ** i)); } } }
const rpc = async (fn, a) => (await call('/rest/v1/rpc/' + fn, { method: 'POST', headers: head(), body: JSON.stringify(a) })).json();
const listAll = async () => { const out = new Map(); for (let o = 0; ; o += 1000) { const l = await (await call(`/rest/v1/rpc/svc_list_docs?order=path&limit=1000&offset=${o}`, { headers: head() })).json(); for (const d of l) out.set(d.path, d.sha256); if (l.length < 1000) return out; } };

console.log(`${docs.length} tệp trong phạm vi, ${mb(docs)}.`);
if (!arg('run') && !arg('verify')) { for (const k of ['exam', 'key', 'study', 'media']) { const l = docs.filter((d) => d[2] === k); console.log(`  ${k}: ${l.length} tệp, ${mb(l)}`); } console.log('Chưa ghi gì. Thêm --run để nhập.'); process.exit(0); }
if (!url || !key) { console.error('Thiếu SUPABASE_URL hoặc SUPABASE_SECRET_KEY trong .env'); process.exit(1); }
const have = await listAll();
if (arg('verify')) { const miss = docs.filter((d) => have.get(d[0]) !== d[5]); console.log(miss.length ? `Còn ${miss.length} tệp chưa nhập hoặc đã cũ, ví dụ ${miss[0][0]}` : 'Tất cả đã khớp.'); process.exit(miss.length ? 1 : 0); }
if (arg('keys')) {
  const dir = arg('keys'), rows = [];
  for (const [f, pre] of [['DAP_AN_KHOA_NGU_PHAP_25_BUOI.csv', 'gr:'], ['DAP_AN_KHOA_LUYEN_12_THI.csv', 't12:']]) {
    if (!existsSync(join(dir, f))) { console.log('Không thấy ' + f + ', bỏ qua.'); continue; }
    for (const r of parseCsv(readFileSync(join(dir, f), 'utf8'))) rows.push({ exercise_id: pre + r['Mã chuyên đề'], question_id: r['Mã câu'], accepted: r['Đáp án'].split('|').map((s) => s.trim()).filter(Boolean), mode: r['Cách chấm'], correct_text: r['Đáp án (nội dung)'], explanation: r['Giải thích'], note: r['Ghi chú'] });
  }
  let n = 0; for (let i = 0; i < rows.length; i += 500) n += await rpc('svc_put_keys', { p_rows: rows.slice(i, i + 500) });
  console.log(`Đã nhập ${n} đáp án của khóa theo buổi.`); process.exit(0);
}
const todo = docs.filter((d) => have.get(d[0]) !== d[5]);
console.log(`Cần nhập ${todo.length} tệp, ${mb(todo)}.`);
let done = 0; const errors = [];
for (let i = 0; i < todo.length; i += 10) {
  const rows = [];
  const r = await importDocs(todo.slice(i, i + 10), async (p) => readFileSync(join(ROOT, p)), {
    putDoc: async (row) => { rows.push(row); },
    putMedia: async (p, b, type) => { await call('/storage/v1/object/lms-media/' + p.split('/').map(encodeURIComponent).join('/'), { method: 'POST', headers: { ...head(), 'Content-Type': type, 'x-upsert': 'true' }, body: b }); },
  });
  if (rows.length) await rpc('svc_put_docs', { p_rows: rows });
  done += r.done; errors.push(...r.errors); process.stdout.write(`\r${done}/${todo.length}`);
}
console.log(''); if (errors.length) { writeFileSync('import-errors.log', JSON.stringify(errors, null, 1)); console.error(`${errors.length} tệp lỗi, xem import-errors.log. Chạy lại lệnh để tiếp tục.`); process.exit(1); }
console.log('Xong.');
