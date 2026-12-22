/* Prompt 07 – IELTS Reading Passage 1–3 và Full Test. Chạy: [OLD=<thư mục mã cũ>] node tools/kiem-thu-giao-dien/p07-ielts-reading.cjs */
const { run, page, check, shot, visibleAt, overflowX, PROFILE } = require("./lib.cjs");
const fs = require("fs"), path = require("path");
const R = path.resolve(__dirname, "../../ielts"), enc = encodeURIComponent;
const DIR = { "passage-1": R + "/data/reading/passage-1", "passage-2": R + "/reading-p2/data/reading/passage-2", "passage-3": R + "/reading-p3/data/reading/passage-3" };
const load = (p, id) => { const m = JSON.parse(fs.readFileSync(DIR[p] + "/index.json")).lessons.find((l) => l.id === id); return JSON.parse(fs.readFileSync(path.join(DIR[p], m.file))); };
/** Bài làm giả: xoay vòng đúng, sai, trống; choose_two: chọn một mã đúng và một mã sai. */
function fake(L) {
  const a = {}, qs = L.questionGroups.flatMap((g) => g.questions.map((q) => ({ g, q }))).sort((x, y) => x.q.number - y.q.number);
  const codes = (g, q) => Object.keys(q.options || g.optionLabels || {}).concat((g.options || []).map((o) => (typeof o === "string" ? o : o.code)));
  qs.forEach(({ g, q }, i) => {
    if (g.type === "choose_two") {
      const k = g.questions.indexOf(q), bad = Object.keys(g.optionLabels).find((c) => !g.unorderedAnswers.includes(c));
      a[q.id] = k === 0 ? bad : g.unorderedAnswers[1]; return;                     // đúng 1, sai 1, không theo thứ tự đáp án
    }
    if (i % 3 === 0) a[q.id] = q.acceptedAnswers[0];
    else if (i % 3 === 1) a[q.id] = codes(g, q).find((c) => c && !q.acceptedAnswers.includes(c)) || "zzz";
  });
  return { a, qs };
}
const T0 = "2026-01-01T00:00:00.000Z";
const hl = (L) => [{ id: "h1", pid: L.paragraphs[0].id, start: 0, end: 12, color: "yellow", note: "ghi chú thử" }];
const lessonDraft = (L, F, rev = L.revision) => ({ [`ttb:ielts:v2:draft:${PROFILE.id}:${enc(PROFILE.classCode)}:${L.id}:r${rev}:practice`]: {
  v: 2, attemptId: "a-kt-" + L.id, profileId: PROFILE.id, name: PROFILE.name, classCode: PROFILE.classCode, lessonId: L.id, revision: rev, mode: "practice", startedAt: T0, deadline: null, elapsedMs: 60000,
  runningSince: null, paused: false, lastSavedAt: Date.now(), answers: F.a, flags: { [F.qs[1].q.id]: true }, highlights: hl(L), scroll: {}, tab: "passage" } });
const attempts = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => /:attempt:|:history$/.test(k)).sort().map((k) => [k, JSON.parse(localStorage.getItem(k))]));
const clean = (x) => JSON.stringify(x, (k, v) => (["submittedAt", "durationSec", "durationSeconds", "passageSeconds", "sentAt", "clientSentAt", "queuedAt"].includes(k) ? undefined : v));
const top = (p, sel, v) => p.locator(sel).evaluate((n, y) => { if (y != null) n.scrollTop = y; return n.scrollTop; }, v);
const JOBS = {
  // so điểm và bản gửi trước/sau trên nhiều dạng câu
  async parity(b) {
    await Promise.all([["passage-1", "ielts-r-p1-c18-t4"], ["passage-1", "ielts-r-p1-c16-t4"], ["passage-2", "ielts-r-p2-c18-t3"], ["passage-2", "ielts-r-p2-c16-t2"], ["passage-3", "ielts-r-p3-c20-t3"]].map(async ([ps, id]) => {
      const L = load(ps, id), F = fake(L), out = [], types = [...new Set(L.questionGroups.map((g) => g.type))].join(", ");
      for (const old of process.env.OLD ? [true, false] : [false]) {
        const p = await page(b, { old, storage: lessonDraft(L, F) });
        await p.goto(p.base + `ielts/lesson.html?p=${ps}&l=${id}`); await p.waitForSelector(".ie-qnav");
        await p.locator(".ie-submit").click(); await p.locator('dialog [data-value="submit"]').click(); await p.waitForSelector(".ie-rtabs"); await p.waitForTimeout(300);
        out.push(clean([await attempts(p), p.posts]));
        check(`${id} ${old ? "mã cũ" : "mã mới"}: không có lỗi JS`, !p.errs.length, p.errs);
        await p.context().close();
      }
      if (out.length === 2) check(`${id} (${types}): điểm, lịch sử, bản gửi giống hệt mã cũ`, out[0] === out[1] && out[0].length > 200, out);
    }));
  },
  async lesson(b) {
    const L = load("passage-2", "ielts-r-p2-c20-t3"), F = fake(L), pair = L.questionGroups.find((g) => g.type === "choose_two"), url = `ielts/lesson.html?p=passage-2&l=${L.id}`;
    const p = await page(b, { storage: lessonDraft(L, F) });
    await p.goto(p.base + url); await p.waitForSelector(".ie-qnav");
    await shot(p, "p07-le-lam-1366");
    check("Bài lẻ: hướng dẫn thao tác nằm trong ⚙", !(await p.locator(".ie-qhead").count()));
    await p.locator(".ie-set-btn").click(); check("Bài lẻ: hộp cài đặt có trợ giúp và tỉ lệ cột", /Bôi chọn chữ/.test(await p.locator("dialog").innerText()) && (await p.locator('dialog [aria-pressed]').count()) === 4);
    await p.locator('dialog button:has-text("40/60")').click(); await shot(p, "p07-le-caidat-1366"); await p.keyboard.press("Escape");
    check("Bài lẻ: đóng cài đặt trả focus về nút ⚙", await p.locator(".ie-set-btn").evaluate((x) => x === document.activeElement));
    const ratio = () => p.evaluate(() => { const a = document.querySelector(".ie-pane-passage").getBoundingClientRect().width; return a / innerWidth; });
    check("Bài lẻ: đổi tỉ lệ cột 40/60", Math.abs(await ratio() - .4) < .02, await ratio());
    await p.locator(".ie-splitter").focus(); await p.keyboard.press("ArrowRight"); check("Bài lẻ: phím → đổi tỉ lệ", Math.abs(await ratio() - .45) < .02);
    const y = await top(p, ".ie-pane-passage", 300); await p.locator(".ie-qbtn").last().click(); await p.waitForTimeout(100);
    check("Bài lẻ: bấm số câu chỉ cuộn cột câu hỏi", (await top(p, ".ie-pane-passage")) === y && (await top(p, ".ie-pane-questions")) > 0 && await visibleAt(p.locator(`#ie-q-${F.qs[F.qs.length - 1].q.number}, .ie-pane-questions [data-qid="${F.qs[F.qs.length - 1].q.id}"]`).first()));
    await p.waitForTimeout(500); await p.reload(); await p.waitForSelector(".ie-qnav"); await p.waitForTimeout(200);
    check("Bài lẻ: tải lại giữ tỉ lệ cột, vị trí đọc, tô màu, ghi chú", Math.abs(await ratio() - .45) < .02 && (await top(p, ".ie-pane-passage")) === y && (await p.locator(".ie-hl").count()) > 0 && (await p.locator(".ie-notes").count()) === 1);
    await p.locator(".ie-submit").click(); await p.locator('dialog [data-value="submit"]').click(); await p.waitForSelector(".ie-rtabs");
    check("Bài lẻ: vẫn có bảng tổng hợp theo dạng câu", (await p.locator(".ie-type-table").count()) === 1);
    await p.locator('[data-rtab="review"]').click(); await p.waitForSelector(".ie-rv-head");
    check("Bài lẻ: Từng câu mở câu sai đầu tiên", (await p.locator(".ie-ritem").count()) === 1);
    // dẫn chứng rồi quay lại
    const hls = await p.locator(".ie-hl").count(); await top(p, ".ie-pane-passage", 150); await p.waitForTimeout(100);
    await p.locator('.rn-filter[data-filter="all"]').click();
    while (!(await p.locator(".ie-rv-bar .rn-step").last().isDisabled())) await p.locator(".ie-rv-bar .rn-step").last().click();
    await p.locator(".ie-ev-row button").first().click(); await p.waitForTimeout(700);
    check("Bài lẻ: hiện dẫn chứng, không mất dấu tô", (await p.locator(".ie-ev").count()) > 0 && (await p.locator(".ie-hl").count()) >= hls && await p.locator("[data-ev-start]").evaluate((n) => { const r = n.getBoundingClientRect(); return r.top > 50 && r.top < innerHeight; }));
    await shot(p, "p07-le-chua-1366");
    await p.locator('.ie-ev-nav button:has-text("Về chỗ đang đọc")').click();
    check("Bài lẻ: quay lại đúng chỗ đang đọc", Math.abs(await top(p, ".ie-pane-passage") - 150) < 2, await top(p, ".ie-pane-passage"));
    // choose_two
    await p.locator('.rn-filter[data-filter="wrong"]').click(); await p.locator('.ie-rv-bar .rn-step').first().click(); 
    const num = pair.questions.map((q) => q.number).sort((a, b2) => a - b2).join("–"); await p.locator(`.rn-n:has-text("${num}")`).click();
    check("Bài lẻ: choose_two một thẻ, đúng 1, thiếu 0, sai 1", /Đúng 1\/2/.test(await p.locator(".ie-ritem").innerText()) && /Thiếu 0 · Sai 1/.test(await p.locator(".ie-ritem").innerText()));
    const counts = await p.locator(".rn-filter b").allInnerTexts(), sc = (await attempts(p))[0][1].result;
    check("Bài lẻ: số trên bộ lọc khớp bảng tổng hợp", counts[0] === String(sc.total) && counts[1] === String(sc.wrong) && counts[2] === String(sc.blank) && counts[3] === "1", [counts, sc.wrong, sc.blank]);
    check("Bài lẻ: có Ôn từ bài này đúng bài", /l=ielts-r-p2-c20-t3&mode=review&a=a-kt-/.test(await p.locator(".ie-rv-more a").getAttribute("href")));
    await p.locator('.ie-rv-mode[data-mode="list"]').click(); check("Bài lẻ: chế độ Danh sách theo bộ lọc, ẩn thanh dưới", (await p.locator(".ie-ritem").count()) > 1 && !(await p.locator(".ie-rv-foot").isVisible()));
    const n = p.posts.length; await p.reload(); await p.waitForSelector(".ie-rtabs"); await p.waitForTimeout(300);
    check("Bài lẻ: mở lại lịch sử không thêm lượt, không gửi lại", (await attempts(p)).length === 1 && p.posts.length === n);
    check("Bài lẻ: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
  },
  // thiếu dữ liệu: câu không có evidence, không có bộ từ vựng, đề đổi phiên bản
  async missing(b) {
    const L = load("passage-1", "ielts-r-p1-01"), F = fake(L), p = await page(b, { storage: lessonDraft(L, F) });
    await p.goto(p.base + `ielts/lesson.html?p=passage-1&l=${L.id}`); await p.waitForSelector(".ie-qnav");
    await p.locator(".ie-submit").click(); await p.locator('dialog [data-value="submit"]').click(); await p.waitForSelector(".ie-rtabs");
    await p.route(/lesson-01\.json/, async (r) => { const j = await (await r.fetch()).json(); j.revision = (j.revision || 0) + 1; j.questionGroups[0].questions.forEach((q) => { delete q.evidence; delete q.explanationVi; delete q.paraphrases; }); r.fulfill({ json: j }); });
    await p.route(/vocabulary\/.*index\.json/, (r) => r.abort());
    await p.reload(); await p.waitForSelector(".ie-rtabs"); await p.locator('[data-rtab="review"]').click(); await p.locator('.rn-filter[data-filter="all"]').click(); await p.waitForTimeout(200);
    await p.locator(".ie-rv-bar >> text=Bảng câu").click(); await p.locator(".rn-n").first().click();
    const t = await p.locator(".ie-ritem").innerText();
    check("Thiếu dữ liệu: không có nút dẫn chứng, không có chữ undefined", !(await p.locator(".ie-ev-row").count()) && !/undefined|null/.test(t), t);
    check("Thiếu dữ liệu: cảnh báo đề đã đổi phiên bản ở mục Chữa bài", /phiên bản cũ/.test(await p.locator(".ie-rpanel").innerText()));
    check("Thiếu dữ liệu: bài không có bộ từ vựng thì ẩn Ôn từ", !(await p.locator('[data-rtab="words"]').isVisible()) && !(await p.locator(".ie-rv-more").count()));
    await p.context().close();
  },
  async full(b) {
    const { dataVersionOf } = await import(R + "/reading-full/js/rf-aggregate.mjs");
    const ids = ["ielts-r-p1-c20-t3", "ielts-r-p2-c20-t3", "ielts-r-p3-c20-t3"], Ls = ids.map((id, i) => load("passage-" + (i + 1), id)), Fs = Ls.map(fake), out = [];
    const draft = { [`ieltsReadingFull:v1:${PROFILE.id}:CAM20-T03:draft`]: { schemaVersion: 1, attemptId: "R-kt", studentId: PROFILE.id, skill: "reading", kind: "IELTS_READING_FULL_TEST", fullTestId: "CAM20-T03", book: 20, test: 3, mode: "practice", startedAt: T0, deadline: null, elapsedMs: 60000, runningSince: null, paused: false, lastSavedAt: Date.now(), currentPassage: 1,
      responses: Object.assign({}, ...Fs.map((f) => f.a)), flaggedQuestions: [2, 20, 30], highlights: { 1: hl(Ls[0]), 2: hl(Ls[1]), 3: [] }, passageSeconds: {}, warned: [], locked: false, submissionStatus: "in_progress", dataVersion: dataVersionOf(Ls.map((lesson, i) => ({ passage: i + 1, lesson }))) } };
    for (const old of process.env.OLD ? [true, false] : [false]) {
      const p = await page(b, { old, storage: draft });
      await p.goto(p.base + "ielts/reading-full/exam.html?id=CAM20-T03"); await p.locator('dialog [data-value="resume"]').click();
      await p.waitForSelector(".rf-app"); await p.waitForTimeout(200);
      check(`Full Test ${old ? "mã cũ" : "mã mới"}: mở lại bản nháp`, /^(?!0\/)/.test(await p.locator(".rf-prog-v").innerText()), await p.locator(".rf-prog-v").innerText());
      if (!old) {
        await shot(p, "p07-full-lam-1366");
        await top(p, ".rf-pane-reading", 200); await p.waitForTimeout(100); await p.locator(".rf-ptab").nth(1).click(); check("Full Test: Passage khác có vị trí đọc riêng", (await top(p, ".rf-pane-reading")) === 0 && (await p.locator('.rf-pane-in:not([hidden]) .ie-hl').count()) > 0);
        await p.locator('.fs-n:has-text("20")').first().click(); check("Full Test: bấm số câu không cuộn bài đọc", (await top(p, ".rf-pane-reading")) === 0);
        await p.locator(".rf-ptab").nth(0).click(); check("Full Test: trở lại Passage 1 giữ vị trí đọc, dấu tô, ghi chú", (await top(p, ".rf-pane-reading")) === 200 && (await p.locator('.rf-pane-in:not([hidden]) .ie-notes').count()) === 1);
        await p.locator(".ie-set-btn").click(); check("Full Test: ⚙ có chế độ tập trung và trợ giúp", /Chế độ tập trung/.test(await p.locator("dialog").innerText())); await p.keyboard.press("Escape");
      }
      await p.locator(".rf-submit").click(); await p.locator('dialog [data-value="ok"]').click(); await p.waitForSelector(".lf-res-actions"); await p.waitForTimeout(300);
      const h = await attempts(p); h.forEach((x) => x[1].forEach && x[1].forEach((y) => { delete y.dataVersion; })); out.push(clean([h, p.posts]));
      if (!old) {
        const at = h.find((x) => /history/.test(x[0]))[1][0]; console.log(`  (Full Test giả: ${at.rawScore}/40, Band ${at.bandLabel})`);
        check("Full Test: có Ôn tập từ vựng khi đề có bộ từ", await p.locator("text=Ôn tập từ vựng của đề").isVisible());
        await p.locator("text=Chỉ xem câu sai").click(); await p.waitForSelector(".rf-ritem");
        const seq = [];
        for (;;) { seq.push([Number(await p.locator(".rf-ritem").getAttribute("data-number")), await p.locator(".rf-ptab.is-on").getAttribute("data-p"), await p.locator(".rf-pane-reading .rf-pane-in:not([hidden])").getAttribute("data-p")]); const nx = p.locator(".ie-rv-bar .rn-step").last(); if (await nx.isDisabled()) break; await nx.click(); }
        check("Full Test: lọc Sai đi thẳng qua các Passage, bài đọc đổi theo", new Set(seq.map((x) => x[1])).size === 3 && seq.every((x) => x[1] === x[2]) && seq.every((x, i) => !i || x[0] > seq[i - 1][0]), seq);
        const cn = await p.locator(".rn-filter b").allInnerTexts(); check("Full Test: số trên bộ lọc khớp kết quả", cn.join() === [40, at.wrongNumbers.length, at.blankNumbers.length, 3].join(), cn);
        await p.locator('.rn-filter[data-filter="flag"]').click(); await p.locator(".ie-rv-bar .rn-step").first().isDisabled(); check("Full Test: lọc Đã đánh dấu", (await p.locator(".rn-place").innerText()).endsWith("/3"));
        await p.locator(".rf-ptab").nth(2).click(); check("Full Test: bấm thẻ Passage tới câu của Passage đó theo bộ lọc", (await p.locator(".rf-ritem").getAttribute("data-number")) === "30");
        await top(p, ".rf-pane-reading", 120); await p.waitForTimeout(100); await p.locator(".rf-ev-btn").first().click(); await p.waitForTimeout(700); await shot(p, "p07-full-chua-1366");
        await p.locator('.ie-ev-nav button:has-text("Về chỗ đang đọc")').click(); check("Full Test: quay lại đúng chỗ đang đọc", Math.abs(await top(p, ".rf-pane-reading") - 120) < 2);
        await p.locator('.ie-rv-mode[data-mode="list"]').click(); await p.locator('.rn-filter[data-filter="all"]').click(); check("Full Test: Danh sách gộp choose_two thành một thẻ", (await p.locator(".rf-ritem").count()) === 40 - Ls.flatMap((l) => l.questionGroups).filter((g) => g.type === "choose_two").length);
        const k = JSON.stringify(await attempts(p)); await p.reload(); await p.waitForSelector(".rf-ritem"); check("Full Test: xem lại không đổi lịch sử", JSON.stringify(await attempts(p)) === k);
      }
      check(`Full Test ${old ? "mã cũ" : "mã mới"}: không có lỗi JS`, !p.errs.length, p.errs); await p.context().close();
    }
    if (out.length === 2) check("Full Test: điểm, Band, lịch sử giống hệt mã cũ", out[0] === out[1], out.map((x) => x.slice(0, 1500)));
  },
  async small(b) {
    const L = load("passage-2", "ielts-r-p2-c18-t3"), F = fake(L);
    await Promise.all([[1280, 720, 17], [390, 844, 17], [390, 844, 24], [768, 1024, 24], [844, 390, 20]].map(async ([w, h, fs0]) => {
      const p = await page(b, { vp: [w, h], touch: w < 1000, storage: { ...lessonDraft(L, F), "ttb:ielts:v2:prefs": { fontSize: fs0 } } }), nm = `${w}×${h} cỡ ${fs0}`;
      await p.goto(p.base + `ielts/lesson.html?p=passage-2&l=${L.id}`); await p.waitForSelector(".ie-qnav");
      const nar = w <= 900; check(nm + ": làm bài không cuộn ngang", (await overflowX(p)) <= 0);
      check(nm + ": thấy nút nộp, ⚙ và thanh số câu", await visibleAt(p.locator(".ie-submit")) && await visibleAt(p.locator(".ie-set-btn")) && await visibleAt(p.locator(".ie-qbtn").first()));
      if (nar) { await top(p, ".ie-pane-passage", 90); await p.waitForTimeout(80); await p.locator('.ie-mtab[data-tab="questions"]').click(); await p.locator('.ie-mtab[data-tab="passage"]').click(); check(nm + ": đổi thẻ giữ vị trí đọc", (await top(p, ".ie-pane-passage")) === 90); await p.locator('.ie-mtab[data-tab="questions"]').click(); }
      await shot(p, `p07-le-lam-${w}-${fs0}`);
      const lastBtn = p.locator(".ie-qbtn").last(); await lastBtn.click(); await p.waitForTimeout(350);
      check(nm + ": ô đang trả lời không bị che", await p.evaluate(() => { const n = document.activeElement, r = n.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 8)) === n; }));
      await p.locator(".ie-submit").click(); await p.locator('dialog [data-value="submit"]').click(); await p.waitForSelector(".ie-rtabs"); await p.locator('[data-rtab="review"]').click(); await p.waitForTimeout(150);
      check(nm + ": chữa bài không cuộn ngang", (await overflowX(p)) <= 0); await shot(p, `p07-le-chua-${w}-${fs0}`);
      const ev = p.locator(".ie-ev-row button").first(); await ev.scrollIntoViewIfNeeded(); await ev.click(); await p.waitForTimeout(600);
      check(nm + ": dẫn chứng nằm trong vùng nhìn thấy", await p.locator("[data-ev-start]").evaluate((n) => { const r = n.getClientRects()[0]; const e = document.elementFromPoint(r.left + 4, r.top + r.height / 2); return n === e || n.contains(e); }));
      if (nar) { await p.locator('.ie-ev-nav button:has-text("← Câu")').click(); check(nm + ": quay lại câu, nút dẫn chứng còn trong tầm nhìn", await visibleAt(ev)); }
      await p.locator(".ie-rv-bar >> text=Bảng câu").click(); check(nm + ": bảng câu mở trên thanh dưới", await visibleAt(p.locator(".rn-n").first()));
      check(nm + ": không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
    }));
  },
};
run("Prompt 07 – IELTS Reading", async (b) => {
  const pick = process.argv.slice(2); await Promise.all(Object.keys(JOBS).filter((k) => !pick.length || pick.includes(k)).map((k) => JOBS[k](b).catch((e) => check("nhóm " + k + " chạy hết", false, e.message.slice(0, 400)))));
});
