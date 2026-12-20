// Đọc dữ liệu khóa Luyện nghe: manifest.json → level.course → lesson.file.
// Quy tắc đường dẫn (không nối chuỗi, không dùng đường dẫn tuyệt đối "/"):
//  - level.course giải quyết bằng new URL(level.course, URL của manifest).
//  - lesson.file, audio, bookPages, keyPages, transcriptPages giải quyết tương đối với URL của course.json
//    (kể cả các trường đọc từ JSON bài, không lấy thư mục lessons/ làm gốc).
import { LN_CONFIG } from './config.js?v=20261220s';

const cache = new Map();

async function getJSON(url) {
  if (cache.has(url)) return cache.get(url);
  const p = fetch(url, { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  });
  cache.set(url, p);
  try { return await p; } catch (e) { cache.delete(url); throw e; }
}

export const manifestUrl = () => LN_CONFIG.MANIFEST_URL;

export async function loadManifest() {
  const m = await getJSON(manifestUrl());
  if (!m || !Array.isArray(m.levels)) throw new Error('manifest.json không có danh sách levels');
  return m;
}

/** Cấp độ có mở được không: phải có course và không phải "coming_soon". Không fetch course null. */
export const levelOpen = (lv) => !!(lv && lv.course && lv.status !== 'coming_soon');

export function courseUrl(level) { return new URL(level.course, manifestUrl()).href; }

/** Tải course của một cấp độ, kèm chỉ mục để tra nhanh theo ID (không dựa vào thứ tự hiển thị). */
export async function loadCourse(level) {
  if (!levelOpen(level)) throw new Error('Cấp độ chưa mở');
  const url = courseUrl(level);
  const course = await getJSON(url);
  if (course.__index) return course;
  const lessons = new Map(), topics = new Map(), order = [];
  for (const u of course.units || []) {
    const unitTopics = new Map((u.topics || []).map((t) => [t.id, t]));
    for (const t of u.topics || []) topics.set(t.id, { topic: t, unit: u });
    for (const m of u.lessons || []) {
      // Chủ đề tra trong CHÍNH Unit chứa bài (không trộn chủ đề trùng tên giữa các Unit).
      lessons.set(m.id, { meta: m, unit: u, topic: unitTopics.get(m.topicId) || null });
      order.push(m.id);
    }
  }
  Object.defineProperty(course, '__index', { value: { url, lessons, topics, order }, enumerable: false });
  return course;
}

/** Giải quyết một đường dẫn tài nguyên tương đối với course.json. */
export const resolveAsset = (course, rel) => new URL(rel, course.__index.url).href;

export async function loadLesson(course, lessonId) {
  const entry = course.__index.lessons.get(lessonId);
  if (!entry) throw new Error('Không tìm thấy bài ' + lessonId);
  const lesson = await getJSON(resolveAsset(course, entry.meta.file));
  if (lesson.id !== lessonId) throw new Error('Dữ liệu bài không khớp ID');
  return lesson;
}

let gradeMod = null;
/** Hàm chấm của gói dữ liệu (grade.mjs nằm cạnh manifest.json). */
export async function loadGrader(version) {
  if (!gradeMod) {
    const u = new URL('grade.mjs', manifestUrl());
    u.searchParams.set('v', version || LN_CONFIG.ASSET_VERSION); // grade.mjs đổi theo version dữ liệu → không dùng bản cũ trong cache
    gradeMod = import(u.href).catch((e) => { gradeMod = null; throw e; });
  }
  return gradeMod;
}
