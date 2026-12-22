// Tạo nhánh Vocabulary v3 cho Passage 1 Cambridge 15–20 (adapter cho định dạng "vocabulary" nằm sẵn trong file bài).
//   node tools/tao_tu_vung_p1_cambridge.mjs
// Ghi ielts/data/vocabulary-p1c/index.json và dictionary.json (KHÔNG đụng dictionary/bộ từ cũ của Passage 1, 2, 3).
// Không chép câu nguồn, offset, review…: index trỏ thẳng tới file bài Passage 1 (format "reading-embedded"); trình duyệt
// đọc mảng vocabulary của bài và đổi sang item v3 khi tải (ielts/js/vocab/data.js). Quiz được tạo trong trình duyệt.
// wordId = id thẻ của gói (ví dụ ielts-r-p1-c15-t1-v01) nên tiến độ học lưu theo học sinh + id thẻ, không lẫn với từ cũ.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P1 = join(ROOT, 'ielts/data/reading/passage-1');
const OUT = join(ROOT, 'ielts/data/vocabulary-p1c');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

const idx = read(join(P1, 'index.json'));
const lessons = [], dict = {};
for (const e of idx.lessons) {
  if (!(Number.isInteger(e.book) && Number.isInteger(e.test))) continue;      // chỉ bài Cambridge; 8 bài cũ đã có bộ từ riêng
  const l = read(join(P1, e.file));
  if (!Array.isArray(l.vocabulary) || !l.vocabulary.length) continue;
  for (const v of l.vocabulary) {
    if (!v.id || !v.term || !v.meaningVi) throw new Error(`${e.id}: thẻ thiếu id / term / meaningVi`);
    if (dict[v.id]) throw new Error(`Trùng id thẻ ${v.id}`);
    const para = l.paragraphs.find((p) => p.id === v.paragraphId);
    if (!para || para.text.slice(v.offset, v.offset + v.surfaceForm.length) !== v.surfaceForm) throw new Error(`${v.id}: offset không khớp văn bản`);
    dict[v.id] = {
      id: v.id, lemma: v.term, pos: v.pos || '', meaningVi: v.meaningVi, definitionEn: v.meaningEn || '', ipaGB: v.ipaGB || '',
      levelEstimate: '', collocations: [], wordFamily: [], antonyms: [], topics: [],
      audio: { mode: 'speechSynthesis', lang: 'en-GB', text: v.term },
    };
  }
  lessons.push({ lessonId: e.id, title: e.title, topic: `Cambridge ${e.book} · Test ${e.test}`, format: 'reading-embedded',
    lesson: relative(OUT, join(P1, e.file)).split('\\').join('/'), quiz: null, count: l.vocabulary.length });
}
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'index.json'), JSON.stringify({
  version: 3, readingSchemaVersion: 2,
  note: 'Nhánh từ vựng Passage 1 Cambridge 15–20: bộ từ đọc từ mảng vocabulary của file bài (format reading-embedded), quiz tạo trong trình duyệt. Tạo bằng tools/tao_tu_vung_p1_cambridge.mjs.',
  dictionary: 'dictionary.json', config: '../vocabulary/config.json', lessons,
}, null, 2) + '\n');
writeFileSync(join(OUT, 'dictionary.json'), JSON.stringify(dict) + '\n');
console.log(`Nhánh vocabulary-p1c: ${lessons.length} bài, ${Object.keys(dict).length} thẻ.`);
