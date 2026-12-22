// Tiện ích cho Highlight & Ghi chú: đổi qua lại giữa vùng chọn trên màn hình và vị trí ký tự trong đề.
//
// Mỗi mẩu chữ có thể tô mang thuộc tính data-an="<mã ổn định>" do các hàm vẽ đề gắn vào.
//   data-an-raw : vị trí đếm trên nguyên văn (đoạn bài đọc, tương thích highlight đã lưu trước đây)
//   không có    : vị trí bỏ qua khoảng trắng và dấu gạch dưới, để màn làm bài và màn xem lại cho cùng kết quả
// Ô nhập, nút, số câu, đáp án và các dòng nhắc không nằm trong phần tô được.

const SKIP = 'input,textarea,select,button,option,audio,[data-an-skip],.ie-blank-num,.ie-qnum,.ie-sr,.il-qnum,.il-warn,.il-rans,.il-rkey';
const elementOf = (n) => (n && n.nodeType === 1 ? n : n && n.parentElement);

function textNodes(target) {
  const out = [];
  const w = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
  for (let t = w.nextNode(); t; t = w.nextNode()) {
    const p = t.parentElement;
    const skip = p.closest(SKIP);
    if (skip && target.contains(skip)) continue;
    if (p.closest('[data-an]') === target) out.push(t);
  }
  return out;
}
/** Bản đồ ký tự của một mẩu chữ: chars[i] = [text node, vị trí trong node]; text = chuỗi dùng để đếm vị trí. */
export function mapOf(target) {
  const raw = target.hasAttribute('data-an-raw');
  const chars = []; let text = '';
  for (const node of textNodes(target)) {
    for (let i = 0; i < node.data.length; i++) {
      if (!raw && /[\s_]/.test(node.data[i])) continue;
      chars.push([node, i]); text += node.data[i];
    }
  }
  return { chars, text };
}
/** Dấu vân tay của đoạn đã tô: đủ để biết nội dung đề còn khớp hay không, không lưu nguyên đoạn dài. */
export const sign = (s) => (s.length <= 160 ? s : s.slice(0, 80) + s.slice(-80));

const visible = (n) => n.getClientRects().length > 0;

/**
 * Đọc vùng đang bôi đen. roots: [{el, part, side}].
 * Trả về {root, ranges:[{t,a,b,x}], text, range} hoặc null (ngoài đề, trong ô nhập, hoặc kéo qua hai cột).
 */
export function readSelection(roots) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  const rootAt = (n) => roots.find((r) => r.el.contains(n));
  const from = rootAt(range.startContainer);
  let to = rootAt(range.endContainer);
  // Bấm ba lần để chọn cả đoạn: trình duyệt đặt điểm cuối ở đầu khối kế tiếp, coi như vẫn thuộc khối trước.
  if (from && to && to !== from && range.endOffset === 0) to = null;
  if (from && to && from !== to) return null;
  const root = from || to;
  if (!root || !visible(root.el)) return null;
  const ranges = []; const parts = [];
  for (const target of root.el.querySelectorAll('[data-an]')) {
    if (!range.intersectsNode(target)) continue;
    const { chars, text } = mapOf(target);
    let a = -1, b = -1;
    chars.forEach(([node, i], k) => {
      if (range.comparePoint(node, i) < 0 || range.comparePoint(node, i + 1) > 0) return;
      if (a < 0) a = k;
      b = k + 1;
    });
    if (a < 0) continue;
    while (a < b && /\s/.test(text[a])) a++;
    while (b > a && /\s/.test(text[b - 1])) b--;
    if (a >= b) continue;
    ranges.push({ t: target.dataset.an, a, b, x: sign(text.slice(a, b)) });
    parts.push(quoteOf(chars, a, b));
  }
  if (!ranges.length) return null;
  return { root, ranges, text: parts.join(' … ').slice(0, 600), range: range.cloneRange() };
}
/** Trích nguyên văn (giữ khoảng trắng như trên đề) của [a, b). */
function quoteOf(chars, a, b) {
  let s = '', prev = null;
  for (let k = a; k < b; k++) {
    const [node, i] = chars[k];
    if (prev) s += prev[0] === node ? node.data.slice(prev[1] + 1, i) : (/\s$/.test(prev[0].data) || /^\s/.test(node.data) || prev[0].parentElement.matches('.ie-mc-code,.ie-bank-code,.il-opt-id,dt') ? ' ' : '');
    s += node.data[i]; prev = chars[k];
  }
  return s.replace(/_{3,}/g, '…').replace(/\s+/g, ' ').trim();
}

/** Gỡ mọi dấu tô trong một mẩu chữ, trả DOM về như lúc mới vẽ. */
export function unpaint(target) {
  let had = false;
  target.querySelectorAll('.an-dot').forEach((n) => { n.remove(); had = true; });
  target.querySelectorAll('.an-m').forEach((n) => { n.replaceWith(...n.childNodes); had = true; });
  if (had) target.normalize();
}
/**
 * Vẽ các đoạn tô lên một mẩu chữ. segs: [{a, b, cls, hl, notes:[id]}] không chồng nhau, tăng dần.
 * Chỉ bọc text node bằng <span>, không thay nội dung, không đụng ô nhập.
 */
export function paintSegments(target, map, segs) {
  const wraps = [];
  for (const s of segs) {
    let k = s.a;
    while (k < s.b) {
      const node = map.chars[k][0], first = map.chars[k][1];
      let last = first;
      while (k < s.b && map.chars[k][0] === node) { last = map.chars[k][1]; k++; }
      wraps.push({ node, from: first, to: last + 1, seg: s, end: k >= s.b });
    }
  }
  // Đi từ cuối về đầu để việc cắt text node không làm lệch các vị trí phía trước.
  for (const w of wraps.reverse()) {
    let node = w.node;
    if (w.to < node.data.length) node.splitText(w.to);
    if (w.from > 0) node = node.splitText(w.from);
    const span = document.createElement('span');
    span.className = 'an-m ' + w.seg.cls;
    if (w.seg.hl) span.dataset.anHl = w.seg.hl;
    if (w.seg.notes.length) span.dataset.anNote = w.seg.notes.join(' ');
    node.replaceWith(span); span.append(node);
    if (w.end && w.seg.dot) {
      const dot = document.createElement('button');
      dot.type = 'button'; dot.className = 'an-dot'; dot.tabIndex = -1; dot.dataset.anNote = w.seg.dot;
      dot.setAttribute('aria-label', 'Xem ghi chú'); dot.title = 'Xem ghi chú';
      span.after(dot);
    }
  }
}

/** Vùng nhìn thấy thật (tính cả thu phóng bằng tay và bàn phím ảo). */
export function viewBox() {
  const v = window.visualViewport;
  if (!v) return { left: 0, top: 0, right: document.documentElement.clientWidth, bottom: window.innerHeight };
  return { left: v.offsetLeft, top: v.offsetTop, right: v.offsetLeft + v.width, bottom: v.offsetTop + v.height };
}
/** Khung cuộn gần nhất chứa phần tử (để biết phần đề đang hiện tới đâu). */
export function scrollBoxOf(n) {
  for (let p = elementOf(n); p && p !== document.body; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return null;
}
export const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const PATHS = {
  note: 'M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 9h7M8.5 12.5h4',
  erase: 'M20 20H9l-5-5 9.5-9.5a1.5 1.5 0 0 1 2.1 0l3.9 3.9a1.5 1.5 0 0 1 0 2.1L11 20M9 10l6 6',
  close: 'M6 6l12 12M18 6L6 18',
  trash: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5',
  plus: 'M12 5v14M5 12h14',
};
export function svg(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'an-ico');
  p.setAttribute('d', PATHS[name]); s.append(p);
  return s;
}
