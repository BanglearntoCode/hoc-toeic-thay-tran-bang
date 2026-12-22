// Nhập nội dung từ kho mã công khai vào cơ sở dữ liệu riêng tư (JSON) và Storage riêng tư (audio, hình).
// Chạy theo lô, chạy lại được, kiểm tra SHA-256 từng tệp, không bao giờ xóa tệp nguồn.
import { redact } from './redact.mjs';
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', webp: 'image/webp', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml' };

/** docs: dòng [path, module_id, kind, role, bytes, sha256, links] trong supabase/seed/catalog.json. store: { putDoc(row), putMedia(path, bytes, type) } */
export async function importDocs(docs, read, store) {
  const done = [], errors = [];
  for (const [path, module_id, kind, role, bytes, sha256, links] of docs) {
    try {
      const buf = await read(path), got = hex(await crypto.subtle.digest('SHA-256', buf));
      if (got !== sha256) throw new Error('Nội dung không khớp danh mục (SHA-256)');
      const row = { path, module_id, kind, sha256, bytes, body: null, body_locked: null, links: links.map(([id, ord]) => ({ exercise_id: id, role, ord })) };
      if (path.endsWith('.json')) { row.body = JSON.parse(new TextDecoder().decode(buf)); row.body_locked = redact(role === 'key-review' || role === 'key-page' || role === 'staff-only' ? 'key' : role, row.body); }
      else await store.putMedia(path, buf, TYPES[path.split('.').pop().toLowerCase()] || 'application/octet-stream');
      await store.putDoc(row);
      done.push(path);
    } catch (e) { errors.push({ path, error: String(e.message || e).slice(0, 200) }); }
  }
  return { done: done.length, errors };
}
