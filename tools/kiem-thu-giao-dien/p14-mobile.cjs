/* Prompt 14 – ma trận trang × thiết bị. Kích thước màn hình do Chromium mô phỏng, KHÔNG phải máy thật; zoom 125% mô phỏng bằng cách
   chia kích thước màn hình cho 1,25 (đúng cách trình duyệt thu hẹp vùng CSS khi phóng to).
   Chạy: node tools/kiem-thu-giao-dien/p14-mobile.cjs [--old] [--out=tệp.json] [--w=390,768] [tên trang…]
   --old đo mã cũ trong thư mục OLD (cùng bước, cùng dữ liệu giả) để so trước/sau. */
const { run, page, check, shot } = require("./lib.cjs"), { seed } = require("./mau.cjs"), fs = require("fs");
const arg = (k) => { const a = process.argv.find((x) => x.startsWith("--" + k)); return a && (a.split("=")[1] || true); };
const old = !!arg("old"), names = process.argv.slice(2).filter((x) => !x.startsWith("--")), ws = arg("w") && String(arg("w")).split(",").map(Number);
const VPS = [[360, 800], [390, 844], [412, 915], [768, 1024], [844, 390], [1280, 720], [1366, 768], [312, 675, "390 zoom 125%"], [1093, 614, "1366 zoom 125%"]].filter((v) => !ws || ws.includes(v[0]));
const T = (n, h) => `toeic-part.html?part=${n}#test-01${h}`;
/** Mỗi trang: [tên, địa chỉ, các bước bấm trước khi đo]. Bước không thấy nút trong 4 giây được ghi là lỗi, không bỏ qua. */
const ROUTES = (K) => [
  ["trang-chu", "index.html"], ["toeic", "toeic.html"], ["ngu-phap", "grammar.html"], ["12-thi", "tenses.html"], ["topic", "topic.html"], ["ielts", "ielts/index.html"], ["nghe-a1b2", "luyen-nghe/index.html"], ["nghe-a1-ds", "luyen-nghe/index.html#/a1"],
  ["viec-hoc", "viec-hoc.html", [".vh-gate .btn"]], ["so-tay", "so-tay.html", [".vh-gate .btn"]], ["so-tay-lam", "so-tay.html", [".vh-gate .btn", ".st-go .btn"]],
  ["bai-tap-chon", "bai-tap.html?course=grammar#B01"], ["bai-tap-lam", "bai-tap.html?course=grammar#B02", [".format-card >> nth=1", "@ten", 'form button[type="submit"]']], ["12thi-lam", "bai-tap.html?course=tenses#B02", [".format-card >> nth=1", "@ten", 'form button[type="submit"]']], ["bai-tap-ket-qua", "bai-tap.html?course=grammar&xem=g2#B01"],
  ...[1, 2, 3, 4, 5, 6, 7].flatMap((n) => [[`p${n}-ds`, `toeic-part.html?part=${n}`], [`p${n}-lam`, T(n, "").replace("test-01", "test-02"), ['.btn:has-text("Bắt đầu") >> visible=true']], [`p${n}-ket-qua`, T(n, "-ket-qua")]]),
  ["reading-ds", "ielts/reading.html"], ["reading-p2-ds", "ielts/passage.html?p=passage-2"], ["reading-lam", "ielts/lesson.html?p=passage-2&l=ielts-r-p2-c20-t3", ["text=/^Bắt đầu làm bài/"]], ["reading-ket-qua", `ielts/lesson.html?p=passage-2&l=${K.rid}&xem=r1`],
  ["reading-full-ds", "ielts/reading-full/index.html"], ["reading-full-lam", "ielts/reading-full/exam.html?id=CAM20-T03", ["main .btn, dialog .btn >> visible=true"]],
  ["tu-vung", "ielts/vocab.html"], ["tu-vung-bai", `ielts/vocab.html?p=passage-2&l=${K.rid}`], ["tu-vung-the", `ielts/vocab.html?p=passage-2&l=${K.rid}&mode=flash&scope=lesson`], ["tu-vung-quiz", `ielts/vocab.html?p=passage-2&l=${K.rid}&mode=quiz`],
  ["writing-ds", "ielts/writing/index.html#task-2"], ["writing-lam", "ielts/writing/index.html#wt2-14"],
  ["nghe-ds", "ielts/listening/index.html"], ["nghe-section", "ielts/listening/section.html?s=section-2"], ["nghe-lam", "ielts/listening/practice.html?s=section-2&t=CAM15-T02-S02"], ["nghe-ket-qua", `ielts/listening/result.html?s=section-${K.l.n}&t=${K.l.t.id}&a=l1`],
  ["nghe-full-ds", "ielts/listening/full-test.html"], ["nghe-full-lam", "ielts/listening/full-test-exam.html?id=CAM15-T01"],
  ["a1-lam", "luyen-nghe/index.html#/a1/bai/a1-u04-l03"], ["a1-ket-qua", "luyen-nghe/index.html#/a1/bai/a1-u01-l01/ket-qua"],
].filter((r) => !names.length || names.includes(r[0]));

/** Đo trong trang. Trả về danh sách [loại, chi tiết]. */
function audit(touch) {
  const out = [], W = document.documentElement.clientWidth, H = innerHeight;
  const vis = (n) => { if (!n.checkVisibility || !n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false; const r = n.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
  const id = (n) => (n.id ? "#" + n.id.replace(/\d+/g, "N") : n.tagName.toLowerCase() + (typeof n.className === "string" && n.className ? "." + n.className.trim().split(/\s+/).filter((c) => !/^is-/.test(c)).slice(0, 2).join(".") : ""));
  const add = (k, n, x) => out.push([k, id(n) + (x ? " " + x : "")]);
  const dlg = [...document.querySelectorAll("dialog[open], .modal")].filter(vis).pop(), root = dlg || document.body, all = [...root.querySelectorAll("*")].filter(vis);
  const inScroll = (n) => { for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true; return false; };
  const over = document.documentElement.scrollWidth - W;
  if (over > 0) { const bad = all.filter((n) => n.getBoundingClientRect().right > W + 1 && !inScroll(n)); add("cuon-ngang", bad[bad.length - 1] || document.body, `+${over}px`); }
  for (const n of all) {
    const c = getComputedStyle(n);
    if (/hidden|clip/.test(c.overflowX) && n.scrollWidth > n.clientWidth + 2 && n.clientWidth > 8 && n.innerText && n.innerText.trim() && !/auto|scroll/.test(c.overflowX) && [...n.childNodes].some((t) => t.nodeType === 3 && t.data.trim())) add("chu-cat", n, `${n.scrollWidth}>${n.clientWidth}`);
    if (/hidden|clip/.test(c.overflowY) && n.scrollHeight > n.clientHeight + 4 && n.clientHeight > 8 && [...n.childNodes].some((t) => t.nodeType === 3 && t.data.trim())) add("chu-cat-doc", n, `${n.scrollHeight}>${n.clientHeight}`);
  }
  // Nút trông nhỏ nhưng vùng nhận chạm (::after) đủ 40px thì đạt
  const hit = (n) => { n.scrollIntoView({ block: "center" }); const b = n.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, at = (dx, dy) => { const t = document.elementFromPoint(x + dx, y + dy); return t && (t === n || n.contains(t)); }; return (b.height >= 40 || (at(0, -19) && at(0, 19))) && (b.width >= 36 || (at(-18, 0) && at(18, 0))); };
  const ctl = all.filter((n) => n.matches("a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[tabindex='0']"));
  for (const n of ctl) {
    if (n.matches("a[href],button,summary,[role=button]")) { const t = n.getAttribute("aria-label") || n.innerText || n.title || [...n.querySelectorAll("img")].map((i) => i.alt).join("") || (n.getAttribute("aria-labelledby") && "x"); if (!t || !t.trim() || (t.trim().length === 1 && !/[\p{L}\p{N}]/u.test(t))) add("thieu-nhan", n, t); }
    else if (n.matches("input,select,textarea") && !(n.labels && n.labels.length) && !n.getAttribute("aria-label") && !n.getAttribute("aria-labelledby") && !n.title) add("thieu-nhan", n);
    if (touch) {
      if (n.matches("textarea,select,input:not([type=radio]):not([type=checkbox]):not([type=range])") && parseFloat(getComputedStyle(n).fontSize) < 16) add("chu-o-nhap-nho", n, getComputedStyle(n).fontSize);
      let r = n.getBoundingClientRect();
      if (n.matches("[type=radio],[type=checkbox]") && n.labels && n.labels[0]) { const l = n.labels[0].getBoundingClientRect(); r = { width: Math.max(r.width, l.width), height: Math.max(r.height, l.height) }; }
      const inline = n.matches("a[href]") && getComputedStyle(n).display === "inline";
      if (!inline && !n.matches("[tabindex='0']:not(a):not(button):not(input):not(select):not(textarea):not(summary)") && (r.height < 40 || r.width < 36) && !hit(n)) add("nut-nho", n, `${Math.round(r.width)}×${Math.round(r.height)}`);
    }
  }
  const junk = /\b(undefined|NaN|\[object Object\])|(null){1,}(?=\s|$)/.exec(root.innerText); if (junk) out.push(["chu-rac", junk[0]]);
  // Focus lần lượt (tối đa 60 ô, luôn gồm ô cuối): ô đang focus có bị thanh cố định che không
  const f = ctl.filter((n) => !n.disabled && n.tabIndex >= 0 && !n.closest("[inert]")), step = Math.max(1, Math.ceil(f.length / 60)), smooth = document.documentElement.style.scrollBehavior; document.documentElement.style.scrollBehavior = "auto";
  f.forEach((n, i) => {
    if (i % step && i !== f.length - 1) return;
    n.focus(); if (document.activeElement !== n) return;
    const box = n.matches("[type=radio],[type=checkbox]") && n.labels && n.labels[0] ? n.labels[0] : n, b = box.getBoundingClientRect();
    if (b.height > H * .6) return;
    const x = Math.min(W - 2, Math.max(1, b.left + Math.min(b.width / 2, 40))), y = b.top + b.height / 2, t = y >= 0 && y < H ? document.elementFromPoint(x, y) : null;
    if (!t) return add("focus-ngoai-man", n, Math.round(y) + "/" + H);
    if (!(t === box || box.contains(t) || t.contains(box) || (n.labels && [...n.labels].some((l) => l.contains(t))))) add("focus-bi-che", n, "bởi " + id(t));
  });
  document.documentElement.style.scrollBehavior = smooth;
  // Phần màn hình bị thanh cố định chiếm khi đang ở giữa trang
  if (!dlg) { scrollTo(0, Math.min(600, document.documentElement.scrollHeight / 2)); let used = 0; for (const n of all) if (/fixed|sticky/.test(getComputedStyle(n).position) && ![...document.querySelectorAll("*")].some((p) => p !== n && p.contains(n) && /fixed|sticky/.test(getComputedStyle(p).position))) { const r = n.getBoundingClientRect(); if (r.width > W * .6 && r.height < H * .9 && (r.top <= 80 || r.bottom >= H - 80)) used += Math.max(0, Math.min(H, r.bottom) - Math.max(0, r.top)); } if (used > H * .4) out.push(["thanh-chiem-cho", Math.round(used) + "/" + H]); }
  const seen = new Map(); out.forEach(([k, d]) => { const key = k + "|" + d.replace(/[\d.]+[×>\/][\d.]+|\d+px/g, ""), v = seen.get(key); if (v) v[2]++; else seen.set(key, [k, d, 1]); });
  return [...seen.values()];
}

run(`Prompt 14 – ma trận màn hình (${old ? "mã cũ" : "mã mới"})`, async (b) => {
  const { s, K } = await seed(); K.rid = Object.values(s).find((x) => x && x.attemptId === "r1").lessonId;
  const jobs = VPS.flatMap((vp) => ROUTES(K).map((r) => ({ vp, r }))), table = {};
  const one = async ({ vp, r: [name, url, steps = []] }) => {
    const key = vp[2] || vp.slice(0, 2).join("×"), touch = vp[0] < 1000 && key !== "1366 zoom 125%", p = await page(b, { vp, touch, old, storage: s }), res = [];
    try {
      await p.goto(p.base + url); await p.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
      for (const x of steps) { if (x === "@ten") { await p.locator("#studentName").fill("Học Sinh Thử"); await p.locator("#studentClass").selectOption({ index: 1 }); continue; } const n = p.locator(x).first(); await n.waitFor({ timeout: 4000 }); if (/vh-gate/.test(x)) for (const c of await p.locator(".vh-person input").all()) await c.check(); await n.click(); await p.waitForTimeout(250); }
      await p.waitForTimeout(150); if (vp[0] === 390 || vp[0] === 844) await shot(p, `p14-${name}-${vp[0]}${old ? "-truoc" : ""}`);
      res.push(...await p.evaluate(audit, touch));
    } catch (e) { res.push(["khong-chay-duoc", String(e.message).split("\n")[0].slice(0, 120), 1]); }
    if (p.errs.length) res.push(["loi-js", p.errs[0].slice(0, 160), p.errs.length]);
    if (p.posts.length) res.push(["gui-ngoai-y-muon", String(p.posts.length), 1]);
    (table[name] = table[name] || {})[key] = res; await p.context().close();
  };
  await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) await one(jobs.shift()); }));
  fs.writeFileSync(arg("out") || `/tmp/p14-${old ? "truoc" : "sau"}.json`, JSON.stringify(table, null, 1));
  for (const [n, row] of Object.entries(table)) for (const [vp, res] of Object.entries(row)) { const hard = res.filter((x) => !/nut-nho|chu-o-nhap/.test(x[0])); check(`${n} @ ${vp}`, !hard.length, hard); }
});
