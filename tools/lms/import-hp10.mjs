// Nhập đề ôn thi vào 10 vào Supabase. Mặc định CHỈ KIỂM TRA, không ghi gì.
//   node tools/lms/import-hp10.mjs <thư mục đã giải nén>            kiểm tra gói đề trên máy, không cần kết nối
//   node tools/lms/import-hp10.mjs <thư mục> --dry-run              chạy thử trên máy chủ trong một giao dịch rồi hủy
//   node tools/lms/import-hp10.mjs <thư mục> --run                  ghi thật. Chạy lại không nhân đôi
//   node tools/lms/import-hp10.mjs --review <tệp.json> [--run]    áp tệp hiệu đính (chạy thử nếu không có --run); đề đã được sửa thì bỏ qua
//   thêm --set A hoặc --set B để nhập một bộ; --force để ghi đè cả đề Admin đã sửa (bản cũ vẫn được giữ thành phiên bản)
// Biến môi trường trong .env: SUPABASE_URL, SUPABASE_SECRET_KEY. Không đặt gói đề trong thư mục website.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from './catalog.mjs';
import { env } from './env.mjs';
import { readPackage, pushPackage } from './hp10-package.mjs';

const args = process.argv.slice(2), flag = (k) => args.includes('--' + k), only = flag('set') ? [args[args.indexOf('--set') + 1]] : ['A', 'B'], dir = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--set');
const stop = (m) => { console.error(m); process.exit(1); };
if (!dir || only.some((s) => !['A', 'B'].includes(s))) stop('Cách dùng: node tools/lms/import-hp10.mjs <thư mục có A/ và B/> [--set A|B] [--dry-run | --run]');
if ((resolve(dir) + '/').startsWith(resolve(ROOT) + '/')) stop('Gói đề đang nằm trong thư mục website công khai. Hãy chuyển ra ngoài rồi chạy lại.');
const rpc = async (fn, a) => {
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SECRET_KEY'); if (!url || !key) stop('Thiếu SUPABASE_URL hoặc SUPABASE_SECRET_KEY trong .env');
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json', ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }) }, body: JSON.stringify(a) });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${(await r.text()).slice(0, 300)}`); return r.json();
};
if (flag('review')) {
  const x = await rpc('svc_hp10_review', { p_rows: JSON.parse(readFileSync(dir, 'utf8')), p_dry: !flag('run') }).catch((e) => stop('Chưa ghi gì. ' + e.message));
  console.log(`${x.dry ? 'Chạy thử, đã hủy' : 'Đã ghi'}: hiệu đính ${x.done.length} đề, bỏ qua ${x.skipped.length} đề đã sửa trước đó. ${x.open} đề mở thi, ${x.usable} câu luyện được.`);
  for (const d of x.done.filter((d) => !d.valid)) console.log(`  ${d.id}: còn ${d.problems} việc chờ duyệt.`); process.exit(0);
}
const p = readPackage(dir, only);
for (const [s, x] of Object.entries(p.stats)) console.log(`Bộ ${s}: ${x.exams} đề, ${x.questions} câu, ${x.options} phương án, ${x.groups} văn bản, ${x.keys} đáp án, ${x.eligible} đề đủ điều kiện thi.`);
if (p.errors.length) stop(`Gói đề có ${p.errors.length} lỗi, chưa ghi gì:\n  ` + p.errors.slice(0, 20).join('\n  '));
if (!flag('run') && !flag('dry-run')) { console.log('Gói đề hợp lệ. Chưa ghi gì. Thêm --dry-run để chạy thử trên máy chủ, --run để nhập.'); process.exit(0); }

const r = await pushPackage(p.rows, rpc, { dry: !flag('run'), force: flag('force') }).catch((e) => stop('Chưa ghi gì. ' + e.message));
console.log(`${r.dry ? 'Chạy thử, đã hủy' : 'Đã ghi'}: thêm ${r.added}, cập nhật ${r.changed}, giữ nguyên ${r.same}${r.kept.length ? `, không ghi đè ${r.kept.length} đề Admin đã sửa (${r.kept.join(', ')})` : ''}.`);
console.log(`Trên máy chủ: ${r.exams} đề, ${r.questions} câu, ${r.usable} câu dùng được để luyện, ${(r.open || []).length} đề đang mở thi.`);
const closed = p.rows.filter((x) => x.eligible && !(r.open || []).includes(x.exercise_id)).map((x) => x.exercise_id); if (closed.length) console.log('Đủ điều kiện theo gói đề nhưng đang đóng: ' + closed.join(', '));
