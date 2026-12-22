// Đọc danh mục và bài học IELTS. Mọi đường dẫn trong danh mục tính tương đối từ URL của chính file chứa nó.
// Tham số trên URL chỉ dùng để TRA id trong danh mục, không bao giờ ghép thành đường dẫn.

export const SCHEMA_VERSION = 2;
const ROOT_URL = new URL('../data/index.json', import.meta.url);

export class DataError extends Error {}

async function getJson(url) {
  let res;
  try { res = await fetch(url, { cache: 'no-cache' }); }
  catch (e) { throw new DataError('Mất kết nối mạng hoặc máy chủ không phản hồi.'); }
  if (!res.ok) throw new DataError(`Máy chủ trả về lỗi ${res.status} khi tải ${url.pathname.split('/').slice(-2).join('/')}.`);
  try { return await res.json(); }
  catch (e) { throw new DataError('Tệp dữ liệu bị lỗi định dạng JSON.'); }
}
function need(cond, msg) { if (!cond) throw new DataError('Dữ liệu không hợp lệ: ' + msg); }

let coursePromise = null;
export function loadCourse() {
  if (!coursePromise) {
    coursePromise = getJson(ROOT_URL).then((c) => {
      need(c && c.schemaVersion === SCHEMA_VERSION, `schemaVersion của danh mục khóa phải là ${SCHEMA_VERSION}.`);
      need(Array.isArray(c.skills), 'thiếu skills.');
      return { ...c, url: ROOT_URL };
    }).catch((e) => { coursePromise = null; throw e; });
  }
  return coursePromise;
}

export function findSkill(course, id) { return (course.skills || []).find((s) => s.id === id) || null; }

export async function loadPassage(passageId) {
  const course = await loadCourse();
  const reading = findSkill(course, 'reading');
  need(reading && Array.isArray(reading.passages), 'không có kỹ năng reading.');
  const meta = reading.passages.find((p) => p.id === passageId);
  if (!meta) throw new DataError('Không tìm thấy phần bài đọc này.');
  if (meta.status !== 'available' || !meta.index) throw new DataError(`${meta.title} chưa mở.`);
  const indexUrl = new URL(meta.index, course.url);
  const idx = await getJson(indexUrl);
  const schemaVersion = idx && idx.schemaVersion;
  need(schemaVersion === SCHEMA_VERSION, `schemaVersion của ${meta.title} phải là ${SCHEMA_VERSION}.`);
  need(Array.isArray(idx.lessons), 'thiếu lessons.');
  const lessons = idx.lessons.filter((l) => l && l.id && l.file && l.status !== 'draft')
    .map((l) => ({ ...l, url: new URL(l.file, indexUrl) }));
  return { course, passage: meta, lessons, indexUrl, schemaVersion };
}

// Passage 2/3 dùng cùng định dạng văn bản (schemaVersion 2) và cùng trang lesson.html như Passage 1.
// Mỗi Passage có thư mục dữ liệu riêng (ielts/reading-p2/data, ielts/reading-p3/data); đường dẫn tính từ index.json của chính nó.

export async function loadLesson(passageId, lessonId) {
  const { course, passage, lessons, schemaVersion } = await loadPassage(passageId);
  const meta = lessons.find((l) => l.id === lessonId);
  if (!meta) throw new DataError('Không tìm thấy bài học này trong danh mục.');
  const lesson = await getJson(meta.url);
  validateLesson(lesson, meta);
  // URL của file bài (không liệt kê, không lưu): để tải hình g.diagram tương đối với file bài.
  Object.defineProperty(lesson, 'baseUrl', { value: meta.url, enumerable: false });
  return { course, passage, meta, lesson, lessons, schemaVersion };
}

export function validateLesson(d, meta) {
  need(d && d.schemaVersion === SCHEMA_VERSION, `schemaVersion của bài phải là ${SCHEMA_VERSION}.`);
  need(d.id === meta.id, 'id bài không khớp danh mục.');
  need(Array.isArray(d.paragraphs) && d.paragraphs.length, 'thiếu paragraphs.');
  need(Array.isArray(d.questionGroups) && d.questionGroups.length, 'thiếu questionGroups.');
  const pids = new Set(d.paragraphs.map((p) => p.id));
  const qids = new Set();
  for (const g of d.questionGroups) {
    need(Array.isArray(g.questions) && g.questions.length, `nhóm ${g.id} không có câu hỏi.`);
    for (const q of g.questions) {
      need(q.id && !qids.has(q.id), `id câu trùng hoặc thiếu (${q.id}).`); qids.add(q.id);
      need(Number.isInteger(q.number), `câu ${q.id} thiếu number.`);
      need(Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length, `câu ${q.number} thiếu acceptedAnswers.`);
      need(!q.evidence || pids.has(q.evidence.paragraphId), `câu ${q.number} trỏ tới đoạn không tồn tại.`);
      // Câu điền: tối đa một chỗ trống ___ (không có thì ô nhập đặt sau câu hỏi, ví dụ short_answer); câu hai ô (splitFields = 2) đúng hai chỗ trống.
      if (g.limits) { const nb = String(q.prompt).split(/_{3,}/).length - 1; need(q.splitFields === 2 ? nb === 2 : nb <= 1, `câu ${q.number} có ${nb} chỗ trống ___ (cần ${q.splitFields === 2 ? 'đúng 2' : 'tối đa 1'}).`); }
      if (g.type === 'multiple_choice') need(q.options && typeof q.options === 'object', `câu ${q.number} thiếu phương án.`);
    }
    if (g.type === 'choose_two') need(Array.isArray(g.unorderedAnswers) && g.unorderedAnswers.length === g.questions.length && g.optionLabels, `nhóm ${g.id} (chọn hai) thiếu unorderedAnswers hoặc optionLabels.`);
  }
  need(!meta.questionCount || meta.questionCount === qids.size, 'số câu không khớp danh mục.');
}

export const allQuestions = (lesson) => lesson.questionGroups.flatMap((g) => g.questions.map((q) => ({ g, q })));
