// Lưu Highlight & Ghi chú trên trình duyệt của học sinh. Không gửi đi đâu, không nằm trong dữ liệu gửi Google Sheets.
//   ttb:ielts:annotations:v1:<kỹ năng>:<hồ sơ>:<đề>:<attemptId>
// Mỗi lượt làm một khóa riêng, tách khỏi bản nháp và lịch sử điểm: lỗi lưu ở đây không ảnh hưởng việc làm bài và nộp bài.

export const NAMESPACE = 'ttb:ielts:annotations:v1:';
const enc = (s) => encodeURIComponent(String(s ?? '')).replace(/:/g, '%3A');
const area = () => { try { return window.localStorage; } catch (e) { return null; } };

export const annotationKey = (m) => NAMESPACE + [m.skill, m.learner, m.test, m.attemptId].map(enc).join(':');
/** Xóa ghi chú của một bài làm dở mà học sinh đã chọn bỏ để làm lại từ đầu. Không gọi cho bài đã nộp. */
export function dropAnnotations(meta) { try { area().removeItem(annotationKey(meta)); } catch (e) { /* bỏ qua */ } }

const str = (v) => typeof v === 'string';
const goodRange = (r) => r && str(r.t) && Number.isInteger(r.a) && Number.isInteger(r.b) && r.a >= 0 && r.b > r.a && str(r.x);
function goodItem(i) {
  if (!i || !str(i.id) || !['hl', 'note', 'quick'].includes(i.kind) || !str(i.updatedAt)) return false;
  if (i.kind !== 'hl' && !str(i.note)) return false;
  return i.kind === 'quick' || (Array.isArray(i.ranges) && i.ranges.length > 0 && i.ranges.every(goodRange));
}
const goodPending = (p) => (p && str(p.note) && Array.isArray(p.ranges) && p.ranges.every(goodRange) ? p : null);
const goodQuick = (q) => (q && str(q.note) ? q : null);

export class AnnotationStore {
  /**
   * meta: {skill, learner, cls, mode, book, test, part, attemptId}
   * fallback: bản ghi đi kèm kết quả trong phiên (khi trình duyệt không cho lưu)
   */
  constructor(meta, { fallback = null, onFail } = {}) {
    this.meta = meta; this.key = annotationKey(meta); this.onFail = onFail || (() => {});
    this.failed = false; this.dead = {}; this.items = []; this.pending = null; this.quick = null;
    const rec = this.read() || this.accept(fallback);
    this.found = !!rec;
    if (rec) this.take(rec);
  }
  /** Chỉ nhận bản ghi đúng học sinh, đúng đề, đúng lượt làm. */
  accept(r) {
    const m = this.meta;
    return r && r.v === 1 && Array.isArray(r.items) && r.skill === m.skill && r.learner === m.learner && r.test === m.test && r.attemptId === m.attemptId ? r : null;
  }
  read() { try { return this.accept(JSON.parse(area().getItem(this.key))); } catch (e) { return null; } }
  take(rec) {
    this.items = rec.items.filter(goodItem);
    this.dead = rec.dead && typeof rec.dead === 'object' ? { ...rec.dead } : {};
    this.pending = goodPending(rec.pending); this.quick = goodQuick(rec.quick);
  }
  /** Gộp với bản đang nằm trong bộ nhớ (thẻ khác có thể vừa ghi): giữ bản mới hơn của từng mục. */
  merge(rec) {
    for (const [id, at] of Object.entries(rec.dead || {})) if (!(this.dead[id] >= at)) this.dead[id] = at;
    const by = new Map(this.items.map((i) => [i.id, i]));
    for (const i of rec.items.filter(goodItem)) { const mine = by.get(i.id); if (!mine || mine.updatedAt < i.updatedAt) by.set(i.id, i); }
    this.items = [...by.values()].filter((i) => !(this.dead[i.id] >= i.updatedAt)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  record() {
    const ids = Object.keys(this.dead);
    if (ids.length > 400) ids.sort((a, b) => this.dead[a].localeCompare(this.dead[b])).slice(0, ids.length - 400).forEach((id) => delete this.dead[id]);
    return { v: 1, ...this.meta, items: this.items, dead: this.dead, pending: this.pending, quick: this.quick, updatedAt: new Date().toISOString() };
  }
  save() {
    const other = this.read();
    if (other) this.merge(other);
    try { area().setItem(this.key, JSON.stringify(this.record())); this.failed = false; }
    catch (e) { if (!this.failed) this.onFail(); this.failed = true; }
    return !this.failed;
  }
}

/**
 * Đổi highlight kiểu cũ của Reading ({pid, start, end, color, note}) sang mục mới. Không sửa dữ liệu gốc.
 * textOf(pid) → nguyên văn đoạn; mục trỏ ra ngoài đoạn bị bỏ qua.
 */
export function fromLegacy(list, part, textOf, labelOf, sign) {
  const out = [], now = new Date().toISOString();
  for (const h of Array.isArray(list) ? list : []) {
    const text = h && textOf(h.pid);
    if (!text || !Number.isInteger(h.start) || !Number.isInteger(h.end) || h.start < 0 || h.end > text.length || h.end <= h.start) continue;
    const quote = text.slice(h.start, h.end);
    const base = { part, label: labelOf(h.pid), q: null, ranges: [{ t: 'p:' + h.pid, a: h.start, b: h.end, x: sign(quote) }], text: quote.slice(0, 600), createdAt: now, updatedAt: now };
    out.push({ ...base, id: String(h.id), kind: 'hl', color: ['yellow', 'green', 'blue', 'pink'].includes(h.color) ? h.color : 'yellow' });
    if (h.note) out.push({ ...base, id: h.id + '-n', kind: 'note', note: String(h.note) });
  }
  return out;
}
/** Chiều ngược lại: giữ trường highlights cũ trong bản nháp / kết quả Reading luôn đúng với những gì đang hiện. */
export function toLegacy(items, part) {
  return items.filter((i) => i.kind !== 'quick' && i.part === part).flatMap((i) => i.ranges.filter((r) => r.t.startsWith('p:'))
    .map((r, k) => ({ id: i.id + (k ? '-' + k : ''), pid: r.t.slice(2), start: r.a, end: r.b, color: i.color || 'yellow', note: i.note || '' })));
}
