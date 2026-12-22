// Xử lý nộp bài. Tách khỏi Deno để kiểm thử được bằng Node.
import { gradeExercise, GradeError } from './grade.mjs';
import { publicItem } from './lesson-grade.mjs';
import { sheetPayload, sendToSheet } from './sheet.mjs';

/** env: { url, serviceKey, sheetUrl, origins[] }; waitUntil: chạy nền sau khi đã trả lời. */
export function createHandler(env, { waitUntil = (p) => p, fetchImpl = fetch } = {}) {
  const svc = { apikey: env.serviceKey, 'Content-Type': 'application/json', ...(env.serviceKey.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + env.serviceKey }) };
  async function rpc(fn, args) {
    const r = await fetchImpl(`${env.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: svc, body: JSON.stringify(args) });
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { /* giữ null */ }
    if (!r.ok) throw new Error((j && j.message) || `Lỗi cơ sở dữ liệu (${r.status})`);
    return j;
  }
  async function user(req) {
    const auth = req.headers.get('authorization') || '';
    if (!/^Bearer .+/.test(auth)) return null;
    const r = await fetchImpl(`${env.url}/auth/v1/user`, { headers: { apikey: env.serviceKey, Authorization: auth } });
    return r.ok ? r.json() : null;
  }
  async function flush(limit = 5) {
    if (!env.sheetUrl) return { sent: 0, failed: 0, skipped: 'Chưa đặt SHEET_ENDPOINT' };
    let sent = 0, failed = 0;
    for (const j of await rpc('svc_claim_sync', { p_limit: limit })) {
      let err = null;
      try { await sendToSheet(env.sheetUrl, j.payload, fetchImpl); sent++; } catch (e) { err = e.message; failed++; }
      await rpc('svc_finish_sync', { p_id: j.id, p_ok: !err, p_error: err });
    }
    if (sent || failed) await rpc('svc_status', { p_service: 'google_sheets', p_status: failed ? 'error' : 'ok', p_detail: `Lần gần nhất: ${sent} gửi được, ${failed} lỗi` });
    return { sent, failed };
  }
  function view(s, detail, released) {
    const lesson = detail && detail.result && detail.result.scores ? { submissionCode: s.client_id.replace(/-/g, '').slice(0, 8).toUpperCase(), receivedAt: s.submitted_at, result: { scores: detail.result.scores, items: detail.result.items.map((g) => publicItem(g, released)) } } : null;
    return { ok: true, released, submission: { id: s.id, status: s.status, correct: s.correct, total: s.total, score: s.score, scale: s.scale, band: s.band, late: s.late, attempt_no: s.attempt_no, submitted_at: s.submitted_at }, lesson };
  }
  async function submit(u, b) {
    const ex = String(b.exercise_id || ''), cid = String(b.client_id || '');
    if (!ex || !/^[\w.:-]{6,80}$/.test(cid)) return [400, { ok: false, error: 'Yêu cầu không hợp lệ.' }];
    const x = await rpc('svc_begin_submit', { p_user: u.id, p_exercise: ex, p_client_id: cid });
    if (x.error) return [403, { ok: false, error: x.error, code: x.code }];
    if (x.existing) return [200, { ...view(x.existing, x.detail, x.released), duplicate: true }];
    if (x.study) x.docs = x.docs.concat(x.study);
    if (!x.docs.length) return [503, { ok: false, error: 'Nội dung bài này chưa được nhập vào hệ thống. Hãy báo thầy.' }];
    const g = gradeExercise(x, b.answers);
    const p = { exercise_id: ex, client_id: cid, mode: b.mode === 'mock' ? 'mock' : 'practice', duration: Math.round(Number(b.duration) || 0), answered: g.answered, answers: g.answers, result: g.result, correct: g.correct, total: g.total, score: g.score, scale: g.scale, band: g.band,
      wrong: g.wrong, blank: g.blank, translations: g.translations || [], sheet: sheetPayload(x, g, b), ...(g.writing ? { writing: g.writing } : {}) };
    const r = await rpc('svc_finish_submit', { p_user: u.id, p });
    if (r.error) return [403, { ok: false, error: r.error, code: r.code }];
    if (r.existing) return [200, { ...view(r.existing, r.detail, r.released), duplicate: true }];
    waitUntil(flush().catch((e) => console.error('sync', e.message)));
    return [200, view(r.saved, { result: g.result }, r.released)];
  }
  return async function handle(req) {
    const origin = req.headers.get('origin') || '';
    const cors = { 'Access-Control-Allow-Origin': env.origins.includes(origin) ? origin : env.origins[0], Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
    const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return send(405, { ok: false, error: 'Chỉ nhận POST.' });
    try {
      const u = await user(req);
      if (!u || !u.id) return send(401, { ok: false, error: 'Phiên đăng nhập đã hết hạn.', code: 'auth' });
      const text = await req.text();
      if (text.length > 300000) return send(413, { ok: false, error: 'Bài nộp quá lớn.' });
      const b = JSON.parse(text);
      if (b.action === 'flush') {
        const roles = await (await fetchImpl(`${env.url}/rest/v1/user_roles?user_id=eq.${encodeURIComponent(u.id)}&role=eq.admin&select=role`, { headers: svc })).json();
        return roles.length ? send(200, { ok: true, ...(await flush(20)) }) : send(403, { ok: false, error: 'Chỉ Admin.' });
      }
      return send(...(await submit(u, b)));
    } catch (e) {
      if (e instanceof GradeError || e instanceof SyntaxError || /không|Dạng đề|Đề bị/.test(e.message || '')) return send(422, { ok: false, error: e instanceof SyntaxError ? 'Dữ liệu không hợp lệ.' : e.message });
      console.error('submit', e && e.message);
      return send(500, { ok: false, error: 'Máy chủ đang gặp lỗi. Bài làm vẫn được giữ, em thử nộp lại sau ít phút.' });
    }
  };
}
