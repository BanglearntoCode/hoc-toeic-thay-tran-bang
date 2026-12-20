// Kiểm tra học liệu IELTS Writing Task 2: node tools/kiem_tra_writing.mjs
// 20 ID duy nhất wt2-01…wt2-20, number 1–20 đúng thứ tự, đủ đề, 80 đoạn mẫu, kiểu dữ liệu, số từ bài mẫu.
// Chỉ đọc, không sửa dữ liệu. Thoát mã 1 nếu có lỗi.
import { readFileSync } from 'node:fs';
import { countWords } from '../ielts/writing/js/words.mjs';

const file = new URL('../ielts/writing/data/catalog.json', import.meta.url);
const d = JSON.parse(readFileSync(file, 'utf8'));
const errors = [], notes = [];
const str = (v) => typeof v === 'string' && v.trim() !== '';
const task = (d.tasks || []).find((t) => t && t.id === 'task-2');
if (!task || !Array.isArray(task.lessons)) { console.error('Thiếu task-2.lessons'); process.exit(1); }
const L = task.lessons;
if (L.length !== 20) errors.push(`Cần 20 đề, có ${L.length}`);
const ids = new Set(), nums = new Set();
let paras = 0;
L.forEach((l, i) => {
  const want = 'wt2-' + String(i + 1).padStart(2, '0');
  if (l.id !== want) errors.push(`Vị trí ${i + 1}: id ${l.id}, cần ${want}`);
  if (l.number !== i + 1) errors.push(`${l.id}: number ${l.number}, cần ${i + 1}`);
  if (ids.has(l.id)) errors.push(`Trùng id ${l.id}`); ids.add(l.id);
  if (nums.has(l.number)) errors.push(`Trùng number ${l.number}`); nums.add(l.number);
  for (const k of ['title', 'topic', 'type', 'prompt', 'source']) if (!str(l[k])) errors.push(`${l.id}: thiếu/rỗng ${k}`);
  if (!Array.isArray(l.tags)) errors.push(`${l.id}: tags phải là mảng`);
  const m = l.model;
  if (!m || !Array.isArray(m.paragraphs) || m.paragraphs.length !== 4 || !m.paragraphs.every(str)) errors.push(`${l.id}: bài mẫu phải có đúng 4 đoạn không rỗng`);
  else {
    paras += 4;
    const n = countWords(m.paragraphs.join('\n'));
    if (!Number.isInteger(m.words)) errors.push(`${l.id}: model.words không phải số nguyên`);
    else if (Math.abs(n - m.words) > 3) notes.push(`${l.id}: model.words=${m.words}, đếm lại=${n}`);
    if (m.words < 250) notes.push(`${l.id}: bài tham khảo ${m.words} từ (dưới 250, giao diện ghi chú rõ)`);
  }
  if (l.teacherReview) notes.push(`${l.id}: teacherReview (KHÔNG hiện cho học sinh): ${l.teacherReview}`);
  if (l.guide && !(Array.isArray(l.guide.vocabulary) && Array.isArray(l.guide.ideas))) errors.push(`${l.id}: guide phải có vocabulary[] và ideas[]`);
});
if (paras !== 80) errors.push(`Cần 80 đoạn mẫu, có ${paras}`);
const prompts = new Set(L.map((l) => l.prompt));
if (prompts.size !== L.length) errors.push('Có đề bị trùng nội dung');
console.log(`Task 2: ${L.length} đề · ${ids.size} id duy nhất · ${paras} đoạn mẫu · ${prompts.size} đề khác nhau`);
notes.forEach((n) => console.log('  Ghi chú: ' + n));
if (errors.length) { errors.forEach((e) => console.error('  LỖI: ' + e)); process.exit(1); }
console.log('OK: dữ liệu hợp lệ.');
