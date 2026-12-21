// Đọc và kiểm tra học liệu IELTS Writing (ielts/writing/data/catalog.json). Không ghép đường dẫn từ URL:
// mã bài trên URL chỉ dùng để TRA trong danh sách đã kiểm tra.
const CATALOG_URL = new URL('../data/catalog.json', import.meta.url);
const STRUCTURES_URL = new URL('../data/structures.json', import.meta.url);
export const MODEL_LABELS = ['Introduction', 'Body 1', 'Body 2', 'Conclusion'];
export const TASK_ID = 'task-2';

export class DataError extends Error {}

async function getJson(url) {
  let res;
  try { res = await fetch(url, { cache: 'no-cache' }); }
  catch (e) { throw new DataError('Mất kết nối mạng hoặc máy chủ không phản hồi.'); }
  if (!res.ok) throw new DataError(`Máy chủ trả về lỗi ${res.status} khi tải ${url.pathname.split('/').pop()}.`);
  try { return await res.json(); } catch (e) { throw new DataError('Tệp dữ liệu bị lỗi định dạng JSON.'); }
}

const str = (v) => typeof v === 'string' && v.trim() !== '';

/** Kiểm tra một đề. Trả về danh sách lỗi (rỗng = hợp lệ). Bài mẫu lỗi KHÔNG làm đề lỗi (vẫn cho viết). */
export function lessonProblems(l) {
  const out = [];
  if (!l || typeof l !== 'object') return ['không phải đối tượng'];
  if (!str(l.id) || !/^wt2-\d{2}$/.test(l.id)) out.push('id không hợp lệ');
  if (!Number.isInteger(l.number) || l.number < 1) out.push('number không hợp lệ');
  for (const k of ['title', 'topic', 'type', 'prompt']) if (!str(l[k])) out.push('thiếu ' + k);
  return out;
}
/** Bài mẫu hợp lệ: đúng 4 đoạn chuỗi không rỗng. */
export function modelOk(m) {
  return !!m && Array.isArray(m.paragraphs) && m.paragraphs.length === 4 && m.paragraphs.every(str);
}
export const STRUCT_SECTIONS = [['intro', 'Introduction', 0], ['body1', 'Body 1', 1], ['body2', 'Body 2', 2], ['conclusion', 'Conclusion', 3]];
/** Khung 9 cấu trúc riêng của từng đề (lesson.structures). Trả về 4 nhóm theo Introduction → Conclusion,
 *  mỗi nhóm giữ thứ tự tương đối trong JSON. Dữ liệu lỗi (không đủ 9 mục, thiếu trường, section lạ,
 *  thiếu nhóm) → null: trang báo ngắn, KHÔNG thay bằng bảng dùng chung hay ví dụ của đề khác. */
export function lessonStructures(l) {
  const s = l && l.structures;
  if (!Array.isArray(s) || s.length !== 9) return null;
  const groups = STRUCT_SECTIONS.map(([key, label, para]) => ({ key, label, para, items: [] }));
  for (const x of s) {
    if (!x || !str(x.formula) || !str(x.purpose) || !str(x.example)) return null;
    const g = groups.find((gr) => gr.key === x.section);
    if (!g) return null;
    g.items.push({ formula: x.formula, purpose: x.purpose, example: x.example });
  }
  return groups.every((g) => g.items.length) ? groups : null;
}
/** Câu cần làm nổi bật trong bài mẫu: các cấu trúc Besides / When / Although ở Body 1, Body 2,
 *  theo đúng section ghi trong dữ liệu từng đề. Trả về mảng 4 phần tử (theo đoạn), mỗi phần tử là danh sách câu. */
export function modelHighlights(l) {
  const out = [[], [], [], []];
  const groups = lessonStructures(l);
  if (!groups) return out;
  for (const g of groups) {
    if (g.key !== 'body1' && g.key !== 'body2') continue;
    for (const it of g.items) if (/^(Besides|When|Although)\b/.test(it.formula.trim())) out[g.para].push(it.example);
  }
  return out;
}

/** Gợi ý theo bài: chỉ giữ phần có dữ liệu thật, không tự sinh. */
export function usableGuide(g) {
  if (!g || typeof g !== 'object') return null;
  const vocabulary = Array.isArray(g.vocabulary) ? g.vocabulary.filter(str) : [];
  const ideas = Array.isArray(g.ideas) ? g.ideas.filter((x) => x && str(x.points)) : [];
  return vocabulary.length || ideas.length ? { vocabulary, ideas } : null;
}

let catalogPromise = null;
/** {version, targetWords, lessons (sắp theo number), byId} — đề lỗi bị loại và ghi console để giáo viên sửa. */
export function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = getJson(CATALOG_URL).then((d) => {
      if (!d || !Array.isArray(d.tasks)) throw new DataError('Dữ liệu Writing không hợp lệ: thiếu tasks.');
      const task = d.tasks.find((t) => t && t.id === TASK_ID);
      if (!task || !Array.isArray(task.lessons)) throw new DataError('Dữ liệu Writing không hợp lệ: thiếu Task 2.');
      const seenId = new Set(), seenNo = new Set(), lessons = [];
      for (const l of task.lessons) {
        const p = lessonProblems(l);
        if (!p.length && (seenId.has(l.id) || seenNo.has(l.number))) p.push('trùng id hoặc number');
        if (p.length) { console.warn('[IELTS Writing] Bỏ qua đề lỗi', l && l.id, p.join(', ')); continue; }
        seenId.add(l.id); seenNo.add(l.number); lessons.push(l);
      }
      if (!lessons.length) throw new DataError('Chưa có đề Writing Task 2 hợp lệ.');
      lessons.sort((a, b) => a.number - b.number);
      return {
        version: Number.isInteger(d.version) && d.version > 0 ? d.version : 1,
        targetWords: Number(task.targetWords) || 250,
        tasks: d.tasks.map((t) => ({ id: t.id, status: t.status })),
        lessons, byId: new Map(lessons.map((l) => [l.id, l])),
      };
    }).catch((e) => { catalogPromise = null; throw e; });
  }
  return catalogPromise;
}

let structPromise = null;
/** structures.json: bảng gợi ý cấu trúc câu chung. Lỗi → null (ẩn mục, không chặn viết). */
export function loadStructures() {
  if (!structPromise) structPromise = getJson(STRUCTURES_URL).then((d) => {
    const parts = [['intro', 'Introduction'], ['body1', 'Body 1'], ['body2', 'Body 2'], ['conclusion', 'Conclusion']];
    const out = parts.map(([k, label]) => ({
      label,
      rows: (Array.isArray(d && d[k]) ? d[k] : []).filter(Array.isArray).map((r) => r.filter(str)).filter((r) => r.length),
    })).filter((p) => p.rows.length);
    return out.length ? out : null;
  }).catch(() => null);
  return structPromise;
}
