/* Hàm dùng chung cho các kịch bản kiểm thử giao diện (Playwright). Mọi request ra ngoài bị chặn; Apps Script được giả lập. */
const { spawn } = require("child_process"), path = require("path"), fs = require("fs");
const { chromium } = require("playwright");
const PORT = Number(process.env.PORT) || 8801, OLD_PORT = PORT + 1;
const url = (old) => `http://127.0.0.1:${old ? OLD_PORT : PORT}/hoc-toeic-thay-tran-bang/`;
const SHOTS = process.env.SHOTS || "/tmp/shots";
fs.mkdirSync(SHOTS, { recursive: true });
const PROFILE = { id: "hs-test1", name: "Học Sinh Thử", classCode: "IELTS K1", createdAt: "2026-01-01T00:00:00Z" };

let kids = [];
async function serve() {
  const go = (port, extra) => { const k = spawn(process.execPath, [path.join(__dirname, "serve.cjs"), String(port), ...extra], { stdio: "ignore" }); kids.push(k); };
  go(PORT, []);
  if (process.env.OLD) go(OLD_PORT, [process.env.OLD]);
  for (let i = 0; i < 50; i++) { try { if ((await fetch(url())).ok) break; } catch (e) { /* đợi */ } await new Promise((r) => setTimeout(r, 100)); }
}
/** o: { vp: [w, h], old, touch, scale, storage: {khóa: giá trị}, reply(payload) → phản hồi giả của Apps Script hoặc "offline" } */
async function page(browser, o = {}) {
  const vp = o.vp || [1366, 768];
  const ctx = await browser.newContext({ viewport: { width: vp[0], height: vp[1] }, deviceScaleFactor: o.dpr || 1, hasTouch: !!o.touch, isMobile: !!o.touch });
  ctx.setDefaultTimeout(8000);
  const p = await ctx.newPage();
  p.base = url(o.old); p.errs = []; p.posts = [];
  p.on("pageerror", (e) => p.errs.push("pageerror " + e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/ERR_|Failed to load resource/.test(m.text())) p.errs.push(m.text()); });
  await ctx.route((u) => !/^http:\/\/127\.0\.0\.1/.test(u.href), (r) => {
    const q = r.request();
    if (/script\.google/.test(q.url())) {
      let d = {}; try { d = JSON.parse(q.postData() || "{}"); } catch (e) { /* bỏ qua */ }
      p.posts.push(d);
      const a = o.reply ? o.reply(d, q) : { ok: true, attemptId: d.attemptId, submissionId: d.submissionId };
      if (a === "offline") return r.abort();
      return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(a) });
    }
    if (q.method() === "GET" && /fonts\.(googleapis|gstatic)\.com/.test(q.url())) return process.env.FONTS ? r.continue() : r.abort();
    return r.abort();
  });
  await p.addInitScript(([pf, extra]) => {
    const set = (k, v) => { if (!localStorage.getItem(k)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); };
    if (!sessionStorage.getItem("kt-init")) {
      sessionStorage.setItem("kt-init", "1");
      if (pf) { set("ttb:ielts:v2:profiles", [pf]); set("ttb:ielts:v2:active-profile", JSON.stringify(pf.id)); set("tb-toeic-student-v1", { name: pf.name, className: "TOEIC GEN 1" }); }
      for (const [k, v] of Object.entries(extra || {})) set(k, v);
    }
  }, [o.anon ? null : PROFILE, o.storage || null]);
  return p;
}
let ok = 0, bad = 0;
function check(name, cond, info) { if (cond) ok++; else { bad++; } console.log((cond ? "  đạt   " : "  LỖI   ") + name + (cond || info === undefined ? "" : "  → " + JSON.stringify(info))); }
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + ".png") });
/** Phần tử có nằm trọn trong vùng nhìn thấy và không bị phần tử khác đè lên không. */
const visibleAt = (loc) => loc.evaluate((n) => {
  const r = n.getBoundingClientRect();
  const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = r.top + Math.min(r.height / 2, 30);
  const t = document.elementFromPoint(x, y);
  return r.top >= -1 && r.top + Math.min(r.height, innerHeight) <= innerHeight + 1 && !!t && (t === n || n.contains(t) || t.contains(n));
});
const overflowX = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Chạy: main(browser) rồi in tổng kết, tắt máy chủ. */
async function run(title, main) {
  console.log("== " + title);
  await serve();
  const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  try { await main(b); } catch (e) { bad++; console.log("  LỖI   kịch bản dừng: " + e.stack.split("\n").slice(0, 6).join("\n")); }
  await b.close(); kids.forEach((k) => k.kill());
  console.log(`== ${title}: ${ok} đạt, ${bad} lỗi`);
  process.exit(bad ? 1 : 0);
}
module.exports = { run, page, check, shot, visibleAt, overflowX, PROFILE, SHOTS };
