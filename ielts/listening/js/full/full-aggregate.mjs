// Tổng hợp IELTS Listening FULL TEST từ index.json của 4 Section – CHỈ THAM CHIẾU, không sao chép câu hỏi, đáp án, audio,
// transcript hay hình ảnh. Module thuần (không DOM, không fetch): dùng chung cho trình duyệt và công cụ kiểm tra Node.
//
// Đầu vào: [{ section: 1..4, tests: [...] }] – tests là mục trong index.json của Section (đã có fullTestId, book, test,
//          section, questionRange, questionCount, status, questionsPath/answersPath/audioPath, durationSeconds).
// Đầu ra:  danh sách Full Test sắp theo book rồi test, mỗi đề:
//   { id:'CAM15-T01', skill:'listening', book:15, test:1, displayOrder:1, title:'Cambridge IELTS 15 – Test 1',
//     questionCount:40, status:'ready'|'updating', problems:[…],
//     sections:[{ section:1, sourceId:'CAM15-T01-S01', questionRange:[1,10], ref:<mục gốc của Section> }, …],
//     durationSeconds:<tổng thời lượng audio thật> }
// Đề thiếu Section / sai số câu / sai book-test → status 'updating' và ghi rõ lỗi; KHÔNG lấy Section của đề khác bù vào.
// Quyển mới (Cambridge 17, 21…) tự xuất hiện khi cả 4 Section có dữ liệu – không cần sửa code.

export const SECTION_COUNT = 4;
export const QUESTIONS_PER_SECTION = 10;
export const FULL_QUESTION_COUNT = SECTION_COUNT * QUESTIONS_PER_SECTION;
export const FULL_ID_RE = /^CAM(\d{2})-T(\d{2})$/;
export const SOURCE_ID_RE = /^CAM(\d{2})-T(\d{2})-S(\d{2})$/;

const pad2 = (n) => String(n).padStart(2, '0');
export const fullIdOf = (book, test) => `CAM${pad2(book)}-T${pad2(test)}`;
export const expectedRange = (section) => [(section - 1) * QUESTIONS_PER_SECTION + 1, section * QUESTIONS_PER_SECTION];
export const sectionOfNumber = (n) => (Number.isInteger(n) && n >= 1 && n <= FULL_QUESTION_COUNT ? Math.ceil(n / QUESTIONS_PER_SECTION) : null);

/** fullTestId khai báo trong index.json; nếu thiếu thì suy từ book + test (không đoán khi book/test hỏng). */
function fullIdFor(t) {
  if (typeof t.fullTestId === 'string' && FULL_ID_RE.test(t.fullTestId)) return t.fullTestId;
  if (Number.isInteger(t.book) && Number.isInteger(t.test)) return fullIdOf(t.book, t.test);
  return null;
}

/**
 * @param {Array<{section:number, tests:object[]}>} sectionLists
 * @param {{ readyStatuses?: string[] }} opts  trạng thái Section được coi là đủ dữ liệu để thi và chấm (mặc định chỉ 'ready')
 */
export function aggregateFullTests(sectionLists, opts = {}) {
  const readyStatuses = opts.readyStatuses || ['ready'];
  const byId = new Map();
  const orphans = [];
  for (const { section, tests } of sectionLists || []) {
    for (const t of Array.isArray(tests) ? tests : []) {
      if (!t || typeof t !== 'object') continue;
      const fid = fullIdFor(t);
      if (!fid) { orphans.push({ section, id: t.id || '(không có id)', problem: 'thiếu fullTestId / book / test' }); continue; }
      if (!byId.has(fid)) byId.set(fid, { id: fid, entries: [] });
      byId.get(fid).entries.push({ listSection: section, t });
    }
  }

  const out = [];
  for (const { id, entries } of byId.values()) {
    const m = FULL_ID_RE.exec(id);
    const book = Number(m[1]), test = Number(m[2]);
    const problems = [];
    const sections = [];
    for (let s = 1; s <= SECTION_COUNT; s++) {
      const found = entries.filter((e) => e.listSection === s);
      if (!found.length) { problems.push(`Thiếu Section ${s}.`); continue; }
      if (found.length > 1) { problems.push(`Section ${s} có ${found.length} bài cùng fullTestId.`); continue; }
      const t = found[0].t;
      const want = expectedRange(s);
      const sid = `${id}-S${pad2(s)}`;
      const p = [];
      if (t.id !== sid) p.push(`mã bài ${t.id} khác ${sid}`);
      if (t.book !== book) p.push(`book ${t.book} khác ${book}`);
      if (t.test !== test) p.push(`test ${t.test} khác ${test}`);
      if (t.section !== s) p.push(`section ${t.section} khác ${s}`);
      if (!Array.isArray(t.questionRange) || t.questionRange[0] !== want[0] || t.questionRange[1] !== want[1]) p.push(`questionRange ${JSON.stringify(t.questionRange)} khác [${want}]`);
      if (t.questionCount !== QUESTIONS_PER_SECTION) p.push(`questionCount ${t.questionCount} khác ${QUESTIONS_PER_SECTION}`);
      if (!readyStatuses.includes(t.status)) p.push(`trạng thái "${t.status}" chưa sẵn sàng`);
      if (!(Number.isFinite(t.durationSeconds) && t.durationSeconds > 0)) p.push('thiếu thời lượng audio');
      if (p.length) problems.push(`Section ${s} (${t.id || sid}): ${p.join('; ')}.`);
      sections.push({ section: s, sourceId: t.id, questionRange: want, ref: t });
    }
    // Mục lạ: Section ngoài 1–4 khai cùng fullTestId
    for (const e of entries) if (!(e.listSection >= 1 && e.listSection <= SECTION_COUNT)) problems.push(`Mục ${e.t.id} thuộc Section ${e.listSection} không hợp lệ.`);
    const complete = sections.length === SECTION_COUNT && !problems.length;
    out.push({
      id, skill: 'listening', book, test, displayOrder: 0,
      title: `Cambridge IELTS ${book} – Test ${test}`,
      questionCount: FULL_QUESTION_COUNT,
      status: complete ? 'ready' : 'updating',
      problems,
      sections: complete ? sections : sections.filter(Boolean),
      durationSeconds: complete ? sections.reduce((a, x) => a + x.ref.durationSeconds, 0) : null,
    });
  }
  out.sort((a, b) => a.book - b.book || a.test - b.test);
  out.forEach((t, i) => { t.displayOrder = i + 1; });
  return { tests: out, orphans };
}

/** Nhóm theo quyển Cambridge (giữ thứ tự). */
export function groupByBook(tests) {
  const m = new Map();
  for (const t of tests) { if (!m.has(t.book)) m.set(t.book, []); m.get(t.book).push(t); }
  return [...m.entries()].map(([book, list]) => ({ book, tests: list }));
}

/** Chuỗi phiên bản dữ liệu của một Full Test: đổi khi database Section đổi (bản nháp cũ không dùng tiếp). */
export function dataVersionOf(ft, schemaVersions = []) {
  const parts = ft.sections.map((s) => [s.sourceId, s.ref.questionsPath, s.ref.answersPath, s.ref.audioPath, Math.round((s.ref.durationSeconds || 0) * 1000)].join(','));
  return 'lf1-' + fnv1a(schemaVersions.join(',') + '|' + parts.join('|'));
}

/** Băm FNV-1a 32 bit (chuỗi hex 8 ký tự) – chỉ để so khớp phiên bản, không dùng cho bảo mật. */
export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
