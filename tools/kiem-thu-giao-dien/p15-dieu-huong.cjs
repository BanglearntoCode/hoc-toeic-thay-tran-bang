/* Prompt 15 – Trang chủ và điều hướng dùng chung: 30 luồng đi lại, menu, danh mục khóa học, Học tiếp, ma trận màn hình.
   Chạy: node tools/kiem-thu-giao-dien/p15-dieu-huong.cjs [luong|menu|chon|tiep|danhsach|tinh|manhinh]
   Mọi dữ liệu là dữ liệu giả trong bộ nhớ trình duyệt kiểm thử; mọi request ra ngoài bị chặn. */
const { run, page, check, shot, overflowX, visibleAt, PROFILE } = require("./lib.cjs");
const R = require("../../assets/js/course-registry.js");
const only = process.argv.slice(2), on = (g) => !only.length || only.includes(g);
const D = [1366, 768], M = [390, 844];
const at = (p) => p.url().slice(p.base.length);
const settle = (p) => p.waitForTimeout(250);
const go = async (p, path) => { await p.goto(p.base + path); await settle(p); };
const crumb = (p) => p.locator(".tn-crumbs li:not(.tn-crumb-dots)").allTextContents().then((x) => x.join(" › "));
const mega = async (p, group, id) => { await p.locator(`.tn-top[data-group="${group}"]`).click(); await p.locator(`#tn-menu-${group} [data-id="${id}"]`).click(); await settle(p); };
const tab = async (p, id) => { await p.locator(`.tn-tabs a[data-id="${id}"]`).click(); await settle(p); };
const realErrors = (p) => p.errs.filter((e) => !/sessionStorage|localStorage/.test(e) || !/Access is denied/.test(e));  // iframe bản đồ bị chặn trong môi trường thử

// ---------------------------------------------------------------- 30 luồng
async function flows(b) {
  const p = await page(b, { vp: D });
  const is = (n, name, want) => check(`${String(n).padStart(2, "0")} ${name}`, want instanceof RegExp ? want.test(at(p)) : at(p) === want, at(p));
  const quick = async (n, name, id, want) => { await go(p, "index.html"); await p.locator(`#khoa-${id} .cc-go`).click(); await settle(p); is(n, name, want); };
  await quick(1, "Trang chủ → 25 chuyên đề", "grammar", "grammar.html");
  await quick(2, "Trang chủ → 12 thì", "tenses", "tenses.html");
  await quick(3, "Trang chủ → TOEIC", "toeic", "toeic.html");
  await quick(4, "Trang chủ → IELTS", "ielts", "ielts/index.html");
  await quick(5, "Trang chủ → Luyện nghe A1–B2", "nghe", /^luyen-nghe\/index\.html(#\/)?$/);
  await go(p, "toeic-part.html?part=3"); await mega(p, "ielts", "ielts-r"); is(6, "TOEIC → IELTS", "ielts/reading.html");
  await mega(p, "toeic", "toeic-5"); is(7, "IELTS → TOEIC", "toeic-part.html?part=5");
  await mega(p, "nen-tang", "grammar"); is(8, "TOEIC → Ngữ pháp", "grammar.html");
  await go(p, "ielts/listening/section.html?s=section-2"); await mega(p, "nen-tang", "tenses"); is(9, "IELTS → Ngữ pháp", "tenses.html");
  await go(p, "luyen-nghe/index.html#/a1"); await mega(p, "ielts", "ielts-w-2"); is(10, "Luyện nghe → IELTS", "ielts/writing/index.html#task-2");
  await go(p, "grammar.html"); await mega(p, "nghe", "nghe-a1"); is(11, "Ngữ pháp → Luyện nghe", "luyen-nghe/index.html#/a1");
  await go(p, "grammar.html"); await tab(p, "tenses"); is(12, "25 chuyên đề → 12 thì", "tenses.html");
  await go(p, "toeic-part.html?part=1"); await tab(p, "toeic-r"); is(13, "TOEIC Listening → Reading", "toeic-part.html?part=5");
  await go(p, "toeic-part.html?part=3"); await tab(p, "toeic-4"); is(14, "Part 3 → Part 4", "toeic-part.html?part=4");
  await go(p, "toeic-part.html?part=5"); await tab(p, "toeic-6"); const six = at(p); await tab(p, "toeic-7"); check("15 Part 5 → 6 → 7", six.endsWith("part=6") && at(p).endsWith("part=7"), [six, at(p)]);
  await go(p, "ielts/listening/index.html"); await tab(p, "ielts-r"); is(16, "IELTS Listening → Reading", "ielts/reading.html");
  await tab(p, "ielts-w"); is(17, "IELTS Reading → Writing", "ielts/writing/index.html#task-2");
  await go(p, "ielts/listening/section.html?s=section-1"); await tab(p, "ielts-l-4"); is(18, "Section 1 → Section 4", "ielts/listening/section.html?s=section-4");
  await tab(p, "ielts-l-full"); is(19, "Section → Listening Full Test", "ielts/listening/full-test.html");
  await go(p, "ielts/passage.html?p=passage-3"); await tab(p, "ielts-r-full"); is(20, "Passage → Reading Full Test", "ielts/reading-full/index.html");
  await go(p, "ielts/writing/index.html"); const t1 = p.locator('.tn-tabs-2 [data-id="ielts-w-1"]'), t1tag = await t1.evaluate((n) => n.tagName);
  await tab(p, "ielts-w-2"); check("21 Writing: Task 1 chưa mở (không bấm được), Task 2 mở đúng", t1tag === "SPAN" && /Sắp ra mắt/.test(await t1.textContent()) && at(p) === "ielts/writing/index.html#task-2", [t1tag, at(p)]);

  const old = ["bai-tap.html#B01", "bai-tap.html?course=tenses#B01", "topic.html?id=grammar-01", "toeic-part.html?part=2#test-01", "ielts/lesson.html?p=passage-1&l=ielts-r-p1-c15-t1", "ielts/listening/practice.html?s=section-1&t=CAM15-T01-S01",
    "ielts/listening/full-test-exam.html?id=CAM15-T01", "ielts/reading-full/exam.html?id=CAM20-T03", "ielts/writing/index.html#wt2-01", "ielts/vocab.html?mode=flash", "luyen-nghe/index.html#/a1/bai/a1-u01-l01", "viec-hoc.html", "so-tay.html", "index.html#khoa-hoc"];
  const bad = [];
  for (const u of old) { p.errs.length = 0; await go(p, u); await p.waitForTimeout(350); const t = await p.locator("body").innerText(); if (t.length < 80 || /Không tìm thấy|không tồn tại/i.test(t) || realErrors(p).length) bad.push([u, t.slice(0, 120), realErrors(p)]); }
  check(`22 ${old.length} đường dẫn cũ vẫn mở đúng`, !bad.length, bad);

  await go(p, "index.html"); await p.locator("#khoa-toeic .cc-go").click(); await settle(p); await mega(p, "toeic", "toeic-3"); await tab(p, "toeic-4");
  await p.goBack(); await settle(p); const b1 = at(p); await p.goBack(); await settle(p); const b2 = at(p); await p.goBack(); await settle(p);
  check("23 Nút Back đi đúng từng trang", b1 === "toeic-part.html?part=3" && b2 === "toeic.html" && at(p) === "index.html", [b1, b2, at(p)]);
  await p.goForward(); await settle(p); const f1 = at(p); await p.goForward(); await settle(p); check("24 Nút Forward đi đúng từng trang", f1 === "toeic.html" && at(p) === "toeic-part.html?part=3", [f1, at(p)]);
  const homes = []; for (const u of ["toeic.html", "ielts/passage.html?p=passage-1", "ielts/reading-full/index.html", "ielts/listening/index.html", "ielts/writing/index.html", "luyen-nghe/index.html"]) { await go(p, u); await p.locator("header [data-tn] , header.site-header").first().locator("a:has(img)").click(); await settle(p); homes.push(at(p)); }
  check("25 Bấm logo từ mọi độ sâu thư mục đều về trang chủ", homes.every((x) => x === "index.html" || x === ""), homes);
  await p.context().close();
}

// ---------------------------------------------------------------- menu
async function menus(b) {
  let p = await page(b, { vp: D }); await go(p, "index.html");
  const btn = p.locator('[aria-controls="tn-menu-khoa-hoc"]'), box = p.locator("#tn-menu-khoa-hoc");
  const y0 = await p.evaluate(() => document.querySelector("main").getBoundingClientRect().top);
  await btn.hover(); await box.waitFor({ state: "visible" }); await shot(p, "p15-mega");
  const bb = await btn.boundingBox(), mb = await box.boundingBox();
  check("26 Mega menu mở khi rê chuột, nằm ngay dưới header, không đẩy trang", mb.y <= 96 && y0 === await p.evaluate(() => document.querySelector("main").getBoundingClientRect().top), [mb, y0]);
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height + 4, { steps: 3 }); await p.mouse.move(mb.x + 80, mb.y + 60, { steps: 12 }); await p.waitForTimeout(400);
  check("26 Di chuột chéo từ nút xuống menu, menu không mất", await box.isVisible());
  check("26 Mọi mục nằm trong màn hình, không bị che", await p.locator("#tn-menu-khoa-hoc a").evaluateAll((l) => l.every((n) => { const r = n.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.right <= innerWidth && r.bottom <= innerHeight && n.contains(t); })));
  check("26 Menu Khóa học: đủ sáu khóa đúng thứ tự và Xem tất cả, 2 cột 3 hàng", (await p.locator("#tn-menu-khoa-hoc .tn-items a").evaluateAll((l) => l.map((a) => a.getAttribute("href")))).join() === R.ENTRIES.map((x) => "#khoa-" + x.id).join() && await p.locator("#tn-menu-khoa-hoc > .tn-all").count() === 1
    && await p.locator("#tn-menu-khoa-hoc .tn-items a").evaluateAll((l) => new Set(l.map((n) => Math.round(n.getBoundingClientRect().left))).size === 2 && new Set(l.map((n) => Math.round(n.getBoundingClientRect().top))).size === 3));
  await p.mouse.move(20, 700); await p.waitForTimeout(400); check("26 Rời chuột thì menu đóng", !(await box.isVisible()));
  await btn.focus(); await p.keyboard.press("Enter"); const ex = await btn.getAttribute("aria-expanded"); await p.keyboard.press("ArrowDown"); const inside = await box.evaluate((n) => n.contains(document.activeElement));
  await p.keyboard.press("Escape"); check("26 Bàn phím: Enter mở, mũi tên vào menu, Escape đóng và trả focus", ex === "true" && inside && !(await box.isVisible()) && await btn.evaluate((n) => n === document.activeElement), [ex, inside]);
  await btn.click(); await p.waitForTimeout(150); const opened = await box.isVisible(); await p.mouse.click(30, 740); await p.waitForTimeout(150); check("26 Bấm ra ngoài thì menu đóng", opened && !(await box.isVisible()));
  for (const h of ["#ve-chung-toi", "#giao-vien", "#vi-sao", "#phan-hoi", "#lien-he"]) {
    await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(900);
    const y = await p.evaluate((x) => [document.querySelector(x).getBoundingClientRect().top, document.querySelector("header").getBoundingClientRect().bottom], h);
    check(`Mỏ neo ${h} không bị header che`, y[0] >= y[1] - 2 || (await p.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 2)), y);
  }
  check("Trang chủ: không lỗi JS", !realErrors(p).length, realErrors(p)); await p.context().close();

  p = await page(b, { vp: D }); await go(p, "ielts/listening/section.html?s=section-3");
  check("Header khóa: đánh dấu đúng IELTS và Section 3", (await p.locator('.tn-top.is-on').textContent()).includes("IELTS") && (await p.locator('.tn-tabs-2 [aria-current]').textContent()) === "Section 3");
  check("Header khóa: không có mục tuyển sinh", !/Đội ngũ|Liên hệ|Tư vấn|Phản hồi/.test(await p.locator("header").innerText()));
  await p.context().close();

  p = await page(b, { vp: M, touch: true }); await go(p, "index.html"); await p.locator(".tn-burger").tap(); await p.waitForTimeout(250);
  const box2 = p.locator(".tn-drawer"), heads = box2.locator(".tn-acc-h");
  await heads.nth(1).tap(); await p.waitForTimeout(120); await shot(p, "p15-menu-390");
  check("28 Menu điện thoại: các nhóm mở độc lập, khóa học đứng trước giới thiệu", (await box2.locator('.tn-acc-h[aria-expanded="true"]').count()) === 2 && await box2.evaluate((n) => n.innerText.indexOf("TOEIC") < n.innerText.search(/giới thiệu/i)));
  check("28 Menu điện thoại: khóa cuộn trang, nút đủ 44px", await p.evaluate(() => document.documentElement.classList.contains("tn-lock") && [...document.querySelectorAll(".tn-drawer .tn-acc-h, .tn-drawer .tn-line, .tn-drawer .tn-close")].every((n) => n.getBoundingClientRect().height >= 43.5)));
  await box2.locator('a[href="#khoa-toeic"]').tap(); await p.waitForTimeout(400); check("28 Menu điện thoại: bấm tên khóa thì menu đóng, mở đúng nội dung khóa đó", !(await box2.isVisible()) && await p.locator("#noi-dung-toeic").isVisible() && await p.locator(".cc-panel").count() === 1);
  await go(p, "toeic.html"); await p.locator(".tn-burger").tap(); await p.waitForTimeout(250); await box2.locator('[data-id="toeic-3"]').tap(); await settle(p); check("28 Menu điện thoại: Part 3 mở đúng", at(p) === "toeic-part.html?part=3", at(p));
  await p.context().close();
}

// ---------------------------------------------------------------- danh mục khóa học ở trang chủ
async function catalog(b) {
  for (const vp of [D, M]) {
    const w = vp[0], p = await page(b, { vp, touch: w < 500 }); await go(p, "index.html"); await p.waitForTimeout(300);
    check(`27 ${w}: một danh mục sáu thẻ đúng thứ tự, không còn thẻ tắt lặp lại`, (await p.locator(".catalog .cc h3").allInnerTexts()).join() === R.ENTRIES.map((x) => x.title).join() && !(await p.locator(".quick-card, .tn-pick, [data-open-picker]").count()));
    check(`27 ${w}: không có nút nằm trong liên kết, mỗi thẻ hai hành động`, await p.locator(".cc").evaluateAll((l) => l.every((n) => !n.querySelector("a button, a a") && n.querySelectorAll("a, button").length === 2)));
    const bad = [];
    for (const x of R.ENTRIES) {
      const more = p.locator(`#khoa-${x.id} .cc-more`), box = p.locator("#noi-dung-" + x.id); await more.click(); await p.waitForTimeout(80);
      const links = await box.locator("a").evaluateAll((l) => l.map((a) => a.getAttribute("href"))), want = x.detail.flatMap((id) => { const i = R.trailOf(id).slice(-1)[0]; return [i, ...(i.items || [])].filter((k) => k.path).map((k) => k.path); });
      if (await p.locator(".cc-panel").count() !== 1 || await more.getAttribute("aria-expanded") !== "true" || links.join() !== want.join()) bad.push([x.id, links, want]);
    }
    check(`27 ${w}: mỗi lúc chỉ mở một nhóm, đủ kỹ năng, Part, Section, Passage`, !bad.length, bad);
    await p.locator(".cc-close").click(); check(`27 ${w}: nút đóng trả focus về Xem nội dung`, !(await p.locator(".cc-panel").count()) && await p.locator(`#khoa-${R.ENTRIES[5].id} .cc-more`).evaluate((n) => n === document.activeElement));
    await go(p, "index.html#khoa-ielts"); await p.waitForTimeout(300); check(`27 ${w}: liên kết #khoa-ielts mở đúng nhóm`, await p.locator("#noi-dung-ielts").isVisible());
    for (const h of ["#bat-dau-hoc", "#khoa-hoc"]) { await go(p, "index.html" + h); await p.waitForTimeout(500); const y = await p.locator("#khoa-hoc-h").evaluate((n) => n.getBoundingClientRect().top); check(`27 ${w}: ${h} đưa tới danh mục`, y > 40 && y < 200, y); }
    await go(p, "index.html#sap-ra-mat"); check(`27 ${w}: #sap-ra-mat tự mở phần sắp ra mắt`, await p.locator("#sap-ra-mat").evaluate((n) => n.open) && await p.locator("#sap-ra-mat .soon-card").count() > 0);
    check(`27 ${w}: không lỗi JS`, !realErrors(p).length, realErrors(p)); await p.context().close();
  }
}

// ---------------------------------------------------------------- Tiếp tục học
async function resume(b) {
  const G = "KHOA_NGU_PHAP_25_BUOI", me = { name: PROFILE.name, className: "TOEIC GEN 1" }, day = (n) => new Date(Date.UTC(2026, 11, n, 3)).toISOString();
  const draft = (id, student, n) => ({ courseId: G, lessonId: id, student, drawn: { mc: ["q1", "q2"] }, answers: { q1: "A" }, savedAt: day(n), attemptCode: "D" + id });
  const storage = { "tb-lesson-profiles-v1": { v: 1, active: "hs-a", list: [{ id: "hs-a", ...me }] } };
  ["B04", "B06", "B07", "B08"].forEach((id, i) => { storage[`tb-lesson-draft-v1-${G}-${id}`] = draft(id, me, 10 + i); });
  storage[`tb-lesson-draft-v1-${G}-B05`] = draft("B05", { name: "Bạn Khác", className: "TOEIC GEN 1" }, 19);
  let p = await page(b, { vp: D }); await go(p, "index.html");
  check("30 Chưa có bài dở: không có khu Tiếp tục học, không có nút Học tiếp", !(await p.locator("[data-resume]").isVisible()) && !(await p.locator("[data-tn-resume]").filter({ visible: true }).count())); await p.context().close();
  for (const vp of [D, M]) {
    const w = vp[0]; p = await page(b, { vp, touch: w < 500, storage }); await go(p, "index.html"); await p.waitForTimeout(500);
    const t = await p.locator("body").innerText(), ls = () => p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort())), before = await ls();
    check(`30 ${w}: chưa xác nhận người học, không lộ tên hay bài`, !t.includes(PROFILE.name) && !t.includes("Bạn Khác") && !/Buổi 0?[4-8]\b/.test(t) && (await p.locator(".resume-ask").isVisible()));
    await shot(p, "p15-tiep-chung-" + w);
    await p.locator(".resume-ask").click(); await p.waitForSelector(".vh-gate"); const inp = p.locator(".vh-person input"), names = await p.locator(".vh-person").allInnerTexts();
    for (let i = 0; i < names.length; i++) if (names[i].includes(PROFILE.name)) await inp.nth(i).check();
    await p.click(".vh-gate .btn"); await p.waitForSelector(".vh-notes"); await go(p, "index.html"); await p.waitForSelector(".resume-card");
    const cards = await p.locator(".resume-card").allInnerTexts();
    check(`30 ${w}: đã xác nhận, tối đa 3 bài gần nhất của đúng người`, cards.length === 3 && !cards.join().includes("Bạn Khác") && !/Buổi 0?5\b/.test(cards.join()), cards);
    await p.locator("[data-resume]").scrollIntoViewIfNeeded(); await shot(p, "p15-tiep-rieng-" + w);
    check(`30 ${w}: trang chủ không ghi gì vào bộ nhớ, không gửi gì`, before === await ls() && !p.posts.length);
    check(`30 ${w}: không lỗi JS, không tràn ngang`, !realErrors(p).length && (await overflowX(p)) <= 0, realErrors(p));
    await p.locator(".resume-card").first().click(); await settle(p); check(`30 ${w}: một lần bấm mở đúng bài đang dở`, /^bai-tap\.html.*B08/.test(at(p)), at(p));
    await p.context().close();
  }
  // Bài làm thật: chọn đáp án, rời đi bằng menu, quay lại vẫn còn
  p = await page(b, { vp: D }); await go(p, "ielts/listening/practice.html?s=section-1&t=CAM15-T01-S01"); await p.waitForSelector(".il-submit");
  const f = p.locator("main input.il-input").first(); await f.fill("Thử tiếng Việt"); await p.waitForTimeout(900); await go(p, "index.html");
  check("30 Bài làm thật để lại nháp thì trang chủ mời làm tiếp", await p.locator(".resume-ask").isVisible()); await p.goBack(); await p.locator('.btn:has-text("Tiếp tục làm bài")').click(); await p.waitForSelector(".il-submit");
  check("30 Quay lại bài: chữ đã gõ còn nguyên", (await f.inputValue()) === "Thử tiếng Việt"); await p.context().close();
}

// ---------------------------------------------------------------- quay về danh sách: giữ bộ lọc, vị trí cuộn; ẩn điều hướng khi làm bài
async function lists(b) {
  for (const vp of [D, M]) {
    const w = vp[0], p = await page(b, { vp, touch: w < 500 });
    for (const [u, row, back] of [["ielts/listening/section.html?s=section-2", 'main a[href*="practice.html"]', null], ["ielts/passage.html?p=passage-1", 'main a[href*="lesson.html"]', null], ["grammar.html", 'main a[href*="bai-tap.html"]', null]]) {
      await go(p, u); await p.waitForSelector(row); const l = p.locator(row).filter({ visible: true }), n = await l.count(); await l.nth(Math.min(n - 1, 14)).scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
      const y = await p.evaluate(() => scrollY); await l.nth(Math.min(n - 1, 14)).click(); await p.waitForTimeout(600); const away = at(p);
      await p.goto(p.base + u); await p.waitForTimeout(900); const y2 = await p.evaluate(() => scrollY);
      check(`29 ${w}: ${u.split("?")[0]} quay lại đúng chỗ đang xem`, y > 100 && away !== u && Math.abs(y - y2) < 40, [y, y2, away]);
    }
    await go(p, "ielts/listening/section.html?s=section-2"); await p.waitForTimeout(300); const sel = p.locator("main select").first(), chip = p.locator('main button[aria-pressed="false"], main .il-chip:not(.is-on)').filter({ visible: true }).first();
    const state = () => p.locator('main a[href*="practice.html"]').filter({ visible: true }).count();
    if (await sel.count()) await sel.selectOption({ index: 2 }); else await chip.click(); await p.waitForTimeout(300); const s1 = await state();
    await p.locator('main a[href*="practice.html"]').filter({ visible: true }).first().click(); await p.waitForTimeout(500); await p.goBack(); await p.waitForTimeout(700); const s2 = await state(); check(`29 ${w}: bộ lọc Section còn nguyên khi quay lại`, s1 === s2 && s1 > 0, [s1, s2]);
    await p.context().close();
  }
  for (const vp of [D, M]) {
    const w = vp[0], p = await page(b, { vp, touch: w < 500, storage: { "listening-a1-b2:profiles": [{ id: "ln-1", name: PROFILE.name, classCode: "A1 K1" }], "listening-a1-b2:active-profile": JSON.stringify("ln-1") } });
    const hidden = () => p.evaluate(() => [...document.querySelectorAll("header.site-header, .tn-bar, .tn-bottom, footer.site-footer")].filter((n) => n.getClientRects().length && getComputedStyle(n).visibility !== "hidden").map((n) => n.className));
    const work = { "TOEIC Part 5": ["toeic-part.html?part=5#test-01", '.btn:has-text("Bắt đầu làm bài")'], "TOEIC Part 3": ["toeic-part.html?part=3#test-01", '.btn:has-text("Bắt đầu làm bài")'], "IELTS Section 1": ["ielts/listening/practice.html?s=section-1&t=CAM15-T01-S01", ".il-submit"],
      "IELTS Passage 1": ["ielts/lesson.html?p=passage-1&l=ielts-r-p1-c15-t1", '.btn:has-text("Bắt đầu làm bài")'], "Writing Task 2": ["ielts/writing/index.html#wt2-01", "main"], "Luyện nghe A1": ["luyen-nghe/index.html#/a1/bai/a1-u01-l01", ".ln-form"] };
    for (const [n, [u, s]] of Object.entries(work)) { await go(p, u); await p.waitForSelector(s, { state: "attached" }); if (/has-text/.test(s)) await p.locator(s).first().click(); if (/lesson/.test(u)) await p.waitForSelector(".ie-qnav"); await p.waitForTimeout(500); const h = await hidden(); check(`Tập trung ${w}: ${n} không còn header, menu, thanh dưới`, !h.length, h); }
    await p.context().close();
  }
}

// ---------------------------------------------------------------- không có JavaScript, trang tĩnh, mạng
async function fixed(b) {
  const ctx = await b.newContext({ javaScriptEnabled: false }), q = await ctx.newPage(); const { base } = await page(b);
  await q.goto(base + "index.html"); const l1 = await q.locator("header a:visible, .catalog a:visible").evaluateAll((l) => l.map((a) => a.getAttribute("href")));
  check("Tắt JavaScript: trang chủ vẫn vào được 6 khóa", ["vao10.html", "grammar.html", "tenses.html", "toeic.html", "ielts/index.html", "luyen-nghe/index.html"].every((x) => l1.includes(x)), l1);
  await q.goto(base + "ielts/listening/section.html?s=section-1"); const l2 = await q.locator("header a:visible").evaluateAll((l) => l.map((a) => a.getAttribute("href"))); check("Tắt JavaScript: header khóa vẫn có liên kết", l2.length >= 4 && l2.every((x) => x.startsWith("../../")), l2); await ctx.close();
  const p = await page(b, { vp: D }), reqs = [], miss = []; p.on("request", (r) => reqs.push(r.url())); p.on("response", (r) => { if (r.status() >= 400 && r.url().startsWith(p.base)) miss.push(r.url()); });
  await go(p, "index.html"); await p.waitForTimeout(500); const own = reqs.filter((u) => u.startsWith(p.base)).map((u) => u.slice(p.base.length));
  check("Trang chủ: không tải đề bài (trừ danh sách khóa sắp mở data/topics.js, 4 KB), audio hay JSON khóa học", !own.some((u) => !u.startsWith("data/topics.js") && /^(data|ielts|luyen-nghe)\/|\.(mp3|m4a|json)/.test(u)), own.filter((u) => /json|data/.test(u))); console.log(`        (${own.length} request nội bộ)`);
  const listPages = ["index.html", "grammar.html", "tenses.html", "toeic.html", ...[1, 2, 3, 4, 5, 6, 7].map((n) => "toeic-part.html?part=" + n), "ielts/index.html", "ielts/reading.html", ...[1, 2, 3].map((n) => "ielts/passage.html?p=passage-" + n), "ielts/reading-full/index.html", "ielts/listening/index.html", ...[1, 2, 3, 4].map((n) => "ielts/listening/section.html?s=section-" + n), "ielts/listening/full-test.html", "ielts/writing/index.html#task-2", "ielts/vocab.html", "luyen-nghe/index.html#/", "luyen-nghe/index.html#/a1", "viec-hoc.html", "so-tay.html"];
  const links = new Set(), issues = [];
  for (const u of listPages) {
    p.errs.length = 0; await go(p, u); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const ids = [...document.querySelectorAll("[id]")].map((n) => n.id); return { dup: ids.filter((x, i) => ids.indexOf(x) !== i), h: document.querySelectorAll("header.site-header").length, f: document.querySelectorAll("footer.site-footer").length, h1: document.querySelectorAll("h1").length, links: [...document.querySelectorAll("a[href]")].map((a) => a.href) }; });
    r.links.filter((x) => x.startsWith(p.base)).forEach((x) => links.add(x.replace(/#.*/, "")));
    if (r.dup.length || r.h !== 1 || r.f > 1 || realErrors(p).length) issues.push([u, r.dup, r.h, r.f, realErrors(p)]);
  }
  check(`${listPages.length} trang: một header, một chân trang, không id trùng, không lỗi JS`, !issues.length, issues); check("Không có tệp nội bộ nào 404", !miss.length, miss);
  const files = [...new Set([...links].map((x) => x.replace(/\?.*/, "")))], dead = []; for (const x of files) if (!(await fetch(x)).ok) dead.push(x); check(`${links.size} liên kết nội bộ sinh ra khi chạy (${files.length} tệp) đều tồn tại`, !dead.length, dead);
  const want = { "toeic-part.html?part=3": "Trang chủ › TOEIC › Listening › Part 3", "luyen-nghe/index.html#/a1": "Trang chủ › Luyện nghe › A1", "ielts/passage.html?p=passage-2": "Trang chủ › IELTS › Reading › Passage 2", "tenses.html": "Trang chủ › Ngữ pháp › 12 thì" };
  for (const [u, t] of Object.entries(want)) { await go(p, u); check(`Breadcrumb ${u}`, (await crumb(p)) === t, await crumb(p)); }
  await go(p, "toeic-part.html?part=3"); const cls = await p.evaluate(() => new Promise((ok) => { let s = 0; new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.sources.some((x) => x.node && x.node.closest && x.node.closest("header, .tn-bar"))) s += e.value; })).observe({ type: "layout-shift", buffered: true }); setTimeout(() => ok(s), 500); }));
  check("Header và thanh chuyển mục không gây giật trang", cls === 0, cls); await p.context().close();
}

// ---------------------------------------------------------------- ma trận màn hình
async function screens(b) {
  const sizes = [[360, 800], [375, 812], [390, 844], [414, 896], [430, 932], [768, 1024], [820, 1180], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [844, 390], [1093, 614], [911, 512], [320, 640]];   // 1093 và 911 là 1366x768 phóng 125% và 150%
  const pages = ["index.html", "grammar.html", "toeic.html", "toeic-part.html?part=3", "ielts/index.html", "ielts/listening/section.html?s=section-2", "ielts/passage.html?p=passage-1", "ielts/reading-full/index.html", "ielts/listening/full-test.html", "ielts/writing/index.html#task-2", "ielts/vocab.html", "luyen-nghe/index.html#/a1", "viec-hoc.html"];
  await Promise.all([0, 1, 2].map(async (k) => {
    for (const vp of sizes.filter((x, i) => i % 3 === k)) {
      const p = await page(b, { vp, touch: vp[0] <= 844 }), bad = [];
      for (const u of pages) {
        await go(p, u); await p.waitForTimeout(150); const o = await overflowX(p);
        const m = await p.evaluate(() => {
          const small = document.documentElement.classList.contains("tn-compact"), land = document.querySelector("header").dataset.tn === "landing", bar = document.querySelector(".tn-bottom"), shown = (n) => !!n && n.getClientRects().length > 0, hd = document.querySelector("header.site-header").getBoundingClientRect().height;
          const nav = document.querySelector(".tn-nav"), wrap = shown(nav) && new Set([...nav.querySelectorAll(":scope > a:not([hidden]), :scope > .tn-drop")].map((n) => Math.round(n.getBoundingClientRect().top + n.getBoundingClientRect().height / 2))).size > 1;
          scrollTo({ top: 1e6, behavior: "instant" }); const last = [...document.querySelectorAll("footer.site-footer a")].pop(), lr = last && last.getBoundingClientRect(), br = shown(bar) && bar.getBoundingClientRect();
          return { small, narrow: innerWidth < 1024, land, bar: shown(bar), hd, wrap, cover: !!(lr && br && lr.bottom > br.top + 1) };
        });
        if (o > 0 || (m.narrow && !m.small) || m.bar !== (m.narrow && !m.land) || m.hd > (m.small ? 65 : vp[0] < 1280 ? 73 : vp[0] < 1440 ? 81 : 89) || m.wrap || m.cover) bad.push([u, o, m]);
      }
      if (vp[0] === 1366 || vp[0] === 1440 || vp[0] === 1280) { await go(p, "index.html"); const y = await p.locator(".cc h3").nth(2).evaluate((n) => [n.getBoundingClientRect().bottom, innerHeight]); check(`${vp.join("x")}: tiêu đề danh mục và hàng tên khóa đầu tiên thấy ngay ở màn hình đầu`, y[0] <= y[1], y); }
      check(`${vp.join("x")}: ${pages.length} trang không tràn ngang, header một hàng đúng chiều cao, thanh dưới không che chân trang`, !bad.length, bad); await p.context().close();
    }
  }));
}
const JOBS = { luong: flows, menu: menus, chon: catalog, tiep: resume, danhsach: lists, tinh: fixed, manhinh: screens };
run("Prompt 15 – Trang chủ và điều hướng", async (b) => { for (const [k, f] of Object.entries(JOBS)) if (on(k)) { try { await f(b); } catch (e) { check(`${k}: chạy hết kịch bản`, false, e.message.slice(0, 900)); } } });
