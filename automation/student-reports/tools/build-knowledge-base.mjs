#!/usr/bin/env node
/**
 * Tạo database/writing_knowledge_base.json TỪ HỌC LIỆU CÓ THẬT của khóa Writing trên website:
 *   - ielts/writing/data/structures.json  (khung cấu trúc từng câu của Introduction / Body 1 / Body 2 / Conclusion)
 *   - ielts/writing/data/catalog.json     (20 đề Task 2, bài mẫu, từ vựng/ý tưởng của các đề có "guide")
 * Mỗi cấu trúc ghi rõ source_reference (vị trí trong structures.json) và ví dụ NGUYÊN VĂN trích từ bài mẫu (kèm mã đề).
 * Không thêm cấu trúc ngoài khóa học. Phần học liệu chưa có được liệt kê trong "missing_materials".
 *
 * Chạy: node automation/student-reports/tools/build-knowledge-base.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const structures = JSON.parse(readFileSync(join(repo, 'ielts/writing/data/structures.json'), 'utf8'));
const catalog = JSON.parse(readFileSync(join(repo, 'ielts/writing/data/catalog.json'), 'utf8'));
const lessons = catalog.tasks.find((t) => t.id === 'task-2').lessons;

/** Danh sách cấu trúc – mỗi mục trỏ về đúng dòng trong structures.json. meaning_vi là nghĩa của chính cấu trúc đó. */
const CURATED = [
  { id: 'W-INTRO-01', ref: ['intro', 0], paragraph_type: 'INTRODUCTION', difficulty: 'basic',
    structure: 'N + has changed / transformed / improved + greatly / significantly / considerably + in recent years / in modern societies / in today’s world',
    meaning_vi: 'N đã thay đổi / cải thiện đáng kể trong những năm gần đây (thì hiện tại hoàn thành).',
    usage: 'Câu 1 mở bài: giới thiệu bối cảnh chủ đề.', re: /\b(has|have) (changed|transformed|improved|evolved|grown|become)\b.*\b(in recent years|in modern societ|in today)/i },
  { id: 'W-INTRO-02', ref: ['intro', 1], paragraph_type: 'INTRODUCTION', difficulty: 'basic',
    structure: 'It is often argued that + paraphrase đề bài', meaning_vi: 'Người ta thường cho rằng …',
    usage: 'Câu 2 mở bài: viết lại (paraphrase) đề bài.', re: /It is often argued that/i },
  { id: 'W-INTRO-03', ref: ['intro', 2], paragraph_type: 'INTRODUCTION', difficulty: 'intermediate',
    structure: 'While A, I believe / claim / think / contend / support … that + mệnh đề', meaning_vi: 'Mặc dù A, tôi tin rằng …',
    usage: 'Câu 3 mở bài: nêu quan điểm (thesis).', re: /^While\b/i },
  { id: 'W-INTRO-04', ref: ['intro', 2], paragraph_type: 'INTRODUCTION', difficulty: 'intermediate',
    structure: 'play a/an + adj (important / crucial / vital / significant / pivotal …) + role + in + N/V-ing', meaning_vi: 'đóng vai trò … trong …',
    usage: 'Thường dùng trong câu nêu quan điểm ở mở bài.', re: /\bplays? an? [a-z]+ role\b/i },
  { id: 'W-B1-01', ref: ['body1', 0], paragraph_type: 'BODY_1', difficulty: 'basic',
    structure: 'Câu luận điểm thẳng: S + offer / bring + numerous / many + advantages', meaning_vi: 'S mang lại nhiều lợi ích.',
    usage: 'Câu 1 thân bài 1: nêu thẳng luận điểm.', re: /\b(brings?|offers?) (many|numerous|several) (advantages|benefits)/i },
  { id: 'W-B1-02', ref: ['body1', 1], paragraph_type: 'BODY_1', difficulty: 'advanced',
    structure: 'Not only does + S + V, but it/they also + V (đảo ngữ)', meaning_vi: 'Không những … mà còn …',
    usage: 'Câu 2 thân bài 1: diễn giải, giải thích luận điểm.', re: /\bNot only (does|do|did|is|are|can|will)\b/i },
  { id: 'W-B1-03', ref: ['body1', 2], paragraph_type: 'BODY_1', difficulty: 'advanced',
    structure: 'Rarely / Seldom do people deny that + mệnh đề', meaning_vi: 'Hiếm ai phủ nhận rằng …',
    usage: 'Câu 3–5 thân bài 1 (có thể đổi thứ tự): khẳng định một thực tế.', re: /\b(Rarely|Seldom) do\b/i },
  { id: 'W-B1-04', ref: ['body1', 2], paragraph_type: 'BODY_1', difficulty: 'intermediate',
    structure: 'For example, + mệnh đề, thereby + V-ing', meaning_vi: 'Ví dụ, …, nhờ đó …',
    usage: 'Câu ví dụ trong thân bài 1.', re: /\bthereby [a-z]+ing\b/i },
  { id: 'W-B1-05', ref: ['body1', 2], paragraph_type: 'BODY_1', difficulty: 'intermediate',
    structure: 'In addition / Additionally / Moreover / Furthermore, + mệnh đề (có thể dùng câu điều kiện)', meaning_vi: 'Ngoài ra, …',
    usage: 'Câu mở rộng trong thân bài 1.', re: /^(In addition|Additionally|Moreover|Furthermore),/i },
  { id: 'W-B2-01', ref: ['body2', 0], paragraph_type: 'BODY_2', difficulty: 'basic',
    structure: 'Câu luận điểm (topic sentence) của thân bài 2, ví dụ: On the other hand, + luận điểm', meaning_vi: 'Mặt khác, …',
    usage: 'Câu 1 thân bài 2.', re: /^On the other hand,/i },
  { id: 'W-B2-02', ref: ['body2', 1], paragraph_type: 'BODY_2', difficulty: 'intermediate',
    structure: 'It is + adj (essential = necessary …) + that + S + V (nguyên mẫu)', meaning_vi: 'Điều cần thiết là …',
    usage: 'Câu 2 thân bài 2: diễn giải – giải thích.', re: /\bIt is (essential|necessary|vital|crucial|important|imperative) that\b/i },
  { id: 'W-B2-03', ref: ['body2', 2], paragraph_type: 'BODY_2', difficulty: 'intermediate',
    structure: 'The more + S + V, the more / adj-er + S + V (so sánh càng … càng …)', meaning_vi: 'Càng … thì càng …',
    usage: 'Câu 3 thân bài 2: diễn giải – giải thích.', re: /\bThe (more|less|[a-z]+er)\b[^,]*, the (more|less|[a-z]+er)\b/i },
  { id: 'W-B2-04', ref: ['body2', 3], paragraph_type: 'BODY_2', difficulty: 'advanced',
    structure: 'Câu điều kiện loại 2 / loại 3 / hỗn hợp: If + S + had + V3, S + would have + V3', meaning_vi: 'Nếu … thì đã …',
    usage: 'Câu 4 thân bài 2: ví dụ / thực tế.', re: /\b[Ii]f\b[^,]*\bhad\b[^,]*,[^.]*\bwould\b/ },
  { id: 'W-B2-05', ref: ['body2', 3], paragraph_type: 'BODY_2', difficulty: 'advanced',
    structure: 'mệnh đề, which is widely considered + N', meaning_vi: '…, điều được nhiều người xem là …',
    usage: 'Dùng kèm câu ví dụ (mệnh đề quan hệ không xác định).', re: /\bwhich is widely considered\b/i },
  { id: 'W-B2-06', ref: ['body2', 4], paragraph_type: 'BODY_2', difficulty: 'advanced',
    structure: 'In addition / Additionally / Moreover / Furthermore + mệnh đề dùng not only … but also', meaning_vi: 'Ngoài ra, không những … mà còn …',
    usage: 'Câu 5 thân bài 2: câu mở rộng.', re: /^(Moreover|In addition|Furthermore|Additionally),? not only\b/i },
  { id: 'W-C-01', ref: ['conclusion', 0], paragraph_type: 'CONCLUSION', difficulty: 'basic',
    structure: 'In conclusion / To sum up / To conclude, + tóm tắt', meaning_vi: 'Tóm lại, …',
    usage: 'Câu 1 kết bài.', re: /^(In conclusion|To sum up|To conclude)\b/i },
  { id: 'W-C-02', ref: ['conclusion', 1], paragraph_type: 'CONCLUSION', difficulty: 'intermediate',
    structure: 'Without + N, S + cannot / would not + V', meaning_vi: 'Nếu không có …, … sẽ không …',
    usage: 'Câu 2 kết bài.', re: /^Without\b/i },
  { id: 'W-C-03', ref: ['conclusion', 2], paragraph_type: 'CONCLUSION', difficulty: 'intermediate',
    structure: 'Therefore, I believe (that) B should … to …', meaning_vi: 'Vì vậy, tôi tin rằng B nên … để …',
    usage: 'Câu 3 kết bài (theo ghi chú khóa học: "Nếu không có sự kết hợp của cả 2, A sẽ làm sao đó. Vì vậy, tôi tin rằng B nên... để...").', re: /^Therefore,/i }
];

function sentences(p) { return p.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) || []; }

const kb = {
  version: 1,
  generated_from: ['ielts/writing/data/structures.json', 'ielts/writing/data/catalog.json'],
  note: 'Chỉ gồm cấu trúc có trong học liệu khóa IELTS Writing Task 2 của website. Ví dụ được trích nguyên văn từ bài mẫu (reference) của từng đề.',
  structures: [],
  topics: [],
  topic_vocabulary: {},
  missing_materials: []
};

for (const c of CURATED) {
  const row = structures[c.ref[0]][c.ref[1]];
  if (!row) throw new Error('Không có dòng ' + c.ref.join('#'));
  const examples = [];
  for (const l of lessons) {
    if (!l.model) continue;
    l.model.paragraphs.forEach((p) => sentences(p).forEach((s) => { if (c.re.test(s) && examples.length < 4) examples.push({ text: s, lesson_id: l.id }); }));
  }
  kb.structures.push({
    structure_id: c.id, structure: c.structure, meaning_vi: c.meaning_vi, usage: c.usage,
    example: examples[0] ? examples[0].text : (row[2] || row[1] || '').split('\n')[0],
    more_examples: examples.slice(1), topic: 'ALL', paragraph_type: c.paragraph_type, difficulty: c.difficulty,
    source_reference: 'ielts/writing/data/structures.json#' + c.ref[0] + '[' + c.ref[1] + ']',
    source_text: row.filter(Boolean).join(' | ').replace(/\s+/g, ' ').trim(),
    example_source: examples[0] ? 'ielts/writing/data/catalog.json#' + examples[0].lesson_id + '.model' : 'structures.json'
  });
}

for (const l of lessons) {
  kb.topics.push({ topic_id: l.id, number: l.number, title: l.title, category: l.topic, question_type: l.type, prompt: l.prompt,
    has_model_essay: !!l.model, model_words: l.model ? l.model.words : null, has_guide: !!l.guide });
  if (l.guide && Array.isArray(l.guide.vocabulary)) {
    kb.topic_vocabulary[l.id] = l.guide.vocabulary.map((v) => ({ entry: v, source_reference: 'ielts/writing/data/catalog.json#' + l.id + '.guide.vocabulary' }));
  }
}

const withVocab = Object.keys(kb.topic_vocabulary);
kb.missing_materials = [
  'Từ vựng / collocation theo chủ đề: website chỉ có danh sách từ vựng cho ' + withVocab.length + '/20 đề (' + withVocab.join(', ') + '). Các đề còn lại chưa có danh sách collocation riêng.',
  'Phương pháp phân tích đề, cách phát triển luận điểm và cách đưa ví dụ: chỉ có ở dạng khung câu trong structures.json và gợi ý ý tưởng ở các đề có "guide"; chưa có tài liệu lý thuyết riêng.',
  'IELTS Writing Task 1: khóa học chưa mở (catalog task-1 = coming_soon), chưa có cấu trúc, biểu đồ hay bài mẫu.',
  'Cấu trúc ngữ pháp từ khóa 25 chuyên đề / 12 thì không được gắn nhãn là "cấu trúc Writing"; có thể dùng khi giải thích lỗi ngữ pháp nhưng không ghi course_structures_used.'
];

writeFileSync(join(here, '..', 'database', 'writing_knowledge_base.json'), JSON.stringify(kb, null, 2) + '\n');
console.log('writing_knowledge_base.json: ' + kb.structures.length + ' cấu trúc, ' + kb.topics.length + ' đề, từ vựng ' + withVocab.length + ' đề. Ví dụ thiếu: ' +
  kb.structures.filter((s) => !s.more_examples.length && s.example_source === 'structures.json').map((s) => s.structure_id).join(', '));
