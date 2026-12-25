/* Prompt 12 – Việc học của tôi. Dữ liệu là dữ liệu giả gieo thẳng vào bộ nhớ trình duyệt kiểm thử. */
const { run, page, check, shot, overflowX, PROFILE } = require("./lib.cjs");
const only = process.argv.slice(2), on = (g) => !only.length || only.includes(g);
const G = "KHOA_NGU_PHAP_25_BUOI", IP = "ttb:ielts:v2:", day = (n) => new Date(Date.UTC(2026, 11, n, 3)).toISOString();
const me = { name: PROFILE.name, className: "TOEIC GEN 1" };
const les = (id, at, correct, total, extra = {}) => ({ attemptId: id, formatLabel: "Đề 30 câu", submittedAt: at, scores: { provisional: { correct, total }, pending: 0, unanswered: 1 }, items: [], ...extra });
const seed = () => {
  const s = {};
  s["tb-lesson-profiles-v1"] = { v: 1, active: "hs-a", list: [{ id: "hs-a", ...me }, { id: "hs-b", name: PROFILE.name, className: "TOEIC GEN 2" }] };
  s[`tb-lesson-history-v1-${G}-B01-hs-a`] = { v: 1, attempts: [les("g1", day(1), 10, 20), les("g2", day(2), 20, 20), les("g2", day(2), 20, 20)] };
  s[`tb-lesson-history-v1-${G}-B02-hs-a`] = { v: 1, attempts: [les("g3", day(3), 5, 20, { scores: { provisional: { correct: 5, total: 20 }, pending: 10, unanswered: 0 } })] };
  s[`tb-lesson-history-v1-${G}-B09-hs-b`] = { v: 1, attempts: [les("other", day(20), 3, 20)] };
  s[`tb-lesson-draft-v1-${G}-B04`] = { courseId: G, lessonId: "B04", student: me, drawn: { mc: ["q1", "q2"] }, answers: { q1: "A" }, savedAt: day(10), attemptCode: "D4" };
  s[`tb-lesson-draft-v1-${G}-B05`] = { courseId: G, lessonId: "B05", student: { name: "Bạn Khác", className: "TOEIC GEN 1" }, drawn: { mc: ["q1"] }, answers: {}, savedAt: day(12) };
  const t = (id, d, c, st, mode = "full") => ({ attemptId: id, testId: "P5_T01", mode, submittedAt: day(d), score: { correct: c, wrong: 38 - c, blank: 2, total: 40 }, ...(st ? { student: st } : {}) });
  s["tb-toeic-history-v1-TOEIC_R_P5"] = { P5_T01: [t("t-cu", 1, 12), t("t1", 5, 30, me), t("t2", 6, 31, { name: "Bạn Khác", className: "TOEIC GEN 1" }), t("t3", 7, 3, me, "retry")] };
  s["tb-toeic-pending-submissions-v1"] = [{ payload: { submissionId: "t1" } }];
  s["tb-toeic-draft-v1-TOEIC_R_P7-P7_T02"] = { testId: "P7_T02", mode: "full", attemptId: "d7", student: me, order: ["a", "b", "c"], picks: { a: "A" }, updatedAt: day(11) };
  const r = `${PROFILE.id}:${encodeURIComponent(PROFILE.classCode)}`;
  s[`${IP}attempt:${r}:ielts-r-p1-c15-t1:r1:practice:r1`] = { v: 2, kind: "full", attemptId: "r1", passageId: "passage-1", lessonId: "ielts-r-p1-c15-t1", lessonTitle: "Nutmeg – a valuable spice", mode: "practice", submittedAt: day(8), result: { correct: 9, total: 13, rows: [] } };
  s[`${IP}syncq:r1`] = { state: "failed" };
  s[`${IP}draft:${r}:ielts-r-p1-c15-t2:r1:test`] = { attemptId: "r2", mode: "test", deadline: 1000, startedAt: day(15), updatedAt: day(15), answers: { q1: "x" } };
  s["ielts:writing:v1:attempt:" + PROFILE.id + ":task-2:wt2-01:w1"] = { attemptId: "w1", lessonId: "wt2-01", lessonTitle: "Online learning", essay: "a b", wordCount: 255, submittedAt: day(9), status: "pending_review" };
  s[`ieltsReadingFull:v1:${PROFILE.id}:history`] = [{ attemptId: "f1", fullTestId: "ielts-r-full-c15-t1", title: "Cambridge 15 · Test 1", mode: "mock", submittedAt: day(4), status: "scored", rawScore: 30, maxScore: 40, bandLabel: "7.0", wrongNumbers: [1], blankNumbers: [] }];
  s["ieltsReadingFull:v1:khach:history"] = [{ attemptId: "khach1", fullTestId: "ielts-r-full-c16-t1", title: "Bài của khách", submittedAt: day(19), status: "scored", rawScore: 1, maxScore: 40 }];
  s[`ieltsListening:v1:${PROFILE.id}:CAM15-T01-S01:draft`] = { testId: "CAM15-T01-S01", status: "in_progress", sectionId: "section-1", updatedAt: day(3), responses: {} };
  s["listening-a1-b2:profiles"] = [{ id: "ln-1", name: "Trần Khác", classCode: "6A" }]; s["listening-a1-b2:active-profile"] = JSON.stringify("ln-1");
  s["listening-a1-b2:2.0.0:ln-1:a1-u01-l01:history"] = [{ submissionId: "n1", mode: "full", correct: 3, total: 5, wrongIds: ["a", "b"], responses: { a: "x" }, submittedAt: day(18) }];
  return s;
};
const open = async (p, q = "") => { await p.goto(p.base + "viec-hoc.html" + q); await p.waitForSelector("#vhRoot h2"); };
const pick = async (p, n) => { const b = p.locator(".vh-person input"); for (let i = 0; i < n; i++) await b.nth(i).check(); await p.click(".vh-gate .btn"); await p.waitForSelector(".vh-notes"); };

run("Prompt 12 – Việc học của tôi", async (b) => {
  if (on("home")) for (const vp of [[1366, 768], [390, 844]]) {
    const p = await page(b, { vp, touch: vp[0] < 500, storage: seed() });
    await p.goto(p.base + "index.html");
    check(`trang chủ ${vp[0]}: không lộ tên hay điểm`, !(await p.textContent("body")).includes(PROFILE.name));
    check(`trang chủ ${vp[0]}: không tràn ngang`, (await overflowX(p)) <= 0);
    // Trang chủ mới dẫn học sinh vào Học tập; lịch sử cũ trên máy vẫn mở được từ chân trang của từng khóa.
    await p.goto(p.base + "toeic.html"); await p.locator('footer a[href="viec-hoc.html"]').click(); await p.waitForSelector("#vhRoot h2");
    check(`khóa cũ ${vp[0]}: chân trang mở được Việc học của tôi`, /viec-hoc\.html/.test(p.url())); await shot(p, "p12-trangchu-" + vp[0]);
    await p.context().close();
  }
  if (on("empty")) {
    const p = await page(b, { anon: true, vp: [390, 844], touch: true });
    await open(p);
    check("thiết bị mới: trạng thái trống có đường vào 5 khóa", (await p.locator(".vh-courses a").count()) === 5 && /Chưa có bài nào/.test(await p.textContent("#vhRoot")));
    await shot(p, "p12-trong-390"); await p.context().close();
    const q = await page(b);
    await open(q); await pick(q, 0 + (await q.locator(".vh-person input").count()));
    check("có hồ sơ, chưa có bài: không bịa số 0", /Em chưa có bài nào/.test(await q.textContent("#vhRoot")) && !(await q.locator("#vhStats").count()));
    await q.context().close();
  }
  if (on("main")) for (const vp of [[1366, 768], [1280, 720], [390, 844]]) {
    const w = vp[0], p = await page(b, { vp, touch: w < 500, storage: seed() });
    const reqs = []; p.on("request", (r) => reqs.push(r.url()));
    await p.goto(p.base + "viec-hoc.html"); await p.waitForSelector(".vh-gate");
    const g = await p.textContent("#vhRoot");
    check(`${w}: hỏi người học trước, chưa hiện bài nào`, !/Buổi|Test|Passage/.test(g.replace(/Part 1–7/g, "")) && (await p.locator(".vh-person input").count()) === 3);
    await shot(p, "p12-hoi-" + w);
    await p.click(".vh-gate .btn");
    check(`${w}: chưa chọn thì nhắc`, /ít nhất một dòng/.test(await p.textContent(".vh-gate .field-error")));
    const before = await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
    await pick(p, 2);
    const t = await p.textContent("#vhRoot");
    check(`${w}: không lẫn bài của bạn khác, của khách, của hồ sơ cùng tên khác lớp`, !/Buổi 09|Buổi 05|Bài của khách|Đúng 31\/40|Đúng 3\/5/.test(t), t.slice(0, 1500));
    check(`${w}: báo khóa đang mở bằng tên khác và bài TOEIC cũ không rõ người làm`, /tên khác: Luyện nghe A1–B2/.test(t) && /không ghi tên người làm/.test(t));
    check(`${w}: nút Tiếp tục mở bài mới nhất còn hạn (không phải bài thi đã hết giờ)`, (await p.getAttribute(".vh-next a", "href")) === "toeic-part.html?part=7#test-02", await p.getAttribute(".vh-next a", "href"));
    check(`${w}: bài hết giờ ghi rõ`, /Đã hết giờ/.test(t) && /không làm thêm được/.test(t));
    check(`${w}: trạng thái chờ gửi, gửi lỗi, chờ giáo viên`, /Chờ gửi giáo viên/.test(t) && /Gửi chưa thành công/.test(t) && /Chờ giáo viên chấm/.test(t) && /10 câu chờ giáo viên/.test(t));
    const cnt = (id) => p.locator(`section[aria-labelledby=${id}] .vh-item`).count();
    check(`${w}: mỗi nhóm tối đa 5 mục`, (await cnt("vhDone")) === 5 && (await cnt("vhDoing")) === 4, [await cnt("vhDone"), await cnt("vhDoing")]);
    await p.click("section[aria-labelledby=vhDone] > .vh-link");
    check(`${w}: Xem thêm hiện đủ, lượt trùng chỉ tính một, focus vào mục mới`, (await cnt("vhDone")) === 8 && await p.evaluate(() => document.activeElement.closest(".vh-item") !== null), await cnt("vhDone"));
    const rev = await p.locator("section[aria-labelledby=vhReview]").textContent();
    check(`${w}: Cần ôn theo lượt cả bài gần nhất`, /Buổi 02/.test(rev) && !/Buổi 01/.test(rev) && /Nutmeg/.test(rev) && !/Online learning/.test(rev), rev);
    const st = await p.locator(".vh-table tbody tr").evaluateAll((r) => r.map((x) => x.textContent));
    check(`${w}: thống kê tách bài và lượt, tách luyện lại`, st.some((x) => /^25 chuyên đề ngữ pháp23 Đề 30 câu/.test(x)) && st.some((x) => /TOEIC Part 511 Cả đề1/.test(x)), st);
    check(`${w}: không gộp điểm, band`, !/trung bình/i.test(t));
    check(`${w}: ghi rõ trên thiết bị này`, /trên thiết bị này/i.test(await p.textContent("main")));
    check(`${w}: chỉ đọc, bộ nhớ không đổi`, before === await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort())));
    check(`${w}: không tải đề, đáp án, audio, không gửi Sheets`, !reqs.some((u) => /questions\.json|answers\.json|de_bai|\.mp3|\.m4a|cam-15-test/.test(u)) && !p.posts.length, reqs.filter((u) => /json/.test(u)));
    check(`${w}: không tràn ngang, không lỗi`, (await overflowX(p)) <= 0 && !p.errs.length, p.errs);
    check(`${w}: nút cao từ 44px`, await p.evaluate(() => [...document.querySelectorAll("#vhRoot a.btn, #vhRoot button")].every((n) => n.getBoundingClientRect().height >= 44)));
    await p.evaluate(() => scrollTo(0, 0)); await shot(p, "p12-chinh-" + w);
    await p.evaluate(() => document.querySelector("#vhStats").scrollIntoView()); await shot(p, "p12-thongke-" + w);
    await p.evaluate(() => { document.documentElement.style.fontSize = "130%"; });
    check(`${w}: cỡ chữ 130% không tràn`, (await overflowX(p)) <= 0);
    await p.context().close();
  }
  if (on("links")) {
    const p = await page(b, { storage: seed() });
    await open(p); await pick(p, 2);
    await p.reload(); await p.waitForSelector("#vhStats");
    check("tải lại trong cùng thẻ: không hỏi lại", !(await p.locator(".vh-gate").count()));
    const hrefs = await p.evaluate(() => { document.querySelectorAll("#vhRoot section > .vh-link").forEach((x) => x.click()); return [...document.querySelectorAll("#vhRoot a.btn")].map((a) => a.getAttribute("href")); });
    const want = ["bai-tap.html?course=grammar&tiep=1#B04", "toeic-part.html?part=5#test-01-luot-2", "ielts/lesson.html?p=passage-1&l=ielts-r-p1-c15-t1&view=review&a=r1", "ielts/writing/index.html#wt2-01/lich-su", "ielts/reading-full/result.html?id=ielts-r-full-c15-t1&a=f1", "ielts/listening/practice.html?s=section-1&t=CAM15-T01-S01", "bai-tap.html?course=grammar&xem=g3#B02"];
    check("đường dẫn đúng bài, đúng lượt", want.every((h) => hrefs.includes(h)), want.filter((h) => !hrefs.includes(h)));
    for (const h of [...new Set(hrefs)]) { const r = await p.evaluate(async (u) => (await fetch(u.split("#")[0])).status, h); if (r !== 200) check("mở được " + h, false, r); }
    await p.evaluate(() => localStorage.setItem("tb-lesson-profiles-v1", JSON.stringify({ v: 1, active: "hs-b", list: [{ id: "hs-b", name: "Học Sinh Thử", className: "TOEIC GEN 2" }] })));
    await p.reload(); await p.waitForSelector("#vhRoot h2");
    check("đổi hồ sơ: không tự hiện bài của hồ sơ mới", !/Buổi 09|Buổi 02/.test(await p.textContent("#vhRoot")));
    await p.click(".vh-who .vh-link"); await p.waitForSelector(".vh-gate");
    check("Đổi người học: hỏi lại từ đầu", !/Đúng \d/.test(await p.textContent("#vhRoot")));
    await p.context().close();
  }
  if (on("bad")) {
    const s = seed(); s["tb-toeic-history-v1-TOEIC_R_P5"] = "{hỏng"; s["tb-toeic-history-v1-TOEIC_L_P2"] = { P2_T01: [null, { attemptId: "x", student: me }] };
    s[`tb-lesson-history-v1-${G}-B03-hs-a`] = { v: 1, attempts: [{ attemptId: "thieu" }] };
    s[`ieltsReadingFull:v1:${PROFILE.id}:history`] = { sai: 1 };
    const p = await page(b, { storage: s });
    await p.route(/danh_sach_buoi|index\.json/, (r) => r.abort());
    await open(p); await pick(p, 2);
    await p.locator("#vhRoot section > .vh-link").evaluateAll((l) => l.forEach((x) => x.click()));
    const t = await p.textContent("#vhRoot");
    check("dữ liệu hỏng, thiếu trường, mất mạng danh mục: trang vẫn hiện, không bịa điểm", /Buổi B04/.test(t) && /không rõ thời gian/.test(t) && !/undefined|NaN|null|Đúng 0/.test(t) && !p.errs.length, [p.errs, t.slice(0, 600)]);
    await p.context().close();
  }
  if (on("real")) {
    // Đi thật: làm Part 5, nộp, rồi xem ở trang này; kiểm tra lượt lưu có tên người làm.
    const p = await page(b);
    await p.goto(p.base + "toeic-part.html?part=5#test-01");
    await p.waitForSelector(".p5-start"); const f = p.locator(".tsub-start-card input"); if (await f.count()) await f.first().fill(PROFILE.name);
    await p.locator(".p5-start .btn, .tsub-start-card ~ * .btn").first().click();
    await p.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("tb-toeic-draft-v1-TOEIC_R_P5")));
    await open(p); await pick(p, await p.locator(".vh-person input").count());
    check("bài TOEIC vừa bắt đầu hiện ở Tiếp tục", /Part 5 · Test 01/.test(await p.textContent(".vh-next")));
    await p.click(".vh-next a"); await p.waitForURL(/part=5#test-01/); await p.waitForTimeout(600);
    check("Tiếp tục không tạo lượt mới", await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("tb-toeic-draft-v1")).length === 1));
    await p.context().close();
  }
});
