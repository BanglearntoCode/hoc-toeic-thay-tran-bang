/* Prompt 05 – TOEIC Part 5. Chạy: [OLD=<thư mục mã cũ>] node tools/kiem-thu-giao-dien/p05-toeic-part5.cjs */
const { run, page, check, shot, visibleAt, overflowX } = require("./lib.cjs");
const fs = require("fs"), path = require("path");
const DIR = path.resolve(__dirname, "../../data/KHOA_LUYEN_DE_TOEIC/READING/PART_5/test_01");
const Q = JSON.parse(fs.readFileSync(DIR + "/questions.json")), K = JSON.parse(fs.readFileSync(DIR + "/answers.json")).answers;
const HIST = "tb-toeic-history-v1-TOEIC_R_P5", DRAFT = "tb-toeic-draft-v1-TOEIC_R_P5-P5_T01";
const other = (id) => (K[id].correctAnswer === "A" ? "B" : "A");
const ls = (p, k) => p.evaluate((x) => JSON.parse(localStorage.getItem(x)), k);

async function open(p, opt = {}) {
  await p.goto(p.base + "toeic-part.html?part=5#test-01");
  await p.waitForSelector(".tsub-form, .p5-start, .p5-q");
  if (await p.locator(".p5-start").count()) {
    if (opt.shufO) await p.getByLabel("Đảo thứ tự phương án").check();
    if (opt.shufQ) await p.getByLabel("Đảo thứ tự câu").check();
    await p.getByRole("button", { name: "Bắt đầu làm bài" }).click();
  }
  await p.waitForSelector(".p5-q");
}
const submit = async (p) => { await p.locator(".p1-submit").first().click(); await p.locator(".modal .btn:not(.btn-ghost)").click(); await p.waitForSelector(".p1-score"); };
/** Lượt giả: sai 105, 109, 120; trống 130; còn lại đúng; đánh dấu 110. */
function draft(optOrder, version) {
  const d = { v: 1, testId: "P5_T01", version: version || Q.version, mode: "full", attemptId: "kt-" + Math.random().toString(16).slice(2), order: Q.questions.map((q) => q.id), optOrder: {}, picks: {}, flags: {}, pos: 0, settings: { shuffleOptions: !!optOrder }, startedAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", elapsedMs: 60000, student: { name: "Học Sinh Thử", className: "TOEIC GEN 1" } };
  Q.questions.forEach((q) => { d.optOrder[q.id] = optOrder ? ["C", "A", "D", "B"] : ["A", "B", "C", "D"]; if (q.number === 130) return; d.picks[q.id] = [105, 109, 120].includes(q.number) ? other(q.id) : K[q.id].correctAnswer; if (q.number === 110) d.flags[q.id] = true; });
  return d;
}

run("Prompt 05 – TOEIC Part 5", async (b) => {
  // --- Làm bài, máy tính ---
  let p = await page(b);
  let keyLoads = 0; p.on("request", (r) => { if (/answers\.json/.test(r.url())) keyLoads++; });
  await open(p);
  check("mặc định 5 câu/trang", (await p.locator(".p5-q").count()) === 5);
  await p.locator(".p5-q").nth(2).locator("label").nth(1).click();
  await shot(p, "p05-lam-1366");
  const geo = await p.evaluate(() => { const m = document.querySelector(".ls-main").getBoundingClientRect(), a = document.querySelector(".ls-aside").getBoundingClientRect(); return [m.width / innerWidth, a.width / innerWidth]; });
  check("tỷ lệ khoảng 75/25", Math.abs(geo[0] - .75) < .03 && Math.abs(geo[1] - .25) < .03, geo);
  await p.keyboard.press("d");
  check("phím D chọn phương án thứ tư của câu đang làm", (await p.locator('[data-number="103"] input').nth(3).isChecked()));
  await p.locator(".p3-board-btn").nth(29).click();
  check("bảng câu mở đúng trang cuối", (await p.locator('[data-number="130"]').count()) === 1 && await visibleAt(p.locator('[data-number="130"]')));
  await p.locator('[data-number="130"] label').first().click();
  // đổi kiểu xem giữa bài
  const setView = async (v) => { await p.locator(".ls-gear").click(); await p.locator(`[data-view="${v}"].ls-seg-btn`).click(); await p.keyboard.press("Escape"); };
  await p.locator(".p3-board-btn").nth(12).click();
  await setView(1);
  check("1 câu: vẫn ở câu 113", (await p.locator(".p5-q").count()) === 1 && (await p.locator('[data-number="113"]').count()) === 1);
  await setView(0);
  check("tất cả: đủ câu, câu 113 trong tầm nhìn", (await p.locator(".p5-q").count()) === Q.questions.length && await visibleAt(p.locator('[data-number="113"]')));
  check("đổi kiểu xem không mất lựa chọn", await p.locator('[data-number="103"] input').nth(3).isChecked() && await p.locator('[data-number="130"] input').first().isChecked());
  await p.locator('[data-number="103"] .p3-clear').click();
  check("xóa lựa chọn", !(await ls(p, DRAFT)).picks["P5_T01_Q103"]);
  // tự chuyển
  await setView(1);
  await p.locator(".p5-q label").first().click(); await p.waitForTimeout(500);
  const at = await p.locator(".p5-q").getAttribute("data-number");
  check("tự chuyển mặc định tắt", at === "103" , at);
  await p.locator(".ls-gear").click(); await p.getByLabel("Tự sang câu sau").check(); await p.keyboard.press("Escape");
  await p.locator(".p5-q label").nth(1).click(); await p.waitForTimeout(500);
  check("bật tự chuyển: sang câu 104", (await p.locator(".p5-q").getAttribute("data-number")) === "104");
  await p.locator(".p5-q input").first().focus(); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(500);
  check("mũi tên trong nhóm không tự chuyển", (await p.locator(".p5-q").getAttribute("data-number")) === "104");
  await p.locator(".ls-gear").click(); await p.keyboard.press("a");
  check("phím tắt không chạy khi menu mở", !(await p.locator(".p5-q input").first().isChecked()));
  await p.keyboard.press("Escape");
  check("chưa tải đáp án trước khi nộp", keyLoads === 0);
  await p.reload(); await p.waitForSelector(".p5-q");
  check("tải lại giữ câu đang làm và kiểu xem", (await p.locator(".p5-q").getAttribute("data-number")) === "104");
  // trang cuối thiếu câu (làm lại câu sai có 4 câu → kiểm ở dưới). Mất mạng khi nộp:
  await p.route(/answers\.json/, (r) => r.abort());
  await p.locator(".p1-submit").first().click(); await p.locator(".modal .btn:not(.btn-ghost)").click();
  await p.waitForSelector(".ls-notice .alert-error:not([hidden])");
  check("mất mạng: báo lỗi, giữ nháp, không gửi", !!(await ls(p, DRAFT)) && !(await ls(p, HIST)) && p.posts.length === 0);
  await p.unroute(/answers\.json/);
  await submit(p);
  check("thử lại nộp được, gửi đúng một lần", (await ls(p, HIST)).P5_T01.length === 1 && p.posts.length === 1, p.posts.length);
  check("không có lỗi JS", !p.errs.length, p.errs);
  await p.context().close();

  // --- Đối chiếu trước/sau cùng dữ liệu (kể cả phương án đảo) ---
  for (const shuf of [false, true]) {
    const out = [];
    for (const old of process.env.OLD ? [true, false] : [false]) {
      const d = draft(shuf); d.attemptId = "kt-co-dinh";
      p = await page(b, { old, storage: { [DRAFT]: d } });
      await open(p); await submit(p); await p.waitForTimeout(300);
      const h = (await ls(p, HIST)).P5_T01[0]; delete h.submittedAt; delete h.elapsedMs; delete h.student;
      const post = p.posts.map((x) => { const y = JSON.parse(JSON.stringify(x)); delete y.submittedAt; delete y.sentAt; return y; });
      out.push(JSON.stringify([h, post]));
      if (!old) {
        check("điểm đúng theo ID gốc" + (shuf ? " (phương án đảo)" : ""), h.score.wrong === 3 && h.score.blank === 1 && h.score.correct === Q.questions.length - 4, h.score);
        await p.locator('.rn-filter[data-filter="wrong"]').click();
        const seq = [];
        for (;;) { seq.push(await p.locator(".rd-sol").getAttribute("data-number")); const n = p.locator(".rn-stepper .rn-step").nth(1); if (await n.isDisabled()) break; await n.click(); }
        check("bộ lọc Sai đi 105 → 109 → 120", seq.join() === "105,109,120", seq);
        check("chỉ số trong danh sách lọc 3/3", (await p.locator(".rn-place").innerText()) === "3/3");
        if (shuf) {
          const o = await p.locator(".rd-sol .rv-opt").evaluateAll((n) => n.map((x) => x.dataset.code).join(""));
          check("chữa bài giữ thứ tự C A D B và nhãn A–D", o === "CADB" && (await p.locator(".rv-letter").allInnerTexts()).join("") === "ABCD", o);
        }
        await shot(p, "p05-chua-1366" + (shuf ? "-dao" : ""));
        await p.locator(".rd-list-btn").click();
        check("danh sách tổng hợp theo bộ lọc", (await p.locator(".rd-row").count()) === 3);
        await shot(p, "p05-tong-hop-1366");
        await p.locator(".rd-row").nth(1).click();
        check("bấm một dòng mở câu 109", (await p.locator(".rd-sol").getAttribute("data-number")) === "109");
        const n0 = p.posts.length; await p.reload(); await p.waitForSelector(".rd-sol");
        check("xem lại không tạo lượt, không gửi thêm", (await ls(p, HIST)).P5_T01.length === 1 && p.posts.length === n0);
        // làm lại câu sai: 4 câu, một trang không đủ 5
        await p.locator(".rd-retry").click(); await p.waitForSelector(".p5-q");
        check("làm lại 4 câu, trang không đủ 5 câu", (await p.locator(".p5-q").count()) === 4);
        await p.locator('[data-number="105"] label').first().click(); await submit(p);
        check("lượt làm lại lưu riêng, không gửi", (await ls(p, HIST)).P5_T01.map((x) => x.mode).join() === "full,retry" && p.posts.length === n0);
        await p.locator('.rn-filter[data-filter="flag"]').click();
        check("bộ lọc rỗng có thông báo", (await p.locator(".rn-empty").count()) === 1);
      } else await shot(p, "p05-chua-1366-truoc");
      check((old ? "mã cũ" : "mã mới") + " không có lỗi JS", !p.errs.length, p.errs);
      await p.context().close();
    }
    if (out.length === 2) check("lịch sử và bản gửi giống hệt mã cũ" + (shuf ? " (phương án đảo)" : ""), out[0] === out[1], out);
  }
  if (process.env.OLD) { p = await page(b, { old: true, storage: { [DRAFT]: draft(false) } }); await open(p); await p.waitForTimeout(300); await shot(p, "p05-lam-1366-truoc"); await p.context().close(); }

  // --- Lượt cũ khác phiên bản ---
  const oldAtt = Object.assign(draft(false, "phien-ban-cu"), { submittedAt: "2026-01-01T00:00:00Z", score: { correct: 26, wrong: 3, blank: 1, total: 30, percent: 86.7 } });
  p = await page(b, { storage: { [HIST]: { P5_T01: [oldAtt] } } });
  await p.goto(p.base + "toeic-part.html?part=5#test-01-ket-qua"); await p.waitForSelector(".alert-warn");
  check("lượt khác phiên bản chỉ hiện điểm đã lưu", (await p.locator(".rd-sol").count()) === 0 && /26\/30/.test(await p.locator("#toeicPartRoot").innerText()));
  await p.context().close();

  // --- Màn hình nhỏ, chữ lớn ---
  for (const vp of [[1280, 720], [768, 1024], [390, 844], [844, 390]]) {
    p = await page(b, { vp, touch: vp[0] < 900, storage: { [DRAFT]: draft(false), "tb-listening-ui-v1": { font: 2 } } });
    await open(p); await p.waitForTimeout(200);
    check(vp.join("×") + " làm bài: không cuộn ngang", (await overflowX(p)) <= 0);
    if (vp[0] <= 960) {
      await p.locator(".rd-sheet-btn").click(); await p.waitForTimeout(100);
      if (vp[0] === 390) await shot(p, "p05-bang-cau-390");
      await p.locator(".p3-board-btn").nth(29).click();
    } else await p.locator(".p3-board-btn").nth(29).click();
    const loc = p.locator('[data-number="130"] label').last();
    check(vp.join("×") + " tới được phương án cuối của câu cuối", await loc.evaluate((n) => { n.scrollIntoView({ block: "nearest" }); const r = n.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return n.contains(t); }));
    await shot(p, "p05-lam-" + vp[0]);
    await submit(p); await p.waitForTimeout(200);
    check(vp.join("×") + " chữa bài: không cuộn ngang", (await overflowX(p)) <= 0);
    await shot(p, "p05-chua-" + vp[0]);
    check(vp.join("×") + " không có lỗi JS", !p.errs.length, p.errs);
    await p.context().close();
  }
});
