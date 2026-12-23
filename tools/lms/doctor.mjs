#!/usr/bin/env node
// Kiểm tra cấu hình LMS. Chỉ đọc. Không in giá trị bí mật.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { ROOT } from './catalog.mjs';
import { env } from './env.mjs';

let bad = 0;
const line = (state, name, detail = '') => { if (state === 'LỖI') bad++; console.log(`${state.padEnd(6)} ${name}${detail ? ': ' + detail : ''}`); };
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

line(Number(process.versions.node.split('.')[0]) >= 20 ? 'ĐẠT' : 'LỖI', 'Node.js', process.version + ' (cần từ 20)');
const config = read('assets/js/lms/config.js');
const pick = (k) => new RegExp(`^\\s*${k}:\\s*"?([^",\\n]+)"?`, 'm').exec(config)?.[1].trim();
const url = pick('SUPABASE_URL'), key = pick('SUPABASE_KEY');
line('ĐẠT', 'Chế độ website', pick('ENABLED') === 'true' ? 'LMS đang bật' : 'LMS đang tắt, website chạy như trước');
line(/^sb_publishable_/.test(key || '') ? 'ĐẠT' : 'LỖI', 'Khóa trong config.js', 'phải là publishable key');

for (const tool of ['sync-graders', 'catalog', 'build-apps-script']) {
  try { execFileSync('node', [join(ROOT, `tools/lms/${tool}.mjs`), '--check'], { stdio: 'pipe' }); line('ĐẠT', tool); } catch { line('LỖI', tool, `chạy node tools/lms/${tool}.mjs để cập nhật`); }
}

try {
  const tracked = execFileSync('git', ['ls-files', '.env', 'DAP_AN*.csv', '*.xlsx', 'client_secret*.json', 'dap_an*.json'], { cwd: ROOT, encoding: 'utf8' }).trim();
  line(tracked ? 'LỖI' : 'ĐẠT', 'Tệp nhạy cảm trong Git', tracked || 'không có');
} catch { line('BỎ QUA', 'Tệp nhạy cảm trong Git', 'không chạy được git'); }

for (const [k, why] of [['SUPABASE_SECRET_KEY', 'nhập đề, audio từ máy này'], ['LMS_TOKEN', 'chấm nháp từ máy này'], ['ANTHROPIC_API_KEY', 'provider claude-api']]) line(env(k) ? 'ĐẠT' : 'BỎ QUA', k, env(k) ? 'đã đặt' : `chưa đặt, chỉ cần khi ${why}`);
if (!existsSync(join(ROOT, '.env'))) line('BỎ QUA', '.env', 'chưa có, chạy npm run lms:setup');

async function probe(name, path, options, judge) {
  try { const r = await fetch(url + path, { ...options, signal: AbortSignal.timeout(10000) }); line(...await judge(r)); } catch (e) { line('LỖI', name, 'không kết nối được Supabase (' + (e.cause?.code || e.name) + ')'); }
}
const headers = { apikey: key };
await probe('Đăng nhập', '/auth/v1/settings', { headers }, async (r) => { const s = await r.json(); return [s.external?.google ? 'ĐẠT' : 'LỖI', 'Đăng nhập Google', s.external?.google ? 'đã bật' : 'chưa bật, xem docs/lms/google-oauth-setup.md']; });
await probe('Database', '/rest/v1/rpc/automation_claim', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: '{"p_type":"translation"}' }, async (r) => [r.status === 404 ? 'LỖI' : 'ĐẠT', 'Database', r.status === 404 ? 'chưa có bảng và hàm, xem docs/lms/supabase-setup.md' : 'đã cài']);
await probe('Edge Function submit', '/functions/v1/submit', { method: 'OPTIONS' }, async (r) => [r.ok ? 'ĐẠT' : 'LỖI', 'Edge Function submit', r.ok ? 'đang chạy' : 'chưa triển khai']);
console.log(bad ? `\nCòn ${bad} mục cần xử lý.` : '\nTất cả mục bắt buộc đều đạt.');
process.exitCode = bad ? 1 : 0;
