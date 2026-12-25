// Dựng hệ thống thử (database, Auth, website) với dữ liệu giả rồi giữ chạy, để mở bằng trình duyệt hoặc chạy ui.test.mjs.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { start, SITE, SERVICE, http_, rpc } from './gateway.mjs';
import { seedContent, seedPeople, user, PASS } from './seed.mjs';
import { writeFixture } from './hp10-fixture.mjs';
import { readPackage, pushPackage } from '../../tools/lms/hp10-package.mjs';
execFileSync('bash', [new URL('./stack.sh', import.meta.url).pathname], { stdio: 'ignore' });
await start(); await seedContent(); const w = await seedPeople();
// Vài bài nộp mẫu để trang quản lý có dữ liệu: 3 học sinh làm Buổi 1, 1 bài viết, 1 nhiệm vụ.
const A = (t, fn, a) => rpc(t, fn, a).then((r) => { if (r.status >= 300) throw new Error(fn + JSON.stringify(r.data)); return r.data; });
await A(w.t1.token, 'save_assignment', { p: { class_id: w.c1, title: 'Bài về nhà Buổi 01', exercise_ids: ['gr:B02', 'P5_T03'], due_at: new Date(Date.now() + 864e5).toISOString() } });
const A2 = async (t, b) => { const r = await http_('/functions/v1/submit', { token: t, body: { action: 'submit', ...b } }); if (r.status !== 200) throw new Error(JSON.stringify(r.data)); };
const q = JSON.parse(readFileSync(new URL('../../data/KHOA_NGU_PHAP_25_BUOI/Buoi_02_On_HTD_HTTD_QKD_HTHT/de_bai.json', import.meta.url), 'utf8')).questions, of = (t) => q.filter((x) => x.type === t).slice(0, 10);
const say = ['She goes to school every day.', 'She goes to school every day.', 'She go to school everyday.'];
for (const [i, s] of ['s1', 's2', 's3'].entries()) await A2(w.students[s].token, { exercise_id: 'gr:B02', client_id: 'mau-' + s + '-0001', duration: 900, answers: { format: 'de30', items: [...of('multiple_choice').map((x, k) => ({ id: x.id, answer: k < 5 + i * 2 ? 'A' : 'B' })), ...of('fill_blank').map((x, k) => ({ id: x.id, answer: k % 2 ? 'dap an gia' : 'sai' })), ...of('translation').map((x, k) => ({ id: x.id, answer: k < 4 ? say[(i + k) % 3] : '' }))] } });
await A2(w.students.s4.token, { exercise_id: 'wt2-02', client_id: 'mau-s4-0001', duration: 2100, answers: { essay: 'Nowadays, many people thinks that education is very important. I am agree with this idea because it help us a lot.\n\nFirst of all, students can learn many new thing at school. For example, they learn how to work with other people.\n\nIn conclusion, goverment should spend more money on education.' } });
// Khóa ôn thi vào 10: đề giả và 4 học sinh trong lớp chung. HP10_DIR trỏ tới gói khác thì nhập gói đó.
await pushPackage(readPackage(process.env.HP10_DIR || writeFixture()).rows, (f, a) => A(SERVICE, f, a), { dry: false }); w.vao10 = await A(w.admin.token, 'hp10_link_class', {});
for (const i of [1, 2, 3, 4]) { const u = w.students['v' + i] = await user('Vào Mười ' + i, `vao10-${i}@test.invalid`); u.studentId = await A(w.admin.token, 'save_student', { p: { full_name: u.name } }); const c = await A(w.admin.token, 'create_code', { p_student: u.studentId, p_grants: [{ class_id: w.vao10 }] }); await A(u.token, 'activate_code', { p_code: c.code }); }
writeFileSync(process.env.WORLD || '/tmp/lms-world.json', JSON.stringify({ ...w, pass: PASS, site: SITE + '/' }));
console.log('Sẵn sàng: ' + SITE);
