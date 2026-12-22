/* Prompt 10 – Luyện nghe A1–B2. Chạy: [OLD=<thư mục mã cũ>] node tools/kiem-thu-giao-dien/p10-luyen-nghe.cjs [nhóm] */
const { run, page, check, shot, visibleAt, overflowX } = require("./lib.cjs");
const PF = { id: "ln-1", name: "Học Sinh Thử", classCode: "A1 K1", createdAt: "2026-01-01T00:00:00Z" };
const ST = { "listening-a1-b2:profiles": [PF], "listening-a1-b2:active-profile": JSON.stringify(PF.id) };
const mk = (b, o = {}) => page(b, { ...o, storage: { ...ST, ...(o.storage || {}) } });
const url = (p, id, sub = "") => p.base + "luyen-nghe/index.html#/a1/bai/" + id + sub;
const hist = (p) => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => /:history$/.test(k)).map((k) => [k, JSON.parse(localStorage[k])])));
/** Ghi lại mọi Audio trang tạo ra để đếm và đọc trạng thái. */
const spy = (p) => p.addInitScript(() => { const A = window.Audio; window.__au = []; window.Audio = function (...a) { const x = new A(...a); x.muted = true; window.__au.push(x); return x; }; });
const au = (p) => p.evaluate(() => { const live = window.__au.filter((a) => a.getAttribute("src")); const a = live[live.length - 1]; return { live: live.length, playing: window.__au.filter((x) => !x.paused).length, t: a && a.currentTime, rate: a && a.playbackRate }; });
const work = async (p, id) => { await p.goto(url(p, id)); await p.waitForSelector(".ln-form"); await p.waitForTimeout(200); };
/** Trả lời theo quy tắc cố định: câu thứ i đúng nếu i%3==0, sai nếu i%3==1, bỏ trống nếu i%3==2. */
async function fill(p, id) {
  const L = await p.evaluate(async (x) => (await fetch("../data/listening-a1-b2/a1/lessons/" + x + ".json")).json(), id); let i = 0;
  for (const g of L.groups) for (const q of g.questions) {
    const m = i++ % 3; if (m === 2) continue;
    if (g.type === "single_choice") { const k = q.options.findIndex((o) => L.answers[q.id].includes(o) === (m === 0)); await p.locator(`#ln-r-${q.id}-${k}`).check(); } else await p.locator("#ln-in-" + q.id).fill(m === 0 ? L.answers[q.id][0] : "sai rồi");
  }
  return L;
}
const send = async (p, old) => { await p.locator(old ? '.ln-form button[type="submit"]' : '.ln-wtop button[type="submit"]').click(); await p.waitForSelector('dialog, .ln-scorecard'); if (await p.locator('dialog').count()) await p.locator('dialog [data-value="ok"]').click(); await p.waitForSelector(".ln-scorecard"); await p.waitForTimeout(300); };
const JOBS = {
  async work(b) {
    const p = await mk(b); await spy(p); await work(p, "a1-u04-l03"); await shot(p, "p10-lam-1366");
    check("Đầu trang có cấp độ, Unit, tên bài, số đã làm, Nộp bài", /A1 · Unit 04/.test(await p.locator(".ln-wtop").innerText()) && /Đã làm 0\/10/.test(await p.locator(".ln-wtop").innerText()) && await visibleAt(p.locator(".ln-wtop .btn")));
    check("Không lộ đáp án, transcript khi làm", !(await p.locator(".ln-mark, .ln-pages, .ln-rv").count()));
    await p.locator(".ln-blank").first().fill("rice"); await p.keyboard.press("Enter"); check("Enter sang ô kế tiếp, không nộp", await p.evaluate(() => document.activeElement === document.querySelectorAll(".ln-blank")[1]) && !(await p.locator("dialog").count()));
    check("Bảng câu và số đã làm cập nhật", /1\/10/.test(await p.locator(".ln-done").innerText()) && (await p.locator(".ln-nav .is-done").count()) === 1);
    await p.locator(".ln-nav .rn-n").last().click(); await p.waitForTimeout(100); check("Bấm số câu: tới đúng câu, không bị thanh nghe che", await p.evaluate(() => { const f = document.activeElement.closest(".ln-choice"), r = f && f.getBoundingClientRect(); return !!f && /Câu 8/.test(f.textContent) && r.bottom < document.querySelector(".ln-player").getBoundingClientRect().top; }));
    check("A–B đang gọn, mở khi cần", !(await p.locator(".ln-ab-group").isVisible())); await p.locator(".ln-ab-toggle").click(); check("Mở được A–B khi làm bài", await p.locator(".ln-ab-group").isVisible());
    await p.locator(".ln-hbtn[aria-label='Trợ giúp']").click(); check("Trợ giúp mở được", /Lặp A–B/.test(await p.locator("dialog").innerText())); await p.keyboard.press("Escape");
    await p.waitForTimeout(500); await p.reload(); await p.waitForSelector(".ln-form"); check("Tải lại: giữ bài làm dở", (await p.locator(".ln-blank").first().inputValue()) === "rice" && /Đã khôi phục/.test(await p.locator(".ln-work").innerText()) && /1\/10/.test(await p.locator(".ln-done").innerText()));
    await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("x", "QuotaExceededError"); }; }); await p.locator(".ln-blank").nth(1).fill("x"); await p.waitForTimeout(600); check("Không lưu được: cảnh báo rõ trên thanh dính", /Không lưu được nháp/.test(await p.locator(".ln-wtop .is-error").innerText()));
    check("Làm bài: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
    const q = await mk(b); await work(q, "a1-u12-l03"); const syn = (await q.locator(".ln-wtop").innerText()); await q.context().close();
    const r = await mk(b); await r.goto(r.base + "luyen-nghe/index.html"); await r.waitForSelector(".ln-level"); check("Cấp chưa mở giữ nguyên: 1 mở, 3 sắp ra mắt", (await r.locator("a.ln-level").count()) === 1 && (await r.locator(".ln-level.is-soon").count()) === 3, syn); await r.context().close();
  },
  async review(b) {
    const p = await mk(b); await spy(p); await work(p, "a1-u04-l03"); await fill(p, "a1-u04-l03"); await send(p); await shot(p, "p10-chua-1366");
    const score = await p.locator(".ln-score-num").innerText(), h0 = JSON.stringify(await hist(p)), posts = p.posts.length;
    const n = async (f) => Number(await p.locator(`[data-filter="${f}"] b`).innerText()); check("Bộ lọc đếm đúng: tất cả 10, sai 3, trống 3", (await n("all")) === 10 && (await n("wrong")) === 3 && (await n("blank")) === 3);
    check("Mở ở câu chưa đúng đầu tiên, có câu trả lời và đáp án", /Ô 2/.test(await p.locator(".ln-rvhead").innerText()) && /sai rồi/.test(await p.locator(".ln-rvans").innerText()) && /Đáp án/.test(await p.locator(".ln-rvans").innerText()));
    await p.locator(".ln-speed").selectOption("0.75"); await p.locator(".ln-segbtn").click(); await p.waitForTimeout(700); const a1 = await au(p);
    check("Nghe lại đoạn: một audio, đúng mốc, đúng tốc độ", a1.live === 1 && a1.playing === 1 && a1.rate === 0.75 && a1.t >= 10, a1);
    await p.locator(".ln-loopseg").click(); await p.waitForTimeout(400); check("Lặp đoạn đang bật", (await p.locator(".ln-loopseg").getAttribute("aria-pressed")) === "true" && /Lặp 00:/.test(await p.locator(".ln-loop-info").innerText()));
    await p.locator(".ln-nextwrong").click(); await p.waitForTimeout(200); const a2 = await au(p);
    check("Đổi câu: hủy vòng lặp, dừng audio, giữ tốc độ", a2.playing === 0 && a2.live === 1 && !(await p.locator(".ln-loop-info").innerText()) && (await p.locator(".ln-loopseg").getAttribute("aria-pressed")) === "false" && (await p.locator(".ln-speed").inputValue()) === "0.75", a2);
    await p.locator(".ln-loopseg").click(); await p.waitForTimeout(600); const a3 = await au(p); check("Lặp ở câu mới giữ tốc độ 0.75, không chồng audio", a3.rate === 0.75 && a3.playing === 1, a3);
    await p.locator(".ln-loopseg").click(); check("Bấm lần nữa thì dừng lặp", (await au(p)).playing === 0);
    // Sai tiếp theo tới hết
    let k = 0; while (!(await p.locator(".ln-nextwrong").isDisabled()) && k < 20) { await p.locator(".ln-nextwrong").click(); k++; } check("Sai tiếp theo đi hết câu chưa đúng rồi dừng", k === 4 && /Câu 7/.test(await p.locator(".ln-rvhead").innerText()), [k, await p.locator(".ln-rvhead").innerText()]);
    await p.locator('[data-filter="blank"]').click(); check("Lọc Bỏ trống", /Bỏ trống/.test(await p.locator(".ln-rvhead").innerText()) && (await p.locator(".ln-result .rn-grid .rn-n").count()) === 3);
    check("Chưa tải ảnh sách khi chưa mở tab", !(await p.locator(".ln-thumb-img").count())); await p.locator("#ln-t-docs").click(); check("Tài liệu gốc có Transcript, Khóa in, Trang sách và ghi rõ khác biệt", (await p.locator("#ln-p-docs .ln-h3").allInnerTexts()).join("|") === "Transcript|Khóa in|Trang sách" && /Khóa in có thể khác/.test(await p.locator("#ln-p-docs").innerText())); await shot(p, "p10-tailieu-1366");
    await p.locator("#ln-p-docs .ln-thumb").first().click(); await p.locator('[aria-label="Phóng to"]').click(); check("Ảnh phóng to được", (await p.locator(".ln-viewer-scale").innerText()) === "125%"); await p.keyboard.press("Escape");
    await p.locator("#ln-t-all").click(); check("Tab Cả bài giữ cách xem cũ", (await p.locator("#ln-p-all .ln-mark").count()) === 10);
    await p.waitForTimeout(300); check("Nghe lại không đổi điểm, không gửi thêm", (await p.locator(".ln-score-num").innerText()) === score && JSON.stringify(await hist(p)) === h0 && p.posts.length === posts);
    await p.locator(".ln-scorecard .btn").first().click(); await p.waitForSelector(".ln-form"); check("Luyện câu sai: chỉ 6 câu trong bảng câu", (await p.locator(".ln-nav .rn-n").count()) === 6); await send(p);
    check("Kết quả luyện sai chỉ có câu đã làm", (await p.locator(".ln-result .rn-grid .rn-n").count()) === 6); await p.locator("#ln-t-hist").click(); await p.locator('#ln-p-hist a:has-text("Xem lại")').first().click(); await p.waitForSelector("text=Em đang xem lần nộp lúc"); check("Mở lần làm cũ: đúng điểm cũ, đủ câu", (await p.locator(".ln-score-num").innerText()) === score && (await p.locator(".ln-result .rn-grid .rn-n").count()) === 10);
    check("Chữa bài: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
  },
  // dữ liệu giả: câu thiếu mốc, mốc đã xác minh, câu chung đoạn; ảnh chậm; audio lỗi
  async cases(b) {
    const p = await mk(b); await spy(p); let fail = false;
    await p.route(/lessons\/a1-u04-l03\.json/, async (r) => { const j = await (await r.fetch()).json(); const q = j.groups.flatMap((g) => g.questions); delete q[1].segmentId; j.segments.find((s) => s.id === q[4].segmentId).verified = true; r.fulfill({ json: j }); });
    await p.route(/\.webp/, async (r) => { await new Promise((k) => setTimeout(k, 1500)); r.continue().catch(() => {}); });
    await p.route(/\.mp3/, (r) => (fail ? r.abort() : r.continue()));
    await work(p, "a1-u04-l03"); await fill(p, "a1-u04-l03"); await send(p);
    check("Thiếu mốc: báo rõ, cho nghe cả bài, không có nút đoạn", /chưa có mốc thời gian/.test(await p.locator(".ln-listen").innerText()) && !(await p.locator(".ln-listen .ln-segbtn").count())); await p.locator('.btn:has-text("Nghe cả bài")').click(); await p.waitForTimeout(500); const a = await au(p); check("Nghe cả bài phát từ đầu", a.playing === 1 && a.t < 2, a);
    const go = (id) => p.locator(`.ln-result .rn-n[data-id$="${id}"]`).click(); await go("g2-q03"); check("Mốc đã xác minh ghi khác mốc ước lượng", /mốc đã xác minh/.test(await p.locator(".ln-listen").innerText())); await go("g1-q01"); check("Mốc ước lượng ghi rõ", /mốc ước lượng/.test(await p.locator(".ln-listen").innerText()));
    await p.locator("#ln-t-docs").click(); check("Ảnh chậm: chữ và nút vẫn dùng được ngay", await p.locator("#ln-p-docs .ln-h3").first().isVisible()); await p.locator("#ln-t-one").click();
    await p.locator(".ln-segbtn").click(); await p.waitForTimeout(200); await p.evaluate(() => { const a = window.__au[window.__au.length - 1]; a.dispatchEvent(new Event("error")); }); await p.waitForTimeout(100);
    check("Audio lỗi: báo rõ, có nút thử lại, nút đoạn trở về", /Không tải được audio/.test(await p.locator(".ln-pstatus").innerText()) && await p.locator('.btn:has-text("Thử tải lại audio")').isVisible() && (await p.locator(".ln-listen .ln-segbtn").getAttribute("aria-pressed")) === "false");
    await p.locator('.btn:has-text("Thử tải lại audio")').click(); await p.waitForTimeout(300); await p.locator(".ln-segbtn").click(); await p.waitForTimeout(500); check("Thử lại rồi nghe tiếp được", (await au(p)).playing === 1 && (await au(p)).live === 1);
    check("Trường hợp thiếu dữ liệu: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
    const q = await mk(b); await spy(q); await work(q, "a1-u02-l04"); await fill(q, "a1-u02-l04"); await send(q); const seg = () => q.locator(".ln-listen .ln-segbtn").getAttribute("data-seg"); const s1 = await seg(); await q.locator('.rn-step[aria-label="Câu trước"]').click(); check("Hai câu chung một đoạn: cùng mốc, có lời nghe", (await seg()) === s1 && /Lời nghe của đoạn/.test(await q.locator(".ln-listen").innerText())); check("Câu chung đoạn: không có lỗi JS", !q.errs.length, q.errs); await q.context().close();
  },
  async parity(b) {
    if (!process.env.OLD) return;
    for (const id of ["a1-u01-l01", "a1-u04-l03", "a1-u11-l03"]) {
      const out = await Promise.all([true, false].map(async (old) => { const p = await mk(b, { old }); await work(p, id); await fill(p, id); await send(p, old); const s = JSON.stringify([await hist(p), p.posts], (k, v) => (/^(submissionId|submittedAt|durationSec)$/.test(k) ? typeof v : v)); await p.context().close(); return s; }));
      check(id + ": điểm, lịch sử, payload giống hệt mã cũ", out[0] === out[1] && out[0].includes("listening_a1_b2_submit"), out.map((x) => x.slice(0, 600)));
    }
  },
  async small(b) {
    await Promise.all([[1280, 720], [390, 844], [768, 1024], [844, 390]].map(async (vp) => {
      const p = await mk(b, { vp, touch: vp[0] < 1000 }), nm = vp.join("×"); await work(p, "a1-u04-l03"); check(nm + ": làm bài không cuộn ngang", (await overflowX(p)) <= 0); await shot(p, "p10-lam-" + vp[0]);
      if (vp[0] <= 900) { check(nm + ": bảng câu đang đóng", !(await p.locator(".ln-nav").isVisible())); await p.locator(".ln-nav-toggle").click(); check(nm + ": mở được bảng câu", await p.locator(".ln-nav").isVisible()); await p.locator(".ln-nav .rn-n").nth(6).click(); await p.waitForTimeout(150); check(nm + ": chọn số câu thì đóng bảng, câu không bị che", !(await p.locator(".ln-nav").isVisible()) && await p.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.top > document.querySelector(".ln-wtop").getBoundingClientRect().bottom - 1 && r.bottom < document.querySelector(".ln-player").getBoundingClientRect().top + 1; })); }
      await fill(p, "a1-u04-l03"); await send(p); check(nm + ": chữa bài không cuộn ngang", (await overflowX(p)) <= 0); await shot(p, "p10-kq-" + vp[0]); await p.locator(".ln-segbtn").scrollIntoViewIfNeeded(); await shot(p, "p10-chua-" + vp[0]);
      check(nm + ": Nghe lại đứng trước tài liệu, bấm được", await visibleAt(p.locator(".ln-segbtn"))); const bad = await p.evaluate(() => [...document.querySelectorAll(".ln-rv button, .ln-whead button, .ln-whead a")].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 35).length); check(nm + ": nút đủ lớn", bad === 0, bad);
      check(nm + ": không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
    }));
  },
};
run("Prompt 10 – Luyện nghe A1–B2", async (b) => {
  const pick = process.argv.slice(2); await Promise.all(Object.keys(JOBS).filter((k) => !pick.length || pick.includes(k)).map((k) => JOBS[k](b).catch((e) => check("nhóm " + k + " chạy hết", false, e.stack.slice(0, 700)))));
});
