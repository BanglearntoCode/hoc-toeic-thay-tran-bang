// Công cụ nhỏ dùng chung cho khóa ôn thi vào 10. Mọi chữ lấy từ đề đi qua text node; thẻ duy nhất được nhận là <u>.
export const LMS = window.LMS;
/** Thứ tự và tên 8 dạng câu hỏi (khớp section.type trong đề). */
export const TYPES = [
  ["pronunciation", "Phát âm"], ["dialogue", "Sắp xếp hội thoại"], ["grammar_vocab", "Ngữ pháp và từ vựng"], ["combine", "Kết hợp câu"],
  ["announcement", "Điền từ thông báo"], ["reading", "Đọc hiểu"], ["cloze", "Điền từ đoạn văn"], ["equivalent", "Câu đồng nghĩa"]
];
export const typeName = (t) => (TYPES.find((x) => x[0] === t) || [t, t])[1];
/** Dạng có văn bản: mỗi lượt là trọn một văn bản với các câu hỏi của nó. */
export const isGroup = (t) => t === "announcement" || t === "reading" || t === "cloze";

export function h(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...kids.flat(9).filter((x) => x != null && x !== false)); return n;
}
export const btn = (text, onclick, cls = "") => h("button", { type: "button", class: "btn " + cls, onclick }, text);
/** Nhóm nút chọn một: opts = [[giá trị, chữ]]. */
export const pick = (label, opts, cur, onpick) => h("div", { class: "v-pick", role: "group", "aria-label": label }, opts.map(([v, t]) => h("button", { type: "button", "aria-pressed": String(v === cur), onclick: () => onpick(v) }, t)));
export const bar = (n, total, label) => h("div", { class: "v-bar", role: "progressbar", "aria-label": label, "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": n }, h("i", { style: `width:${total ? Math.round((n / total) * 100) : 0}%` }));
export const num = (x) => String(+Number(x).toFixed(2)).replace(".", ",");
export const point = (percent) => num(percent / 10);
export const clock = (s) => { s = Math.max(0, Math.ceil(s)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
export const spent = (s) => (s >= 60 ? `${Math.floor(s / 60)} phút ${s % 60} giây` : `${s} giây`);
export const when = (x) => new Date(x).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Chữ của đề thành node: chỉ <u> cân đối được giữ, mọi thẻ khác hiện nguyên văn. */
export function rich(text) {
  const out = []; let u = null;
  String(text ?? "").split(/(<\/?u>)/).forEach((s) => {
    if (s === "<u>") { u = document.createElement("u"); out.push(u); } else if (s === "</u>") u = null; else if (s) (u || { append: (x) => out.push(x) }).append(document.createTextNode(s));
  });
  return out;
}
/** Vẽ một đoạn chữ kèm các khoảng đã tô [[từ, đến]] tính theo vị trí ký tự. */
export function paint(node, text, ranges) {
  node.replaceChildren(...rich(text)); if (!ranges || !ranges.length) return node;
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), list = []; let at = 0;
  while (walker.nextNode()) { list.push([walker.currentNode, at]); at += walker.currentNode.length; }
  list.forEach(([t, start]) => {
    ranges.map(([a, b]) => [Math.max(a - start, 0), Math.min(b - start, t.length)]).filter(([a, b]) => a < b).reverse().forEach(([a, b]) => {
      const part = t.splitText(a); part.splitText(b - a); const m = document.createElement("mark"); part.replaceWith(m); m.append(part);
    });
  });
  return node;
}
/** Gộp các khoảng chồng nhau. */
export const union = (l) => [...l].sort((a, b) => a[0] - b[0]).reduce((o, [a, b]) => { const p = o[o.length - 1]; if (p && a <= p[1]) p[1] = Math.max(p[1], b); else o.push([a, b]); return o; }, []);
