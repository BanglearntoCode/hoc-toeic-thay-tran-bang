// Danh mục IELTS Reading FULL TEST trên trình duyệt.
// Nguồn duy nhất: index.json + lesson-XX.json của 3 Passage, tải qua ielts/js/catalog.js (cùng kiểm tra đường dẫn,
// schemaVersion, validateLesson như trang luyện từng Passage). Không có database nội dung riêng.
// Bật/tắt: ielts/data/index.json → skills[reading].passages[id="full-test"].status.
import { loadCourse, loadPassage, loadLesson, findSkill, DataError } from '../../js/catalog.js?v=20261222p1';
import { aggregateReadingFullTests, crossCheckFullIndex, buildNumberMap, viewLesson, dataVersionOf, FULL_ID_RE, PASSAGE_COUNT, passageNoOf } from './rf-aggregate.mjs';

export { DataError };

let catalogPromise = null;

/** Tải danh mục (chỉ index.json của 3 Passage – không tải bài đọc hay đáp án). */
export function loadFullCatalog() {
  if (!catalogPromise) {
    catalogPromise = (async () => {
      const course = await loadCourse();
      const reading = findSkill(course, 'reading');
      if (!reading || reading.status !== 'available') throw new DataError('IELTS Reading chưa mở.');
      const cfg = (reading.passages || []).find((p) => p.id === 'full-test');
      if (!cfg || cfg.status !== 'available') throw new DataError('IELTS Reading Full Test đang được chuẩn bị.');
      const lists = [], loadErrors = [];
      for (let n = 1; n <= PASSAGE_COUNT; n++) {
        const meta = (reading.passages || []).find((p) => passageNoOf(p.id) === n);
        if (!meta) { loadErrors.push(`Chưa đăng ký Passage ${n}.`); continue; }
        try { const r = await loadPassage(meta.id); lists.push({ passage: n, passageId: meta.id, lessons: r.lessons }); }
        catch (e) { loadErrors.push(`Passage ${n}: ${e.message || 'không tải được danh sách bài'}`); }
      }
      const { tests, orphans } = aggregateReadingFullTests(lists);
      // Danh mục 20 đề khai báo sẵn (index.json → passages[full-test].tests): đối chiếu từng đề với file thật.
      if (cfg.tests) {
        const fullUrl = new URL(cfg.tests, course.url);
        try {
          const res = await fetch(fullUrl, { cache: 'no-cache' });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          crossCheckFullIndex(tests, await res.json(), fullUrl);
        } catch (e) {
          loadErrors.push(`Không tải được danh mục Full Test (${cfg.tests}): ${e.message || e}. Các đề chưa thể đối chiếu.`);
          for (const t of tests) { t.problems.push('Chưa đối chiếu được với danh mục Full Test.'); t.status = 'updating'; }
        }
      }
      return { course, cfg, tests, orphans, loadErrors };
    })();
    catalogPromise.catch(() => { catalogPromise = null; });
  }
  return catalogPromise;
}

export async function findFullTest(id) {
  if (!FULL_ID_RE.test(id || '')) throw new DataError('Mã đề Full Test không hợp lệ.');
  const cat = await loadFullCatalog();
  const ft = cat.tests.find((t) => t.id === id);
  if (!ft) throw new DataError('Không tìm thấy đề Full Test này.');
  return { cat, ft };
}

/**
 * Tải đủ 3 bài của một đề (validateLesson của catalog.js), lập ánh xạ số câu và kiểm tra tổng 40.
 * Trả về { ft, items:[{ passage, passageId, lesson, view, meta }], map, dataVersion }.
 * lesson = dữ liệu gốc (dùng để chấm); view = bản hiển thị theo số câu toàn đề.
 */
export async function loadFullTestParts(id) {
  const { ft } = await findFullTest(id);
  if (ft.status !== 'ready') throw new DataError(`${ft.title} đang cập nhật dữ liệu: ${ft.problems.join(' ')}`);
  const items = await Promise.all(ft.passages.map(async (p) => {
    const r = await loadLesson(p.passageId, p.sourceId);
    if (r.lesson.book !== undefined && (r.lesson.book !== ft.book || r.lesson.test !== ft.test)) throw new DataError(`${p.sourceId}: Cambridge/Test trong bài khác danh mục.`);
    return { passage: p.passage, passageId: p.passageId, lesson: r.lesson, meta: r.meta, expectedCount: p.questionCount };
  }));
  const map = buildNumberMap(items);
  if (!map.ok) throw new DataError(`${ft.title}: ${map.problems.join(' ')}`);
  for (const it of items) {
    it.view = viewLesson(it.lesson, map);
    if (it.view !== it.lesson) Object.defineProperty(it.view, 'baseUrl', { value: it.lesson.baseUrl, enumerable: false });
  }
  return { ft, items, map, dataVersion: dataVersionOf(items) };
}
