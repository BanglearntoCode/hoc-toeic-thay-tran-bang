#!/usr/bin/env node
// Chuẩn bị máy: tạo .env từ mẫu nếu chưa có, rồi chạy phần kiểm tra. Không gửi gì ra ngoài, không ghi đè .env đang có.
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './catalog.mjs';
const file = join(ROOT, '.env');
if (existsSync(file)) console.log('Đã có .env, giữ nguyên.');
else { copyFileSync(join(ROOT, '.env.example'), file); console.log('Đã tạo .env. Mở tệp này và điền các giá trị còn trống.'); }
await import('./doctor.mjs');
