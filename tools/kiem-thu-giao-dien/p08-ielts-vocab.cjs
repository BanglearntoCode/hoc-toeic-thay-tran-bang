/* Prompt 08 – IELTS Vocabulary. Chạy: [OLD=<thư mục mã cũ>] node tools/kiem-thu-giao-dien/p08-ielts-vocab.cjs */
const { run, page, check, shot, visibleAt, overflowX } = require("./lib.cjs");
const LID = "ielts-r-p2-c18-t3", U = "ielts/vocab.html?l=" + LID;
const db = (p, store) => p.evaluate((st) => new Promise((ok) => { const r = indexedDB.open("ttb-ielts-vocab-v3"); r.onsuccess = () => { const q = r.result.transaction(st).objectStore(st).getAll(); q.onsuccess = () => { ok(q.result); r.result.close(); }; }; }), store);
const seedRandom = (p) => p.addInitScript(() => { let x = 7; Math.random = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; });
const lock = async (p, i) => { await p.locator(".iv-opt").nth(i).click(); await p.locator('.btn:has-text("Chốt đáp án")').click(); await p.waitForSelector(".iv-feedback"); };
/** Rút bộ từ còn n mục (giả lập bài ít từ); đổi từ đầu tiên thành từ rất dài nếu long. */
async function cut(p, n, long) {
  let keep = null;
  await p.route(/vocabulary\/.*\.json/, async (r) => {
    const j = await (await r.fetch()).json();
    if (Array.isArray(j.items) && j.lessonId === LID) { j.items = j.items.slice(0, n); keep = new Set(j.items.map((x) => x.wordId)); }
    if (Array.isArray(j.questions) && j.lessonId === LID && keep) j.questions = j.questions.filter((q) => keep.has(q.wordId));
    if (long && !Array.isArray(j) && Object.values(j)[0] && Object.values(j)[0].lemma) Object.values(j).forEach((w) => { w.lemma = "pseudopseudohypoparathyroidism-" + w.lemma; });
    r.fulfill({ json: j });
  });
}
const JOBS = {
  async path(b) {
    const p = await page(b); await p.goto(p.base + U); await p.waitForSelector(".iv-path"); await shot(p, "p08-lotrinh-1366");
    const step = (id) => p.locator(`.iv-step[data-step="${id}"]`);
    check("Lộ trình 4 bước đúng thứ tự", (await p.locator(".iv-step h3").allInnerTexts()).join("|") === "Học từ|Quiz|Làm Reading|Ôn sau đọc", await p.locator(".iv-step h3").allInnerTexts());
    check("Bước đầu nổi bật, đúng số từ", (await step("learn").getAttribute("class")).includes("is-now") && /Học nhanh 20 từ/.test(await step("learn").innerText()) && /Học đủ 50 từ/.test(await step("learn").innerText()));
    check("Mỗi bước một nút chính", (await p.locator(".iv-step > .btn").count()) === 4 && (await p.locator(".iv-step > .btn:not(.btn-outline)").count()) === 1);
    check("Vào bài đọc ngay đúng bài, Ôn sau đọc đang khóa", (await p.locator(".iv-go-read").getAttribute("href")) === `lesson.html?p=passage-2&l=${LID}` && await step("review").locator("button").isDisabled());
    // học dở rồi tiếp tục
    await step("learn").locator(".btn").click(); await p.waitForSelector(".iv-rate3"); await p.locator(".iv-known").click(); await p.waitForTimeout(150); await p.locator(".iv-unknown").click(); await p.waitForTimeout(150); await shot(p, "p08-hoctu-1366");
    await p.goto(p.base + U); await p.waitForSelector(".iv-path");
    check("Phiên dở: nút Tiếp tục đúng nhóm, thẻ", /Tiếp tục học nhanh/.test(await step("learn").innerText()) && /nhóm 1\/2, thẻ 3\/10/.test(await step("learn").innerText()) && /Đã xem 2\/50/.test(await step("learn").innerText()), await step("learn").innerText());
    await step("learn").locator(".btn").click(); check("Tiếp tục mở đúng thẻ 3", /Thẻ 3\/10/.test(await p.locator(".iv-progress").innerText()));
    await p.goto(p.base + U + "&mode=quiz"); await p.waitForSelector(".iv-opt"); await p.goto(p.base + U); await p.waitForSelector(".iv-path");
    check("Phiên dở mới nhất được ưu tiên", (await step("quiz").getAttribute("class")).includes("is-now"));
    check("Bộ lọc trạng thái: Chưa nhớ có 1 từ", /Chưa nhớ\s*1/.test(await p.locator(".iv-chips").innerText()));
    await p.locator('.iv-chip:has-text("Chưa nhớ")').click(); await p.waitForSelector(".iv-flash"); check("Mở flashcard theo Chưa nhớ của bài", /0\/1/.test(await p.locator(".iv-progress").innerText()) && /từ của bài này · chưa nhớ/.test(await p.locator(".iv-filter-box summary").innerText()));
    await p.goto(p.base + U + "&mode=flash&status=fav"); await p.waitForSelector(".iv-deck .ie-alert"); check("Danh sách đánh sao rỗng có hướng ra", /chưa đánh sao/.test(await p.locator(".iv-deck").innerText()) && await p.locator("text=Học tự do").isVisible());
    // từ Reading sang đúng bài
    await p.goto(p.base + `ielts/lesson.html?p=passage-2&l=${LID}`); await p.locator("text=Bắt đầu làm bài").click(); await p.locator(".ie-submit").click(); await p.locator('dialog [data-value="submit"]').click(); await p.locator('[data-rtab="review"]').click(); await p.locator(".ie-rv-more a").click(); await p.waitForSelector(".iv-review .iv-progress");
    check("Liên kết từ Reading mở Ôn sau đọc đúng bài, đúng lượt", p.url().includes("l=" + LID + "&mode=review&a="));
    await p.goto(p.base + U); await p.waitForSelector(".iv-path"); check("Đã nộp Reading: bước Ôn sau đọc mở", /Tiếp tục ôn/.test(await step("review").innerText()) && (await step("read").getAttribute("class")).includes("is-done"));
    check("Lộ trình: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
  },
  async flash(b) {
    const p = await page(b); await p.goto(p.base + U + "&mode=flash&scope=lesson"); await p.waitForSelector(".iv-flash");
    const lemma = await p.locator(".iv-front-main").innerText();
    check("Mặt trước không lộ nghĩa, ví dụ", !(await p.locator(".iv-details").count()) && !/Nghĩa\n/.test(await p.locator(".iv-deck").innerText())); await shot(p, "p08-the-truoc-1366");
    const flipped = () => p.locator(".iv-flash").evaluate((n) => n.classList.contains("is-flipped"));
    await p.locator(".iv-flash").focus(); await p.keyboard.press("Space"); check("Space trên thẻ: lật một lần", await flipped()); await shot(p, "p08-the-sau-1366");
    await p.keyboard.press("Enter"); check("Enter trên thẻ: lật một lần", !(await flipped()));
    await p.locator(".iv-flip").focus(); await p.keyboard.press("Space"); check("Space trên nút Lật thẻ: lật đúng một lần", await flipped());
    await p.locator('.iv-flash-tools .btn:has-text("Xem mặt trước")').focus(); await p.keyboard.press("Space"); check("Space trên nút Xem mặt trước: lật đúng một lần", !(await flipped()));
    const fav = p.locator(".iv-fav"); await fav.focus(); await p.keyboard.press("Space"); await p.waitForTimeout(100); check("Space trên nút sao: chỉ đánh sao, không lật", !(await flipped()) && (await fav.getAttribute("aria-pressed")) === "true");
    const c = await db(p, "cards"); check("Lật thẻ không đánh dấu đã nhớ", c.length === 1 && c[0].fav === true && c[0].level == null && !c[0].known && !c[0].seen && !c[0].views, c);
    check("Vẫn ở đúng thẻ sau các thao tác", (await p.locator(".iv-front-main").innerText()) === lemma);
    await p.locator(".iv-flash").focus(); await p.keyboard.press("Space"); await p.keyboard.press("3"); await p.keyboard.press("3"); await p.waitForTimeout(200);
    const c2 = await db(p, "cards"); check("Bấm 3 hai lần liên tiếp: chỉ chấm một thẻ", c2.filter((x) => x.seen).length === 1 && c2.find((x) => x.seen).lastRating === "good", c2);
    check("Flashcard: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
    const q = await page(b); await q.addInitScript(() => { Object.defineProperty(window, "speechSynthesis", { value: undefined }); }); await q.goto(q.base + U + "&mode=flash&scope=lesson"); await q.waitForSelector(".iv-flash");
    await q.keyboard.press("p"); await q.locator(".iv-flip").click(); await q.locator('[data-rate="good"]').click(); check("Không có giọng đọc: vẫn học, ẩn nút phát âm", !(await q.locator(".iv-speak").count()) && !q.errs.length, q.errs); await q.context().close();
  },
  async quiz(b) {
    const p = await page(b); await p.goto(p.base + U + "&mode=quiz"); await p.waitForSelector(".iv-opt");
    await p.locator(".iv-opt").nth(1).click(); await p.waitForTimeout(100); check("Quiz: chọn chưa chốt thì chưa phản hồi", !(await p.locator(".iv-feedback").count()));
    await p.reload(); await p.waitForSelector(".iv-opt"); check("Quiz: tải lại giữ lựa chọn chưa chốt", await p.locator(".iv-opt input").nth(1).isChecked());
    await p.locator('.btn:has-text("Chốt đáp án")').click(); await p.waitForSelector(".iv-feedback"); await shot(p, "p08-quiz-1366");
    await p.locator('.btn:has-text("Câu tiếp")').dblclick(); await p.waitForTimeout(200); check("Quiz: bấm Câu tiếp hai lần chỉ qua một câu", /Câu 2\/20/.test(await p.locator(".iv-progress").innerText()), await p.locator(".iv-progress").innerText());
    await p.locator(".iv-opt").nth(2).click(); await p.locator('.btn:has-text("Câu trước")').click(); await p.waitForTimeout(100); check("Quiz: quay lại câu đã chốt còn nguyên", (await p.locator(".iv-feedback").count()) === 1 && await p.locator(".iv-opt input").nth(1).isChecked());
    await p.locator('.btn:has-text("Câu tiếp")').click(); await p.waitForTimeout(100); check("Quiz: câu 2 giữ lựa chọn chưa chốt", await p.locator(".iv-opt input").nth(2).isChecked());
    check("Quiz: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
  },
  // cùng thao tác trên mã cũ và mã mới: kết quả và trạng thái thẻ phải giống nhau
  async parity(b) {
    if (!process.env.OLD) return; const out = [];
    for (const old of [true, false]) {
      const p = await page(b, { old }); await seedRandom(p); await p.goto(p.base + U + "&mode=quiz"); await p.waitForSelector(".iv-opt");
      for (let i = 0; i < 20; i++) { await lock(p, i % 4); await p.locator('.btn:has-text("Câu tiếp"), .btn:has-text("Xem kết quả")').click(); if (i < 19) await p.waitForFunction((n) => document.querySelector(".iv-progress").innerText.includes(`Câu ${n}/`), i + 2); }
      await p.waitForSelector(".iv-result"); await p.waitForTimeout(200);
      const strip = (x) => JSON.stringify(x, (k, v) => (/At$|^sessionId$|^durationSec$/.test(k) ? undefined : k === "picks" ? undefined : v));
      out.push(strip([(await db(p, "sessions")).map((s) => ({ ...s, picks: undefined })), (await db(p, "cards")).sort((x, y) => (x.wordId < y.wordId ? -1 : 1))]));
      if (!old) {
        check("Kết quả Quiz: Ôn từ sai và Quay về bài đọc đứng trước", /^Ôn từ sai/.test(await p.locator(".iv-quiz .ie-btn-row .btn").nth(0).innerText()) && /Quay về bài đọc/.test(await p.locator(".iv-quiz .ie-btn-row .btn").nth(1).innerText())); await shot(p, "p08-quiz-ketqua-1366");
        const before = JSON.stringify((await db(p, "sessions"))[0].result); await p.locator('.btn:has-text("Ôn từ sai")').click(); await p.waitForSelector(".iv-opt"); await lock(p, 0);
        check("Ôn từ sai là lượt riêng, không đổi kết quả cũ", (await db(p, "sessions")).length === 2 && (await db(p, "sessions")).some((s) => JSON.stringify(s.result) === before));
      }
      await p.context().close();
    }
    check("Quiz: kết quả, lượt lưu và trạng thái thẻ giống hệt mã cũ", out[0] === out[1], out.map((x) => x.slice(0, 800)));
  },
  async few(b) {
    const p = await page(b); await cut(p, 12); await p.goto(p.base + U); await p.waitForSelector(".iv-path"); const t = await p.locator(".iv-step").first().innerText();
    check("Bộ 12 từ: ghi đúng số từ, không hứa 20 hay 50", /Học đủ 12 từ/.test(t) && !/20|50/.test(t) && /12 câu/.test(await p.locator(".iv-step").nth(1).innerText()), t);
    await p.goto(p.base + U + "&mode=quiz"); await p.waitForSelector(".iv-opt"); check("Bộ 12 từ: Quiz 12 câu", /1\/12/.test(await p.locator(".iv-progress").innerText()));
    // tất cả đúng: chọn theo đáp án trong dữ liệu
    const qs = (await db(p, "sessions"))[0].frozen, bank = await p.evaluate(async () => { const D = await import("./js/vocab/data.js"); return D.loadQuiz(new URLSearchParams(location.search).get("l")); });
    for (let i = 0; i < qs.length; i++) { await lock(p, qs[i].order.indexOf(bank.find((q) => q.id === qs[i].qid).answerId)); await p.locator('.btn:has-text("Câu tiếp"), .btn:has-text("Xem kết quả")').click(); await p.waitForTimeout(40); }
    await p.waitForSelector(".iv-result"); check("Danh sách sai rỗng: không có Ôn từ sai, còn Quay về bài đọc", !(await p.locator("text=Ôn từ sai").count()) && await p.locator("text=Quay về bài đọc").isVisible() && /đúng tất cả/.test(await p.locator(".iv-quiz").innerText()));
    check("Bộ ít từ: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
  },
  // một từ có trong hai bài dùng chung một thẻ
  async dup(b) {
    const p = await page(b); await p.goto(p.base + "ielts/vocab.html?mode=flash"); await p.waitForSelector(".iv-flash");
    const r = await p.evaluate(async () => { const D = await import("./js/vocab/data.js"); const all = await D.loadAllLessons(), m = {}; let n = 0; all.forEach((l) => l.items.forEach((x) => { n++; (m[x.wordId] = m[x.wordId] || []).push(l.meta.lessonId); })); return { uniq: Object.keys(m).length, n, dup: Object.entries(m).find((e) => e[1].length > 1) }; });
    check("Kho mọi bài gộp từ trùng thành một thẻ", (await p.locator(".iv-progress").innerText()).includes("/" + r.uniq + " ") && r.uniq < r.n && !!r.dup, r);
    await p.goto(p.base + "ielts/vocab.html"); await p.waitForSelector("#iv-bank-f"); check("Kho có lọc Cần ôn, Chưa nhớ, Đánh sao", /Cần ôn[\s\S]*Chưa nhớ[\s\S]*Đánh sao/.test(await p.locator("#iv-bank-f").innerText())); check("Kho: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
  },
  async small(b) {
    await Promise.all([[1280, 720], [390, 844], [768, 1024], [844, 390]].map(async (vp) => {
      const p = await page(b, { vp, touch: vp[0] < 1000 }), nm = vp.join("×"); await cut(p, 50, true);
      await p.goto(p.base + U); await p.waitForSelector(".iv-path"); check(nm + ": lộ trình không cuộn ngang", (await overflowX(p)) <= 0); if (vp[0] < 1000) await shot(p, "p08-lotrinh-" + vp[0]);
      await p.goto(p.base + U + "&mode=flash&scope=lesson"); await p.waitForSelector(".iv-flash"); check(nm + ": từ rất dài không tràn", (await overflowX(p)) <= 0 && await p.locator(".iv-front-main").evaluate((n) => n.scrollWidth <= n.clientWidth + 1));
      if (vp[0] === 390) check(nm + ": nút Lật thẻ thấy ngay", await visibleAt(p.locator(".iv-flip")));
      await p.locator(".iv-flip").scrollIntoViewIfNeeded(); await p.locator(".iv-flip").click(); await p.waitForTimeout(150); await p.locator('[data-rate="easy"]').scrollIntoViewIfNeeded(); check(nm + ": bốn nút đánh giá bấm được", await visibleAt(p.locator('[data-rate="again"]')) && await visibleAt(p.locator('[data-rate="easy"]'))); await shot(p, "p08-the-" + vp[0]);
      await p.goto(p.base + U + "&mode=quiz"); await p.waitForSelector(".iv-opt"); check(nm + ": quiz không cuộn ngang", (await overflowX(p)) <= 0); await p.locator(".iv-opt").first().click(); await p.locator('.btn:has-text("Chốt đáp án")').click(); await p.waitForSelector(".iv-feedback"); await shot(p, "p08-quiz-" + vp[0]);
      await p.goto(p.base + U + "&mode=learn&kind=quick"); await p.waitForSelector(".iv-rate3"); if (vp[0] === 390) check(nm + ": nút tự đánh giá khi học từ thấy ngay", await visibleAt(p.locator(".iv-known"))); await shot(p, "p08-hoctu-" + vp[0]);
      check(nm + ": không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
    }));
  },
};
run("Prompt 08 – IELTS Vocabulary", async (b) => {
  const pick = process.argv.slice(2); await Promise.all(Object.keys(JOBS).filter((k) => !pick.length || pick.includes(k)).map((k) => JOBS[k](b).catch((e) => check("nhóm " + k + " chạy hết", false, e.stack.slice(0, 500)))));
});
