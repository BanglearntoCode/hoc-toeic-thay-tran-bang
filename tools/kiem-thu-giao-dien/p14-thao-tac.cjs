/* Prompt 14 – thao tác trên TOEIC Part 1–4 và IELTS Listening (các khóa khác đã có thao tác tương ứng trong p05–p13).
   Chạy: [OLD=<thư mục mã cũ>] node tools/kiem-thu-giao-dien/p14-thao-tac.cjs [p1|p2|p3|p4|s1|s2|s3|s4|full]
   Chromium mô phỏng cảm ứng; bàn phím ảo và Safari trên iPhone cần thử bằng máy thật. */
const { run, page, check, shot, overflowX, visibleAt } = require("./lib.cjs");
const only = process.argv.slice(2), VOLATILE = /^(attemptId|submissionId|id|startedAt|submittedAt|sentAt|updatedAt|clientSentAt|queuedAt|elapsedMs|durationSec|durationSeconds|timeSpent\w*|elapsed\w*|student|userAgent|resultId|createdAt|savedAt|lastSavedAt|audioPosition|nextTryAt)$/;
const clean = (x) => JSON.stringify(x, (k, v) => (VOLATILE.test(k) ? undefined : v));
const hist = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => /history/i.test(k)).sort().map((k) => [k, JSON.parse(localStorage[k])]));
const audio = (p) => p.evaluate(() => { const a = [...document.querySelectorAll("audio")].find((x) => x.currentSrc || x.src); return a && { t: a.currentTime, on: !a.paused, r: a.playbackRate }; });
/** Trả lời mọi câu đang hiện theo quy tắc cố định; nhóm chọn nhiều đáp án: chọn hai ô đầu; ô chữ: gõ cả tiếng Việt có dấu. */
const answer = (p) => p.evaluate(() => {
  const g = {}; document.querySelectorAll('main input[type="radio"], main input[type="checkbox"]').forEach((n) => { if (/mode/.test(n.name) || !n.name || n.closest(".ls-settings, .ls-set")) return; (g[n.name] = g[n.name] || []).push(n); });
  Object.entries(g).forEach(([k, v]) => { const i = Number((/(\d+)$/.exec(k) || [0, 1])[1]); if (v[0].type === "checkbox") v.slice(0, 2).forEach((x) => !x.checked && x.click()); else if (i % 5) v[(i * 7) % v.length].click(); });
  document.querySelectorAll("main input.il-input").forEach((n, i) => { n.value = i % 2 ? "Trường học số " + i : "ten"; n.dispatchEvent(new Event("input", { bubbles: true })); n.dispatchEvent(new Event("change", { bubbles: true })); });
  document.querySelectorAll("main select:not(.ls-speed):not(.il-speed)").forEach((n, i) => { if (n.options.length > 2) { n.selectedIndex = 1 + (i % (n.options.length - 1)); n.dispatchEvent(new Event("change", { bubbles: true })); } });
  return Object.keys(g).length;
});
const dbl = async (loc) => { const b = await loc.boundingBox(), pg = loc.page(); await pg.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { clickCount: 2, delay: 5 }); };

async function toeic(b, n) {
  const out = [];
  for (const old of process.env.OLD ? [true, false] : [false]) {
    let net = "offline"; const p = await page(b, { vp: [390, 844], touch: true, old, reply: (d) => (net === "offline" ? "offline" : { ok: true, attemptId: d.attemptId, submissionId: d.submissionId }) }), T = `P${n}${old ? " (mã cũ)" : ""}`;
    await p.goto(p.base + `toeic-part.html?part=${n}#test-01`); await p.locator('.btn:has-text("Bắt đầu làm bài")').click(); await p.waitForSelector("main input[type=radio]", { state: "attached" });
    const next = n === 1 ? '.btn:has-text("Câu sau")' : ".p3-gbar-btn >> nth=1", steps = n === 2 ? 1 : 10;
    if (!old) {
      await p.locator(".p1-start").click(); await p.waitForFunction(() => { const a = document.querySelector("audio"); return a && a.currentTime > .6; }); const a0 = await audio(p);
      await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(300); const a1 = await audio(p);
      check(`${T}: xoay ngang khi đang nghe, audio chạy tiếp`, a1.on && a1.t >= a0.t, [a0, a1]); await shot(p, `p14-xoay-p${n}`); await p.setViewportSize({ width: 390, height: 844 });
      const q = await p.context().newPage(); await q.goto("about:blank"); await q.waitForTimeout(400); await q.close(); const a2 = await audio(p); check(`${T}: sang thẻ khác rồi quay lại, audio không về 0`, a2.t > a1.t, [a1, a2]);
      if (n !== 2) { await p.locator(next).click(); const a3 = await audio(p); check(`${T}: chuyển câu không làm audio về 0`, a3.t >= a2.t && a3.on, [a2, a3]); await p.locator(n === 1 ? '.btn:has-text("Câu trước")' : ".p3-gbar-btn >> nth=0").click(); }
    }
    for (let i = 0; i < steps; i++) { await answer(p); if (i < steps - 1) await p.locator(next).click(); }
    await p.waitForTimeout(500);
    if (!old) {
      const d0 = await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => /tb-toeic-draft/.test(x)); return k && Object.keys(JSON.parse(localStorage[k]).answers || JSON.parse(localStorage[k]).picks || {}).length; });
      await p.reload(); await p.waitForSelector("main input[type=radio], .tsub-form, .modal, .btn", { state: "attached" }); await p.waitForTimeout(400); const go = p.locator('.btn:has-text("Bắt đầu làm bài"), .btn:has-text("Tiếp tục")').filter({ visible: true }); if (await go.count()) await go.first().click(); await p.waitForTimeout(300);
      const d1 = await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => /tb-toeic-draft/.test(x)); return k && Object.keys(JSON.parse(localStorage[k]).answers || JSON.parse(localStorage[k]).picks || {}).length; });
      check(`${T}: tải lại không mất câu trả lời`, d0 > 5 && d0 === d1, [d0, d1]);
      const s = p.locator(".p1-submit").first(); await s.focus(); await p.keyboard.press("Enter"); await p.waitForSelector(".modal"); await p.keyboard.press("Escape"); await p.waitForTimeout(100);
      check(`${T}: Escape đóng hộp nộp, focus về nút Nộp bài`, !(await p.locator(".modal").count()) && await s.evaluate((x) => x === document.activeElement));
      await dbl(s); await p.waitForTimeout(450); check(`${T}: chạm nhanh hai lần vào Nộp bài, hộp xác nhận vẫn mở`, (await p.locator(".modal").count()) === 1);
    } else await p.locator(".p1-submit").first().click();
    if (old) await p.locator(".modal .btn:not(.btn-ghost)").click(); else await dbl(p.locator(".modal .btn:not(.btn-ghost)"));
    await p.waitForSelector(".is-result, .p1-score, .rv", { state: "attached" }); await p.waitForTimeout(700);
    const h = await hist(p), cnt = Object.values(h[0][1])[0].length;
    if (!old) {
      const ids = new Set(p.posts.map((x) => x.attemptId || x.submissionId)); check(`${T}: chỉ một lượt được lưu, mọi lần gửi cùng một mã`, cnt === 1 && ids.size === 1, [cnt, [...ids], p.posts.length]);
      const pend = await p.evaluate(() => (localStorage["tb-toeic-pending-submissions-v1"] || "").length); check(`${T}: mất mạng thì giữ lại bài chờ gửi, vẫn xem được kết quả`, pend > 20);
      net = "on"; const m = p.posts.length, r = p.locator('.btn:has-text("Gửi lại"), .btn:has-text("Thử lại")').filter({ visible: true }); if (await r.count()) await r.first().click(); else { await p.context().setOffline(true); await p.context().setOffline(false); await p.reload(); } await p.waitForTimeout(1500);
      const left = await p.evaluate(() => { try { const x = JSON.parse(localStorage["tb-toeic-pending-submissions-v1"] || "[]"); return Array.isArray(x) ? x.length : Object.keys(x.items || x).length; } catch (e) { return -1; } }); check(`${T}: có mạng lại thì gửi được, đúng mã cũ`, p.posts.length > m && new Set(p.posts.map((x) => x.attemptId || x.submissionId)).size === 1 && left === 0, [m, p.posts.length, left]);
      check(`${T}: trang kết quả không tràn ngang, không lỗi JS`, (await overflowX(p)) <= 0 && !p.errs.length, p.errs);
    }
    out.push(clean([h, p.posts[0]])); await p.context().close();
  }
  if (out.length === 2) check(`Part ${n}: điểm, lịch sử, bản gửi giống hệt mã cũ`, out[0] === out[1] && out[0].length > 300, out.map((x) => x.slice(0, 700)));
}
async function ielts(b, n) {
  const out = [];
  for (const old of process.env.OLD ? [true, false] : [false]) {
    const p = await page(b, { vp: [390, 844], touch: true, old }), T = `Section ${n}${old ? " (mã cũ)" : ""}`; await p.goto(p.base + `ielts/listening/practice.html?s=section-${n}&t=CAM15-T01-S0${n}`); await p.waitForSelector(".il-submit");
    if (!old) {
      await p.locator(".il-ab-play").click(); await p.waitForFunction(() => { const a = document.querySelector("audio"); return a && a.currentTime > .6; }); const a0 = await audio(p); await p.locator(".il-nav-n").last().click(); await p.waitForTimeout(250); const a1 = await audio(p);
      check(`${T}: tới câu cuối khi đang nghe, audio chạy tiếp`, a1.on && a1.t >= a0.t, [a0, a1]); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(300); await p.setViewportSize({ width: 390, height: 844 }); check(`${T}: xoay màn hình, audio không về 0`, (await audio(p)).t >= a1.t);
      const last = p.locator("main input:not([type=range])").last(); await last.evaluate((x) => x.scrollIntoView({ block: "nearest" })); check(`${T}: tới được câu cuối, không bị thanh dưới che`, await last.evaluate((x) => { const b = (x.labels[0] || x).getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2), l = x.labels[0] || x; return !!t && (l.contains(t) || t.contains(l)); }));
    }
    await answer(p); await p.waitForTimeout(900);
    const vals = () => p.evaluate(() => [...document.querySelectorAll("main input:not([type=range]), main select:not(.il-speed)")].map((x) => (/radio|checkbox/.test(x.type) ? x.checked : x.value)).join("|"));
    if (!old) { const v = await vals(); await p.reload(); await p.waitForTimeout(900); const c = p.locator('.btn:has-text("Tiếp tục"), .btn:has-text("Làm tiếp")').filter({ visible: true }); if (await c.count()) await c.first().click(); await p.waitForSelector(".il-submit"); await p.waitForTimeout(300); check(`${T}: tải lại giữ câu trả lời (cả tiếng Việt có dấu)`, (await vals()) === v); await p.locator(".il-submit").focus(); await p.keyboard.press("Enter"); await p.waitForSelector("dialog[open]"); await p.keyboard.press("Escape"); await p.waitForTimeout(100); check(`${T}: Escape đóng hộp nộp, focus về nút`, !(await p.locator("dialog[open]").count()) && await p.locator(".il-submit").evaluate((x) => x === document.activeElement)); }
    if (old) await p.locator(".il-submit").click(); else await dbl(p.locator(".il-submit")); await p.waitForSelector("dialog[open]"); await p.waitForTimeout(450); const okb = p.locator("dialog[open] .btn:not(.btn-ghost):not(.btn-outline)").last(); if (old) await okb.click(); else await dbl(okb);
    await p.waitForURL(/result\.html/); await p.waitForTimeout(900); const h = await hist(p); if (!old) check(`${T}: chỉ một lượt và một lần gửi khi chạm đúp`, h[0][1].length === 1 && p.posts.length <= 1 && !p.errs.length, [h[0][1].length, p.posts.length, p.errs]);
    out.push(clean([h, p.posts])); await p.context().close();
  }
  if (out.length === 2) check(`Section ${n}: điểm, lịch sử, bản gửi giống hệt mã cũ`, out[0] === out[1] && out[0].length > 200, out.map((x) => x.slice(0, 700)));
}
async function full(b) {
  const out = [];
  for (const old of process.env.OLD ? [true, false] : [false]) {
    const p = await page(b, { vp: [390, 844], touch: true, old }), T = "Listening Full Test" + (old ? " (mã cũ)" : ""); await p.goto(p.base + "ielts/listening/full-test-exam.html?id=CAM15-T01"); await p.locator('.btn:has-text("Luyện tập")').click(); await p.waitForSelector(".il-submit, .lf-submit"); await p.waitForTimeout(500);
    const tabs = p.locator(".lf-tab"), n = await tabs.count(); await answer(p); for (let i = 1; i < n; i++) { await tabs.nth(i).click(); await p.waitForTimeout(150); await answer(p); } await p.waitForTimeout(900);
    const s = p.locator(".il-submit, .lf-submit").first(); if (old) await s.click(); else await dbl(s); await p.waitForSelector("dialog[open]"); await p.waitForTimeout(450); const ok = p.locator("dialog[open] .btn:not(.btn-ghost):not(.btn-outline)").last(); if (old) await ok.click(); else await dbl(ok);
    await p.waitForURL(/result/); await p.waitForTimeout(1200); const h = await hist(p); check(`${T}: một lượt, không lỗi JS (${n} phần)`, h.length === 1 && h[0][1].length === 1 && !p.errs.length, [h.length, p.errs]); out.push(clean([h, p.posts])); await p.context().close();
  }
  if (out.length === 2) check("Listening Full Test: điểm, lịch sử, bản gửi giống hệt mã cũ", out[0] === out[1] && out[0].length > 1000, out.map((x) => x.length + x.slice(0, 500)));
}
const JOBS = { full, p1: (b) => toeic(b, 1), p2: (b) => toeic(b, 2), p3: (b) => toeic(b, 3), p4: (b) => toeic(b, 4), s1: (b) => ielts(b, 1), s2: (b) => ielts(b, 2), s3: (b) => ielts(b, 3), s4: (b) => ielts(b, 4) };
run("Prompt 14 – thao tác", async (b) => { await Promise.all(Object.entries(JOBS).filter(([k]) => !only.length || only.includes(k)).map(async ([k, f]) => { try { await f(b); } catch (e) { check(`${k}: chạy hết luồng`, false, e.message.slice(0, 1500)); } })); });
