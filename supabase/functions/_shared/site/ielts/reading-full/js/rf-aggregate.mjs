// Tổng hợp IELTS Academic READING FULL TEST từ database 3 Passage hiện có – CHỈ THAM CHIẾU, không sao chép bài đọc,
// câu hỏi, đáp án, giải thích, dẫn chứng, từ vựng hay hình ảnh. Module thuần (không DOM, không fetch): dùng chung cho
// trình duyệt và công cụ kiểm tra Node (tools/kiem_tra_reading_full_test.mjs, tools/test_ielts_reading_full_test.mjs).
//
// Đầu vào: [{ passage: 1..3, passageId: 'passage-1', lessons: [mục trong index.json của Passage] }]
//   Mỗi mục index cần book + test (số nguyên) để ghép đề. Mục thiếu book/test → "không xác định được nguồn Cambridge"
//   (báo trong orphans, KHÔNG đoán theo tên bài).
// Đầu ra: danh sách Full Test sắp theo book rồi test, mỗi đề:
//   { id:'CAM15-T01', skill:'academic-reading', book:15, test:1, displayOrder:1, title:'Cambridge IELTS 15 – Test 1',
//     durationSeconds:3600, questionCount:<tổng thực tế>, status:'ready'|'updating', problems:[…],
//     passages:[{ passage:1, passageId:'passage-1', sourceId:'ielts-r-p1-…', questionCount:13, ref:<mục index> }, …] }
// Đề thiếu / trùng Passage, tổng câu khác 40, trạng thái chưa xuất bản → 'updating' với lỗi cụ thể.
// KHÔNG lấy Passage của Test khác bù vào; KHÔNG tự tạo câu hỏi hay đáp án.
// Quyển mới (Cambridge 17, 21…) tự xuất hiện khi database có bài mang book/test tương ứng – không cần sửa code.

export const PASSAGE_COUNT = 3;
export const FULL_QUESTION_COUNT = 40;
export const DURATION_SECONDS = 3600;
export const FULL_ID_RE = /^CAM(\d{2})-T(\d{2})$/;

const pad2 = (n) => String(n).padStart(2, '0');
export const fullIdOf = (book, test) => `CAM${pad2(book)}-T${pad2(test)}`;
export const passageNoOf = (passageId) => { const m = /^passage-(\d+)$/.exec(String(passageId || '')); return m ? Number(m[1]) : null; };

/**
 * @param {Array<{passage:number, passageId:string, lessons:object[]}>} passageLists
 * @param {{ publishedStatuses?: string[], loadErrors?: string[] }} opts
 */
export function aggregateReadingFullTests(passageLists, opts = {}) {
  const ok = opts.publishedStatuses || ['published'];
  const byId = new Map();
  const orphans = [];
  const present = new Set((passageLists || []).map((x) => x.passage));
  for (const { passage, passageId, lessons } of passageLists || []) {
    for (const l of Array.isArray(lessons) ? lessons : []) {
      if (!l || typeof l !== 'object') continue;
      if (!(Number.isInteger(l.book) && Number.isInteger(l.test) && l.book > 0 && l.test > 0)) {
        orphans.push({ passage, id: l.id || '(không có id)', title: l.title || '', problem: 'không xác định được nguồn Cambridge (thiếu book/test)' });
        continue;
      }
      if (Number.isInteger(l.passageNumber) && l.passageNumber !== passage) {
        orphans.push({ passage, id: l.id, title: l.title || '', problem: `passageNumber ${l.passageNumber} khác Passage ${passage} của danh mục` });
        continue;
      }
      const fid = fullIdOf(l.book, l.test);
      if (!byId.has(fid)) byId.set(fid, { id: fid, book: l.book, test: l.test, entries: [] });
      byId.get(fid).entries.push({ passage, passageId, l });
    }
  }

  const out = [];
  for (const { id, book, test, entries } of byId.values()) {
    const problems = [];
    const passages = [];
    for (let p = 1; p <= PASSAGE_COUNT; p++) {
      const found = entries.filter((e) => e.passage === p);
      if (!found.length) {
        problems.push(present.has(p)
          ? `Thiếu Passage ${p}: database Passage ${p} chưa có bài Cambridge ${book} Test ${test}.`
          : `Thiếu Passage ${p}: không tải được database Passage ${p}.`);
        continue;
      }
      if (found.length > 1) { problems.push(`Trùng Passage ${p}: có ${found.length} bài cùng Cambridge ${book} Test ${test} (${found.map((f) => f.l.id).join(', ')}).`); continue; }
      const { l, passageId } = found[0];
      const p2 = [];
      if (!ok.includes(l.status)) p2.push(`trạng thái "${l.status}" chưa xuất bản`);
      if (!(Number.isInteger(l.questionCount) && l.questionCount > 0)) p2.push('thiếu questionCount');
      if (!l.file) p2.push('thiếu file bài');
      if (p2.length) problems.push(`Passage ${p} (${l.id}): ${p2.join('; ')}.`);
      passages.push({ passage: p, passageId, sourceId: l.id, questionCount: Number.isInteger(l.questionCount) ? l.questionCount : null, title: l.title || '', ref: l });
    }
    const total = passages.reduce((s, x) => s + (x.questionCount || 0), 0);
    if (passages.length === PASSAGE_COUNT && total !== FULL_QUESTION_COUNT) {
      problems.push(`Tổng số câu ${passages.map((x) => x.questionCount).join(' + ')} = ${total}, không phải ${FULL_QUESTION_COUNT}.`);
    }
    out.push({
      id, skill: 'academic-reading', book, test, displayOrder: 0,
      title: `Cambridge IELTS ${book} – Test ${test}`,
      durationSeconds: DURATION_SECONDS,
      questionCount: passages.length === PASSAGE_COUNT ? total : null,
      status: problems.length ? 'updating' : 'ready',
      problems,
      passages,
    });
  }
  out.sort((a, b) => a.book - b.book || a.test - b.test);
  out.forEach((t, i) => { t.displayOrder = i + 1; });
  return { tests: out, orphans };
}

/**
 * Đối chiếu với danh mục Full Test khai báo sẵn (ielts/data/reading/full-test/index.json): mỗi đề có parts[] trỏ tới đúng
 * 3 file bài (parts[].file tương đối với URL của chính index đó). Không ghép theo vị trí mảng: so lessonId, book, test,
 * passageNumber, range và URL file thật. Đề lệch → "Đang cập nhật" kèm lý do. Trả về số đề đã đối chiếu.
 * @param {object[]} tests  kết quả aggregateReadingFullTests (bị sửa tại chỗ)
 * @param {{tests:object[]}} fullIndex
 * @param {URL|string|null} indexUrl
 */
export function crossCheckFullIndex(tests, fullIndex, indexUrl) {
  const list = fullIndex && Array.isArray(fullIndex.tests) ? fullIndex.tests : null;
  if (!list) return 0;
  const RANGES = [[1, 13], [14, 26], [27, 40]];
  let n = 0;
  for (const t of tests) {
    const decl = list.filter((x) => x && x.book === t.book && x.test === t.test);
    const bad = [];
    if (!decl.length) bad.push(`Danh mục Full Test chưa khai báo Cambridge ${t.book} Test ${t.test}.`);
    else if (decl.length > 1) bad.push(`Danh mục Full Test khai báo trùng Cambridge ${t.book} Test ${t.test}.`);
    else {
      const d = decl[0];
      t.indexId = d.id || null; t.version = d.version || null;
      if (!Array.isArray(d.parts) || d.parts.length !== PASSAGE_COUNT) bad.push(`Danh mục Full Test: đề ${d.id} không có đủ ${PASSAGE_COUNT} phần.`);
      else d.parts.forEach((part, i) => {
        const p = t.passages.find((x) => x.passage === i + 1);
        if (!part || part.passageNumber !== i + 1) { bad.push(`Danh mục Full Test: phần ${i + 1} của ${d.id} ghi sai passageNumber.`); return; }
        if (Array.isArray(part.range) && (part.range[0] !== RANGES[i][0] || part.range[1] !== RANGES[i][1])) bad.push(`Danh mục Full Test: Passage ${i + 1} của ${d.id} ghi range ${part.range.join('–')}.`);
        if (!p) return; // đã báo "Thiếu Passage" ở bước ghép
        if (part.lessonId !== p.sourceId) { bad.push(`Passage ${i + 1}: danh mục Full Test trỏ tới ${part.lessonId}, database có ${p.sourceId}.`); return; }
        if (indexUrl && p.ref && p.ref.url && part.file) {
          let href = null;
          try { href = new URL(part.file, indexUrl).href; } catch (e) { href = null; }
          if (href !== new URL(p.ref.url).href) bad.push(`Passage ${i + 1}: đường dẫn ${part.file} trong danh mục Full Test không trỏ tới file bài ${p.sourceId}.`);
        }
      });
    }
    n++;
    if (bad.length) { t.problems.push(...bad); t.status = 'updating'; }
  }
  return n;
}

/** Nhóm theo quyển Cambridge (giữ thứ tự). */
export function groupByBook(tests) {
  const m = new Map();
  for (const t of tests) { if (!m.has(t.book)) m.set(t.book, []); m.get(t.book).push(t); }
  return [...m.entries()].map(([book, list]) => ({ book, tests: list }));
}

/**
 * Lớp ÁNH XẠ số câu: số câu toàn đề = thứ tự trong Passage + số câu của các Passage trước.
 * Không sửa database; giữ nguyên id câu gốc. Kiểm tra: đủ 3 Passage, id không trùng, số câu gốc không trùng trong Passage,
 * mọi câu có acceptedAnswers, tổng đúng 40.
 * @param {Array<{passage:number, passageId:string, lesson:object}>} items  theo thứ tự Passage 1→3
 * @returns {{ ok:boolean, problems:string[], rows:Array<{passage, passageId, sourceLessonId, sourceQuestionId, sourceQuestionNumber,
 *            fullTestQuestionNumber, groupId, type}>, byId:Map, byNumber:Map, identity:boolean, ranges:Array<[number,number]> }}
 */
export function buildNumberMap(items) {
  const problems = [];
  const rows = [];
  const seenIds = new Set();
  const ranges = [];
  let offset = 0;
  if (!Array.isArray(items) || items.length !== PASSAGE_COUNT) problems.push(`Cần đúng ${PASSAGE_COUNT} Passage, hiện có ${Array.isArray(items) ? items.length : 0}.`);
  for (const it of items || []) {
    const lesson = it.lesson;
    const qs = [];
    for (const g of (lesson && lesson.questionGroups) || []) for (const q of g.questions || []) qs.push({ g, q });
    const nums = new Set();
    for (const { q } of qs) {
      if (!Number.isInteger(q.number)) problems.push(`Passage ${it.passage}: câu ${q.id} thiếu số câu.`);
      else if (nums.has(q.number)) problems.push(`Passage ${it.passage}: trùng số câu ${q.number}.`);
      nums.add(q.number);
      if (seenIds.has(q.id)) problems.push(`Trùng mã câu ${q.id}.`);
      seenIds.add(q.id);
      if (!Array.isArray(q.acceptedAnswers) || !q.acceptedAnswers.length) problems.push(`Passage ${it.passage}: câu ${q.number} thiếu đáp án.`);
    }
    // Số câu gốc trong một Passage phải liên tiếp (vd 1–13 hoặc 14–26); không liên tiếp = thiếu câu.
    const sorted = [...nums].filter(Number.isInteger).sort((a, b) => a - b);
    if (sorted.length && sorted[sorted.length - 1] - sorted[0] + 1 !== sorted.length) problems.push(`Passage ${it.passage}: số câu gốc không liên tiếp (${sorted[0]}–${sorted[sorted.length - 1]}, ${sorted.length} câu).`);
    if (it.expectedCount != null && qs.length !== it.expectedCount) problems.push(`Passage ${it.passage}: danh mục ghi ${it.expectedCount} câu nhưng bài có ${qs.length} câu.`);
    qs.sort((a, b) => a.q.number - b.q.number);
    qs.forEach(({ g, q }, k) => rows.push({
      passage: it.passage, passageId: it.passageId, sourceLessonId: lesson && lesson.id,
      sourceQuestionId: q.id, sourceQuestionNumber: q.number, fullTestQuestionNumber: offset + k + 1, groupId: g.id, type: g.type,
    }));
    ranges.push([offset + 1, offset + qs.length]);
    offset += qs.length;
  }
  if (offset !== FULL_QUESTION_COUNT) problems.push(`Tổng số câu là ${offset}, không phải ${FULL_QUESTION_COUNT}.`);
  const byId = new Map(rows.map((r) => [r.sourceQuestionId, r]));
  const byNumber = new Map(rows.map((r) => [r.fullTestQuestionNumber, r]));
  const identity = rows.every((r) => r.sourceQuestionNumber === r.fullTestQuestionNumber);
  return { ok: !problems.length, problems, rows, byId, byNumber, identity, ranges };
}

/**
 * Bản XEM của một bài với số câu toàn đề (chỉ để hiển thị). Đối tượng mới, nông: đoạn văn, đáp án, dẫn chứng giữ nguyên tham chiếu.
 * Đổi: question.number, group.range, sections[].numbers. Không thay số trong văn bản bài đọc / câu hỏi / instruction.
 */
export function viewLesson(lesson, map) {
  const n = (src) => { for (const g of lesson.questionGroups) for (const q of g.questions) if (q.number === src) { const r = map.byId.get(q.id); return r ? r.fullTestQuestionNumber : src; } return src; };
  if (map.identity) return lesson;
  return {
    ...lesson,
    questionGroups: lesson.questionGroups.map((g) => ({
      ...g,
      range: Array.isArray(g.range) ? g.range.map(n) : g.range,
      sections: Array.isArray(g.sections) ? g.sections.map((s) => ({ ...s, numbers: Array.isArray(s.numbers) ? s.numbers.map(n) : s.numbers })) : g.sections,
      questions: g.questions.map((q) => ({ ...q, number: map.byId.get(q.id) ? map.byId.get(q.id).fullTestQuestionNumber : q.number })),
    })),
  };
}

/** Chuỗi phiên bản dữ liệu: đổi khi bài gốc đổi (bản nháp cũ không dùng tiếp). */
export function dataVersionOf(items) {
  return 'rf1-' + fnv1a(items.map((x) => [x.passage, x.lesson.id, x.lesson.revision ?? 0, x.lesson.schemaVersion ?? 0,
    x.lesson.questionGroups.map((g) => g.questions.map((q) => q.id + '#' + q.number).join(',')).join(';')].join('|')).join('||'));
}

/** Băm FNV-1a 32 bit (chỉ để so khớp phiên bản, không dùng cho bảo mật). */
export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
