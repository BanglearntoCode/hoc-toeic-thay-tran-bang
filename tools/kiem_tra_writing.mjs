// Kiểm tra học liệu IELTS Writing Task 2: node tools/kiem_tra_writing.mjs
// 20 ID duy nhất wt2-01…wt2-20, number 1–20 đúng thứ tự, đủ đề, 80 đoạn mẫu, kiểu dữ liệu, số từ bài mẫu,
// khung 9 cấu trúc mỗi đề (180 mục, đủ 4 section, example nằm nguyên văn trong đoạn tương ứng, có Besides/When/Although ở thân bài).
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
let paras = 0, structs = 0;
const SECT = { intro: 0, body1: 1, body2: 2, conclusion: 3 };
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
    const ws = m.paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
    if (Number.isInteger(m.words) && ws !== m.words) errors.push(`${l.id}: model.words=${m.words}, tách khoảng trắng=${ws}`);
    if (m.words < 250) notes.push(`${l.id}: bài tham khảo ${m.words} từ (dưới 250, giao diện ghi chú rõ)`);
  }
  const S = l.structures;
  if (!Array.isArray(S) || S.length !== 9) errors.push(`${l.id}: structures phải có đúng 9 mục (có ${Array.isArray(S) ? S.length : 'không phải mảng'})`);
  else {
    structs += S.length;
    const seen = new Set();
    S.forEach((x, k) => {
      const at = `${l.id}: structures[${k}]`;
      for (const f of ['section', 'formula', 'purpose', 'example']) if (!x || !str(x[f])) errors.push(`${at}: thiếu/rỗng ${f}`);
      if (!x || !(x.section in SECT)) { errors.push(`${at}: section lạ ${x && x.section}`); return; }
      seen.add(x.section);
      const para = m && Array.isArray(m.paragraphs) ? m.paragraphs[SECT[x.section]] : '';
      if (str(x.example) && !(typeof para === 'string' && para.includes(x.example))) errors.push(`${at}: example không nằm nguyên văn trong đoạn ${x.section}`);
    });
    if (seen.size !== 4) errors.push(`${l.id}: structures thiếu section (có ${[...seen].join(', ')})`);
    for (const kw of ['Besides', 'When', 'Although']) {
      if (!S.some((x) => x && (x.section === 'body1' || x.section === 'body2') && new RegExp('^' + kw + '\\b').test(String(x.formula).trim())))
        errors.push(`${l.id}: thiếu cấu trúc ${kw} ở thân bài`);
    }
  }
  if (l.teacherReview) notes.push(`${l.id}: teacherReview (KHÔNG hiện cho học sinh): ${l.teacherReview}`);
  if (l.guide && !(Array.isArray(l.guide.vocabulary) && Array.isArray(l.guide.ideas))) errors.push(`${l.id}: guide phải có vocabulary[] và ideas[]`);
});
if (paras !== 80) errors.push(`Cần 80 đoạn mẫu, có ${paras}`);
if (structs !== 180) errors.push(`Cần 180 mục cấu trúc, có ${structs}`);
const prompts = new Set(L.map((l) => l.prompt));
if (prompts.size !== L.length) errors.push('Có đề bị trùng nội dung');
console.log(`Task 2: ${L.length} đề · ${ids.size} id duy nhất · ${paras} đoạn mẫu · ${structs} mục cấu trúc · ${prompts.size} đề khác nhau`);
notes.forEach((n) => console.log('  Ghi chú: ' + n));
if (errors.length) { errors.forEach((e) => console.error('  LỖI: ' + e)); process.exit(1); }
console.log('OK: dữ liệu hợp lệ.');
