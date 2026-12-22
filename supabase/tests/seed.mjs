// Dữ liệu GIẢ cho kiểm thử: 1 Admin, 2 giáo viên, 3 lớp, 8 học sinh, 2 tài khoản chưa kích hoạt. Không dùng tên hay đáp án thật.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/lms/catalog.mjs';
import { importDocs } from '../functions/_shared/importer.mjs';
import { SERVICE, http_, rpc, sql } from './gateway.mjs';

const must = (r, w) => { if (r.status >= 300) throw new Error(w + ': ' + r.status + ' ' + JSON.stringify(r.data)); return r.data; };
export const PASS = 'test-only-' + 'x'.repeat(12);
export async function user(name, email) {
  const u = must(await http_('/auth/v1/admin/users', { token: SERVICE, body: { email, password: PASS, email_confirm: true, user_metadata: { full_name: name } } }), 'user');
  return { id: u.id, email, name, token: await login(email) };
}
export const login = async (email) => must(await http_('/auth/v1/token?grant_type=password', { body: { email, password: PASS } }), 'login').access_token;

export async function seedContent({ modules = null } = {}) {
  sql(readFileSync(join(ROOT, 'supabase/seed/catalog.sql'), 'utf8'));
  const cat = JSON.parse(readFileSync(join(ROOT, 'supabase/seed/catalog.json'), 'utf8')), docs = cat.docs.filter((d) => !modules || modules.includes(d[1])), rows = [], media = [];
  const r = await importDocs(docs, async (p) => readFileSync(join(ROOT, p)), { putDoc: async (x) => { rows.push(x); }, putMedia: async (p) => { media.push(p); } });
  if (r.errors.length) throw new Error(JSON.stringify(r.errors[0]));
  for (let i = 0; i < rows.length; i += 60) must(await rpc(SERVICE, 'svc_put_docs', { p_rows: rows.slice(i, i + 60) }), 'docs');
  for (let i = 0; i < media.length; i += 200) sql('insert into storage.objects (bucket_id, name) values ' + media.slice(i, i + 200).map((p) => `('lms-media', '${p.replace(/'/g, "''")}')`).join(','));
  // Đáp án GIẢ cho khóa theo buổi: trắc nghiệm luôn là A, tự điền là "dap an gia"
  const keys = [];
  for (const d of cat.docs.filter((x) => /de_bai\.json$/.test(x[0]) && (!modules || modules.includes(x[1])))) for (const q of JSON.parse(readFileSync(join(ROOT, d[0]), 'utf8')).questions) keys.push({ exercise_id: d[6][0][0], question_id: q.id, accepted: q.type === 'multiple_choice' ? ['A'] : q.type === 'fill_blank' ? ['dap an gia'] : ['This is a sample.'], mode: q.type === 'translation' ? 'teacher_review' : 'auto', correct_text: '', explanation: 'Giải thích giả.' });
  for (let i = 0; i < keys.length; i += 1000) must(await rpc(SERVICE, 'svc_put_keys', { p_rows: keys.slice(i, i + 1000) }), 'keys');
  return { docs: rows.length, media: media.length, keys: keys.length };
}
export async function seedPeople() {
  const w = { students: {} };
  w.admin = await user('Admin Thử', 'admin@test.invalid');
  sql(`insert into auth.identities (id, user_id, provider, provider_id, identity_data, created_at, updated_at) values (gen_random_uuid(), '${w.admin.id}', 'google', 'g-1', '{"email":"admin@test.invalid"}', now(), now())`);
  sql(`select private.bootstrap_admin('${w.admin.id}', 'admin@test.invalid')`);
  const A = (fn, a) => rpc(w.admin.token, fn, a).then((r) => must(r, fn));
  w.classes = {}; for (const n of ['TOEIC GEN 1', 'IELTS K1', 'LỚP PHỤ']) w.classes[n] = await A('save_class', { p: { name: n } });
  const [c1, c2, c3] = Object.values(w.classes); w.c1 = c1; w.c2 = c2; w.c3 = c3;
  w.t1 = await user('Cô Giáo Một', 'gv1@test.invalid'); w.t2 = await user('Thầy Giáo Hai', 'gv2@test.invalid');
  for (const [t, cls] of [[w.t1, [c1]], [w.t2, [c2, c3]]]) { const r = await A('save_teacher', { p: { full_name: t.name, class_ids: cls } }); t.teacherId = r.id; must(await rpc(t.token, 'activate_code', { p_code: r.code }), 'gv'); }
  await A('save_access', { p_class: c1, p_student: null, p_rules: [{ scope_type: 'course', scope_id: 'toeic', mode: 'open' }, { scope_type: 'course', scope_id: 'grammar', mode: 'open' }] });
  await A('save_access', { p_class: c2, p_student: null, p_rules: [{ scope_type: 'course', scope_id: 'ielts', mode: 'open' }] });
  await A('save_access', { p_class: c3, p_student: null, p_rules: [{ scope_type: 'module', scope_id: 'nghe-a1', mode: 'progressive' }] });
  const plan = [['An', c1], ['Bình', c1], ['Chi', c1], ['Dũng', c2], ['Em', c2], ['Phúc', c3], ['Giang', c1], ['Hoa', c2]];
  for (const [i, [n, c]] of plan.entries()) {
    const s = await user('Học Sinh ' + n, `hs${i + 1}@test.invalid`); s.studentId = await A('save_student', { p: { full_name: s.name } });
    s.code = (await A('create_code', { p_student: s.studentId, p_grants: [{ class_id: c }] })).code; const r = must(await rpc(s.token, 'activate_code', { p_code: s.code }), 'kh'); if (!r.ok) throw new Error(JSON.stringify(r)); w.students['s' + (i + 1)] = s;
  }
  await A('set_enrollment', { p_student: w.students.s7.studentId, p_class: c1, p: { expires_on: '2020-01-01' } });   // hết hạn
  await A('set_student_status', { p_student: w.students.s8.studentId, p_status: 'locked' });                           // bị khóa
  w.new1 = await user('Chưa Kích Hoạt 1', 'moi1@test.invalid'); w.new2 = await user('Chưa Kích Hoạt 2', 'moi2@test.invalid');
  return w;
}
