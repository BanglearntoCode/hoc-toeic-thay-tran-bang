// Hiển thị và xuất Word bài IELTS Writing, dùng chung cho học sinh và giáo viên.
import { h, sb, download, chip, dt } from './ui.js?v=20261225b';
import { writingDocx, docxName, rowsOf } from '../lib/writing-docx.mjs?v=20261222t';
export const CRIT = (task) => [['task', task === 'task-1' ? 'Task Achievement' : 'Task Response'], ['coherence', 'Coherence and Cohesion'], ['lexical', 'Lexical Resource'], ['grammar', 'Grammatical Range and Accuracy']];
export const mark = (s) => String(s || '').split(/\*\*(.+?)\*\*/gs).map((x, i) => i % 2 ? h('b', { style: 'color:#C90012' }, x) : x);
const vn = (x) => x == null ? 'Chưa có' : Number(x).toFixed(1).replace('.', ',');
export function writingView({ w, content: c }) {
  const { list, loose } = rowsOf(w.essay, c.corrections), li = (l) => h('ul', {}, l.map((x) => h('li', {}, mark(typeof x === 'string' ? x : [x.word, x.meaning_vi, x.example].filter(Boolean).join(': ')))));
  return h('div', { class: 'stack' }, h('div', { class: 'cards' }, h('div', { class: 'stat' }, h('b', {}, vn(c.scores?.overall)), h('span', {}, 'Band ước tính của bài')), CRIT(w.task).map(([k, t]) => h('div', { class: 'stat' }, h('b', {}, vn(c.scores?.[k])), h('span', {}, t)))),
    c.overall_vi ? h('p', { class: 'pre' }, mark(c.overall_vi)) : null, h('h2', {}, 'Chữa từng câu'), h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Câu của em', 'Nhận xét', 'Câu mẫu'].map((t) => h('th', {}, t)))), h('tbody', {}, list.map((s) => h('tr', {}, h('td', {}, s.text), h('td', {}, s.own.length ? s.own.map((k) => h('p', {}, k.category ? h('b', {}, k.category + ': ') : '', mark(k.reason_vi))) : s.covered ? 'Xem câu phía trên.' : 'Câu này không có lỗi cần sửa.'), h('td', {}, s.own.map((k) => h('p', {}, mark(k.corrected)))))), loose.map((k) => h('tr', {}, h('td', {}, k.original), h('td', {}, mark(k.reason_vi)), h('td', {}, mark(k.corrected))))))),
    c.upgraded_essay ? [h('h2', {}, 'Bài tham khảo'), h('div', { class: 'card pre' }, mark(c.upgraded_essay))] : null, [['strengths', 'Điểm mạnh'], ['improvements', 'Cần cải thiện'], ['error_repair', 'Lỗi quan trọng nhất'], ['structures', 'Cấu trúc nên học lại'], ['vocabulary', 'Từ vựng cần ghi nhớ']].filter(([k]) => c[k]?.length).map(([k, t]) => [h('h2', {}, t), li(c[k])]), c.next_task ? h('p', {}, h('b', {}, 'Nhiệm vụ tiếp theo: '), mark(c.next_task)) : null);
}
async function picture(path) {
  if (!path) return null; const r = await sb.storage.from('lms-media').createSignedUrl(path, 300); if (r.error) return null;
  const im = await createImageBitmap(await (await fetch(r.data.signedUrl)).blob()), k = Math.min(1, 1400 / im.width), cv = h('canvas', { width: Math.round(im.width * k), height: Math.round(im.height * k) }), g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
  return { bytes: new Uint8Array(await (await new Promise((ok) => cv.toBlob(ok, 'image/png'))).arrayBuffer()), type: 'image/png', w: cv.width, h: cv.height };
}
export async function writingFile({ sub, w, content, student, class_name, title, approved }) {
  const d = { class_name, student_code: student.code, student_name: student.name || student.full_name, task: w.task, title, exercise: sub.exercise_id, attempt: sub.attempt_no, submitted_at: sub.submitted_at, word_count: w.word_count, prompt: w.prompt, essay: w.essay, content, approved, target: 'Band 5.5–6.0', image: await picture(w.image_path) };
  return { name: docxName(d), blob: await writingDocx(d) };
}
export async function downloadWriting(info) { const f = await writingFile(info); download(f.name, f.blob); return f.name; }
