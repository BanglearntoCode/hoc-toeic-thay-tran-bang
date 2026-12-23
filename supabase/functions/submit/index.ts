// Edge Function "submit": nhận bài, chấm trên máy chủ, lưu một lần duy nhất, đẩy sang Google Sheets ở nền.
// Triển khai với verify_jwt = false vì hàm tự kiểm tra phiên qua Supabase Auth (hỗ trợ cả khóa ký mới).
// @ts-nocheck
import { createHandler } from '../_shared/submit.mjs';

const handler = createHandler({
  url: Deno.env.get('SUPABASE_URL'),
  serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  // Cùng địa chỉ công khai với APPS_SCRIPT_URL trong assets/js/config.js. Chỉ gửi khi Admin bật ở mục Google Sheets.
  sheetUrl: Deno.env.get('SHEET_ENDPOINT') || 'https://script.google.com/macros/s/AKfycbyniTX7TAKR6Xleu8UKes846RzeywFzag-KTEDPBBacAvF4-QDNSiCrx4AwvP9lYG0V/exec',
  origins: (Deno.env.get('ALLOWED_ORIGINS') || 'https://banglearntocode.github.io').split(',').map((s) => s.trim()),
}, { waitUntil: (p) => (globalThis.EdgeRuntime ? globalThis.EdgeRuntime.waitUntil(p) : p) });

Deno.serve(handler);
