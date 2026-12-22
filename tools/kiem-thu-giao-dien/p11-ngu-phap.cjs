/* Prompt 11 – 25 chuyên đề ngữ pháp và 12 thì. Chạy: [OLD=<thư mục mã cũ>] node tools/kiem-thu-giao-dien/p11-ngu-phap.cjs [nhóm]
   Máy chủ giả dùng chính hàm chấm trong apps-script/Code.gs với bảng đáp án GIẢ (không đọc bảng DAP_AN thật). */
const { run, page, check, shot, visibleAt, overflowX } = require("./lib.cjs");
const fs = require("fs"), path = require("path"), vm = require("vm");
const gs = {}; vm.createContext(gs); vm.runInContext(fs.readFileSync(path.join(__dirname, "../../apps-script/Code.gs"), "utf8"), gs);
const BANK = {};
function fakeKey(d) {
  const root = path.join(__dirname, "../../data", d.courseId), f = JSON.parse(fs.readFileSync(root + "/danh_sach_buoi.json", "utf8")).find((x) => x.lesson_id === d.lessonId).folder;
  const k = {};
  for (const q of JSON.parse(fs.readFileSync(root + "/" + f + "/de_bai.json", "utf8")).questions) {
    const c = { type: q.type, mode: "exact", note: "", explanation: "Giải thích giả", prompt: q.prompt, correctText: "", accepted: ["mẫu dịch một", "mẫu dịch hai"] };
    if (q.type === "multiple_choice") { c.accepted = ["B"]; c.correctText = q.options[1].text; } else if (q.type === "fill_blank") c.accepted = ["was going to go", "is going to go"];
    k[q.id] = c;
  }
  return k;
}
/** noKey: buổi chưa có đáp án trong bảng. */
const server = (o = {}) => (d) => {
  if (o.offline) return "offline";
  if (o.error) return { ok: false, message: "Lỗi giả từ máy chủ" };
  const g = gs.gradeLesson_({ items: d.items.map((x) => ({ ...x })) }, o.noKey ? {} : fakeKey(d));
  return { ok: true, submissionId: d.submissionId, submissionCode: "GIA-1", receivedAt: "2026-12-22T03:00:00.000Z", duplicate: !!o.dup, result: JSON.parse(JSON.stringify(gs.publicResult_(g))) };
};
const seed = (p) => p.addInitScript(() => { let x = 7; crypto.getRandomValues = (b) => { for (let i = 0; i < b.length; i++) b[i] = x = (x * 48271) % 2147483647; return b; }; });
const lessonUrl = (p, c, id) => p.base + `bai-tap.html?course=${c}#${id}`;
async function start(p, c = "grammar", id = "B01", fmt = 1) {
  await p.goto(lessonUrl(p, c, id)); await p.waitForSelector(".format-card"); await p.locator(".format-card").nth(fmt).click();
  await p.locator("#studentName").fill("Học Sinh Thử"); await p.locator("#studentClass").selectOption({ index: 1 }); await p.locator('form button[type="submit"]').click(); await p.waitForSelector(".quiz-top");
}
const draftOf = (p) => p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith("tb-lesson-draft-v1-")); return k ? JSON.parse(localStorage[k]) : null; });
const tab = (p, t) => p.locator("#lx-tab-" + t);
const pageTo = (p, t) => p.locator(`.lx-pager .btn:has-text("${t}")`).click();
const submit = async (p) => { await p.locator(".quiz-top .btn").click(); await p.locator('.modal .btn:has-text("Nộp bài")').click(); };
const JOBS = {
  async paging(b) {
    const p = await page(b, { anon: true, reply: server() }); await start(p); await shot(p, "p11-lam-1366"); const d0 = await draftOf(p), M = d0.drawn.multiple_choice, F = d0.drawn.fill_blank, T = d0.drawn.translation;
    check("Trắc nghiệm 10 câu mỗi trang", (await p.locator("#lx-panel .q").count()) === 10 && /Câu 1–10/.test(await p.locator("#lx-panel h2").innerText()));
    await p.locator(`#q-${M[0]} .choice`).nth(1).click(); await pageTo(p, "Câu 11–20"); check("Sang trang: câu không bị thanh cố định che", await p.evaluate(() => document.querySelector("#lx-panel h2").getBoundingClientRect().top >= document.querySelector(".quiz-top").getBoundingClientRect().bottom));
    await p.locator(`#q-${M[19]} .choice`).nth(2).click(); await p.locator(`#q-${M[19]} .flag input`).check();
    await tab(p, "translation").click(); check("Dịch 5 câu mỗi trang", (await p.locator("#lx-panel .q").count()) === 5); await p.locator('.palette button:text-is("10")').click(); check("Bảng số câu tới đúng trang và câu", await p.evaluate((id) => document.activeElement.closest(".q").id === "q-" + id, T[9]) && await visibleAt(p.locator(`#q-${T[9]} .q-text`))); await p.locator(`#q-${T[9]} textarea`).fill("I am  a student.");
    await tab(p, "fill_blank").click(); await p.locator(`#q-${F[0]} input.input`).fill("was  going to went"); await p.locator('.lx-link:has-text("Xem tất cả")').click(); check("Xem tất cả: đủ 20 câu, giữ câu đã nhập", (await p.locator("#lx-panel .q").count()) === 20 && (await p.locator(`#q-${F[0]} input.input`).inputValue()) === "was  going to went"); await p.locator(`#q-${F[19]} input.input`).fill("is going to go"); await p.locator('.lx-link:has-text("Chia trang")').click();
    await p.waitForTimeout(500); await p.reload(); await p.waitForSelector(".alert-warn"); await p.locator('.btn:has-text("Tiếp tục làm bài")').click(); await p.waitForSelector(".quiz-top"); const d1 = await draftOf(p);
    check("Tải lại: không bốc lại đề, tới câu vừa làm", JSON.stringify(d1.drawn) === JSON.stringify(d0.drawn) && d1.attemptId === d0.attemptId && await visibleAt(p.locator(`#q-${F[19]} .q-text`)));
    await tab(p, "multiple_choice").click(); // nộp từ giữa
    await p.locator(".quiz-top .btn").dblclick(); check("Bấm Nộp hai lần: một hộp xác nhận, nêu câu thiếu từng phần", (await p.locator(".modal").count()) === 1 && /Phần A[^:]*: 18\/20[\s\S]*Phần B[^:]*: 18\/20[\s\S]*Phần C[^:]*: 9\/10/.test(await p.locator(".modal").innerText()), await p.locator(".modal").first().innerText());
    await shot(p, "p11-xacnhan-1366"); await p.locator('.modal [aria-label="Tới câu 7, Phần C"]').click(); check("Bấm câu thiếu trong hộp: tới đúng câu", await p.evaluate((id) => document.activeElement.closest(".q").id === "q-" + id, T[6]) && !(await p.locator(".modal").count()));
    await submit(p); await p.waitForSelector(".score-grid"); const sent = p.posts[p.posts.length - 1], by = Object.fromEntries(sent.items.map((x) => [x.id, x.answer]));
    check("Nộp từ giữa: gửi đủ 50 câu, gồm câu không còn trên trang", sent.items.length === 50 && by[M[0]] === "B" && by[M[19]] === "C" && by[F[0]] === "was going to went" && by[F[19]] === "is going to go" && by[T[9]] === "I am a student." && sent.flagged.join() === M[19]);
    const n = async (f) => Number(await p.locator(`[data-filter="${f}"] b`).innerText()); check("Lọc: 50 câu, 2 sai, 45 trống, 1 chờ giáo viên, 1 đánh dấu", [await n("all"), await n("wrong"), await n("blank"), await n("pending"), await n("flag")].join() === "50,2,45,1,1", [await n("all"), await n("wrong"), await n("blank"), await n("pending"), await n("flag")]);
    check("Điểm tạm tính không cộng câu chờ chấm vào mẫu số", (await p.locator(".score-box.main .score-value").innerText()) === "2/40"); await shot(p, "p11-ketqua-1366");
    await p.locator('[data-filter="wrong"]').click(); await p.locator('.rn-step[aria-label="Câu sau"]').click(); check("Trước/sau theo bộ lọc, câu điền có phần khác nhau nổi bật", (await p.locator(".rn-place").innerText()) === "2/2" && (await p.locator(".lx-side.st-wrong mark").allInnerTexts()).join() === "went" && (await p.locator(".lx-side.st-correct mark").allInnerTexts()).join() === "go"); await p.locator(".lx-pair").scrollIntoViewIfNeeded(); await shot(p, "p11-chua-1366");
    await p.locator('[data-filter="pending"]').click(); const tr = await p.locator(".lx-one").innerText(); check("Câu dịch: Đáp án tham khảo, chờ giáo viên, không kết luận sai", /Đáp án tham khảo/.test(tr) && /Chờ giáo viên chấm/.test(tr) && /vẫn có thể đúng/.test(tr) && !/\bSai\b/.test(tr));
    await p.locator('.lx-mode:has-text("Cả bài")').click(); check("Cả bài: đủ 50 câu", (await p.locator(".lx-review section .result-q").count()) === 50); await p.reload(); await p.waitForSelector(".score-grid"); check("Tải lại trang kết quả vẫn xem được, không gửi lại", p.posts.length === 1);
    // luyện lại
    const ls = await p.evaluate(() => JSON.stringify(localStorage)); await p.locator('.btn:has-text("Luyện lại câu sai (38)")').click(); await p.locator('.btn:has-text("Kiểm tra")').click(); check("Luyện lại: chưa trả lời thì nhắc", await p.locator(".field-error").isVisible()); await p.locator(".choice").nth(1).click(); await p.locator('.btn:has-text("Kiểm tra")').click(); check("Luyện lại chấm bằng đáp án đã trả", /Đúng/.test(await p.locator(".status-pill").innerText())); await p.locator('.btn:has-text("Câu tiếp")').click(); check("Sang câu luyện kế tiếp", /2\/38/.test(await p.locator("h1").innerText()));
    await p.locator('.btn:has-text("Về kết quả")').click(); check("Luyện lại không gửi, không đổi điểm, không đổi dữ liệu lưu", p.posts.length === 1 && (await p.locator(".score-box.main .score-value").innerText()) === "2/40" && (await p.evaluate(() => JSON.stringify(localStorage))) === ls);
    await p.goto(p.base + "grammar.html"); await p.waitForSelector(".topic-card"); const c = await p.locator(".topic-card").first().innerText(); check("Danh sách: Chờ giáo viên chấm và điểm tạm tính", /Chờ giáo viên chấm/.test(c) && /2\/40/.test(c)); await p.locator(".topic-card").first().click(); await p.waitForSelector(".score-grid"); await p.locator('.btn:has-text("Làm đề mới")').click(); await p.waitForSelector(".lx-history"); await p.locator('.btn:has-text("Xem lại")').click(); check("Xem lại bài đã nộp từ máy", (await p.locator(".score-box.main .score-value").innerText()) === "2/40" && /Xem lại/.test(await p.locator("h1").innerText()));
    check("Phân trang và kết quả: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
  },
  async list(b) {
    const p = await page(b, { anon: true, reply: server() }); await p.goto(p.base + "tenses.html"); await p.waitForSelector(".topic-card"); check("Chưa có dữ liệu: 12 buổi Chưa làm, đúng thứ tự, không có điểm", (await p.locator(".lx-state.is-new").count()) === 12 && /Buổi 01/.test(await p.locator(".topic-card").first().innerText()) && !/\d\/\d/.test(await p.locator("#topicGrid").innerText()) && !(await p.locator(".lx-resume").count()));
    await start(p, "tenses", "B03", 0); await p.locator(".choice").first().click(); await p.waitForTimeout(500); await start(p, "tenses", "B05", 0); await tab(p, "fill_blank").click(); await p.locator("#lx-panel input.input").nth(3).fill("abc"); await p.waitForTimeout(600); const last = (await p.evaluate(() => JSON.parse(localStorage["tb-lesson-draft-v1-KHOA_LUYEN_12_THI-B05"]))).lastId;
    await p.goto(p.base + "tenses.html"); await p.waitForSelector(".lx-resume"); await shot(p, "p11-danhsach-1366"); check("Bài dở gần nhất lên đầu, danh sách giữ thứ tự", /Buổi 05/.test(await p.locator(".lx-resume").innerText()) && /1\/30/.test(await p.locator(".lx-resume").innerText()) && /Buổi 01/.test(await p.locator(".topic-card").first().innerText()) && (await p.locator(".lx-state.is-draft").count()) === 2);
    await p.locator(".lx-resume .btn").click(); await p.waitForSelector(".quiz-top"); check("Tiếp tục mở thẳng câu đang làm", await visibleAt(p.locator(`#q-${last} .q-text`)));
    await p.goto(p.base + "grammar.html"); await p.waitForSelector(".topic-card"); check("Hai khóa không lẫn trạng thái", (await p.locator(".lx-state.is-new").count()) === 25); check("Danh sách: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
  },
  async server(b) {
    const o = { offline: true }; const p = await page(b, { anon: true, reply: (d) => server(o)(d) }); await start(p, "tenses", "B01", 0); await p.locator(".choice").first().click(); await submit(p); await p.waitForSelector('.modal:has-text("Chưa nộp được bài")'); check("Mất mạng: báo rõ, giữ bài", /không bị nộp trùng|mất kết nối/.test(await p.locator(".modal").innerText()) && !!(await draftOf(p)));
    o.offline = false; o.error = true; await p.locator('.btn:has-text("Nộp lại")').click(); await p.waitForSelector("text=Lỗi giả từ máy chủ"); o.error = false; o.dup = true; o.noKey = true; await p.waitForTimeout(450); await p.locator('.btn:has-text("Nộp lại")').click(); await p.waitForSelector(".score-grid");
    check("Nộp lại dùng cùng mã bài, báo không trùng", new Set(p.posts.map((x) => x.submissionId)).size === 1 && p.posts.length === 3 && /không bị nộp trùng/.test(await p.locator(".lx-done").innerText()));
    check("Thiếu key: không bịa điểm, câu đã làm chờ giáo viên, không có Luyện lại", (await p.locator(".score-box.main .score-value").innerText()) === "–" && /chưa có đáp án/i.test(await p.locator(".lx-one").innerText()) && !(await p.locator("text=Luyện lại câu sai").count())); check("Lỗi máy chủ: không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
    const q = await page(b, { anon: true, reply: server() }); await start(q, "grammar", "B02", 0); await q.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("x", "QuotaExceededError"); }; }); await q.locator(".choice").first().click(); await q.waitForTimeout(500); check("Không lưu được nháp: báo rõ", /Chưa lưu được/.test(await q.locator("#saveStatus").innerText())); await q.context().close();
  },
  async parity(b) {
    if (!process.env.OLD) return;
    for (const [c, id, fmt] of [["grammar", "B01", 1], ["tenses", "B04", 0], ["grammar", "B20", 2]]) {
      const out = await Promise.all([true, false].map(async (old) => {
        const p = await page(b, { old, anon: true, reply: server() }); await seed(p); await start(p, c, id, fmt); if (!old) for (const t of ["multiple_choice", "fill_blank", "translation"]) { await tab(p, t).click(); }
        const d = await draftOf(p), pick = [...d.drawn.multiple_choice.filter((_, i) => i % 7 === 0), ...d.drawn.fill_blank.filter((_, i) => i % 9 === 0), ...d.drawn.translation.filter((_, i) => i % 4 === 0)];
        for (const [i, q] of pick.entries()) { const t = /MCQ/.test(q) ? "multiple_choice" : /FILL/.test(q) ? "fill_blank" : "translation"; if (old) await p.locator(".tab").nth(["multiple_choice", "fill_blank", "translation"].indexOf(t)).click(); else { await tab(p, t).click(); await p.locator(`.palette button:text-is("${d.drawn[t].indexOf(q) + 1}")`).click(); } if (t === "multiple_choice") await p.locator(`#q-${q} .choice`).nth(i % 2).click(); else await p.locator(`#q-${q} ${t === "fill_blank" ? "input.input" : "textarea"}`).fill(i % 2 ? " is  going to go " : "bài làm " + i); }
        if (old) { await p.locator(".quiz-top .btn").click(); await p.locator('.modal .btn:has-text("Nộp bài")').click(); } else await submit(p);
        await p.waitForSelector(".score-grid"); const s = JSON.stringify([p.posts, await p.locator(".score-box .score-value").allInnerTexts()], (k, v) => (/^(startedAt|clientSubmittedAt)$/.test(k) ? "t" : v)).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "ID").replace(/(-(?:D30|D50|FULL)-)[0-9A-F]{6}/g, "$1X"); const n = p.posts[0].items.length; await p.context().close(); return [s, n];
      }));
      check(`${c} ${id}: đề, payload (${out[0][1]} câu) và điểm giống hệt mã cũ`, out[0][0] === out[1][0], out.map((x) => x[0].slice(0, 700)));
    }
  },
  async small(b) {
    await Promise.all([[1280, 720], [390, 844], [768, 1024], [844, 390]].map(async (vp) => {
      const p = await page(b, { vp, touch: vp[0] < 1000, anon: true, reply: server() }), nm = vp.join("×"); await start(p, "tenses", "B02", 2); check(nm + ": làm bài không cuộn ngang", (await overflowX(p)) <= 0); await shot(p, "p11-lam-" + vp[0]);
      await tab(p, "fill_blank").click(); if (vp[0] < 760) await p.locator(".lx-palette summary").click(); await p.locator('.palette button:text-is("37")').click(); await p.waitForTimeout(100); check(nm + ": bảng câu tới câu 37, không bị che", /Câu 37/.test(await p.evaluate(() => document.activeElement.closest(".q").textContent)) && await visibleAt(p.locator(".q:has(:focus) .q-text"))); await p.keyboard.type("is going"); await submit(p); await p.waitForSelector(".score-grid"); check(nm + ": kết quả không cuộn ngang", (await overflowX(p)) <= 0); await p.locator('[data-filter="wrong"]').scrollIntoViewIfNeeded(); await p.locator('[data-filter="wrong"]').click(); await p.locator(".lx-foot").scrollIntoViewIfNeeded(); await shot(p, "p11-chua-" + vp[0]);
      await p.goto(p.base + "tenses.html"); await p.waitForSelector(".topic-card"); check(nm + ": danh sách không cuộn ngang", (await overflowX(p)) <= 0); check(nm + ": không có lỗi JS", !p.errs.length, p.errs); await p.context().close();
    }));
  },
};
run("Prompt 11 – Ngữ pháp và 12 thì", async (b) => {
  const pick = process.argv.slice(2); await Promise.all(Object.keys(JOBS).filter((k) => !pick.length || pick.includes(k)).map((k) => JOBS[k](b).catch((e) => check("nhóm " + k + " chạy hết", false, e.stack.slice(0, 700)))));
});
