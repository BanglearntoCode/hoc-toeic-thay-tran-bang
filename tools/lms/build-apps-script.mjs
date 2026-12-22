#!/usr/bin/env node
// Tạo automation/lms-reports/LmsDocx.gs từ thư viện Word dùng chung, để hai nơi ra cùng một mẫu.
//   node tools/lms/build-apps-script.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs';
const src = new URL('../../assets/js/lms/lib/writing-docx.mjs', import.meta.url);
const out = new URL('../../automation/lms-reports/LmsDocx.gs', import.meta.url);
const body = readFileSync(src, 'utf8')
  .replace(/^import .*$/m, '')
  .replace(/^export const writingDocx = .*$/m, '')
  .replace(/^export /gm, '');
if (/^(import|export)\b/m.test(body) || !/function docxParts/.test(body)) throw new Error('Thư viện Word đã đổi cấu trúc, cần sửa lại công cụ này.');
const text = '// TỆP TỰ SINH từ assets/js/lms/lib/writing-docx.mjs. Không sửa tay, chạy: node tools/lms/build-apps-script.mjs\n' + body.trim() + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(out, 'utf8') !== text) { console.error('LmsDocx.gs chưa khớp. Chạy node tools/lms/build-apps-script.mjs'); process.exit(1); }
} else writeFileSync(out, text);
