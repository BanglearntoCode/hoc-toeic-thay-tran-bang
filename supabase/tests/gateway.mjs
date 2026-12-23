// Cổng giả lập Supabase + máy chủ website cho kiểm thử cục bộ. Edge Function chạy đúng mã trong _shared/submit.mjs.
// Storage giả lập nhưng quyền đọc được hỏi thật từ policy trong Postgres.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { join, extname, normalize } from 'node:path';
import { ROOT } from '../../tools/lms/catalog.mjs';
import { createHandler } from '../functions/_shared/submit.mjs';

export const SECRET = 'lms-local-test-secret-at-least-32-characters', URL_ = 'http://127.0.0.1:54321', SITE = 'http://127.0.0.1:8099';
const b64 = (x) => Buffer.from(x).toString('base64url');
export const jwt = (claims) => { const h = b64('{"alg":"HS256","typ":"JWT"}') + '.' + b64(JSON.stringify({ exp: 4102444800, ...claims })); return h + '.' + createHmac('sha256', SECRET).update(h).digest('base64url'); };
export const ANON = jwt({ role: 'anon' }), SERVICE = jwt({ role: 'service_role' });
export function sql(q) {
  const r = spawnSync('psql', ['-qXAt', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', '55432', '-U', 'postgres', '-c', q], { encoding: 'utf8', maxBuffer: 1e8 });
  if (r.status) throw new Error(r.stderr.trim()); return r.stdout.trim();
}
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf' };
export const mock = { sheet: [], mode: 'ok', submitDown: false, staticHits: [] };
const signed = new Map();

async function file(res, path, range) {
  try {
    const b = await readFile(join(ROOT, path)), h = { 'Content-Type': TYPE[extname(path)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' };
    const m = /^bytes=(\d+)-(\d*)$/.exec(range || '');
    if (m) { const a = +m[1], z = m[2] ? +m[2] : b.length - 1; res.writeHead(206, { ...h, 'Content-Range': `bytes ${a}-${z}/${b.length}` }); return res.end(b.subarray(a, z + 1)); }
    res.writeHead(200, h); res.end(b);
  } catch { res.writeHead(404); res.end('404'); }
}
export async function start({ config } = {}) {
  const handler = createHandler({ url: URL_, serviceKey: SERVICE, sheetUrl: URL_ + '/mock-exec', origins: [SITE] });
  const api = http.createServer(async (req, res) => {
    const u = new URL(req.url, URL_), chunks = []; for await (const c of req) chunks.push(c); const body = Buffer.concat(chunks);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*' };
    try {
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
      if (u.pathname === '/mock-exec') { const p = JSON.parse(body); mock.sheet.push(p); res.writeHead(200, cors); return res.end(mock.mode === 'ok' ? JSON.stringify({ ok: true, submissionId: p.submissionId, attemptId: p.attemptId }) : '{"ok":false,"message":"Sheets đang bận (giả lập)"}'); }
      if (u.pathname === '/functions/v1/submit') {
        if (mock.submitDown) return req.socket.destroy();
        const r = await handler(new Request(u, { method: req.method, headers: req.headers, body: req.method === 'POST' ? body : undefined })); res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(await r.text());
      }
      let m;
      if ((m = /^\/storage\/v1\/object\/sign\/lms-media\/(.+)$/.exec(u.pathname))) {
        const path = decodeURIComponent(m[1]);
        if (req.method === 'POST') {
          const claims = JSON.parse(Buffer.from((req.headers.authorization || '').split('.')[1] || 'e30', 'base64url'));
          const ok = claims.sub && sql(`begin; set local role authenticated; select set_config('request.jwt.claims', ${lit(JSON.stringify(claims))}, true); select 'n=' || count(*) from storage.objects where bucket_id = 'lms-media' and name = ${lit(path)}; commit;`).includes('n=1');
          res.writeHead(ok ? 200 : 400, { ...cors, 'Content-Type': 'application/json' }); if (!ok) return res.end('{"error":"not_found"}');
          const t = Math.random().toString(36).slice(2); signed.set(t, path); return res.end(JSON.stringify({ signedURL: `/object/sign/lms-media/${m[1]}?token=${t}` }));
        }
        return signed.get(u.searchParams.get('token')) === path ? file(res, path, req.headers.range) : (res.writeHead(400, cors), res.end());
      }
      const to = u.pathname.startsWith('/auth/v1/') ? 'http://127.0.0.1:9999/' + req.url.slice(9) : u.pathname.startsWith('/rest/v1/') ? 'http://127.0.0.1:3999/' + req.url.slice(9) : null;
      if (!to) { res.writeHead(404, cors); return res.end(); }
      const h = { ...req.headers }; for (const k of ['host', 'connection', 'content-length', 'origin', 'accept-encoding']) delete h[k];
      if (!h.authorization && h.apikey) h.authorization = 'Bearer ' + h.apikey;
      const r = await fetch(to, { method: req.method, headers: h, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body, redirect: 'manual' });
      const out = { ...cors }; for (const k of ['content-type', 'content-range', 'location', 'x-total-count']) if (r.headers.get(k)) out[k] = r.headers.get(k);
      res.writeHead(r.status, out); res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) { res.writeHead(500, cors); res.end(JSON.stringify({ message: e.message })); }
  });
  const site = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, SITE).pathname); if (p.endsWith('/')) p += 'index.html'; p = normalize(p).replace(/^\/+/, '');
    mock.staticHits.push(p);
    if (p === 'assets/js/lms/config.js' && config !== false) { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(`window.LMS_CONFIG=${JSON.stringify({ ENABLED: true, SUPABASE_URL: URL_, SUPABASE_KEY: ANON, TEST_PASSWORD_LOGIN: true, ...config })};`); }
    file(res, p, req.headers.range);
  });
  await Promise.all([new Promise((r) => api.listen(54321, '127.0.0.1', r)), new Promise((r) => site.listen(8099, '127.0.0.1', r))]);
  return () => { api.close(); site.close(); api.closeAllConnections(); site.closeAllConnections(); };
}
export async function http_(path, { token = ANON, body, method = body ? 'POST' : 'GET', headers = {} } = {}) {
  const r = await fetch(URL_ + path, { method, headers: { apikey: ANON, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  return { status: r.status, data: j };
}
export const rpc = (token, fn, args = {}, headers) => http_('/rest/v1/rpc/' + fn, { token, body: args, headers });
if (process.argv[1] && process.argv[1].endsWith('gateway.mjs')) { await start(); console.log('Website kiểm thử: ' + SITE); }
