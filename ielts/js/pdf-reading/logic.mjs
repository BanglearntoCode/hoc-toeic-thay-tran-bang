// Logic thuần cho IELTS Reading Passage 2 / Passage 3 (renderMode "pdf", schemaVersion 3).
// Không DOM, không lưu trữ, không mạng: kiểm thử được bằng Node.
// Chấm điểm luôn gọi grade(lesson, answers) của gói (./grading.mjs); file này chỉ chuyển đổi kết quả để hiển thị/lưu.
import { grade } from './grading.mjs';

export const PDF_SCHEMA = 3;
export const isBlank = (v) => !String(v ?? '').trim();
export const isPair = (g) => Array.isArray(g.unorderedAnswers) && g.unorderedAnswers.length > 0;
export const CHIP_MAX = 8; // tối đa 8 phương án thì hiện nút chọn, nhiều hơn thì dùng ô chọn (select)

/** Phương án của một câu: ưu tiên options của câu, nếu không có dùng options của nhóm. Rỗng → ô nhập chữ. */
export const optionsOf = (g, q) => (q && Array.isArray(q.options) && q.options.length ? q.options : (Array.isArray(g.options) ? g.options : []));

/** Kiểu ô trả lời của nhóm: 'pair' (chọn hai), 'chips' (radio), 'select', 'text'. */
export function controlKind(g, q) {
  if (isPair(g)) return 'pair';
  const o = optionsOf(g, q);
  if (!o.length) return 'text';
  return o.length <= CHIP_MAX ? 'chips' : 'select';
}

const WORDS = ['', 'ONE WORD', 'TWO WORDS', 'THREE WORDS', 'FOUR WORDS', 'FIVE WORDS'];
/** Nhắc giới hạn từ cho câu điền (chỉ nhắc, không chặn: bộ chấm của gói quyết định). */
export function wordHint(g) {
  if (isPair(g)) return 'Chọn HAI chữ cái (không cần đúng thứ tự).';
  if (optionsOf(g).length) return '';
  const n = Number(g.maxWords) || 0;
  const vi = n ? `Tối đa ${n} từ` : 'Điền từ trong bài đọc';
  const en = n ? (n === 1 ? 'ONE WORD ONLY' : `NO MORE THAN ${WORDS[n] || n + ' WORDS'}`) : '';
  return `${vi}${g.allowNumber ? ' và/hoặc một số' : ''}${en ? ` (${en}${g.allowNumber ? ' AND/OR A NUMBER' : ''})` : ''}. Xem đúng yêu cầu trên đề PDF.`;
}

/**
 * Chọn/bỏ một mã trong nhóm chọn hai. order là các mã đã chọn theo thứ tự chọn (tối đa 2).
 * Trả về { order, rejected } — rejected=true khi đã đủ hai mã mà chọn thêm.
 */
export function togglePair(order, code, checked) {
  const cur = (order || []).filter((x) => !isBlank(x));
  if (checked) {
    if (cur.includes(code)) return { order: cur, rejected: false };
    if (cur.length >= 2) return { order: cur, rejected: true };
    return { order: [...cur, code], rejected: false };
  }
  return { order: cur.filter((x) => x !== code), rejected: false };
}
/** Ghi thứ tự chọn vào hai ID câu theo thứ tự của nhóm. */
export function pairAnswers(g, order) {
  const out = {};
  g.questions.forEach((q, i) => { out[q.id] = order[i] || ''; });
  return out;
}
export const pairOrder = (g, answers) => g.questions.map((q) => answers[q.id]).filter((x) => !isBlank(x));

/** Kết quả lưu cho một lần nộp: luôn chấm bằng grade() của gói. */
export function toResult(lesson, answers) {
  const r = grade(lesson, answers);
  const typeOf = {};
  for (const g of lesson.questionGroups) for (const q of g.questions) typeOf[q.id] = g.type;
  const rows = r.results.map((x) => ({ id: x.id, number: x.number, type: typeOf[x.id], status: x.correct ? 'correct' : x.blank ? 'blank' : 'incorrect' }))
    .sort((a, b) => a.number - b.number);
  const blank = rows.filter((x) => x.status === 'blank').length;
  return { rows, correct: r.correct, total: r.total, blank, wrong: r.total - r.correct - blank, missed: r.missed };
}

/**
 * Chữa một nhóm chọn hai theo CẶP, không theo vị trí: mỗi mã chuẩn (acceptedAnswers[0] của từng câu)
 * đi cùng lời giải của chính câu đó; đánh dấu em có chọn mã đó không. Mã em chọn mà không thuộc đáp án → extra.
 */
export function pairReview(g, answers) {
  const norm = (x) => String(x ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  const picked = g.questions.map((q) => answers[q.id]).filter((x) => !isBlank(x));
  const pool = picked.map(norm);
  const canon = g.questions.map((q) => {
    const code = q.acceptedAnswers[0];
    const i = pool.indexOf(norm(code));
    if (i >= 0) pool.splice(i, 1);
    return { code, question: q, picked: i >= 0 };
  });
  // pool còn lại = các mã em chọn nhưng không thuộc đáp án (hoặc chọn trùng)
  const extra = picked.filter((p) => { const i = pool.indexOf(norm(p)); if (i < 0) return false; pool.splice(i, 1); return true; });
  return { picked, canon, extra, correct: canon.filter((c) => c.picked).length };
}

/** Các trang PDF (1-based) hợp lệ của bài. */
export function pagesOf(lesson) {
  const n = Number(lesson.pageCount) || 0;
  const ok = (p) => Number.isInteger(p) && p >= 1 && (!n || p <= n);
  return { reading: (lesson.readingPages || []).filter(ok), questions: (lesson.questionPages || []).filter(ok), all: Array.from({ length: n }, (_, i) => i + 1) };
}

/** Kiểm tra bài schemaVersion 3 (renderMode pdf). Ném Error với thông điệp tiếng Việt. */
export function validatePdfLesson(d, meta) {
  const need = (c, m) => { if (!c) throw new Error('Dữ liệu không hợp lệ: ' + m); };
  need(d && d.schemaVersion === PDF_SCHEMA, `schemaVersion của bài phải là ${PDF_SCHEMA}.`);
  need(d.id === meta.id, 'id bài không khớp danh mục.');
  need(d.renderMode === 'pdf' && typeof d.pdf === 'string' && d.pdf, 'thiếu PDF của đề.');
  need(Array.isArray(d.readingPages) && d.readingPages.length, 'thiếu readingPages.');
  need(Array.isArray(d.questionPages) && d.questionPages.length, 'thiếu questionPages.');
  need(Array.isArray(d.questionGroups) && d.questionGroups.length, 'thiếu questionGroups.');
  const ids = new Set(), nums = [];
  for (const g of d.questionGroups) {
    need(Array.isArray(g.questions) && g.questions.length, `nhóm ${g.id} không có câu hỏi.`);
    need(d.questionPages.includes(g.startPage), `nhóm ${g.id} có startPage ngoài questionPages.`);
    need(Array.isArray(g.unorderedAnswers), `nhóm ${g.id} thiếu unorderedAnswers.`);
    for (const q of g.questions) {
      need(q.id && !ids.has(q.id), `id câu trùng hoặc thiếu (${q.id}).`); ids.add(q.id);
      need(Number.isInteger(q.number), `câu ${q.id} thiếu number.`); nums.push(q.number);
      need(Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length, `câu ${q.number} thiếu acceptedAnswers.`);
    }
  }
  need(!meta.questionCount || meta.questionCount === ids.size, 'số câu không khớp danh mục.');
  const sorted = [...nums].sort((a, b) => a - b);
  need(sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1), 'số câu phải liên tiếp.');
  return true;
}

/** Tìm chuỗi trong văn bản trích xuất (có thể lỗi OCR). Trả về [{page, source, before, match, after}] */
export function searchText(lesson, query, limit = 30) {
  const qq = String(query || '').trim().toLowerCase();
  if (qq.length < 2) return [];
  const sources = [
    ...(lesson.paragraphs || []).map((p) => ({ page: p.page, source: 'Bài đọc', text: p.text || '' })),
    ...(lesson.questionPagesText || []).map((p) => ({ page: p.page, source: 'Trang câu hỏi', text: p.text || '' })),
  ];
  const out = [];
  for (const s of sources) {
    const low = s.text.toLowerCase();
    let from = 0;
    for (;;) {
      const i = low.indexOf(qq, from);
      if (i < 0 || out.length >= limit) break;
      out.push({ page: s.page, source: s.source, before: s.text.slice(Math.max(0, i - 70), i), match: s.text.slice(i, i + qq.length), after: s.text.slice(i + qq.length, i + qq.length + 70) });
      from = i + qq.length;
    }
    if (out.length >= limit) break;
  }
  return out;
}

/** Trang gần đúng của một đoạn (dùng để mở PDF từ phần ôn từ vựng). */
export const paragraphPage = (lesson, paragraphId) => ((lesson.paragraphs || []).find((p) => p.id === paragraphId) || {}).page || null;

/** Sắp danh sách bài theo sách rồi Test: [{book, lessons:[…]}] */
export function byBook(lessons) {
  const m = new Map();
  for (const l of [...lessons].sort((a, b) => (a.book - b.book) || (a.test - b.test))) {
    if (!m.has(l.book)) m.set(l.book, []);
    m.get(l.book).push(l);
  }
  return [...m.entries()].map(([book, list]) => ({ book, lessons: list }));
}
