/*
 * Đối chiếu assets/js/course-registry.js với dữ liệu thật của từng khóa:  node tools/kiem-tra-dieu-huong.cjs
 *  - Mọi đường dẫn phải trỏ tới tệp có thật và được nhận đúng mục khi mở (resolve).
 *  - Mục đang mở hay "Sắp ra mắt" phải khớp trạng thái trong dữ liệu khóa.
 *  - Mọi trang HTML: liên kết nội bộ không trỏ tới tệp không tồn tại, không có id trùng, tệp chung cùng một phiên bản ?v=.
 * Chỉ đọc, không sửa gì.
 */
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), R = require("../assets/js/course-registry.js");
const J = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const errors = [];
const need = (cond, msg) => { if (!cond) errors.push(msg); };
const fileOf = (p) => { const f = p.split(/[?#]/)[0]; return f === "" || f.endsWith("/") ? f + "index.html" : f; };

// ---------------------------------------------------------------- mục trong registry
const items = [];
(function walk(list) { list.forEach((x) => { items.push(x); if (x.items) walk(x.items); }); })(R.GROUPS);
need(new Set(items.map((x) => x.id)).size === items.length, "Mã mục bị trùng");
items.forEach((x) => {
  if (x.soon) return need(!x.path, `${x.id}: chưa mở nhưng vẫn có đường dẫn`);
  need(x.path && !x.path.startsWith("/") && !/^https?:/.test(x.path), `${x.id}: đường dẫn phải tính từ gốc website, không có "/" ở đầu`);
  need(fs.existsSync(path.join(ROOT, fileOf(x.path))), `${x.id}: không có tệp ${x.path}`);
  const u = new URL(x.path, "http://x/"), at = R.resolve(u.pathname.slice(1), u.search, u.hash).id;
  const trail = R.trailOf(at).map((t) => t.id);
  // Nhóm chỉ có một trang chung với mục đầu tiên (Ngữ pháp), hoặc mục mở vào mục con mặc định: chấp nhận mục nằm trong nhánh
  need(at === x.id || trail.includes(x.id) || R.trailOf(x.id).some((t) => t.id === at), `${x.id}: mở ${x.path} lại nhận là "${at}"`);
});
[...R.ENTRIES, ...R.STUDENT, ...Object.values(R.PAGES)].forEach((x) => need(fs.existsSync(path.join(ROOT, fileOf(x.path))), `Không có tệp ${x.path}`));

// ---------------------------------------------------------------- trạng thái so với dữ liệu
const item = (id) => R.trailOf(id).slice(-1)[0];
const status = (id, open) => { const x = item(id); if (!x) return errors.push(`Thiếu mục ${id}`); need(!x.soon === open, `${id}: registry ${x.soon ? "chưa mở" : "đang mở"} nhưng dữ liệu ${open ? "đang mở" : "chưa mở"}`); };
const entry = (id) => R.ENTRIES.find((x) => x.id === id);
const ready = (list) => list.filter((x) => x.status === "ready").length;
const nGrammar = J("data/KHOA_NGU_PHAP_25_BUOI/danh_sach_buoi.json").length, nTenses = J("data/KHOA_LUYEN_12_THI/danh_sach_buoi.json");
need(entry("grammar").sub === `${nGrammar} chuyên đề`, `Ngữ pháp: có ${nGrammar} buổi, thẻ ghi "${entry("grammar").sub}"`);
need(entry("tenses").sub === `${ready(nTenses)} buổi luyện tập`, `12 thì: có ${ready(nTenses)} buổi đang mở, thẻ ghi "${entry("tenses").sub}"`);
J("data/KHOA_LUYEN_DE_TOEIC/danh_sach_part.json").parts.forEach((p) => status("toeic-" + p.part, p.status === "available"));
const skill = Object.fromEntries(J("ielts/data/index.json").skills.map((s) => [s.id, s]));
skill.listening.sections.forEach((s) => status("ielts-l-" + s.number, s.status === "available"));
status("ielts-l-full", skill.listening.fullTest.status === "available");
skill.reading.passages.forEach((p) => status(p.id === "full-test" ? "ielts-r-full" : "ielts-r-" + p.id.slice(-1), p.status === "available"));
J("ielts/writing/data/catalog.json").tasks.forEach((t) => status("ielts-w-" + t.id.slice(-1), t.status === "available"));
J("data/listening-a1-b2/manifest.json").levels.forEach((l) => status("nghe-" + l.id, l.status === "available"));

need(new RegExp(`trình độ ${J("data/listening-a1-b2/manifest.json").levels.filter((l) => l.status === "available").map((l) => l.id.toUpperCase()).join(", ")}$`).test(entry("nghe").sub), `Luyện nghe: thẻ ghi "${entry("nghe").sub}"`);

// ---------------------------------------------------------------- sáu thẻ viết sẵn ở trang chủ (khi không có JavaScript)
const home = fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), plain = (x) => x.replace(/<[^>]+>/g, "").trim();
const cards = [...home.matchAll(/<article class="cc" id="khoa-([\w-]+)">([\s\S]*?)<\/article>/g)];
need(cards.map((c) => c[1]).join() === R.ENTRIES.map((x) => x.id).join(), "Trang chủ: thẻ viết sẵn khác danh mục hoặc sai thứ tự");
cards.forEach(([, id, html]) => {
  const x = entry(id); if (!x) return;
  const got = [/<h3>(.*?)<\/h3>/, /cc-desc">(.*?)<\/p>/, /cc-sub">(.*?)<\/p>/].map((q) => plain((q.exec(html) || [])[1] || ""));
  need(got.join("|") === [x.title, x.desc, x.sub].join("|"), `Trang chủ, thẻ ${id}: "${got.join(" | ")}" khác danh mục`);
  [x.path, ...x.detail.map(item).filter((i) => i.path).map((i) => i.path)].forEach((p) => need(html.includes(`href="${p}"`), `Trang chủ, thẻ ${id}: thiếu liên kết ${p}`));
});

// ---------------------------------------------------------------- các trang HTML
const SKIP = new Set([".git", "node_modules", "data"]);
const pages = [];
(function find(dir) {
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).forEach((d) => {
    const p = path.posix.join(dir, d.name);
    if (d.isDirectory()) { if (!SKIP.has(d.name)) find(p); } else if (d.name.endsWith(".html")) pages.push(p);
  });
})("");
const versions = new Map();
let links = 0;
pages.forEach((p) => {
  const html = fs.readFileSync(path.join(ROOT, p), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, (s) => s.slice(0, s.indexOf(">") + 1));
  const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  ids.filter((x, i) => ids.indexOf(x) !== i).forEach((x) => errors.push(`${p}: id "${x}" bị trùng`));
  for (const m of markup.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const h = m[1];
    if (h === "" || /^(?:[a-z]+:|\/\/)/i.test(h)) continue;
    links++;
    if (h.startsWith("#")) { need(h === "#" || h === "#top" || ids.includes(h.slice(1)) || h.startsWith("#/"), `${p}: ${h} không có trong trang`); continue; }
    need(!h.startsWith("/"), `${p}: đường dẫn tuyệt đối ${h}`);
    const f = fileOf(path.posix.join(path.posix.dirname(p), h.split(/[?#]/)[0] || path.posix.basename(p)));
    need(fs.existsSync(path.join(ROOT, f)), `${p}: ${h} không tồn tại`);
    const v = /\?v=([\w.-]+)$/.exec(h);
    if (v) { if (!versions.has(f)) versions.set(f, new Map()); versions.get(f).set(v[1], p); }
  }
});
versions.forEach((v, f) => need(v.size === 1, `${f}: nhiều phiên bản ?v= (${[...v].map(([a, b]) => a + " ở " + b).join(", ")})`));

errors.forEach((e) => console.log("LỖI  " + e));
console.log(`${items.length} mục, ${pages.length} trang, ${links} liên kết nội bộ: ${errors.length ? errors.length + " lỗi" : "khớp dữ liệu, không có liên kết hỏng"}`);
process.exit(errors.length ? 1 : 0);
