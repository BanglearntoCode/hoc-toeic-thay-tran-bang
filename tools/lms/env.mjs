// Đọc biến môi trường, ưu tiên môi trường thật rồi tới tệp .env ở gốc dự án (tệp này nằm trong .gitignore). Không in giá trị.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
let file = {};
try { for (const l of readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../.env'), 'utf8').split(/\r?\n/)) { const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m) file[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2'); } } catch { /* chưa có .env */ }
export const env = (k) => process.env[k] || file[k] || '';
