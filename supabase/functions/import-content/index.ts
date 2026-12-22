// Edge Function "import-content": nhập nội dung thẳng từ kho mã công khai (đúng một commit) vào Supabase, không cần máy cá nhân.
// Chỉ chấp nhận token có phạm vi 'import' do quản trị viên cơ sở dữ liệu tạo. Triển khai verify_jwt = false.
// @ts-nocheck
import { importDocs } from '../_shared/importer.mjs';
const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const REPO = 'https://raw.githubusercontent.com/banglearntocode/hoc-toeic-thay-tran-bang/';
const h = { apikey: key, 'Content-Type': 'application/json', ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }) };
const rpc = async (fn, a) => { const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: h, body: JSON.stringify(a) }); if (!r.ok) throw new Error(`${fn}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };

Deno.serve(async (req) => {
  try {
    const b = await req.json();
    if (!(await rpc('svc_check_import_token', { p_token: String(req.headers.get('x-lms-token') || '') }))) return new Response('forbidden', { status: 403 });
    if (!/^[0-9a-f]{40}$/.test(b.commit)) return new Response('bad commit', { status: 400 });
    const read = async (p) => { const r = await fetch(REPO + b.commit + '/' + p.split('/').map(encodeURIComponent).join('/')); if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); };
    const cat = JSON.parse(new TextDecoder().decode(await read('supabase/seed/catalog.json')));
    const have = new Set((await rpc('svc_doc_hashes', {})) || []);
    let docs = cat.docs.filter((d) => (b.only === 'media' ? !d[0].endsWith('.json') : d[0].endsWith('.json')) && (!b.module || d[1] === b.module) && !have.has(d[0] + '|' + d[5]));
    const left = docs.length; docs = docs.slice(0, Math.min(b.limit || 100, 200));
    const rows = [], errors = []; let done = 0;
    // 8 tệp song song để nằm trong giới hạn thời gian của hàm
    for (let i = 0; i < docs.length; i += 8) for (const r of await Promise.all(docs.slice(i, i + 8).map((d) => importDocs([d], read, {
      putDoc: async (row) => { rows.push(row); },
      putMedia: async (p, buf, type) => { const r = await fetch(`${url}/storage/v1/object/lms-media/${p.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', headers: { ...h, 'Content-Type': type, 'x-upsert': 'true' }, body: buf }); if (!r.ok) throw new Error('Storage ' + r.status); },
    })))) { done += r.done; errors.push(...r.errors); }
    for (let i = 0; i < rows.length; i += 25) await rpc('svc_put_docs', { p_rows: rows.slice(i, i + 25) });
    return Response.json({ done, left: left - done, errors: errors.slice(0, 20) });
  } catch (e) { return Response.json({ error: String(e.message || e).slice(0, 300) }, { status: 500 }); }
});
