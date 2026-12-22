/* Prompt 09 – IELTS Writing Task 2. Chạy: [OLD=<thư mục mã cũ>] node tools/kiem-thu-giao-dien/p09-ielts-writing.cjs [nhóm] */
const { run, page, check, shot, visibleAt, overflowX } = require("./lib.cjs");
const W = "ielts/writing/index.html", NS = "ielts:writing:v1:";
const open = async (p, id = "wt2-14") => { await p.goto(p.base + W + "#" + id); await p.waitForSelector("#iw-essay", { state: "attached" }); await p.waitForTimeout(150); };
const dump = (p, pre) => p.evaluate((k) => Object.fromEntries(Object.keys(localStorage).filter((x) => x.startsWith(k)).map((x) => [x, JSON.parse(localStorage[x])])), NS + pre);
const LONG = Array.from({ length: 60 }, (_, i) => `Câu số ${i + 1}: học sinh viết đoạn văn thử nghiệm khá dài.`).join("\n");
const st = (p) => p.locator("#iw-essay").evaluate((t) => ({ v: t.value.length, s: t.selectionStart, e: t.selectionEnd, top: Math.round(t.scrollTop) }));
const submit = async (p) => { await p.locator(".iw-submit").click(); await p.locator("dialog .btn").first().click(); await p.waitForSelector("#iw-tab-history"); await p.waitForTimeout(300); };
const JOBS = {
  async layout(b) {
    const p = await page(b); await open(p); await shot(p, "p09-de-1366");
    const w = await p.evaluate(() => [".iw-docs", ".iw-editor"].map((s) => document.querySelector(s).getBoundingClientRect().width));
    check("Chia 40/60", Math.abs(w[0] / (w[0] + w[1]) - 0.4) < 0.01, w);
    check("Trang không cuộn, Nộp bài thấy ngay", await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight) && await visibleAt(p.locator(".iw-submit")));
    check("Mặc định mở tab Đề bài; chỉ hiện tab có dữ liệu", (await p.locator('.iw-doctabs [aria-selected="true"]').innerText()) === "Đề bài" && (await p.locator(".iw-doctabs button").allInnerTexts()).join("|") === "Đề bài|Dàn ý|Cấu trúc|Bài mẫu|Từ vựng");
    await p.locator("#iw-tab-struct").click(); await p.waitForTimeout(200);
    check("Cấu trúc: riêng của đề trước, chung sau, chỉ mở nhóm đầu", (await p.locator("#iw-panel-struct .iw-struct-h").allInnerTexts()).join("|") === "Riêng cho đề này|Dùng chung cho mọi đề" && (await p.locator("#iw-panel-struct details[open]").count()) === 1 && (await p.locator("#iw-panel-struct details").count()) === 8);
    check("Cấu trúc mẫu chữ đỏ, đậm", await p.locator(".iw-lstruct-formula").first().evaluate((n) => { const c = getComputedStyle(n); return Number(c.fontWeight) >= 700 && /rgb\((19\d|20\d), \d, \d+\)/.test(c.color); }));
    await p.locator("#iw-essay").fill(LONG); await p.locator("#iw-essay").evaluate((t) => { t.focus(); t.setSelectionRange(700, 740); t.scrollTop = 420; });
    const a = await st(p);
    for (const id of ["model", "outline", "vocab", "prompt"]) await p.locator("#iw-tab-" + id).click();
    check("Mở tài liệu: giữ con trỏ, vùng chọn, vị trí cuộn", JSON.stringify(await st(p)) === JSON.stringify(a), [a, await st(p)]);
    await p.locator("#iw-tab-prompt").focus(); await p.keyboard.press("ArrowRight"); check("Tab dùng được phím mũi tên", (await p.locator("#iw-tab-outline").getAttribute("aria-selected")) === "true" && await p.evaluate(() => document.activeElement.id === "iw-tab-outline"));
    // undo sau khi đổi cỡ chữ
    await p.locator("#iw-essay").evaluate((t) => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); }); await p.keyboard.type(" them"); await p.locator('[aria-label="Tăng cỡ chữ"]').click(); await p.locator('[aria-label="Tăng cỡ chữ"]').click();
    check("Đổi cỡ chữ: ô viết giữ focus, chữ to hơn", await p.evaluate(() => document.activeElement.id === "iw-essay" && getComputedStyle(document.activeElement).fontSize === "19px"));
    for (let i = 0; i < 5; i++) await p.keyboard.press("Control+z"); check("Undo sau khi đổi cỡ chữ", (await p.locator("#iw-essay").inputValue()) === LONG);
    // tập trung
    const c = await st(p); await p.locator('.iw-tb:has-text("Tập trung")').click(); await p.waitForTimeout(100); await shot(p, "p09-taptrung-1366");
    check("Tập trung: ẩn tài liệu, vẫn là một ô viết", !(await p.locator(".iw-docs").isVisible()) && (await p.locator(".iw-essay").count()) === 1);
    await p.locator(".iw-tb-prompt").click(); const box = await p.locator("#iw-pop-prompt").isVisible(); await p.keyboard.press("Escape"); const d = await st(p);
    check("Xem nhanh đề rồi đóng: không mất vị trí", box && !(await p.locator("#iw-pop-prompt").isVisible()) && d.s === c.s && d.v === c.v && await p.evaluate(() => { const t = document.getElementById("iw-essay"); return t.scrollTop > 0; }), [c, d]);
    await p.locator('.iw-tb:has-text("Thoát tập trung")').click(); check("Thoát tập trung: tài liệu về tab đang xem", (await p.locator('.iw-doctabs [aria-selected="true"]').innerText()) === "Dàn ý" && await p.locator(".iw-docs").isVisible());
    await p.locator(".iw-tb", { hasText: "⏱" }).click(); await p.locator('.btn:has-text("Bật đồng hồ 40 phút")').click(); await p.locator('.btn:has-text("Tạm dừng")').focus(); await p.waitForTimeout(1300);
    check("Đồng hồ chạy, nút Tạm dừng giữ focus", /39:5/.test(await p.locator(".iw-tb.is-on").innerText()) && await p.evaluate(() => document.activeElement.textContent === "Tạm dừng"));
    check("Bố cục: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
  },
  async draft(b) {
    const p = await page(b); await open(p); await p.locator("#iw-tab-outline").click(); await p.locator("#iw-ol-body1").pressSequentially("Ý chính: học trực tuyến tiết kiệm thời gian"); await p.locator("#iw-essay").fill("Education has changed. Tiếng Việt có dấu."); await p.waitForTimeout(1000);
    check("Trạng thái lưu nêu rõ trên thiết bị", /^Đã lưu trên thiết bị lúc/.test(await p.locator("#iw-save").innerText()));
    await p.reload(); await p.waitForSelector("#iw-essay"); check("Tải lại: khôi phục bài và dàn ý có dấu", (await p.locator("#iw-essay").inputValue()) === "Education has changed. Tiếng Việt có dấu." && (await p.locator("#iw-ol-body1").inputValue()) === "Ý chính: học trực tuyến tiết kiệm thời gian" && /Đã khôi phục bản nháp/.test(await p.locator("#iw-save").innerText()));
    // gõ qua bộ gõ (composition)
    await p.locator("#iw-tab-outline").click(); await p.locator("#iw-ol-body2").focus(); const cdp = await p.context().newCDPSession(p); for (const t of ["đ", "đu", "đươ", "được"]) await cdp.send("Input.imeSetComposition", { text: t, selectionStart: t.length, selectionEnd: t.length }); await p.waitForTimeout(1000); await cdp.send("Input.insertText", { text: "được" });
    check("Bộ gõ tiếng Việt không bị tự lưu cắt ngang", (await p.locator("#iw-ol-body2").inputValue()) === "được");
    await p.evaluate(() => { window.__iwForceStoreFail = true; }); await p.locator("#iw-essay").pressSequentially(" x"); await p.waitForTimeout(1000); check("Không lưu được thì báo rõ", /^Chưa lưu được trên thiết bị/.test(await p.locator("#iw-save").innerText()));
    await p.evaluate(() => { window.__iwForceStoreFail = false; });
    // hai tab cùng sửa
    const q = await p.context().newPage(); await q.goto(p.base + W + "#wt2-14"); await q.waitForSelector("#iw-essay"); await p.locator("#iw-essay").pressSequentially("A"); await q.locator("#iw-essay").pressSequentially("B"); await p.waitForTimeout(1200);
    const conf = await p.locator(".iw-conflict").count() ? p : q; check("Hai tab: có cảnh báo, không ghi đè âm thầm", (await conf.locator(".iw-conflict").count()) === 1); await conf.locator('.btn:has-text("Dùng bản mới nhất")').click(); await conf.waitForTimeout(200); check("Dùng bản mới nhất: hết cảnh báo", !(await conf.locator(".iw-conflict").count()) && await conf.evaluate(() => document.body.classList.contains("iw-writing")));
    check("Nháp: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
  },
  async send(b) {
    let mode = "offline", hold = null;
    const p = await page(b, { reply: (d) => (mode === "offline" ? "offline" : { ok: true, attemptId: d.attemptId }) }); await open(p, "wt2-01");
    await p.locator("#iw-tab-outline").click(); await p.locator("#iw-ol-introduction").fill("DÀN Ý RIÊNG"); await p.locator("#iw-essay").fill(LONG);
    await p.locator(".iw-submit").dblclick(); await p.waitForTimeout(150); check("Bấm Nộp hai lần: một hộp xác nhận", (await p.locator("dialog[open]").count()) === 1); await p.locator("dialog .btn").first().click(); await p.waitForSelector("#iw-tab-history"); await p.waitForFunction(() => /Gửi thất bại/.test(document.querySelector(".iw-flash-sync").textContent));
    await shot(p, "p09-guiloi-1366");
    check("Mất mạng: Gửi thất bại, bài còn trên thiết bị, có Gửi lại", /Gửi thất bại.*Bài vẫn lưu trên thiết bị/.test(await p.locator(".iw-sync").innerText()) && await p.locator(".iw-retry").isVisible());
    check("Sau nộp: xem được bài gốc nguyên văn", (await p.locator(".iw-essay-view").textContent()) === LONG);
    check("Không dựng điểm hay nhận xét", /chưa nhận nhận xét hay điểm/.test(await p.locator("#iw-panel-history").innerText()) && !/Overall|Band|Task Response/.test(await p.locator("#iw-root").innerText()));
    mode = "ok"; await p.locator(".iw-retry").click(); await p.waitForFunction(() => /^Đã gửi/.test(document.querySelector(".iw-sync").textContent));
    const ids = new Set(p.posts.filter((x) => x.action === "ielts_writing_submit").map((x) => x.attemptId)); check("Gửi lại dùng đúng một mã lần nộp, thông báo cập nhật", ids.size === 1 && /^Đã gửi/.test(await p.locator(".iw-flash-sync").innerText()));
    check("Không gửi dàn ý, bài mẫu", !JSON.stringify(p.posts).includes("DÀN Ý") && !JSON.stringify(p.posts).includes("face-to-face"));
    const n = p.posts.length; await p.reload(); await p.waitForSelector("#iw-essay"); await p.locator("#iw-tab-history").click(); await p.locator('.btn:has-text("Sao chép bài này")').click(); await p.waitForTimeout(300); check("Mở bài cũ, sao chép để viết lại: không gửi thêm", p.posts.length === n && (await p.locator("#iw-essay").inputValue()) === LONG);
    await p.locator("#iw-essay").pressSequentially(" lần hai"); await submit(p); check("Nộp lần 2 giữ lần 1", (await p.locator(".iw-attempt").count()) === 2 && Object.keys(await dump(p, "attempt:")).length === 2);
    await p.goto(p.base + W + "#task-2"); await p.waitForSelector(".iw-grid"); check("Về danh sách: bố cục trang thường", !(await p.evaluate(() => document.body.classList.contains("iw-writing"))) && await p.locator(".site-footer").isVisible());
    await p.locator('[data-lesson="wt2-01"] .btn-outline').click(); await p.waitForSelector("#iw-tab-history"); check("Xem bài đã nộp mở thẳng lịch sử", (await p.locator("#iw-tab-history").getAttribute("aria-selected")) === "true");
    check("Nộp bài: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
  },
  async parity(b) {
    if (!process.env.OLD) return; const out = [];
    for (const old of [true, false]) {
      const p = await page(b, { old }); await open(p, "wt2-03"); await p.locator("#iw-essay").fill(LONG); await p.waitForTimeout(1000); const d = await dump(p, "draft:");
      await p.locator(".iw-submit").click(); await p.locator("dialog .btn").first().click(); await p.waitForSelector(".iw-attempt", { state: "attached" }); await p.waitForTimeout(500);
      const s = JSON.stringify([d, await dump(p, "attempt:"), p.posts], (k, v) => (/^(attemptId|draftId|writer|createdAt|updatedAt|submittedAt|durationSec|activeSec|rev)$/.test(k) ? typeof v : v)).replace(/attempt:hs-test1:task-2:wt2-03:[\w-]+/g, "attempt:X"); out.push(s); await p.context().close();
    }
    check("Nháp, bài nộp và payload giống hệt mã cũ", out[0] === out[1] && out[0].includes("ielts_writing_submit"), out);
  },
  async small(b) {
    await Promise.all([[1280, 720], [390, 844], [768, 1024], [844, 390], [360, 800]].map(async (vp) => {
      const p = await page(b, { vp, touch: vp[0] < 1000 }), nm = vp.join("×"), nar = vp[0] <= 900; await open(p);
      check(nm + ": không cuộn ngang, không cuộn trang", (await overflowX(p)) <= 0 && await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight)); await shot(p, "p09-de-" + vp[0]);
      if (nar) {
        check(nm + ": mở ở Đề và tài liệu", await p.locator(".iw-prompt-text").isVisible() && !(await p.locator("#iw-essay").isVisible())); await p.locator("#iw-tab-write").click();
      }
      await p.locator("#iw-essay").fill(LONG); await p.locator("#iw-essay").evaluate((t) => { t.setSelectionRange(500, 520); t.scrollTop = 300; }); const a = await st(p); check(nm + ": ô viết đủ cao, Nộp bài thấy ngay", (await p.locator("#iw-essay").evaluate((t) => t.clientHeight)) > 150 && await visibleAt(p.locator(".iw-submit")), await p.locator("#iw-essay").evaluate((t) => t.clientHeight)); await p.waitForTimeout(900); await shot(p, "p09-viet-" + vp[0]);
      if (nar) { await p.locator("#iw-tab-docs").click(); await p.locator("#iw-tab-model").click(); const keep = await p.locator("#iw-panel-model").evaluate((n) => { n.scrollTop = 120; return n.scrollTop; }); await p.locator("#iw-tab-write").click(); check(nm + ": đổi tab giữ con trỏ, vùng chọn, cuộn", JSON.stringify(await st(p)) === JSON.stringify(a), [a, await st(p)]); await p.locator("#iw-tab-docs").click(); check(nm + ": tài liệu giữ chỗ đang đọc", keep > 40 && (await p.locator("#iw-panel-model").evaluate((n) => n.scrollTop)) === keep); await p.locator("#iw-tab-write").click(); }
      if (vp[0] === 390) { await p.setViewportSize({ width: 390, height: 420 }); await p.waitForTimeout(200); await shot(p, "p09-banphim-390"); check("Bàn phím ảo mở: ô viết vẫn đủ cao", (await p.locator("#iw-essay").evaluate((t) => t.clientHeight)) > 150); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(200); check("Xoay ngang: còn nguyên bài", (await st(p)).v === LONG.length && (await overflowX(p)) <= 0); }
      const n = await p.evaluate(() => [...document.querySelectorAll(".iw-tb, .iw-panetabs button, .iw-doctabs button")].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 43.5).length); check(nm + ": nút đủ 44px", n === 0, n);
      check(nm + ": không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
    }));
  },
};
run("Prompt 09 – IELTS Writing Task 2", async (b) => {
  const pick = process.argv.slice(2); await Promise.all(Object.keys(JOBS).filter((k) => !pick.length || pick.includes(k)).map((k) => JOBS[k](b).catch((e) => check("nhóm " + k + " chạy hết", false, e.stack.slice(0, 700)))));
});
