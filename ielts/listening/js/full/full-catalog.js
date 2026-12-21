// Danh mục IELTS Listening FULL TEST trên trình duyệt.
// Nguồn duy nhất: index.json của 4 Section (qua loadSection của data-loader.js – cùng kiểm tra đường dẫn, phiên bản, trạng thái).
// Cấu hình bật/tắt nằm ở ielts/data/index.json → skills[listening].fullTest. Không có database nội dung riêng.
import { loadRegistry, loadSection, loadTest, DataError } from '../data-loader.js';
import { aggregateFullTests, dataVersionOf, FULL_ID_RE, SECTION_COUNT } from './full-aggregate.mjs';

export { DataError };

let catalogPromise = null;

/** Tải danh mục (chỉ index.json – không tải đề, đáp án, audio hay transcript). */
export function loadFullCatalog() {
  if (!catalogPromise) {
    catalogPromise = (async () => {
      const { skill, sections } = await loadRegistry();
      const cfg = skill.fullTest;
      if (!cfg || cfg.status !== 'available' || skill.status !== 'available') throw new DataError('IELTS Listening Full Test đang được chuẩn bị.');
      const lists = [];
      const sectionData = new Map();
      const loadErrors = [];
      for (let n = 1; n <= SECTION_COUNT; n++) {
        const s = sections.find((x) => Number(x.number) === n);
        if (!s) { loadErrors.push(`Chưa đăng ký Section ${n}.`); continue; }
        try {
          const sec = await loadSection(s.id);
          sectionData.set(n, sec);
          lists.push({ section: n, tests: sec.tests });
        } catch (e) {
          loadErrors.push(`Section ${n}: ${e.message || 'không tải được danh sách bài'}`);
        }
      }
      const { tests, orphans } = aggregateFullTests(lists);
      // Section không tải được: mọi đề đều thiếu Section đó → "Đang cập nhật" (đã được aggregate ghi lỗi "Thiếu Section n").
      for (const t of tests) {
        if (t.status !== 'ready') continue;
        t.dataVersion = dataVersionOf(t, t.sections.map((x) => sectionData.get(x.section).dbVersion));
      }
      return { skill, cfg, tests, orphans, loadErrors, sectionData };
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
 * Tải đủ 4 Section của một đề để làm bài (đề bài + URL audio; KHÔNG tải đáp án hay transcript).
 * Trả về { cat, ft, parts:[{ section, sec, meta, questions, audioUrl, scorerUrl }] }.
 */
export async function loadFullTestParts(id) {
  const { cat, ft } = await findFullTest(id);
  if (ft.status !== 'ready') throw new DataError(`${ft.title} đang cập nhật dữ liệu: ${ft.problems.join(' ')}`);
  const sids = ft.sections.map((s) => cat.sectionData.get(s.section).section.id);
  const parts = await Promise.all(ft.sections.map(async (s, i) => {
    const T = await loadTest(sids[i], s.sourceId);   // validateQuestions + audio theo questions.json
    const nums = T.questions.groups.flatMap((g) => g.questions.map((q) => q.number)).sort((a, b) => a - b);
    const [lo, hi] = s.questionRange;
    if (nums.length !== hi - lo + 1 || nums.some((n, k) => n !== lo + k)) throw new DataError(`${s.sourceId}: số câu không đúng ${lo}–${hi}.`);
    return { section: s.section, sec: T, meta: T.meta, questions: T.questions, audioUrl: T.audioUrl, scorerUrl: T.scorerUrl, sectionId: sids[i] };
  }));
  return { cat, ft, parts };
}
