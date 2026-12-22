// Mô hình chữa bài IELTS Listening (thuần, không đụng DOM, chạy được trong Node để kiểm thử).
// Chỉ ĐỌC đề, đáp án, kết quả chấm và lời thoại đã có. Không chấm lại, không đổi điểm, không tự tạo mốc thời gian.
//
// "Đơn vị chữa" (unit) = một câu, hoặc cả nhóm chọn nhiều đáp án (vd câu 17–18) vì database chấm nhóm theo unordered_set:
// không gán lựa chọn nào cho riêng câu 17 hay câu 18.
import { questionStates, keyMap, isSetGroup } from '../scoring.js';

export const STATUS = Object.freeze({
  correct: { label: 'Đúng', mark: '✓' },
  wrong: { label: 'Sai', mark: '✗' },
  blank: { label: 'Bỏ trống', mark: '–' },
  partial: { label: 'Đúng một phần', mark: '½' },
  unknown: { label: 'Chưa chấm', mark: '?' },
});

/** test(state, flagged) áp dụng cho TỪNG SỐ CÂU, nên số đếm luôn khớp với bảng điểm. */
export const FILTERS = Object.freeze([
  { id: 'all', label: 'Tất cả', unit: 'Câu', test: () => true },
  { id: 'correct', label: 'Câu đúng', unit: 'Câu đúng', test: (s) => s === 'correct' },
  { id: 'wrong', label: 'Câu sai', unit: 'Câu sai', test: (s) => s === 'wrong' },
  { id: 'blank', label: 'Bỏ trống', unit: 'Bỏ trống', test: (s) => s === 'blank' },
  { id: 'bad', label: 'Sai và bỏ trống', unit: 'Sai/trống', test: (s) => s === 'wrong' || s === 'blank' },
  { id: 'flag', label: 'Đã đánh dấu', unit: 'Đánh dấu', test: (s, f) => f },
]);

const sorted = (a) => a.slice().sort((x, y) => x - y);
export const rangeLabel = (nums) => (nums.length > 1 ? `${nums[0]}–${nums[nums.length - 1]}` : String(nums[0]));

/**
 * @param {object} o
 *   parts: [{ section, meta, questions, answers, result }]  result: kết quả scoreTest đã lưu (null nếu lượt chưa chấm)
 *   responses, flags (Iterable<number>)
 * @returns unit[] theo đúng thứ tự số câu
 */
export function buildUnits({ parts, responses, flags }) {
  const flagged = new Set(flags || []);
  const units = [];
  for (const part of parts) {
    const states = questionStates(part.questions, part.result);
    const keys = keyMap(part.answers);
    const groupRes = new Map(((part.result && part.result.groupResults) || []).map((r) => [r.groupId, r]));
    const add = (u) => {
      u.states = u.nums.map((n) => states.get(n) || 'unknown');
      u.flags = u.nums.map((n) => flagged.has(n));
      u.flagged = u.flags.some(Boolean);
      u.label = rangeLabel(u.nums);
      units.push(u);
    };
    for (const g of part.questions.groups) {
      if (isSetGroup(g)) {
        const nums = sorted(g.questionNumbers), raw = responses[g.id];
        const mine = [...new Set((Array.isArray(raw) ? raw : []).map((v) => String(v).trim().toUpperCase()).filter(Boolean))].sort();
        const r = groupRes.get(g.id), got = r ? r.correctCount : null;
        const status = got == null ? 'unknown' : got === nums.length ? 'correct' : !mine.length ? 'blank' : got === 0 ? 'wrong' : 'partial';
        add({ kind: 'set', part, group: g, question: null, key: g.id, nums, mine, keys: keys.get(nums[0]) || [], got, status });
        continue;
      }
      for (const q of g.questions) {
        const raw = responses[q.id];
        add({ kind: 'single', part, group: g, question: q, key: q.id, nums: [q.number], mine: typeof raw === 'string' ? raw.trim() : '',
          keys: keys.get(q.number) || [], got: null, status: states.get(q.number) || 'unknown' });
      }
    }
  }
  return units.sort((a, b) => a.nums[0] - b.nums[0]);
}

/** Số câu (không phải số đơn vị) của unit thỏa bộ lọc. */
export const matchCount = (u, f) => u.nums.filter((_, i) => f.test(u.states[i], u.flags[i])).length;
export const filterUnits = (units, f) => units.filter((u) => matchCount(u, f) > 0);
export const filterTotal = (units, f) => units.reduce((s, u) => s + matchCount(u, f), 0);

/** "Câu sai 3/6"; nhóm hai câu cùng thỏa bộ lọc: "Câu sai 3–4/6". Unit không thuộc bộ lọc → "–/6". */
export function positionLabel(units, f, cur) {
  let before = 0;
  const total = filterTotal(units, f);
  for (const u of units) {
    const c = matchCount(u, f);
    if (u === cur) return `${f.unit} ${c ? rangeLabel(c > 1 ? [before + 1, before + c] : [before + 1]) : '–'}/${total}`;
    before += c;
  }
  return `${f.unit} –/${total}`;
}
/** Đơn vị kế tiếp (dir = 1) hoặc trước đó (dir = −1) trong bộ lọc, kể cả khi câu đang xem không thuộc bộ lọc. */
export function neighbour(units, f, cur, dir) {
  const i = units.indexOf(cur);
  for (let k = i + dir; k >= 0 && k < units.length; k += dir) if (matchCount(units[k], f)) return units[k];
  return null;
}

/** Nội dung phương án của một ký hiệu (rỗng nếu đề chỉ có chữ cái trên bản đồ). */
export function optionText(unit, id) {
  const q = unit.question, list = q && Array.isArray(q.options) && q.options.length ? q.options : unit.group.options || [];
  const o = list.find((x) => x.id === id);
  return o && o.text && String(o.text).trim() !== o.id ? String(o.text) : '';
}
export const isChoice = (u) => u.kind === 'set' || u.question.inputType !== 'text';

// ---------- Lời thoại ----------
const ENDS = /[.?!…]["'”’)\]]*\s*$/;
const MAX_EXTEND = 3;
/**
 * Đoạn lời thoại hiển thị mặc định của một câu: vùng nghe (segmentIds) + một dòng trước, một dòng sau,
 * rồi nới thêm tối đa 3 dòng mỗi phía để không cắt giữa câu nói của cùng một người.
 * @returns {Set<number>} chỉ số các dòng
 */
export function excerptOf(segments, cues) {
  const pos = new Map(segments.map((s, i) => [s.id, i]));
  const out = new Set();
  for (const c of cues) {
    const idx = c.segmentIds.map((id) => pos.get(id));
    let a = Math.max(0, Math.min(...idx) - 1), b = Math.min(segments.length - 1, Math.max(...idx) + 1);
    const joined = (i) => segments[i].speaker === segments[i + 1].speaker && !ENDS.test(segments[i].text);   // dòng i nối liền dòng i+1
    for (let k = 0; k < MAX_EXTEND && a > 0 && joined(a - 1); k++) a--;
    for (let k = 0; k < MAX_EXTEND && b < segments.length - 1 && joined(b); k++) b++;
    for (let i = a; i <= b; i++) out.add(i);
  }
  return out;
}
