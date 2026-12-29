/* Prompt 06 – TOEIC Part 6, 7. Chạy: [OLD=<thư mục mã cũ>] node tools/kiem-thu-giao-dien/p06-toeic-part67.cjs */
const { run, page, check, shot, visibleAt, overflowX } = require("./lib.cjs");
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "../../data/KHOA_LUYEN_DE_TOEIC/READING");
const ls = (p, k) => p.evaluate((x) => JSON.parse(localStorage.getItem(x)), k);
const paper = (n, t) => { const d = `${ROOT}/PART_${n}/test_${t}`; return { Q: JSON.parse(fs.readFileSync(d + "/questions.json")), K: JSON.parse(fs.readFileSync(d + "/answers.json")).answers }; };
const dk = (n, t) => `tb-toeic-draft-v1-TOEIC_R_P${n}-P${n}_T${t}`, hk = (n) => `tb-toeic-history-v1-TOEIC_R_P${n}`;
/** Lượt giả: sai câu đầu của đoạn 1, 2 và 4, trống câu cuối đề, phương án đảo nếu shuf. */
function draft(n, t, shuf) {
  const { Q, K } = paper(n, t), wrong = new Set([0, 1, 3].map((i) => Q.passages[i].questionIds[0])), order = Q.passages.flatMap((p) => p.questionIds);
  const d = { v: 1, testId: Q.testId, version: Q.version, mode: "full", attemptId: "kt-co-dinh", order, passages: Q.passages.map((p) => p.id), locked: {}, optOrder: {}, picks: {}, flags: { [order[1]]: true }, pos: 0, cur: order[0], settings: { shuffleOptions: !!shuf }, startedAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", elapsedMs: 60000, student: { name: "Học Sinh Thử", className: "TOEIC GEN 1" } };
  order.forEach((id, i) => { d.optOrder[id] = shuf ? ["D", "C", "A", "B"] : ["A", "B", "C", "D"]; if (i < order.length - 1) d.picks[id] = wrong.has(id) ? (K[id].correctAnswer === "A" ? "B" : "A") : K[id].correctAnswer; });
  return { d, wrong: [...wrong], Q, K, order };
}
const open = async (p, n, t) => { await p.goto(p.base + `toeic-part.html?part=${n}#test-${t}`); await p.waitForSelector(p.base.includes(":8801") || !process.env.OLD ? ".rd-q" : ".p3-q"); };
const submit = async (p) => { await p.locator(".p1-submit").first().click(); await p.locator(".modal .btn:not(.btn-ghost)").click(); await p.waitForSelector(".p1-score"); };
const NUM = (Q) => (id) => String(Q.questions.find((q) => q.id === id).number);

async function part(b, n, t) {
  const F = draft(n, t, true), num = NUM(F.Q), out = [];
  for (const old of process.env.OLD ? [true, false] : [false]) {
    let p = await page(b, { old, storage: { [dk(n, t)]: F.d } });
    await p.goto(p.base + `toeic-part.html?part=${n}#test-${t}`); await p.waitForSelector(".p3-q"); await p.waitForTimeout(200);
    await shot(p, `p06-part${n}-lam-1366${old ? "-truoc" : ""}`);
    if (!old) await doing(p, n, F, num);
    await submit(p); await p.waitForTimeout(300);
    const h = Object.values(await ls(p, hk(n)))[0][0]; delete h.submittedAt; delete h.elapsedMs; delete h.student; // student: trường thêm ở prompt 12
    out.push(JSON.stringify([h, p.posts.map((x) => { const y = { ...x }; delete y.submittedAt; delete y.sentAt; return y; })]));
    await shot(p, `p06-part${n}-chua-1366${old ? "-truoc" : ""}`);
    if (!old) await review(p, n, t, F, num);
    check(`Part ${n} ${old ? "mã cũ" : "mã mới"}: không có lỗi JS`, !p.errs.length, p.errs);
    await p.context().close();
  }
  if (out.length === 2) check(`Part ${n}: lịch sử và bản gửi giống hệt mã cũ (phương án đảo)`, out[0] === out[1], out);
}
async function doing(p, n, F, num) {
  const g = await p.evaluate(() => { const l = document.querySelector(".rd-left"), r = document.querySelector(".rd-right"), a = l.getBoundingClientRect(), c = r.getBoundingClientRect(); return { ratio: a.width / (a.width + c.width), bodyScroll: document.documentElement.scrollHeight - innerHeight, lb: a.bottom, foot: document.querySelector(".ls-bottom").getBoundingClientRect().top, nested: [...r.querySelectorAll("*")].filter((x) => /(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight + 1).length }; });
  check(`Part ${n}: hai cột khoảng 55/45, chỉ hai cột cuộn`, Math.abs(g.ratio - .55) < .02 && g.bodyScroll <= 0 && g.nested === 0 && g.lb <= g.foot + 1, g);
  if (n === 6) {
    const id = F.order[0], gap = p.locator(`.p6-gap[data-qid="${id}"]`);
    check("Part 6: từ đã chọn hiện trong đoạn, giữ số câu", (await gap.innerText()).includes("(" + num(id) + ")") && (await gap.innerText()).includes(F.Q.questions[0].options[F.d.picks[id]]));
    const id2 = F.order[1]; await p.locator(`.p6-gap[data-qid="${id2}"]`).click();
    check("Part 6: bấm chỗ trống tới đúng câu, chỗ trống nổi lên", (await p.locator(".rd-q.is-current").getAttribute("data-id")) === id2 && (await p.locator(".p6-gap.is-current").getAttribute("data-qid")) === id2);
    await p.locator(`.rd-q[data-id="${id2}"] .p3-clear`).click();
    check("Part 6: bỏ chọn trả lại chỗ trống", /______/.test(await p.locator(`.p6-gap[data-qid="${id2}"]`).innerText()));
    await p.locator(`.rd-q[data-id="${id2}"] input[value="${F.d.picks[id2]}"]`).evaluate((x) => x.click());
  } else {
    // tô màu cá nhân
    const para = p.locator(".p7-para").nth(1);
    await para.evaluate((n0) => { const t = n0.firstChild, r = document.createRange(); r.setStart(t, 2); r.setEnd(t, 8); getSelection().removeAllRanges(); getSelection().addRange(r); });
    await p.waitForTimeout(300); await p.locator(".rd-marker button").first().click();
    const size = () => p.evaluate(() => CSS.highlights.get("rd-mark").size);
    const html = await para.innerHTML();
    check("Part 7: tô màu không sửa HTML, có lưu theo khối", (await size()) === 1 && !/<mark|<span/.test(html));
    const m = await ls(p, "tb-toeic-marks-v1-TOEIC_R_P7-" + F.Q.testId);
    check("Part 7: dấu tô lưu mã tài liệu, khối, vị trí, lượt làm", JSON.stringify(m.attempts[0].marks) === JSON.stringify([{ doc: F.Q.passages[0].id, block: "1", start: 2, end: 8 }]) && m.attempts[0].attemptId === "kt-co-dinh", m);
    await p.reload(); await p.waitForSelector(".rd-q"); await p.waitForTimeout(200);
    check("Part 7: tải lại còn dấu tô", (await size()) === 1);
    await p.locator(".rd-turn").last().click();
    await p.waitForTimeout(100); // dấu tô vẽ ở khung hình sau
    check("Part 7: đổi nhóm không tô nhầm", (await size()) === 0);
    await p.locator(".rd-turn").first().click();
  }
  // vị trí cuộn theo nhóm
  await p.setViewportSize({ width: 1366, height: n === 6 ? 300 : 480 });
  const st = (v) => p.locator(".rd-left").evaluate((x, y) => { if (y != null) x.scrollTop = y; return x.scrollTop; }, v);
  const want = await st(60); await p.waitForTimeout(100);
  await p.locator(".rd-turn").last().click(); await p.waitForTimeout(100); const other = await st();
  await p.locator(".rd-turn").first().click(); await p.waitForTimeout(100);
  check(`Part ${n}: giữ vị trí đọc theo nhóm`, want > 0 && Math.abs(await st() - want) < 2 && other === 0, [want, other, await st()]);
  await p.locator(".rd-q").last().locator("input:checked, input").first().focus(); await p.waitForTimeout(100);
  check(`Part ${n}: đổi câu cùng nhóm không kéo văn bản về đầu`, n === 6 || Math.abs(await st() - want) < 2);
  await p.setViewportSize({ width: 1366, height: 768 });
}
async function review(p, n, t, F, num) {
  await p.locator('.rn-filter[data-filter="wrong"]').click();
  const seq = [];
  for (;;) { seq.push([await p.locator(".rd-sol").getAttribute("data-number"), await p.locator(".rd-text-title").innerText()]); const x = p.locator(".rn-stepper .rn-step").nth(1); if (await x.isDisabled()) break; await x.click(); }
  const wantTitles = [1, 2, 4].map((i) => (n === 6 ? "Đoạn " : "Nhóm ") + i);
  check(`Part ${n}: lọc Sai đi qua nhóm khác và đổi đúng văn bản`, seq.map((x) => x[0]).join() === F.wrong.map(num).join() && seq.every((x, i) => x[1].startsWith(wantTitles[i])), seq);
  check(`Part ${n}: giữ thứ tự phương án đảo D C A B`, (await p.locator(".rd-sol .rv-opt").evaluateAll((a) => a.map((x) => x.dataset.code).join(""))) === "DCAB");
  if (n === 6) {
    const txt = async (m) => { await p.locator(`[data-mode="${m}"]`).click(); return p.locator(".p6-text").innerText(); };
    const [o, mine, done] = [await txt("blank"), await txt("mine"), await txt("done")];
    const ps = F.Q.passages[3], q = F.Q.questions.find((x) => x.id === F.wrong[2]);
    const words = (s) => s.replace(/\s+/g, " ").replace(/ (?=[,.;:?!])/g, "");
    const strip = (s) => words(s).replace(/\(\d+\) .*?(?= – (Đúng|Sai|Bỏ trống))/g, "#").replace(/ – (Đúng|Sai|Bỏ trống)/g, "");
    check("Part 6: ba chế độ xem đúng nội dung", /______/.test(o) && mine.includes(q.options[F.d.picks[q.id]]) && done.includes(q.options[F.K[q.id].correctAnswer]));
    check("Part 6: ngoài chỗ trống, ba chế độ giống nhau và khớp dữ liệu gốc", strip(o) === strip(mine) && strip(mine) === strip(done) && strip(o).trim() === words(ps.body.replace(/\{\{.*?\}\}/g, "#")).trim(), [strip(o), strip(mine), strip(done), words(ps.body.replace(/\{\{.*?\}\}/g, "#"))]);
    const key = JSON.parse(fs.readFileSync(`${ROOT}/PART_6/test_${t}/answers.json`)), sol = await p.locator(".rd-sol").innerText(), a = key.answers[q.id];
    check("Part 6: có giải thích và từ vựng của câu", sol.includes(a.explanation) && a.vocabulary.every((v) => sol.includes(v.word + ": " + v.meaning)), sol);
    const vi = p.locator(".rd-vi");
    check("Part 6: bản dịch bài đọc mặc định đóng", (await vi.count()) === 1 && !(await vi.evaluate((x) => x.open)));
    await vi.locator("summary").click(); await p.waitForTimeout(100);
    check("Part 6: mở ra đúng bản dịch của đoạn", (await vi.locator("p").allInnerTexts()).join("|") === key.passageNotes[ps.id].translation.join("|"));
    await shot(p, "p06-part6-ban-dich-1366");
    await p.locator(".rn-stepper .rn-step").first().click(); await p.waitForTimeout(100);
    check("Part 6: chuyển câu vẫn giữ bản dịch đang mở", await p.locator(".rd-vi").evaluate((x) => x.open));
  } else check("Part 7: ghi Đáp án tham khảo", /Đáp án tham khảo/i.test(await p.locator(".rd-sol").innerText()));
  const posts = p.posts.length; await p.reload(); await p.waitForSelector(".rd-sol");
  check(`Part ${n}: xem lại không thêm lượt, không gửi`, Object.values(await ls(p, hk(n)))[0].length === 1 && p.posts.length === posts);
  await p.locator(".rd-retry").click(); await p.waitForSelector(".rd-q");
  check(`Part ${n}: luyện lại 4 câu sai, trống`, (await p.locator(".ls-count").innerText()) === "0/4");
  if (n === 6) check("Part 6: chỗ trống ngoài lượt luyện bị khóa", (await p.locator(".p6-gap.is-locked").count()) > 0);
  await submit(p); check(`Part ${n}: lượt luyện lưu riêng, không gửi`, Object.values(await ls(p, hk(n)))[0].map((x) => x.mode).join() === "full,retry" && p.posts.length === posts);
}

run("Prompt 06 – TOEIC Part 6, 7", async (b) => {
  await Promise.all([part(b, 6, "01"), part(b, 7, "01")]);
  // câu cần rà soát ở Part 6: Bài hoàn chỉnh giữ chỗ trống
  for (let i = 1; i <= 10; i++) {
    const t = String(i).padStart(2, "0"), { K } = paper(6, t), id = Object.keys(K).find((k) => K[k].needsReview);
    if (!id) continue;
    const F = draft(6, t), p = await page(b, { storage: { [dk(6, t)]: F.d, "tb-toeic-reading-ui-v1": { p6: { mode: "done" } } } });
    await open(p, 6, t); await submit(p); await p.locator('.rn-filter[data-filter="review"]').click();
    check("Part 6: câu cần rà soát giữ chỗ trống trong Bài hoàn chỉnh, có nhãn", /______/.test(await p.locator(".p6-gap.is-current").innerText()) && (await p.locator(".rd-sol .p5-review-tag").count()) === 1);
    await p.context().close(); break;
  }
  await Promise.all([[1280, 720], [768, 1024], [390, 844], [844, 390]].flatMap((vp) => [6, 7].map(async (n) => {
    const F = draft(n, "02"), p = await page(b, { vp, touch: vp[0] < 900, storage: { [dk(n, "02")]: F.d, "tb-listening-ui-v1": { font: vp[0] === 390 ? 0 : 2 }, "tb-toeic-p7-font-v1": vp[0] === 390 ? 17 : 24 } });
    const name = `Part ${n} ${vp.join("×")}`;
    await open(p, n, "02"); await p.waitForTimeout(250);
    check(name + ": làm bài không cuộn ngang", (await overflowX(p)) <= 0);
    if (vp[0] <= 960) {
      await p.locator('.rd-tab[data-tab="left"]').click(); await p.waitForTimeout(100); if (vp[0] < 900) await shot(p, `p06-part${n}-vanban-${vp[0]}`);
      const L = p.locator(".rd-left"); await L.evaluate((x) => { x.scrollTop = 40; }); await p.waitForTimeout(100); const y = await L.evaluate((x) => x.scrollTop);
      await p.locator('.rd-tab[data-tab="right"]').click(); await p.locator('.rd-tab[data-tab="left"]').click();
      check(name + ": đổi tab giữ vị trí đọc", (await L.evaluate((x) => x.scrollTop)) === y);
    }
    await p.locator(".rd-sheet-btn").click(); await p.waitForTimeout(80); if (vp[0] === 390) await shot(p, `p06-part${n}-bang-390`);
    await p.locator(".p3-board-btn").last().click();
    const last = p.locator(".rd-q").last().locator("label").last();
    check(name + ": tới được phương án cuối của đề", await last.evaluate((x) => { x.scrollIntoView({ block: "nearest" }); const r = x.getBoundingClientRect(); return x.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }));
    await shot(p, `p06-part${n}-lam-${vp[0]}`);
    await submit(p); await p.waitForTimeout(250);
    check(name + ": chữa bài không cuộn ngang", (await overflowX(p)) <= 0);
    await shot(p, `p06-part${n}-chua-${vp[0]}`);
    check(name + ": không có lỗi JS", !p.errs.length, p.errs);
    await p.context().close();
  })));
});
