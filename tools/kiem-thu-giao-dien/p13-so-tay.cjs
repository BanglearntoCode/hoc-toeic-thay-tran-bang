/* Prompt 13 – Sổ tay câu sai. Lượt làm giả dựng từ đúng đề và đáp án trong repo; mọi request ghi bị chặn. */
const { run, page, check, shot, overflowX, PROFILE } = require("./lib.cjs");
const fs = require("fs"), path = require("path"), R = path.resolve(__dirname, "../..");
const only = process.argv.slice(2), on = (g) => !only.length || only.includes(g);
const { seed, J, G, day, partV, src } = require("./mau.cjs");
const open = async (p, q = "") => { await p.goto(p.base + "so-tay.html" + q); await p.waitForSelector("#stRoot h2"); if (await p.locator(".vh-gate").count()) { const b = p.locator(".vh-person input"); for (let i = 0; i < await b.count(); i++) await b.nth(i).check(); await p.click(".vh-gate .btn"); } await p.waitForSelector(".st-card, .st-title, .vh-gate, .vh-courses"); };
const pick = async (p, course) => { await p.selectOption("#stCourse", course); };
const startAll = async (p) => { await p.locator(".st-go .btn").first().click(); await p.waitForSelector(".st-question, .st-body .card"); };
const book = (p, k = "lesson-hs-a", a = "localStorage") => p.evaluate(([x, y]) => JSON.parse(window[y].getItem("tb-so-tay-v1-" + x)), [k, a]);

run("Prompt 13 – Sổ tay câu sai", async (b) => {
  const { s, K, mc } = await seed();
  if (on("list")) for (const vp of [[1366, 768], [1280, 720], [390, 844]]) {
    const w = vp[0], p = await page(b, { vp, touch: w < 500, storage: s });
    await open(p);
    const t = await p.textContent("#stRoot"), n = await p.locator(".st-item").count();
    check(`${w}: gom đủ câu sai của các khóa (bỏ câu bỏ trống)`, n === 14, [n, t.slice(0, 1800)]);
    check(`${w}: không có Writing, câu chờ giáo viên, bài của bạn khác`, !/Online learning|Dịch|Phần C/.test(t));
    check(`${w}: nhãn Câu cần rà soát, cặp chọn hai gộp một mục`, (await p.locator(".st-item", { hasText: "Câu cần rà soát" }).count()) >= 1 && /Part 6/.test(await p.locator(".st-item", { hasText: "Câu cần rà soát" }).allTextContents().then((x) => x.join())) && (await p.locator(".st-item", { hasText: /Câu \d+ và/ }).count()) === 2, await p.locator(".st-item", { hasText: "rà soát" }).allTextContents());
    check(`${w}: nút Ôn 10 mục gần nhất`, (await p.locator(".st-go .btn").first().textContent()) === "Ôn 10 mục gần nhất");
    check(`${w}: nói rõ TOEIC chỉ giữ trong thẻ`, /chỉ giữ tới khi em đóng thẻ/.test(t) && !(await p.evaluate(() => Object.keys(localStorage).some((k) => /tb-so-tay-v1-toeic/.test(k)))));
    await pick(p, "grammar");
    check(`${w}: lọc khóa, sai nhiều lần theo mã lượt`, (await p.locator(".st-item").count()) === 2 && /Sai 2 lần/.test(await p.textContent(".st-item")) && (await p.locator(".st-go .btn").first().textContent()) === "Ôn 2 mục gần nhất");
    await p.click("[data-view=blank]"); check(`${w}: bỏ trống là bộ lọc riêng`, (await p.locator(".st-item").count()) === 1 && /Phần B/.test(await p.textContent(".st-item")));
    await p.click("[data-view=many]"); check(`${w}: Sai nhiều lần`, (await p.locator(".st-item").count()) === 1);
    check(`${w}: không tràn, không lỗi`, (await overflowX(p)) <= 0 && !p.errs.length, p.errs);
    await p.click("[data-view=recent]"); await p.selectOption("#stCourse", ""); await p.evaluate(() => scrollTo(0, 0)); await shot(p, "p13-ds-" + w);
    const b1 = await book(p); await p.reload(); await p.waitForSelector(".st-item"); await p.reload(); await p.waitForSelector(".st-item");
    check(`${w}: mở lại cùng lượt không tăng số lần sai`, JSON.stringify(b1) === JSON.stringify(await book(p)));
    check(`${w}: không chép đề hay đáp án vào sổ`, !/LOI_GIAI|correct|prompt/.test(JSON.stringify(b1)));
    await p.context().close();
  }
  if (on("grammar")) {
    const p = await page(b, { storage: s }), posts = p.posts;
    const hist = () => p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !k.startsWith("tb-so-tay")).sort()));
    await open(p); const h0 = await hist(); await pick(p, "grammar"); await p.click("[data-view=many]"); await startAll(p);
    check("ngữ pháp: chưa lộ đáp án, giải thích, bài cũ", !/LOI_GIAI_GIA|Lượt gốc: |Đáp án [A-D]/.test(await p.textContent(".st-question")) && !(await p.locator(".st-compare").count()));
    await p.click("text=Kiểm tra"); check("chưa trả lời thì nhắc", /trả lời trước/.test(await p.textContent(".field-error:not(:empty)")));
    await p.locator(".st-choices input").nth(0).check(); await p.reload(); await p.waitForSelector(".st-question");
    check("tải lại giữ chỗ và câu trả lời", await p.locator(".st-choices input").nth(0).isChecked());
    await p.click("text=Kiểm tra"); await p.waitForSelector(".st-compare");
    check("trả lời sai: so bài gốc, lần này, đáp án", /vẫn chưa đúng/.test(await p.textContent(".st-result")) && /^Lượt gốcB/.test(await p.textContent(".st-compare")) && /LOI_GIAI_GIA/.test(await p.textContent(".st-answer")), await p.textContent(".st-answer"));
    await p.click("text=Đánh dấu đã nhớ"); check("Đã nhớ tách khỏi trả lời đúng", await (async () => { const x = Object.values((await book(p)).items).find((y) => y.r); return x.r.s === "wrong" && !!x.ok; })());
    await p.reload(); await p.waitForSelector(".st-compare"); check("tải lại sau khi kiểm tra: vẫn xem được, không ghi thêm lần ôn", /Đã nhớ/.test(await p.textContent(".st-answer")));
    await p.click("text=Xong"); await p.click("text=Về sổ tay"); await pick(p, "grammar"); await p.click("[data-view=ok]");
    check("bộ lọc Đã nhớ", (await p.locator(".st-item").count()) === 1); await p.click("[data-view=recent]"); check("câu đã nhớ rời danh sách chính", (await p.locator(".st-item").count()) === 1 && /Phần B/.test(await p.textContent(".st-item")));
    check("không đổi lịch sử, không gửi Sheets", h0 === await hist() && !posts.length);
    // Sai lại ở lượt mới
    await p.evaluate(([k, id]) => { const h = JSON.parse(localStorage.getItem(k)); const a = JSON.parse(JSON.stringify(h.attempts[1])); a.attemptId = "g3"; a.submittedAt = "2026-12-20T00:00:00Z"; h.attempts.push(a); localStorage.setItem(k, JSON.stringify(h)); }, [`tb-lesson-history-v1-${G}-B01-hs-a`]);
    await p.reload(); await p.waitForSelector(".st-card"); await pick(p, "grammar"); await p.click("[data-view=ok]");
    check("sai lại ở lượt mới: tăng đúng một lần", /Sai 3 lần/.test(await p.textContent(".st-item")), await p.textContent(".st-item"));
    // Lượt gốc bị cắt chi tiết
    await p.evaluate((k) => localStorage.removeItem(k), `tb-lesson-history-v1-${G}-B01-hs-a`); await p.reload(); await p.waitForSelector(".st-card"); await pick(p, "grammar"); await p.click("[data-view=ok]");
    check("lượt gốc không còn: giữ số lần, không cho ôn", /Sai 3 lần/.test(await p.textContent(".st-item")) && /không còn chi tiết/.test(await p.textContent(".st-item")) && await p.locator(".st-item input").isDisabled());
    // Người khác
    await p.evaluate(() => localStorage.setItem("tb-lesson-profiles-v1", JSON.stringify({ v: 1, active: "hs-z", list: [{ id: "hs-z", name: "Bạn Mới", className: "TOEIC GEN 1" }] }))); await p.reload(); await p.waitForSelector("#stRoot h2");
    check("hồ sơ khác: không thấy sổ của bạn trước", !/25 chuyên đề/.test(await p.textContent("#stRoot")));
    check("ngữ pháp: không lỗi JS", !p.errs.length, p.errs);
    await p.context().close();
  }
  const each = async (vp, course, name, answer, opt = {}) => {
    const w = vp[0], p = await page(b, { vp, touch: w < 500, storage: s });
    try {
      await open(p); await pick(p, course); if (opt.blank) await p.click("[data-view=blank]"); if (opt.pick) { await p.locator(".st-item", { hasText: opt.pick }).locator("input").check(); await p.locator(".st-go .btn").nth(1).click(); await p.waitForSelector(".st-question, .st-body .card"); } else await startAll(p);
      await p.waitForSelector(".st-question"); await p.waitForTimeout(150);
      const before = await p.evaluate(() => document.querySelector(".st-run").textContent);
      check(`${name} ${w}: chưa lộ Đáp án, Lời nghe, Giải thích`, !/Lời nghe|Giải thích|Lượt gốc|Câu liên quan/.test(before) && !(await p.locator(".st-compare").count()));
      if (opt.material) check(`${name} ${w}: có tài liệu gốc`, await p.evaluate(async (q) => { const n = document.querySelector(q); if (!n) return false; if (n.tagName === "IMG") { await n.decode().catch(() => {}); return n.naturalWidth > 0; } return n.tagName === "AUDIO" ? (await fetch(n.src, { method: "HEAD" })).ok : n.textContent.length > 100; }, opt.material));
      await shot(p, `p13-${name}-${w}`);
      await answer(p); await p.click(".st-foot >> text=Kiểm tra"); await p.waitForSelector(".st-compare");
      check(`${name} ${w}: trả lời đúng được nhận đúng`, /trả lời đúng/.test(await p.textContent(".st-result")), await p.textContent(".st-answer"));
      if (opt.after) check(`${name} ${w}: sau đó mới hiện ${opt.after}`, opt.after.test(await p.textContent(".st-answer")), await p.textContent(".st-answer"));
      check(`${name} ${w}: kết quả không bị thanh dưới che`, await p.evaluate(() => { const r = document.querySelector(".st-result").getBoundingClientRect(), f = document.querySelector(".st-foot").getBoundingClientRect(); return r.bottom <= f.top + 1 && r.top >= 0; }));
      await p.locator(".st-compare").scrollIntoViewIfNeeded(); await shot(p, `p13-${name}-sau-${w}`);
      check(`${name} ${w}: không tràn, không lỗi, không gửi Sheets`, (await overflowX(p)) <= 0 && !p.errs.length && !p.posts.length, [await overflowX(p), p.errs]);
    } catch (e) { check(`${name} ${w}: chạy hết luồng`, false, e.message.slice(0, 500) + " | " + (await p.textContent("#stRoot").catch(() => "")).slice(0, 400) + p.errs); }
    await p.context().close();
  };
  const radio = (k) => (p) => p.locator(`.st-choices input[value="${k}"]`).check();
  if (on("toeic")) for (const vp of [[1366, 768], [390, 844]]) {
    await each(vp, "toeic-p1", "p1", radio(K.p1), { material: "img.st-photo", after: /Lời nghe/ });
    await each(vp, "toeic-p2", "p2", radio(K.p2), { material: ".st-audio audio", after: /Lời nghe/ });
    await each(vp, "toeic-p3", "p3", radio(K.p3), { material: ".st-audio audio", after: /Lời nghe/ });
    await each(vp, "toeic-p4", "p4", radio(K.p4), { material: ".st-audio audio", after: /Lời nghe/ });
    await each(vp, "toeic-p5", "p5", radio(K.p5));
    await each(vp, "toeic-p6", "p6", radio(K.p6), { material: ".st-doc", after: /Giải thích/ });
  }
  if (on("p7")) for (const vp of [[1280, 720], [390, 844]]) {
    const p = await page(b, { vp, touch: vp[0] < 500, storage: s });
    await open(p); await pick(p, "toeic-p7"); await startAll(p); await p.waitForTimeout(300);
    check(`P7 ${vp[0]}: đề khác phiên bản thì báo, không đối chiếu`, /đã được cập nhật/.test(await p.textContent(".st-body")) && !(await p.locator(".st-choices").count()));
    await p.click("text=Câu sau"); await p.waitForSelector(".st-choices");
    check(`P7 ${vp[0]}: giữ thứ tự phương án của lượt làm`, (await p.locator(".st-choices input").evaluateAll((l) => l.map((i) => i.value).join(""))) === "CADB" && (await p.textContent(".st-doc")).length > 100);
    await shot(p, "p13-p7-" + vp[0]); await p.click("text=Xem đáp án"); await p.waitForSelector(".st-compare");
    check(`P7 ${vp[0]}: Xem đáp án không tính là đúng`, /đã xem đáp án/.test(await p.textContent(".st-result")) && !p.errs.length);
    await p.context().close();
  }
  if (on("ielts")) for (const vp of [[1366, 768], [390, 844]]) {
    const r2 = async (p) => { for (const k of K.r2key) await p.locator(`.st-question input[value="${k}"]`).check(); };
    await each(vp, "ielts-reading", "r2", r2, { material: ".st-doc", after: /Giải thích|Câu liên quan/, pick: /Câu \d+ và/ });
    const l = K.l, set = async (p) => { for (const n of l.g.questionNumbers.slice(0, 1)) for (const k of K.lk[n]) await p.locator(`.st-question input[value="${k}"]`).check(); };
    await each(vp, "ielts-listening", "l2", set, { material: ".st-audio audio", pick: /Câu \d+ và/ });
    const n1 = l.h.questionNumbers[0], one = async (p) => { const v = K.lk[n1][0], x = p.locator(".st-question .st-target"); const sel = p.locator(`.st-question select:not([disabled])`), rad = p.locator(`.st-question input[type=radio][value="${v}"]:not([disabled])`); if (await sel.count()) await sel.first().selectOption(v); else if (await rad.count()) await rad.first().check(); else await p.locator(".st-question input:not([disabled])").first().fill(v); };
    await each(vp, "ielts-listening", "l1", one, { material: ".st-audio audio", pick: `Câu ${n1} ` === "x" ? "" : new RegExp(`Câu ${n1}(?! và)`) });
    await each(vp, "nghe-a1", "nghe", (p) => p.locator(".st-question input:not([disabled])").first().fill(K.n), { material: ".st-audio audio" });
  }
  if (on("full")) {
    // Full Test: cùng câu của bài lẻ nhưng lượt nằm trong lịch sử Full Test.
    const rk = Object.keys(s).find((k) => /attempt:.*:practice:r1$/.test(k)), r = s[rk], L = r.result.rows, l = K.l, s2 = { ...s };
    s2[`ieltsReadingFull:v1:${PROFILE.id}:history`] = [{ attemptId: "rf1", fullTestId: "ielts-r-full-c15-t1", title: "Cambridge 15 · Test 1", mode: "mock", submittedAt: day(10), status: "scored", rawScore: 30, maxScore: 40, bandLabel: "7.0", wrongNumbers: [], blankNumbers: [],
      passages: [{ passage: 2, passageId: "passage-2", sourceId: r.lessonId, title: "x", revision: r.revision }], rows: L.map((x) => ({ ...x, passage: 2 })), responses: r.answers }];
    const la = s[`ieltsListening:v1:${PROFILE.id}:${l.t.id}:history`][0];
    s2[`ieltsListeningFull:v1:${PROFILE.id}:history`] = [{ attemptId: "lf1", fullTestId: "CAM15-T01", title: "Cambridge 15 Test 1", mode: "practice", submittedAt: day(10), status: "scored", rawScore: 38, maxScore: 40, parts: [{ part: l.n, sourceId: l.t.id }], sectionResults: [{ section: l.n, result: { ...la } }], responses: la.responses }];
    for (const [c, ok] of [["ielts-reading-full", K.r2key], ["ielts-listening-full", K.lk[l.g.questionNumbers[0]]]]) {
      const p = await page(b, { storage: s2 }); await open(p); await pick(p, c);
      await p.locator(".st-item", { hasText: /Câu \d+ và/ }).locator("input").check(); await p.locator(".st-go .btn").nth(1).click(); await p.waitForSelector(".st-question");
      for (const k of ok) await p.locator(`.st-question input[value="${k}"]`).check();
      await p.click(".st-foot >> text=Kiểm tra"); await p.waitForSelector(".st-compare");
      check(`${c}: mở đúng câu gốc và nhận đúng`, /trả lời đúng/.test(await p.textContent(".st-result")) && !p.errs.length && !p.posts.length, p.errs);
      await p.context().close();
    }
  }
  if (on("err")) {
    const p = await page(b, { storage: s }); await open(p); await pick(p, "toeic-p5"); let off = true;
    await p.evaluate(() => 0); await p.route(/test_01\/questions\.json/, (r) => (off ? r.abort() : r.continue()));
    await startAll(p); await p.waitForSelector("text=Thử lại"); check("mất mạng: báo và có Thử lại", /mạng đang yếu/.test(await p.textContent(".st-body")));
    off = false; await p.click("text=Thử lại"); await p.waitForSelector(".st-choices"); check("Thử lại mở được câu", true);
    await p.setViewportSize({ width: 844, height: 390 }); await p.evaluate(() => { document.documentElement.style.fontSize = "130%"; }); check("xoay ngang, cỡ chữ 130%: không tràn", (await overflowX(p)) <= 0); await shot(p, "p13-ngang");
    await p.context().close();
    const q = await page(b, { anon: true }); await open(q); check("thiết bị mới: trạng thái trống", /Chưa có bài nào/.test(await q.textContent("#stRoot"))); await q.context().close();
  }
  if (on("links")) {
    const l = K.l, urls = [["toeic-part.html?part=5#test-01-luot-1", "toeic-p5"], ["toeic-part.html?part=1#test-01-ket-qua", "toeic-p1"], ["bai-tap.html?course=grammar&xem=g2#B01", "grammar"], [`ielts/listening/result.html?s=section-${l.n}&t=${l.t.id}&a=l1`, "ielts-listening"], ["luyen-nghe/index.html#/a1/bai/a1-u01-l01/ket-qua", "nghe-a1"]];
    await Promise.all(urls.map(async ([u, k]) => {
      const p = await page(b, { storage: s }); await p.goto(p.base + u);
      const a = p.locator(`a[href*="so-tay.html?khoa=${k}"]`).first(); await a.waitFor({ state: "attached" }).catch(() => {});
      const h = (await a.count()) && await a.evaluate((n) => n.href);
      if (h) { await p.goto(h); await p.waitForSelector(".vh-gate"); const c = p.locator(".vh-person input"); for (let i = 0; i < await c.count(); i++) await c.nth(i).check(); await p.click(".vh-gate .btn"); await p.waitForSelector(".st-card"); }
      check(`trang kết quả ${k} có đường vào Sổ tay, lọc sẵn khóa`, !!h && (await p.inputValue("#stCourse")) === k && !p.errs.length, [h, p.errs]);
      await p.context().close();
    }));
  }
  if (on("list")) { const x = src("assets/js/viec-hoc/bai-luyen.mjs"); check("phiên bản Part 1–4 khớp với trang làm bài", [1, 2, 3, 4].every((n) => x.includes(`${n}: '${partV(n)}'`))); }
});
