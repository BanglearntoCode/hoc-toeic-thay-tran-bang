// Tải dữ liệu IELTS Listening theo kiểu "data-driven":
//   ielts/data/index.json (danh mục khóa IELTS)  → skills[listening].sections[]  (đăng ký Section)
//   <section>.index (vd ielts-listening/section-1/index.json)                      → danh sách bài (nguồn chính)
//   questionsPath / answersPath / audioPath trong index.json  (tính tương đối theo URL của index.json)
//   audio và src ảnh trong questions.json                       (tính tương đối theo URL của questions.json)
// Tham số URL chỉ dùng để TRA id trong danh mục, không bao giờ ghép thành đường dẫn.
import { loadCourse, findSkill, DataError } from '../../js/catalog.js';
import { LISTENING_CONFIG as CFG } from './config.js';

export { DataError };

async function getJson(url, what) {
  let res;
  try { res = await fetch(url, { cache: 'no-cache' }); }
  catch (e) { throw new DataError(`Mất kết nối mạng khi tải ${what}.`); }
  if (!res.ok) throw new DataError(`Máy chủ trả về lỗi ${res.status} khi tải ${what}.`);
  try { return await res.json(); }
  catch (e) { throw new DataError(`Tệp ${what} bị lỗi định dạng JSON.`); }
}
function need(cond, msg) { if (!cond) throw new DataError('Dữ liệu không hợp lệ: ' + msg); }

/** Chỉ chấp nhận đường dẫn tương đối nằm bên dưới thư mục gốc (không http:, không /, không ..). */
export function safeRelative(path) {
  return typeof path === 'string' && path.length > 0 && path.length < 300
    && !/^[a-z][a-z0-9+.-]*:/i.test(path) && !path.startsWith('/') && !path.startsWith('\\')
    && !path.split(/[\\/]/).some((p) => p === '..' || p === '');
}
const ID_RE = /^[A-Za-z0-9-]{1,40}$/;
const dbMajorOk = (v) => typeof v === 'string' && Number(v.split('.')[0]) === CFG.SUPPORTED_DB_MAJOR;

// ---------- Section ----------
export async function loadRegistry() {
  const course = await loadCourse();
  const skill = findSkill(course, 'listening');
  need(skill && Array.isArray(skill.sections), 'chưa đăng ký Section nào cho Listening.');
  return { course, skill, sections: skill.sections.filter((s) => s && ID_RE.test(s.id || '')) };
}

const sectionCache = new Map();
/** Tải index.json của một Section đã mở. Trả về { section, index, indexUrl, tests[] } */
export function loadSection(sectionId) {
  if (!ID_RE.test(sectionId || '')) return Promise.reject(new DataError('Không tìm thấy Section này.'));
  if (!sectionCache.has(sectionId)) {
    const p = (async () => {
      const { course, skill, sections } = await loadRegistry();
      const section = sections.find((s) => s.id === sectionId);
      if (!section) throw new DataError('Không tìm thấy Section này.');
      if (skill.status !== 'available' || section.status !== 'available' || !safeRelative(section.index)) throw new DataError(`${section.title} đang được chuẩn bị (Coming Soon).`);
      const indexUrl = new URL(section.index, course.url);
      const index = await getJson(indexUrl, 'danh sách bài');
      need(dbMajorOk(index.schemaVersion), 'phiên bản database không được hỗ trợ (' + index.schemaVersion + ').');
      need(index.course === 'ielts-listening', 'index.json không thuộc IELTS Listening.');
      need(Array.isArray(index.tests), 'index.json thiếu tests.');
      const seen = new Set();
      const tests = [];
      for (const t of index.tests) {
        if (!t || !ID_RE.test(t.id || '') || seen.has(t.id)) continue;   // bỏ qua mục hỏng, không làm hỏng cả trang
        if (!['ready', 'needs_review'].includes(t.status)) continue;
        if (![t.questionsPath, t.answersPath, t.audioPath].every(safeRelative)) continue;
        seen.add(t.id);
        tests.push({
          ...t,
          order: tests.length,
          questionsUrl: new URL(t.questionsPath, indexUrl),
          answersUrl: new URL(t.answersPath, indexUrl),
          audioUrl: new URL(t.audioPath, indexUrl),
          transcriptUrl: t.transcriptPath && safeRelative(t.transcriptPath) ? new URL(t.transcriptPath, indexUrl) : null,
        });
      }
      need(tests.length > 0, 'Section chưa có bài nào.');
      // Bộ chấm đi kèm database: mặc định tools/score.mjs cạnh index.json của Section
      const scorerUrl = safeRelative(section.scorer) ? new URL(section.scorer, course.url) : new URL('tools/score.mjs', indexUrl);
      return { course, skill, section, index, indexUrl, tests, scorerUrl, dbVersion: index.schemaVersion };
    })();
    p.catch(() => sectionCache.delete(sectionId));
    sectionCache.set(sectionId, p);
  }
  return sectionCache.get(sectionId);
}

/** Thông tin tóm tắt cho thẻ Section (không tải questions/answers/audio). */
export function summarizeSection(tests) {
  const books = [...new Set(tests.map((t) => t.book))];
  return { tests: tests.length, questions: tests.reduce((s, t) => s + (Number(t.questionCount) || 0), 0), books: books.length, bookList: books };
}

// ---------- Một bài ----------
export async function loadTest(sectionId, testId) {
  const sec = await loadSection(sectionId);
  const meta = sec.tests.find((t) => t.id === testId);
  if (!meta) throw new DataError('Không tìm thấy bài này trong danh sách của ' + sec.section.title + '.');
  const q = await getJson(meta.questionsUrl, 'đề bài');
  validateQuestions(q, meta);
  const audioUrl = q.audio && safeRelative(q.audio) ? new URL(q.audio, meta.questionsUrl) : meta.audioUrl;
  return { ...sec, meta, questions: q, audioUrl };
}

/** Đáp án: chỉ tải khi nộp bài hoặc xem kết quả. */
export async function loadAnswers(meta) {
  const a = await getJson(meta.answersUrl, 'đáp án');
  need(a && a.testId === meta.id, 'đáp án không khớp mã bài (testId).');
  need(Array.isArray(a.items), 'answers.json thiếu items.');
  return a;
}

let scorerPromise = new Map();
export function loadScorer(scorerUrl) {
  const k = String(scorerUrl);
  if (!scorerPromise.has(k)) {
    const p = import(k).then((m) => {
      if (typeof m.scoreTest !== 'function') throw new DataError('Bộ chấm điểm không có hàm scoreTest.');
      return m.scoreTest;
    }).catch((e) => { scorerPromise.delete(k); throw e instanceof DataError ? e : new DataError('Không tải được bộ chấm điểm.'); });
    scorerPromise.set(k, p);
  }
  return scorerPromise.get(k);
}

// ---------- Kiểm tra đề ----------
export const PH_RE = /\{\{(\d+)\}\}/g;

function blockTexts(b) {
  if (!b) return [];
  if (b.type === 'table') return (b.rows || []).flatMap((r) => (r || []).map((c) => (c && c.text) || ''));
  return typeof b.text === 'string' ? [b.text] : [];
}
/** Các số câu xuất hiện dưới dạng {{n}} trong blocks của nhóm. */
export function placeholdersOf(group) {
  const out = [];
  for (const b of group.blocks || []) for (const t of blockTexts(b)) for (const m of t.matchAll(PH_RE)) out.push(Number(m[1]));
  return out;
}

export function validateQuestions(q, meta) {
  need(q && dbMajorOk(q.schemaVersion), 'phiên bản đề không được hỗ trợ.');
  need(q.id === meta.id, 'mã bài trong questions.json không khớp danh sách.');
  need(Array.isArray(q.groups) && q.groups.length, 'đề không có nhóm câu hỏi.');
  const ids = new Set(), nums = new Set();
  for (const g of q.groups) {
    need(g && ID_RE.test(g.id || ''), 'nhóm câu hỏi thiếu id.');
    need(Array.isArray(g.questions) && Array.isArray(g.questionNumbers), `nhóm ${g.id} thiếu câu hỏi.`);
    need(Array.isArray(g.blocks), `nhóm ${g.id} thiếu blocks.`);
    for (const x of g.questions) {
      need(x && ID_RE.test(x.id || '') && !ids.has(x.id), `id câu trùng hoặc thiếu (${x && x.id}).`); ids.add(x.id);
      need(Number.isInteger(x.number) && !nums.has(x.number), `số câu trùng hoặc thiếu (${x.number}).`); nums.add(x.number);
      need(g.questionNumbers.includes(x.number), `câu ${x.number} không thuộc nhóm ${g.id}.`);
    }
    const ph = placeholdersOf(g);
    need(new Set(ph).size === ph.length, `nhóm ${g.id} có ô trống bị lặp.`);
    need(ph.every((n) => g.questionNumbers.includes(n)), `nhóm ${g.id} có ô trống không thuộc nhóm.`);
    if (g.type === 'note_completion' && g.questions.every((x) => x.inputType === 'text')) {
      // Ghi chú: mỗi câu phải có đúng một {{n}} trong blocks (không vẽ bù từ questions[].text).
      const missing = g.questions.map((x) => x.number).filter((n) => !ph.includes(n));
      need(!missing.length, `nhóm ${g.id} thiếu ô trống cho câu ${missing.join(', ')} trong ghi chú.`);
    }
  }
  need(!q.questionCount || q.questionCount === nums.size, 'số câu không khớp questionCount.');
  need(!meta.questionCount || meta.questionCount === nums.size, 'số câu không khớp danh sách bài.');
}

/** Danh sách câu theo đúng thứ tự trong đề: [{ g, q }] */
export const allQuestions = (q) => q.groups.flatMap((g) => g.questions.map((x) => ({ g, q: x })));
export const groupRange = (g) => {
  const ns = g.questionNumbers.slice().sort((a, b) => a - b);
  return ns.length ? (ns.length === 1 ? `Question ${ns[0]}` : `Questions ${ns[0]}–${ns[ns.length - 1]}`) : '';
};
