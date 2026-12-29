// Khóa ôn thi vào 10: nhập đề, quyền, thi, luyện, duyệt đề, báo cáo. Dữ liệu giả trên Postgres, Auth và PostgREST thật chạy cục bộ.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, rpc, http_, sql, mock, SERVICE, ANON } from './gateway.mjs';
import { seedPeople, user } from './seed.mjs';
import { writeFixture, correctOf } from './hp10-fixture.mjs';
import { readPackage, pushPackage } from '../../tools/lms/hp10-package.mjs';

let stop, w, S, dir, cls; const A1 = 'HP10_001', A2 = 'HP10_002', B1 = 'HP10B_001', B2 = 'HP10B_002', B3 = 'HP10B_003', B4 = 'HP10B_004';
const ok = (r) => { assert.ok(r.status < 300, r.status + ' ' + JSON.stringify(r.data)); return r.data; };
const denied = (r, m) => assert.ok(r.status >= 400, (m || 'phải bị từ chối') + ': ' + r.status + ' ' + JSON.stringify(r.data).slice(0, 200));
const push = (o) => pushPackage(readPackage(dir).rows, async (f, a) => ok(await rpc(SERVICE, f, a)), o);
const call = async (u, f, a) => ok(await rpc(u.token, 'hp10_' + f, a));
const qs = (v) => v.sections.flatMap((s) => s.questions), key = (v, wrong = 0) => Object.fromEntries(qs(v).map((q, i) => [q.id, i < wrong ? 'ABC'[(q.number + 1) % 3] : correctOf(q.number)]));
const clean = (v) => assert.doesNotMatch(JSON.stringify(v), /"correct"|"explanation"|Giải thích giả|nghĩa giả|Dịch bài giả/);
const expire = (id) => sql(`update private.hp10_sessions set started_at = now() - interval '61 minutes', deadline = now() - interval '1 minute' where id = '${id}'`);
const taken = async (u, ex, wrong = 0) => { const v = await call(u, 'start', { p_exercise: ex }); const r = await call(u, 'submit', { p_id: v.id, p_answers: key(v, wrong) }); return { v, r, res: await call(u, 'result', { p_id: v.id }) }; };
before(async () => {
  stop = await start(); w = await seedPeople(); S = w.students; dir = writeFixture(); sql(`update public.settings set value = '"live"' where key = 'sheet_sync'`);
}, { timeout: 60000 });
after(() => stop());

test('01 kiểm tra gói đề bắt được lỗi mã, đáp án lộ và chỉ mục lệch', () => {
  assert.deepEqual(readPackage(dir).errors, []); const f = join(dir, 'A/content/HP10_001.json'), raw = readFileSync(f, 'utf8'), d = JSON.parse(raw);
  d.sections[0].questions[0].correct = 'A'; d.sections[0].questions[1].id = 'HP10_009_Q002'; writeFileSync(f, JSON.stringify(d)); const e = readPackage(dir).errors.join('\n'); writeFileSync(f, raw);
  assert.match(e, /công khai có đáp án/); assert.match(e, /Sai mã câu/); assert.match(e, /practice\.json/);
});
test('02 chạy thử không ghi, nhập hai lần không nhân đôi', async () => {
  const n = () => sql('select (select count(*) from private.hp10_versions) || \',\' || (select count(*) from private.hp10_questions) || \',\' || (select count(*) from public.exercises where kind = \'hp10\')');
  const d = await push({ dry: true }); assert.equal(d.added, 7); assert.equal(n(), '0,0,0');
  const r = await push({ dry: false }); assert.deepEqual([r.added, r.same, r.questions], [7, 0, 278]); assert.deepEqual(r.open, [A1, A2, 'HP10_003', B1, B3]); assert.equal(n(), '7,278,7');
  const z = await push({ dry: false }); assert.deepEqual([z.added, z.changed, z.same], [0, 0, 7]); assert.equal(n(), '7,278,7'); assert.equal(sql('select count(*) from private.hp10_staging'), '0');
});
test('03 lô thiếu đề hoặc sai mã thì không ghi gì', async () => {
  const rows = readPackage(dir).rows, id = crypto.randomUUID(); ok(await rpc(SERVICE, 'svc_hp10_stage', { p_batch: id, p_rows: rows.slice(0, 2) })); denied(await rpc(SERVICE, 'svc_hp10_commit', { p_batch: id, p_expect: 3, p_dry: false }));
  const x = structuredClone(rows[0]); x.sha256 = 'khac'; x.content.sections[0].questions[0].id = 'HP10_002_Q001'; await assert.rejects(pushPackage([x], async (f, a) => ok(await rpc(SERVICE, f, a)), { dry: false }), /Sai mã câu/); assert.equal(sql('select max(version) from private.hp10_exams'), '1');
});
test('04 chưa có lớp chung thì không ai vào được; Admin tạo một lần', async () => {
  denied(await rpc(S.s1.token, 'hp10_overview')); denied(await rpc(S.s1.token, 'hp10_link_class', {})); denied(await rpc(w.t1.token, 'hp10_link_class', {}));
  cls = await call(w.admin, 'link_class', {}); assert.equal(await call(w.admin, 'link_class', {}), cls); assert.equal(sql(`select name || '|' || code from public.classes where code is not null`), 'Ôn thi vào 10 Hải Phòng|VAO10_HP');
  assert.equal(sql(`select count(*) from public.enrollments where class_id = '${cls}'`), '0', 'không tự chuyển học sinh');
});
test('05 mã cá nhân gắn sẵn lớp: dùng một lần, đăng nhập lại không cần mã, không giành được mã đã dùng', async () => {
  for (const [k, mail] of [['a', 'v1@test.invalid'], ['b', 'v2@test.invalid'], ['c', 'v3@test.invalid']]) {
    const u = await user('Vào Mười ' + k, mail); u.studentId = ok(await rpc(w.admin.token, 'save_student', { p: { full_name: u.name } })); u.code = ok(await rpc(w.admin.token, 'create_code', { p_student: u.studentId, p_grants: [{ class_id: cls }] })).code;
    denied(await rpc(u.token, 'hp10_overview')); assert.equal(ok(await rpc(u.token, 'activate_code', { p_code: u.code })).ok, true); S[k] = u; assert.equal((await call(u, 'overview')).exams.length, 7);
  }
  assert.equal(ok(await rpc(w.new1.token, 'activate_code', { p_code: S.a.code })).ok, false); const { login } = await import('./seed.mjs'); S.a.token = await login('v1@test.invalid'); assert.equal((await call(S.a, 'overview')).staff, false);
  assert.equal(sql(`select count(*) from private.access_codes where code_hash::text like '%${S.a.code}%'`), '0');
});
test('06 khách, học sinh lớp khác và bảng private đều bị chặn', async () => {
  for (const [f, a] of [['overview', {}], ['start', { p_exercise: A1 }], ['topic', { p_type: 'reading' }], ['practice', { p_type: 'reading', p_lot: 1 }]]) { denied(await rpc(ANON, 'hp10_' + f, a), 'khách ' + f); denied(await rpc(S.s1.token, 'hp10_' + f, a), 'lớp khác ' + f); }
  for (const f of ['admin_list', 'admin_exam', 'admin_save', 'admin_open', 'report']) denied(await rpc(S.a.token, 'hp10_' + f, { admin_exam: { p_exercise: A1 }, admin_save: { p_exercise: A1, p_base: 1, p: {} }, admin_open: { p_exercise: A1, p_open: true } }[f] || {}), f);
  for (const f of ['svc_hp10_stage', 'svc_hp10_commit']) denied(await rpc(S.a.token, f, f.endsWith('stage') ? { p_batch: crypto.randomUUID(), p_rows: [] } : { p_batch: crypto.randomUUID(), p_expect: 0, p_dry: false }));
  for (const t of ['hp10_versions', 'hp10_sessions', 'hp10_questions']) { denied(await http_('/rest/v1/' + t, { token: S.a.token })); denied(await http_('/rest/v1/' + t, { token: S.a.token, headers: { 'Accept-Profile': 'private' } })); }
});
test('07 lớp nào được mở khóa thì học sinh lớp đó vào được, đóng lại thì mất quyền ngay', async () => {
  ok(await rpc(w.admin.token, 'save_access', { p_class: w.c2, p_student: null, p_rules: [{ scope_type: 'all', scope_id: '', mode: 'open' }] }));
  const rule = (r) => rpc(w.admin.token, 'save_access', { p_class: w.c3, p_student: null, p_rules: r }), u = S.rieng = await user('Lớp Riêng', 'rieng@test.invalid'), sees = async () => ok(await rpc(u.token, 'my_exercises')).filter((x) => x.open && x.id.startsWith('HP10')).length;
  u.studentId = ok(await rpc(w.admin.token, 'save_student', { p: { full_name: u.name } })); const { code } = ok(await rpc(w.admin.token, 'create_code', { p_student: u.studentId, p_grants: [{ class_id: w.c3 }] })); assert.equal(ok(await rpc(u.token, 'activate_code', { p_code: code })).ok, true);
  denied(await rpc(u.token, 'hp10_overview'), 'lớp chưa mở khóa'); ok(await rule([{ scope_type: 'course', scope_id: 'vao10', mode: 'open' }]));
  const o = await call(u, 'overview'); assert.equal(o.practice, true); assert.equal(o.exams.filter((e) => e.open).length, 5); assert.equal(await sees(), 5); assert.equal(sql(`select code is null from public.classes where id = '${w.c3}'`), 't');
  await rule([]); denied(await rpc(u.token, 'hp10_overview')); denied(await rpc(u.token, 'hp10_start', { p_exercise: A1 })); assert.equal(await sees(), 0); denied(await rpc(S.s1.token, 'hp10_overview'), 'lớp khác vẫn đóng');
});
test('08 đề đang rà soát hiện trạng thái và không thi được', async () => {
  const o = await call(S.a, 'overview'), by = Object.fromEntries(o.exams.map((e) => [e.id, e])); assert.deepEqual([by[B2].ready, by[B4].ready, by[B2].questions, by[B1].label, by[A1].label], [false, false, 38, 'Đề 41 · B01', 'Đề 01']); assert.equal(o.topics.dialogue.total, 12);
  for (const e of [B2, B4]) denied(await rpc(S.a.token, 'hp10_start', { p_exercise: e }));
});
test('09 đề gửi xuống không có đáp án; bấm bắt đầu hai lần vẫn một lượt', async () => {
  const [x, y] = await Promise.all([call(S.a, 'start', { p_exercise: A1 }), call(S.a, 'start', { p_exercise: A1 })]); assert.equal(x.id, y.id); assert.equal(qs(x).length, 40); clean(x); assert.equal(Math.round((Date.parse(x.deadline) - Date.parse(x.started_at)) / 6e4), 60);
  assert.deepEqual(x.sections.map((s) => s.type), ['pronunciation', 'dialogue', 'grammar_vocab', 'combine', 'announcement', 'reading', 'cloze', 'equivalent']);
});
test('10 lưu theo từng câu, gộp hai máy, khôi phục sau khi tải lại, chặn câu lạ', async () => {
  const v = await call(S.a, 'start', { p_exercise: A1 }), [p, q, r] = qs(v).map((x) => x.id); await Promise.all([call(S.a, 'save', { p_id: v.id, p_answers: { [p]: 'A', [q]: 'B' } }), call(S.a, 'save', { p_id: v.id, p_answers: { [r]: 'C' }, p_ui: { marks: { [p]: 1 }, notes: { [q]: 'ghi chú' } } })]);
  await call(S.a, 'save', { p_id: v.id, p_answers: { [q]: null } }); const z = await call(S.a, 'start', { p_exercise: A1 }); assert.deepEqual(z.answers, { [p]: 'A', [r]: 'C' }); assert.equal(z.ui.notes[q], 'ghi chú');
  for (const a of [{ 'HP10_002_Q001': 'A' }, { [p]: 'E' }, { [p]: { x: 1 } }]) denied(await rpc(S.a.token, 'hp10_save', { p_id: v.id, p_answers: a }));
});
test('11 đang thi: không có đường nào lấy được đáp án', async () => {
  const v = await call(S.a, 'start', { p_exercise: A1 }); denied(await rpc(S.a.token, 'hp10_result', { p_id: v.id })); denied(await rpc(S.a.token, 'hp10_practice', { p_type: 'reading', p_lot: 1 })); denied(await rpc(S.b.token, 'hp10_save', { p_id: v.id, p_answers: {} })); denied(await rpc(S.b.token, 'hp10_resume', { p_id: v.id }));
  assert.equal((await call(S.a, 'start', { p_exercise: A2 })).other.exercise_id, A1); denied(await rpc(S.a.token, 'hp10_admin_exam', { p_exercise: A1 }));
  denied(await http_('/functions/v1/submit', { token: S.a.token, body: { action: 'submit', exercise_id: A1, client_id: crypto.randomUUID(), answers: {}, duration: 1 } }), 'cổng nộp chung'); assert.equal(sql(`select count(*) from public.submissions where exercise_id = '${A1}'`), '0');
});
test('12 nộp đôi chỉ có một bài; 40/40, 39/40 và 0/40 đúng điểm', async () => {
  const v = await call(S.a, 'start', { p_exercise: A1 }), a = key(v), l = await Promise.all([1, 2, 3].map(() => call(S.a, 'submit', { p_id: v.id, p_answers: a }))); assert.equal(new Set(l.map((x) => x.submission_id)).size, 1);
  assert.equal(sql(`select count(*) || '|' || max(score) || '|' || max(correct) from public.submissions where exercise_id = '${A1}'`), '1|100.00|40');
  const r = await call(S.a, 'result', { p_id: v.id }); assert.equal(r.correct, 40); assert.equal(qs(r)[0].explanation.length, 2); assert.equal(qs(r)[0].vocab[0].word, 'gia'); assert.equal(r.sections[5].notes[0], 'Dịch bài giả.');
  const n = (await taken(S.a, A2, 1)).res; assert.deepEqual([n.correct, n.score], [39, 97.5]); const z = await call(S.b, 'start', { p_exercise: B3 }); assert.equal(Object.keys(qs(z).find((q) => q.number === 30).options).length, 3); await call(S.b, 'submit', { p_id: z.id }); const zr = await call(S.b, 'result', { p_id: z.id }); assert.deepEqual([zr.correct, zr.blank, zr.score], [0, 40, 0]);
  assert.equal(JSON.parse(sql(`select result->'by_type'->'reading' from public.submission_details d join public.submissions s on s.id = d.submission_id where s.exercise_id = '${A2}'`)).total, 6);
});
test('13 hai bạn cùng lớp không xem được bài nhau', async () => {
  const id = sql(`select id from public.submissions where exercise_id = '${A1}'`); denied(await rpc(S.b.token, 'hp10_result', { p_id: id })); assert.deepEqual(ok(await http_('/rest/v1/submissions?id=eq.' + id, { token: S.b.token })), []); assert.equal((await call(S.a, 'result', { p_id: id })).correct, 40);
  assert.equal((await call(S.b, 'overview')).exams.find((e) => e.id === A1).n, 0); assert.deepEqual(ok(await http_('/rest/v1/students?select=full_name', { token: S.b.token })).length, 1);
});
test('14 hết giờ: chốt bản đã lưu, câu gửi muộn không tính, quay lại lúc nào cũng có kết quả', async () => {
  const v = await call(S.b, 'start', { p_exercise: A1 }), a = key(v), ids = Object.keys(a); await call(S.b, 'save', { p_id: v.id, p_answers: Object.fromEntries(ids.slice(0, 10).map((k) => [k, a[k]])) }); expire(v.id);
  const r = await call(S.b, 'submit', { p_id: v.id, p_answers: a }); assert.equal(r.expired, true); const z = await call(S.b, 'result', { p_id: v.id }); assert.deepEqual([z.correct, z.blank, z.seconds], [10, 30, 3600]);
  const u = await call(S.b, 'start', { p_exercise: A2 }); expire(u.id); const o = await call(S.b, 'overview'); assert.equal(o.active, null); assert.equal(o.exams.find((e) => e.id === A2).n, 1);
});
test('15 thi lại đề cũ thì đáp án lần trước bị khóa trong giờ thi', async () => {
  const old = sql(`select id from public.submissions where exercise_id = '${A1}' and student_id = '${S.a.studentId}'`), d = () => http_('/rest/v1/submission_details?submission_id=eq.' + old, { token: S.a.token }); assert.equal(ok(await d()).length, 1);
  const v = await call(S.a, 'start', { p_exercise: A1 }); denied(await rpc(S.a.token, 'hp10_result', { p_id: old })); assert.equal(ok(await d()).length, 0); await call(S.a, 'submit', { p_id: v.id }); assert.equal(ok(await d()).length, 1);
  const o = (await call(S.a, 'overview')).exams.find((e) => e.id === A1); assert.deepEqual([o.n, o.best, o.last], [2, 100, 0]);
});
test('16 luyện chuyên đề: bỏ câu có cảnh báo, khóa cả nhóm đọc, câu trùng nằm khác lượt', async () => {
  const o = await call(S.c, 'overview'), t = o.topics; assert.deepEqual([t.pronunciation.available, t.grammar_vocab.available, t.reading.available, t.combine.available, t.cloze.available], [13, 85, 30, 34, 35]); assert.equal(t.reading.lots, 5); assert.equal(t.reading.total, 41);
  const list = await call(S.c, 'topic', { p_type: 'reading' }); assert.ok(!list.lots.some((l) => /B02|B04/.test(l.label))); const v = await call(S.c, 'practice', { p_type: 'reading', p_lot: 1 }); clean(v); assert.equal(v.sections.length, 1); assert.equal(v.total, 6); assert.ok(v.sections[0].passage.length); assert.equal(v.deadline, null);
  const g = await call(S.c, 'practice', { p_type: 'grammar_vocab', p_lot: 2 }); assert.ok(g.total <= 20); assert.equal(sql(`select count(*) from (select lot, dup from private.hp10_questions where lot is not null and not app.hp10_grouped(type) group by type, lot, dup having count(*) > 1) z`), '0');
  assert.equal(sql(`select count(distinct lot) from private.hp10_questions where id in ('HP10_002_Q005','HP10_003_Q005')`), '2');
});
test('17 điểm luyện tách khỏi điểm thi; lọc chưa làm, làm lại câu sai', async () => {
  const before_ = sql('select count(*) from public.submissions'), v = await call(S.c, 'practice', { p_type: 'pronunciation', p_lot: 1 }), a = key(v, 2); delete a[qs(v)[9].id]; assert.equal((await call(S.c, 'practice', { p_type: 'pronunciation', p_lot: 1 })).id, v.id);
  const r = await call(S.c, 'submit', { p_id: v.id, p_answers: a }); assert.equal(r.submission_id, null); const z = await call(S.c, 'result', { p_id: v.id }); assert.deepEqual([z.correct, z.total, z.score, z.blank], [7, 10, null, 1]); assert.equal(sql('select count(*) from public.submissions'), before_);
  const t = (await call(S.c, 'overview')).topics.pronunciation; assert.deepEqual([t.done, t.wrong], [9, 2]); const x = await call(S.c, 'practice', { p_type: 'pronunciation', p_filter: 'wrong' }); assert.equal(x.total, 2); await call(S.c, 'submit', { p_id: x.id, p_answers: key(x) });
  assert.equal((await call(S.c, 'overview')).topics.pronunciation.wrong, 0); denied(await rpc(S.c.token, 'hp10_practice', { p_type: 'pronunciation', p_filter: 'wrong' })); const n = await call(S.c, 'practice', { p_type: 'pronunciation', p_filter: 'new' }); assert.equal(n.total, 4); assert.ok(!Object.keys(a).some((k) => qs(n).some((q) => q.id === k)));
  assert.equal((await call(S.c, 'topic', { p_type: 'pronunciation', p_filter: 'new' })).total, 2);
});
test('18 Admin duyệt: sửa, bổ sung câu thiếu, chỉ mở khi đủ 40 câu sạch', async () => {
  const x = await call(w.admin, 'admin_exam', { p_exercise: B2 }); assert.deepEqual(x.key.missing.map((m) => m.type), ['reading', 'combine']); const add = (number, type) => ({ number, type, stem: 'Câu bổ sung giả', options: { A: 'một', B: 'hai', C: 'ba', D: 'bốn' }, correct: correctOf(number), explanation: ['Lời giải giả'] });
  denied(await rpc(w.admin.token, 'hp10_admin_open', { p_exercise: B2, p_open: true })); denied(await rpc(w.admin.token, 'hp10_admin_save', { p_exercise: B2, p_base: 1, p: { questions: [{ ...add(25, 'reading'), correct: 'E' }] } })); denied(await rpc(w.t1.token, 'hp10_admin_list'));
  const r = await call(w.admin, 'admin_save', { p_exercise: B2, p_base: 1, p: { questions: [add(25, 'reading')] }, p_note: 'thử' }); assert.equal(r.valid, false); denied(await rpc(w.admin.token, 'hp10_admin_save', { p_exercise: B2, p_base: 1, p: {} }), 'phiên bản cũ');
  assert.equal((await call(w.admin, 'admin_save', { p_exercise: B2, p_base: 2, p: { questions: [add(37, 'combine')] } })).valid, true); denied(await rpc(S.c.token, 'hp10_start', { p_exercise: B2 }), 'chưa bấm mở'); await call(w.admin, 'admin_open', { p_exercise: B2, p_open: true });
  const t = await taken(S.c, B2); assert.equal(t.res.correct, 40); assert.deepEqual(qs(t.v).map((q) => q.number), Array.from({ length: 40 }, (_, i) => i + 1)); assert.equal((await call(S.c, 'overview')).topics.reading.available, 36);
  const again = await push({ dry: false }); assert.equal(again.same, 7, 'nhập lại không ghi đè bản duyệt');
});
test('19 sửa key sau khi nộp: bài cũ giữ phiên bản cũ, bài đang làm chấm theo bản lúc bắt đầu', async () => {
  const v = await call(S.c, 'start', { p_exercise: A1 }), x = await call(w.admin, 'admin_exam', { p_exercise: A1 }), q = x.content.sections[2].questions[0], other = 'ABC'.split('').find((c) => c !== correctOf(q.number));
  await call(w.admin, 'admin_save', { p_exercise: A1, p_base: 1, p: { questions: [{ ...q, type: 'grammar_vocab', correct: other, explanation: ['Sửa'] }] } }); await call(S.c, 'submit', { p_id: v.id, p_answers: key(v) }); assert.equal((await call(S.c, 'result', { p_id: v.id })).correct, 40);
  const n = await call(S.c, 'start', { p_exercise: A1 }); await call(S.c, 'submit', { p_id: n.id, p_answers: key(n) }); assert.equal((await call(S.c, 'result', { p_id: n.id })).correct, 39); assert.equal(sql(`select string_agg(distinct exercise_version, ',' order by exercise_version) from public.submissions where exercise_id = '${A1}'`), '1,2');
  const src = readPackage(dir).rows[0]; src.sha256 = 'nguon-moi'; const r = await pushPackage([src], async (f, a) => ok(await rpc(SERVICE, f, a)), { dry: false }); assert.deepEqual(r.kept, [A1]);
});
test('20 giao bài, giữ đáp án tới hạn, danh sách chưa nộp lấy từ sĩ số thật', async () => {
  const id = ok(await rpc(w.admin.token, 'save_assignment', { p: { class_id: cls, title: 'Giao thử', exercise_ids: [B1], due_at: new Date(Date.now() + 864e5).toISOString(), answers_release: 'after_due' } })), t = await taken(S.a, B1); assert.equal(t.res.locked, true); assert.equal(t.res.sections, undefined); assert.equal(t.res.correct, 40);
  assert.equal(ok(await http_('/rest/v1/submission_details?submission_id=eq.' + t.r.submission_id, { token: S.a.token })).length, 0); const r = await call(w.admin, 'report'), a = r.assignments.find((x) => x.id === id); assert.deepEqual(a.rows.map((x) => x.status).sort(), ['missing', 'missing', 'submitted']);
  assert.equal(r.students.length, 3); const m = r.subs.find((x) => x.s === S.a.studentId && x.e === A1); assert.deepEqual([m.n, m.first, m.best, m.latest], [2, 100, 100, 0]); assert.ok(r.practice.some((x) => x.s === S.c.studentId && x.t === 'pronunciation'));
});
test('21 giáo viên chỉ xem lớp phụ trách', async () => {
  const sub = sql(`select id from public.submissions where exercise_id = '${B1}'`); assert.equal(await call(w.t1, 'report'), null, 'chưa phụ trách lớp nào có khóa'); denied(await rpc(w.t1.token, 'hp10_report', { p_class: cls })); denied(await rpc(w.t1.token, 'hp10_result', { p_id: sub }));
  ok(await rpc(w.admin.token, 'save_teacher', { p: { id: w.t1.teacherId, class_ids: [w.c1, cls] } })); assert.equal((await call(w.t1, 'report')).students.length, 3); assert.equal((await call(w.t1, 'result', { p_id: sub })).student.name, S.a.name);
  denied(await rpc(w.t2.token, 'hp10_report', { p_class: cls })); assert.ok(!(await call(w.t2, 'report')).classes.some((c) => c.id === cls)); denied(await rpc(S.a.token, 'hp10_report', { p_class: cls }));
});
test('22 thu hồi một bạn không ảnh hưởng bạn khác; mở lại thì còn nguyên lịch sử', async () => {
  const v = await call(S.a, 'start', { p_exercise: A2 }); ok(await rpc(w.admin.token, 'set_enrollment', { p_student: S.a.studentId, p_class: cls, p: { status: 'suspended' } }));
  for (const [f, a] of [['overview', {}], ['save', { p_id: v.id }], ['submit', { p_id: v.id }], ['result', { p_id: v.id }]]) denied(await rpc(S.a.token, 'hp10_' + f, a), f); await call(S.b, 'overview');
  ok(await rpc(w.admin.token, 'set_enrollment', { p_student: S.a.studentId, p_class: cls, p: { status: 'active' } })); assert.equal((await call(S.a, 'overview')).active.id, v.id); await call(S.a, 'submit', { p_id: v.id });
  ok(await rpc(w.admin.token, 'move_student', { p_student: S.b.studentId, p_from: cls, p_to: w.c3 })); denied(await rpc(S.b.token, 'hp10_overview')); assert.ok(+sql(`select count(*) from public.submissions where student_id = '${S.b.studentId}' and class_id = '${cls}'`) >= 3);
});
test('23 không có gì gửi sang Google Sheets hay Apps Script', async () => {
  assert.ok(+sql(`select count(*) from public.submissions s join public.exercises x on x.id = s.exercise_id where x.kind = 'hp10'`) > 5); assert.equal(sql('select count(*) from public.sync_jobs'), '0'); assert.equal(mock.sheet.length, 0);
  sql(`insert into public.sync_jobs (submission_id, payload) select id, '{}' from public.submissions where exercise_id = '${B1}'`); assert.equal(sql('select count(*) from public.sync_jobs'), '0', 'chặn cả khi có mã khác cố thêm');
  const tk = ok(await rpc(w.admin.token, 'create_service_token', { p_name: 'bc', p_scopes: ['report'], p_days: 1 })), rep = ok(await rpc(ANON, 'automation_report', { p_from: new Date(Date.now() - 864e5).toISOString(), p_to: new Date(Date.now() + 864e5).toISOString() }, { 'x-lms-token': tk })); assert.doesNotMatch(JSON.stringify(rep), /HP10|Vào Mười [ac]|Hải Phòng/); // bạn b đã chuyển sang LỚP PHỤ ở ca 22
  const day = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); assert.ok(ok(await rpc(w.admin.token, 'class_report', { p_class: cls, p_from: day, p_to: day })).submissions.length > 0);
});
test('24 mở khóa cho thêm lớp không ảnh hưởng học sinh lớp cũ', async () => {
  await call(w.admin, 'link_class', { p_class: w.c1 }); await call(S.c, 'overview'); assert.equal((await call(S.s1, 'overview')).staff, false); assert.equal(sql(`select count(*) from public.enrollments where class_id = '${cls}' and left_at is null`), '2'); await call(w.admin, 'link_class', { p_class: cls }); await call(S.c, 'overview');
});
test('24b bài làm và báo cáo ghi đúng lớp của học sinh, không dồn về lớp chung', async () => {
  const u = S.rieng; ok(await rpc(w.admin.token, 'save_access', { p_class: w.c3, p_student: null, p_rules: [{ scope_type: 'course', scope_id: 'vao10', mode: 'open' }] })); ok(await rpc(w.admin.token, 'set_enrollment', { p_student: u.studentId, p_class: cls, p: { status: 'active' } }));
  await taken(u, A1); const v = await call(u, 'practice', { p_type: 'pronunciation', p_lot: 1 }); await call(u, 'submit', { p_id: v.id, p_answers: key(v) });
  assert.equal(sql(`select string_agg(distinct class_id::text, ',') from (select class_id from public.submissions where student_id = '${u.studentId}' union all select class_id from private.hp10_sessions where student_id = '${u.studentId}' union all select class_id from public.attempts where student_id = '${u.studentId}') z`), w.c3);
  const r = await call(w.t2, 'report', { p_class: w.c3 }); assert.equal(r.class.id, w.c3); assert.equal(r.subs.filter((x) => x.s === u.studentId).length, 1); assert.equal(r.practice.filter((x) => x.s === u.studentId).length, 1); assert.ok(r.classes.some((c) => c.id === w.c3) && !r.classes.some((c) => c.id === cls));
  assert.ok(!(await call(w.admin, 'report', { p_class: cls })).subs.some((x) => x.s === u.studentId)); assert.equal((await call(w.admin, 'report')).classes.filter((c) => [cls, w.c1, w.c2, w.c3].includes(c.id)).length, 4);
  ok(await rpc(w.admin.token, 'save_access', { p_class: w.c3, p_student: null, p_rules: [] })); ok(await rpc(w.admin.token, 'set_enrollment', { p_student: u.studentId, p_class: cls, p: { leave: true } }));
  assert.equal((await call(u, 'overview')).practice, false, 'khóa đóng: hết quyền làm bài'); denied(await rpc(u.token, 'hp10_start', { p_exercise: A1 })); assert.equal((await call(u, 'result', { p_id: v.id })).total, v.total, 'vẫn xem lại được bài cũ');
});
test('24c quyền riêng của học sinh và đề được giao cũng mở được khóa', async () => {
  const mk = async (n) => { const u = await user(n, `${crypto.randomUUID()}@test.invalid`); u.studentId = ok(await rpc(w.admin.token, 'save_student', { p: { full_name: n } })); const { code } = ok(await rpc(w.admin.token, 'create_code', { p_student: u.studentId, p_grants: [{ class_id: w.c3 }] })); ok(await rpc(u.token, 'activate_code', { p_code: code })); denied(await rpc(u.token, 'hp10_overview')); return u; }, p = await mk('Quyền Riêng'), g = await mk('Được Giao');
  ok(await rpc(w.admin.token, 'save_access', { p_class: null, p_student: p.studentId, p_rules: [{ scope_type: 'exercise', scope_id: A1, mode: 'open' }] })); assert.deepEqual((await call(p, 'overview')).exams.filter((e) => e.open).map((e) => e.id), [A1]); await taken(p, A1);
  ok(await rpc(w.admin.token, 'save_assignment', { p: { class_id: w.c3, title: 'Giao lớp riêng', exercise_ids: [A2], student_ids: [g.studentId], max_attempts: 1 } })); assert.deepEqual((await call(g, 'overview')).exams.filter((e) => e.open).map((e) => e.id), [A2]); const t = await taken(g, A2); assert.equal(t.res.correct, 40);
  denied(await rpc(g.token, 'hp10_start', { p_exercise: A2 })); assert.equal((await call(g, 'result', { p_id: t.v.id })).correct, 40, 'hết lượt vẫn xem lại được bài');
});
test('25 tệp hiệu đính: chạy thử không ghi, mở đề đã xác minh, câu biên soạn vẫn khóa, chạy lại thì bỏ qua', async () => {
  const x = await call(w.admin, 'admin_exam', { p_exercise: B4 }), fix = (n, extra = {}) => { const s = x.content.sections.find((z) => z.questions.some((q) => q.number === n)), q = s.questions.find((z) => z.number === n); return { number: n, type: s.type, stem: q.stem, options: q.options, correct: correctOf(n), explanation: ['Đã đối chiếu'], review: [], ...extra }; }, svc = async (rows, dry) => ok(await rpc(SERVICE, 'svc_hp10_review', { p_rows: rows, p_dry: dry }));
  const soan = [{ exercise_id: B4, note: 'thử', open: false, questions: [fix(1), fix(9, { source: 'Câu biên soạn bổ sung', review: ['Câu biên soạn, chờ thầy duyệt'] }), fix(26)] }];
  denied(await rpc(w.admin.token, 'svc_hp10_review', { p_rows: soan, p_dry: true })); await assert.rejects(svc([{ ...soan[0], open: true }], false), /Chưa mở được/); await svc(soan, true); assert.equal(sql(`select version from private.hp10_exams where exercise_id = '${B4}'`), '1');
  const r = await svc(soan, false); assert.deepEqual([r.done[0].valid, r.done[0].problems], [false, 1]); denied(await rpc(S.c.token, 'hp10_start', { p_exercise: B4 })); assert.deepEqual((await svc(soan, false)).skipped, [B4]); assert.equal(sql(`select origin || ',' || coalesce(created_by::text, 'không') from private.hp10_versions where exercise_id = '${B4}' and version = 2`), 'review,không');
  const y = await call(w.admin, 'admin_exam', { p_exercise: B4 }), q9 = y.content.sections.flatMap((s) => s.questions).find((q) => q.number === 9); assert.equal(y.key.answers[q9.id].source, 'Câu biên soạn bổ sung');
  assert.equal((await call(w.admin, 'admin_save', { p_exercise: B4, p_base: 2, p: { questions: [fix(9)] } })).valid, true); await call(w.admin, 'admin_open', { p_exercise: B4, p_open: true }); const t = await taken(S.c, B4); assert.equal(qs(t.res).find((q) => q.number === 9).source, 'Câu biên soạn bổ sung'); assert.equal(t.v.sections.flatMap((s) => s.questions).some((q) => q.source), false);
});
test('26 làm thử: chỉ Admin và giáo viên, không lộ đáp án trước khi chấm, không ghi gì', async () => {
  const state = () => sql(`select (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from public.submissions x) || (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from private.hp10_sessions x) || (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from private.hp10_progress x) || (select count(*) || ',' from public.attempts) || (select count(*) || ',' from public.submission_details) || (select count(*) || ',' from public.sync_jobs) || (select count(*) from public.students)`), before_ = state();
  assert.equal(await call(w.admin, 'try_open'), true); for (const t of [w.t1, w.t2]) assert.equal(await call(t, 'try_open'), true);   // gv2 không phụ trách lớp chung; báo cáo của lớp vẫn đóng với gv2, xem bài 21
  for (const u of [S.c, S.a, w.new1]) { assert.equal(await call(u, 'try_open'), false); denied(await rpc(u.token, 'hp10_try', { p_exercise: A1 })); denied(await rpc(u.token, 'hp10_try', { p_type: 'grammar_vocab', p_lot: 1 })); denied(await rpc(u.token, 'hp10_try_grade', { p_exercise: A1, p_stamp: 'x', p_answers: {} })); }
  denied(await rpc(ANON, 'hp10_try_open')); denied(await rpc(ANON, 'hp10_try', { p_exercise: A1 })); denied(await rpc(w.admin.token, 'hp10_try_ok'));
  const v = await call(w.t1, 'try', { p_exercise: B1 }); clean(v); assert.deepEqual([v.trial, v.kind, v.total, qs(v).length], [true, 'exam', 40, 40]);
  const r = await call(w.t1, 'try_grade', { p_exercise: B1, p_stamp: v.stamp, p_answers: { ...key(v, 3), [qs(v)[39].id]: null } }); assert.deepEqual([r.correct, r.blank, r.score], [36, 1, 90]); assert.ok(qs(r).every((q) => q.correct && q.explanation));
  const l = await call(w.admin, 'try', { p_type: 'reading', p_lot: 1 }); clean(l); const g = await call(w.admin, 'try_grade', { p_type: 'reading', p_lot: 1, p_stamp: l.stamp, p_answers: key(l) }); assert.deepEqual([g.correct, g.score, g.kind], [l.total, null, 'practice']);
  denied(await rpc(w.admin.token, 'hp10_try', { p_type: 'reading', p_lot: 999 })); denied(await rpc(w.admin.token, 'hp10_try', {})); denied(await rpc(w.admin.token, 'hp10_try_grade', { p_exercise: B1, p_stamp: 'cu', p_answers: {} }), 'đề đã đổi'); denied(await rpc(w.admin.token, 'hp10_try_grade', { p_exercise: B1, p_stamp: v.stamp, p_answers: { la: 'A' } }));
  await call(w.admin, 'admin_open', { p_exercise: A2, p_open: false }); denied(await rpc(w.admin.token, 'hp10_try', { p_exercise: A2 }), 'đề đang đóng'); await call(w.admin, 'admin_open', { p_exercise: A2, p_open: true });
  assert.equal(state(), before_, 'làm thử không được thay đổi dữ liệu');
  assert.equal(sql(`select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'hp10\\_try%' and p.provolatile = 'v'`), '0');
});
test('27 gỡ phần làm thử không ảnh hưởng khóa học', async () => {
  const file = (f) => sql(readFileSync(new URL('../' + f, import.meta.url), 'utf8')); file('rollback-vao10-lam-thu.sql'); sql(`notify pgrst, 'reload schema'`); await new Promise((r) => setTimeout(r, 800));
  denied(await rpc(w.admin.token, 'hp10_try_open')); assert.equal((await call(w.admin, 'overview')).staff, true); await call(S.c, 'overview');
  file('migrations/20261225160000_hp10_try.sql'); file('rollback-giao-vien-xem-loi-giai.sql'); assert.equal(await call(w.t2, 'overview').then((o) => o.staff), true); file('migrations/20261227030000_staff_answers.sql'); sql(`notify pgrst, 'reload schema'`); await new Promise((r) => setTimeout(r, 800)); assert.equal(await call(w.admin, 'try_open'), true); assert.equal(await call(w.t2, 'try_open'), true);
});
test('28 gỡ và chạy lại migration quyền theo lớp: giữ bài làm, mở cho em đang kẹt, chừa em còn mã chưa dùng', async () => {
  const file = async (f) => { sql(readFileSync(new URL('../' + f, import.meta.url), 'utf8')); sql(`notify pgrst, 'reload schema'`); await new Promise((r) => setTimeout(r, 800)); }, n = () => sql('select (select count(*) from public.submissions) || \',\' || (select count(*) from private.hp10_sessions)'), had = n(), st = (c) => sql(`select status from public.enrollments where student_id = '${S.c.studentId}' and class_id = '${c}' and left_at is null`);
  await file('rollback-quyen-theo-lop.sql'); denied(await rpc(S.s1.token, 'hp10_overview'), 'bản cũ chỉ mở cho lớp chung'); await call(S.c, 'overview'); assert.equal((await call(w.admin, 'report')).class.id, cls);
  for (const c of [w.c1, w.c3]) ok(await rpc(w.admin.token, 'set_enrollment', { p_student: S.c.studentId, p_class: c, p: { status: 'pending' } })); ok(await rpc(w.admin.token, 'create_code', { p_student: S.c.studentId, p_grants: [{ class_id: w.c3 }] }));
  await file('migrations/20261228040000_quyen_theo_lop.sql'); assert.deepEqual([st(w.c1), st(w.c3)], ['active', 'pending']); await call(S.s1, 'overview'); assert.equal(n(), had);
});
// ===== Giao bài theo chuyên đề =====
const file29 = async (f) => { sql(readFileSync(new URL('../' + f, import.meta.url), 'utf8')); sql(`notify pgrst, 'reload schema'`); await new Promise((r) => setTimeout(r, 800)); }, GIAO = 'migrations/20261229020000_hp10_giao_chuyen_de.sql';
const T = {}; const lots = async (u, type) => call(u, 'lot_list', { p_type: type }), pickLots = (l, type, ...n) => n.map((k) => { const x = l.find((z) => z.lot === k); return { type, lot: k, sig: x.sig }; });
const give = async (u, ids, extra = {}) => ok(await rpc(u.token, 'save_assignment', { p: { class_id: T.c, title: 'Chuyên đề', exercise_ids: ids, ...extra } }));
const doTask = async (u, id, wrong = 0) => { const v = await call(u, 'task', { p_exercise: id }), r = await call(u, 'submit', { p_id: v.id, p_answers: key(v, wrong) }); return { v, r, res: await call(u, 'result', { p_id: v.id }) }; };
const tick = (d) => new Date(Date.now() + d * 864e5).toISOString(), report_ = async (id) => ok(await rpc(w.t2.token, 'assignment_report', { p_assignment: id }));
test('29 giao chuyên đề: chạy lại migration vẫn an toàn; lớp chưa mở khóa chỉ thấy đúng bài được giao', async () => {
  await file29(GIAO); T.c = ok(await rpc(w.admin.token, 'save_class', { p: { name: 'Lớp Chuyên Đề' } })); ok(await rpc(w.admin.token, 'save_teacher', { p: { id: w.t2.teacherId, class_ids: [w.c2, w.c3, T.c] } }));
  for (const k of ['x', 'y']) { const u = T[k] = await user('Chuyên Đề ' + k.toUpperCase(), `cd-${k}@test.invalid`); u.studentId = ok(await rpc(w.admin.token, 'save_student', { p: { full_name: u.name } })); const { code } = ok(await rpc(w.admin.token, 'create_code', { p_student: u.studentId, p_grants: [{ class_id: T.c }] })); ok(await rpc(u.token, 'activate_code', { p_code: code })); denied(await rpc(u.token, 'hp10_overview')); }
  const p = await lots(w.t2, 'pronunciation'), r = await lots(w.t2, 'reading'); clean(p); clean(r); assert.ok(p.length >= 2 && r.length >= 5); assert.match(r[0].text, /VĂN BẢN GIẢ/); assert.match(r[0].label, /^Đề /); assert.equal(p[0].n, 10); assert.deepEqual(p[0].given, []);
  T.sets = await call(w.t2, 'make_sets', { p_lots: [...pickLots(r, 'reading', 2), ...pickLots(p, 'pronunciation', 1)] }); assert.deepEqual(T.sets.map((x) => x.question_count), [r[1].n, 10]); assert.match(T.sets[0].title, /^Đọc hiểu, Đề /); assert.equal(T.sets[1].title, 'Phát âm, lượt 1');
  assert.deepEqual((await call(w.admin, 'make_sets', { p_lots: pickLots(p, 'pronunciation', 1) })).map((x) => x.id), [T.sets[1].id], 'cùng bộ câu dùng lại một bài'); assert.equal(sql('select count(*) from private.hp10_sets'), '2');
  T.a1 = await give(w.t2, T.sets.map((x) => x.id), { due_at: tick(1) }); const g = (await lots(w.t2, 'pronunciation'))[0].given; assert.deepEqual(g.map((x) => x.class_id), [T.c]); assert.deepEqual((await lots(w.t1, 'pronunciation'))[0].given, [], 'giáo viên khác không thấy lớp này');
  const o = await call(T.x, 'overview'); assert.equal(o.practice, false); assert.deepEqual(o.tasks.map((t) => [t.id, t.open, t.n]), T.sets.map((x) => [x.id, true, 0])); assert.ok(o.exams.every((e) => !e.open));
  assert.deepEqual(ok(await rpc(T.x.token, 'my_exercises')).filter((x) => x.open).map((x) => x.id).sort(), T.sets.map((x) => x.id).sort()); denied(await rpc(T.x.token, 'hp10_practice', { p_type: 'reading', p_lot: 1 }));
});
test('30 giao chuyên đề: ai không có quyền thì không chọn, không làm được', async () => {
  const l = pickLots(await lots(w.t2, 'reading'), 'reading', 1); for (const t of [ANON, T.x.token, S.c.token]) { denied(await rpc(t, 'hp10_lot_list', { p_type: 'reading' })); denied(await rpc(t, 'hp10_make_sets', { p_lots: l })); }
  ok(await rpc(w.admin.token, 'save_teacher', { p: { id: w.t1.teacherId, permissions: ['reports'] } })); denied(await rpc(w.t1.token, 'hp10_make_sets', { p_lots: l }), 'giáo viên không có quyền giao bài'); ok(await rpc(w.admin.token, 'save_teacher', { p: { id: w.t1.teacherId, permissions: ['assignments', 'submissions', 'reports'] } }));
  denied(await rpc(w.t2.token, 'hp10_make_sets', { p_lots: [{ ...l[0], sig: 'cu' }] }), 'danh sách đã đổi'); denied(await rpc(w.t2.token, 'hp10_make_sets', { p_lots: [] })); denied(await rpc(w.t2.token, 'hp10_make_sets', { p_lots: [{ type: 'reading', lot: 999, sig: 'x' }] }));
  denied(await rpc(S.c.token, 'hp10_task', { p_exercise: T.sets[0].id }), 'mở cả khóa cũng không thấy bài của lớp khác'); assert.ok(!ok(await rpc(S.c.token, 'my_exercises')).some((x) => x.open && x.id.startsWith('HP10T_'))); assert.deepEqual((await call(S.c, 'overview')).tasks, []); denied(await rpc(T.x.token, 'hp10_task', { p_exercise: A1 }));
  denied(await http_('/rest/v1/hp10_sets', { token: T.x.token, headers: { 'Accept-Profile': 'private' } })); denied(await http_('/functions/v1/submit', { token: T.x.token, body: { action: 'submit', exercise_id: T.sets[0].id, client_id: crypto.randomUUID(), answers: {}, duration: 1 } }), 'cổng nộp chung');
});
test('31 làm bài chuyên đề: không lộ đáp án, làm tiếp được, điểm vào bảng điểm và nhiệm vụ', async () => {
  const id = T.sets[1].id, [v, z] = await Promise.all([call(T.x, 'task', { p_exercise: id }), call(T.x, 'task', { p_exercise: id })]); assert.equal(v.id, z.id); clean(v); assert.deepEqual([v.task, v.label, v.total, v.deadline], [id, 'Phát âm, lượt 1', 10, null]);
  const q = qs(v).map((x) => x.id); await call(T.x, 'save', { p_id: v.id, p_answers: { [q[0]]: 'A' } }); assert.deepEqual((await call(T.x, 'task', { p_exercise: id })).answers, { [q[0]]: 'A' }); const o = (await call(T.x, 'overview')).tasks.find((t) => t.id === id); assert.deepEqual([o.session, o.answered], [v.id, 1]); assert.equal((await call(T.x, 'overview')).topics.pronunciation.resume, null);
  assert.equal((await report_(T.a1)).find((r) => r.student_id === T.x.studentId && r.exercise_id === id).status, 'in_progress'); denied(await rpc(T.y.token, 'hp10_resume', { p_id: v.id }));
  const a = key(v, 2); delete a[q[9]]; a[q[9]] = null; const l = await Promise.all([1, 2].map(() => call(T.x, 'submit', { p_id: v.id, p_answers: a }))); assert.equal(new Set(l.map((x) => x.submission_id)).size, 1);
  const s = JSON.parse(sql(`select row_to_json(s) from public.submissions s where id = '${l[0].submission_id}'`)); assert.deepEqual([s.exercise_id, s.assignment_id, s.class_id, +s.correct, s.total, +s.score, s.wrong_count, s.blank_count, s.late, s.mode], [id, T.a1, T.c, 7, 10, 70, 2, 1, false, 'practice']);
  assert.deepEqual(JSON.parse(sql(`select wrong from public.submission_details where submission_id = '${s.id}'`)).map((x) => x.number), [1, 2], 'số câu theo thứ tự trên màn hình');
  const r = await call(T.x, 'result', { p_id: s.id }); assert.deepEqual([r.correct, r.blank, r.task, r.again, r.self], [7, 1, id, true, false]); assert.ok(qs(r).every((x) => x.correct)); assert.equal((await call(T.x, 'overview')).topics.pronunciation.wrong, 2, 'vẫn tính vào tiến độ luyện');
  const row = (await report_(T.a1)).filter((x) => x.exercise_id === id); assert.deepEqual(row.map((x) => [x.status, x.correct]).sort(), [['missing', null], ['submitted', 7]]); assert.equal((await call(w.t2, 'result', { p_id: s.id })).student.name, T.x.name); denied(await rpc(T.y.token, 'hp10_result', { p_id: s.id })); assert.equal(sql('select count(*) from public.sync_jobs'), '0');
  await doTask(T.x, id); const best = (await report_(T.a1)).find((x) => x.student_id === T.x.studentId && x.exercise_id === id); assert.deepEqual([best.correct, best.submissions], [10, 2]);
});
test('32 báo cáo Vào 10: bài chuyên đề có điểm riêng, không lẫn vào điểm thi', async () => {
  const r = await call(w.t2, 'report', { p_class: T.c }); assert.deepEqual([r.subs, r.types], [[], []]); assert.equal(r.sets[T.sets[1].id], 'Phát âm, lượt 1'); const row = r.assignments[0].rows.find((x) => x.s === T.x.studentId && x.e === T.sets[1].id); assert.deepEqual([row.status, row.c, row.n], ['submitted', 10, 10]); assert.equal(r.practice.find((x) => x.s === T.x.studentId && x.t === 'pronunciation').runs, 2);
});
test('33 giữ đáp án tới hạn: tự luyện cùng lượt cũng không xem được, thầy mở thì xem được', async () => {
  ok(await rpc(w.admin.token, 'save_access', { p_class: T.c, p_student: null, p_rules: [{ scope_type: 'course', scope_id: 'vao10', mode: 'open' }] })); const [s] = await call(w.t2, 'make_sets', { p_lots: pickLots(await lots(w.t2, 'cloze'), 'cloze', 1) }), a = await give(w.t2, [s.id], { due_at: tick(1), answers_release: 'after_due' });
  const f = await call(T.x, 'practice', { p_type: 'cloze', p_lot: 1 }); await call(T.x, 'submit', { p_id: f.id, p_answers: key(f) }); const fr = await call(T.x, 'result', { p_id: f.id }); assert.deepEqual([fr.locked, fr.sections], [true, undefined], 'tự luyện trước');
  const t = await doTask(T.x, s.id, 1); assert.equal(t.res.locked, true); assert.equal(ok(await http_('/rest/v1/submission_details?submission_id=eq.' + t.r.submission_id, { token: T.x.token })).length, 0);
  const g = await call(T.x, 'practice', { p_type: 'cloze', p_lot: 2 }); await call(T.x, 'submit', { p_id: g.id, p_answers: {} }); assert.equal((await call(T.x, 'result', { p_id: g.id })).locked, undefined, 'lượt khác không bị khóa');
  ok(await rpc(w.t2.token, 'save_assignment', { p: { id: a, answers_opened: true } })); assert.ok((await call(T.x, 'result', { p_id: t.v.id })).sections); assert.ok((await call(T.x, 'result', { p_id: f.id })).sections);
});
test('34 hết lượt, quá hạn, đóng nhiệm vụ và nộp muộn', async () => {
  const [s] = await call(w.t2, 'make_sets', { p_lots: pickLots(await lots(w.t2, 'dialogue'), 'dialogue', 1) }), a = await give(w.t2, [s.id], { max_attempts: 1, due_at: tick(1), allow_late: false }), t = await doTask(T.y, s.id); denied(await rpc(T.y.token, 'hp10_task', { p_exercise: s.id }), 'hết lượt'); assert.equal((await call(T.y, 'result', { p_id: t.v.id })).again, false);
  const v = await call(T.x, 'task', { p_exercise: s.id }); sql(`update public.assignments set opens_at = now() - interval '2 hours', due_at = now() - interval '1 hour' where id = '${a}'`); const r = await call(T.x, 'submit', { p_id: v.id, p_answers: key(v) }); assert.equal(sql(`select late from public.submissions where id = '${r.submission_id}'`), 't');
  const b = await give(w.t2, [s.id], { student_ids: [T.x.studentId] }); assert.deepEqual((await call(T.y, 'overview')).tasks.filter((z) => z.open && z.id === s.id), []); const n = await call(T.x, 'task', { p_exercise: s.id }); ok(await rpc(w.t2.token, 'save_assignment', { p: { id: b, status: 'closed' } }));
  const c = await give(w.t2, [s.id]); assert.equal((await call(T.x, 'task', { p_exercise: s.id })).id, n.id, 'bài dở được giữ'); const z = await call(T.x, 'submit', { p_id: n.id, p_answers: key(n) }); assert.equal(sql(`select assignment_id from public.submissions where id = '${z.submission_id}'`), c, 'tính cho nhiệm vụ đang mở');
});
test('35 đang thi thì khóa bài chuyên đề; Admin duyệt thêm đề thì bài đã giao giữ nguyên bộ câu', async () => {
  const e = await call(T.x, 'start', { p_exercise: A1 }); denied(await rpc(T.x.token, 'hp10_task', { p_exercise: T.sets[0].id })); await call(T.x, 'submit', { p_id: e.id });
  const ids = () => sql(`select string_agg(question_ids::text, '|' order by exercise_id) from private.hp10_sets`), was = ids(), old = (await lots(w.t2, 'pronunciation'))[0], x = await call(w.admin, 'admin_exam', { p_exercise: A1 }), q = x.content.sections[0].questions[0], fix = (review) => ({ questions: [{ ...q, type: 'pronunciation', correct: correctOf(q.number), explanation: ['Giữ'], review }] });
  await call(w.admin, 'admin_save', { p_exercise: A1, p_base: x.version, p: fix(['Xem lại câu này']) }); assert.equal(ids(), was); denied(await rpc(w.t2.token, 'hp10_make_sets', { p_lots: [{ type: 'pronunciation', lot: 1, sig: old.sig }] }), 'lượt đã xếp lại'); assert.equal((await doTask(T.y, T.sets[1].id)).res.total, 10);
  const [n] = await call(w.t2, 'make_sets', { p_lots: pickLots(await lots(w.t2, 'pronunciation'), 'pronunciation', 1) }); assert.equal(n.title, 'Phát âm, lượt 1 (bản 2)'); await call(w.admin, 'admin_save', { p_exercise: A1, p_base: x.version + 1, p: fix([]) }); await call(w.admin, 'admin_open', { p_exercise: A1, p_open: true });
});
test('36 tắt rồi bật lại phần giao chuyên đề: điểm giữ nguyên', async () => {
  const n = () => sql(`select count(*) || ',' || sum(correct) from public.submissions where exercise_id like 'HP10T%'`), had = n(); await file29('rollback-giao-chuyen-de.sql'); denied(await rpc(w.t2.token, 'hp10_lot_list', { p_type: 'reading' })); assert.deepEqual((await call(T.x, 'overview')).tasks, []); denied(await rpc(T.x.token, 'hp10_task', { p_exercise: T.sets[0].id })); await taken(T.x, A2);
  await file29(GIAO); sql(`update public.exercises set active = true where module_id = 'vao10_cd'`); assert.ok((await call(T.x, 'overview')).tasks.length); assert.equal(n(), had);
});
