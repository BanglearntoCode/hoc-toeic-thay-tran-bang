/* Prompt 16 – Highlight & Ghi chú cho IELTS Listening / Reading. Số [01]…[60] theo danh sách test case của yêu cầu.
   Chạy: [OLD=<thư mục mã cũ>] node tools/kiem-thu-giao-dien/p16-ielts-highlight-notes.cjs [nhóm…]
   Mọi request ra ngoài bị chặn, Apps Script được giả lập (lib.cjs): không có gì gửi tới Google Sheets thật. */
const { run, page, check, shot, visibleAt, overflowX, PROFILE } = require("./lib.cjs");
const NS = "ttb:ielts:annotations:v1:";
const rowsOut = [];
const ck = (nos, where, name, ok, info) => { rowsOut.push([nos, where, !!ok]); check(`[${nos}] ${where}: ${name}`, ok, info); };
const wait = (p, ms) => p.waitForTimeout(ms);

// ---------- Mở bài ----------
const LESSONS = { P1: ["passage-1", "ielts-r-p1-c18-t4"], P2: ["passage-2", "ielts-r-p2-c20-t3"], P3: ["passage-3", "ielts-r-p3-c20-t3"] };
const SECTIONS = { S1: "CAM15-T02-S01", S2: "CAM16-T01-S02", S3: "CAM19-T03-S03", S4: "CAM15-T01-S04" };
const open = {
  async reading(p, k, mode = "practice") {
    const [ps, id] = LESSONS[k];
    await p.goto(p.base + `ielts/lesson.html?p=${ps}&l=${id}`);
    await p.waitForSelector(".ie-qnav, input[name=ie-mode]");
    if (!(await p.locator(".ie-qnav").count())) { if (mode === "mock") await p.locator('input[value="test"]').check(); await p.locator("text=Bắt đầu làm bài").click(); await p.waitForSelector(".ie-qnav"); }
  },
  async readingFull(p, mode = "practice", id = "CAM20-T03") {
    await p.goto(p.base + "ielts/reading-full/exam.html?id=" + id); await p.waitForSelector(".rf-app, .lf-mode, dialog[open]");
    if (await p.locator("dialog[open]").count()) await p.locator('dialog [data-value="resume"]').click();
    else if (mode === "mock") { await p.locator("text=Bắt đầu thi thử").click(); await p.locator('dialog [data-value="go"]').click(); } else await p.locator("text=Bắt đầu làm bài ngay").click();
    await p.waitForSelector(".rf-app");
  },
  async listening(p, k) {
    await p.goto(p.base + `ielts/listening/practice.html?s=section-${k[1]}&t=${SECTIONS[k]}`); await p.waitForSelector(".il-exam, dialog[open]");
    if (await p.locator("dialog[open]").count()) await p.locator('dialog [data-value="resume"]').click();
    await p.waitForSelector(".il-exam");
  },
  async listeningFull(p, mode = "practice", id = "CAM16-T01") {
    await p.goto(p.base + "ielts/listening/full-test-exam.html?id=" + id); await p.waitForSelector(".lf-panel, .lf-mode, dialog[open]");
    if (await p.locator("dialog[open]").count()) await p.locator('dialog [data-value="resume"]').click();
    else await p.locator(`.lf-mode[data-mode="${mode}"] button`).click();
    await p.waitForSelector(".lf-panel:not([hidden])");
  },
};
const PASS_ROOT = ".ie-pane-passage, .rf-pane-in:not([hidden]) .rf-passage-host", Q_ROOT = ".ie-pane-questions, .rf-pane-in:not([hidden]) .rf-q-host, .lf-panel:not([hidden]) .il-exam, .lf-panel:not([hidden]) .il-paper, article.il-paper";

// ---------- Thao tác như người dùng ----------
/** Khung chữ nhật của các ký tự [a, b) trong phần tử thứ i khớp selector (bỏ số câu, ô nhập). Tự cuộn vào giữa. */
const spot = (p, sel, a, b, block = "center") => p.evaluate(([s, x, y, blk]) => {
  const n = typeof s === "string" ? document.querySelector(s) : null;
  n.scrollIntoView({ block: blk });
  const w = document.createTreeWalker(n, 4), at = []; let t;
  while ((t = w.nextNode())) if (!t.parentElement.closest("input,select,button,option,[data-an-skip],.ie-blank-num,.ie-qnum,.il-qnum,.il-warn")) for (let i = 0; i < t.data.length; i++) if (/\S/.test(t.data[i])) at.push([t, i]);
  const r = (k) => { const g = document.createRange(); g.setStart(at[k][0], at[k][1]); g.setEnd(at[k][0], at[k][1] + 1); return g.getBoundingClientRect(); };
let q = n.parentElement; while (q && !(q.scrollHeight > q.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(q).overflowY))) q = q.parentElement; q = q || document.scrollingElement;
  // Đoạn cao hơn khung nhìn: canh theo đúng ký tự đầu, không theo cả đoạn. "end": sát mép dưới khung.
  const box = q === document.scrollingElement ? { top: 0, bottom: innerHeight } : q.getBoundingClientRect(), low = Math.min(box.bottom, innerHeight);
  if (blk === "end") q.scrollTop += r(x).bottom - (low - 6); else if (blk === "center" && (r(x).top < box.top + 90 || r(x).bottom > low - 20)) q.scrollTop += r(x).top - (box.top + low) / 2;
  const A = r(x), B = r(Math.min(y, at.length) - 1);
  return { x1: A.left + 0.5, y1: A.top + A.height / 2, x2: B.right - 0.5, y2: B.top + B.height / 2, top: A.top, bottom: B.bottom, n: at.length, text: at.slice(x, y).map(([m, i]) => m.data[i]).join("") };
}, [sel, a, b, block]);
async function drag(p, sel, a, b, { back = false, block, settle = 120 } = {}) {
  if (!(await p.locator(sel).count())) throw new Error("không còn phần tử " + sel);
  const s = await spot(p, sel, a, b, block); await wait(p, 60);
  const [f, t] = back ? [[s.x2, s.y2], [s.x1, s.y1]] : [[s.x1, s.y1], [s.x2, s.y2]];
  await p.mouse.move(...f); await p.mouse.down(); await p.mouse.move((f[0] + t[0]) / 2, (f[1] + t[1]) / 2, { steps: 4 }); await p.mouse.move(...t, { steps: 4 }); await p.mouse.up(); await wait(p, settle);
  return s;
}
/** Đánh dấu một phần tử đủ dài để thử, trả về selector ổn định. */
const mark = (p, root, test, tag) => p.evaluate(([r, src, g]) => {
  const ok = new Function("n", "return " + src);
  const n = [...document.querySelectorAll(r)].flatMap((x) => [...x.querySelectorAll("[data-an]")]).find((x) => x.getClientRects().length && ok(x));
  if (!n) return null; n.setAttribute("data-kt", ((n.getAttribute("data-kt") || "") + " " + g).trim()); return `[data-kt~="${g}"]`;
}, [root, test, tag]);
/** Dấu ghi chú là nút 0×0 vẽ bằng ::before (để không đẩy chữ), nên bấm bằng chuột thật vào đúng chỗ vẽ. */
const dotClick = async (p, sel) => { const l = p.locator(sel).first(); await l.evaluate((n) => n.parentElement.scrollIntoView({ block: "center" })); const at = await l.evaluate((n) => { const r = n.getBoundingClientRect(), b = parseFloat(getComputedStyle(n, "::before").bottom); return [r.left, r.bottom - b - 7]; }); await p.mouse.click(...at); };
const dotOn = (p, sel) => p.locator(sel).first().evaluate((n) => getComputedStyle(n).display !== "none");
const TB = ".an-toolbar", tb = (p) => p.evaluate(() => [...document.querySelectorAll(".an-toolbar, .ie-hl-toolbar")].map((t) => ({ hidden: t.hidden, display: getComputedStyle(t).display })));
const shown = async (p) => (await tb(p)).filter((x) => x.display !== "none").length;
const hls = (p, root = "") => p.locator(`${root} .an-hl`).count();
const recs = (p) => p.evaluate((ns) => Object.keys(localStorage).filter((k) => k.startsWith(ns)).map((k) => JSON.parse(localStorage.getItem(k))), NS);
const items = async (p) => (await recs(p)).flatMap((r) => r.items);
const color = (p, c = "yellow") => p.locator(`${TB} [data-color="${c}"]`).click();
const act = (p, a) => p.locator(`${TB} [data-act="${a}"]`).click();
const openPanel = async (p) => { await p.locator(".an-open:visible").first().click(); await p.waitForSelector(".an-panel:visible"); };
const answers = (p) => p.evaluate(() => [...document.querySelectorAll("input:not(.an-ui input), select:not(.an-ui select)")].filter((i) => !i.closest(".an-ui, header, .ls-player")).map((i) => (i.type === "radio" || i.type === "checkbox" ? i.checked : i.value)).join("|"));
const plain = (p, sel) => p.locator(sel).first().evaluate((n) => n.textContent);
async function note(p, text) { await act(p, "note"); await p.waitForSelector(".an-pop textarea"); await p.keyboard.insertText(text); await p.locator(".an-pop .an-pri").click(); await wait(p, 60); }
async function quick(p, text, attach) {
  await openPanel(p); if (await p.locator(".an-add").count()) await p.locator(".an-add").click();
  await p.locator(".an-quick textarea").fill(text); if (attach) await p.locator(".an-select").selectOption({ label: attach });
  await p.locator(".an-quick .an-pri").click(); await wait(p, 60); await p.keyboard.press("Escape"); await wait(p, 60);
}

/** Bộ thử chung cho một màn làm bài. T: vùng chữ chính (≥ 60 ký tự); mock: chỉ có màu vàng. */
async function suite(p, where, { root, mock = false }) {
  const T = await mark(p, root, "n.textContent.replace(/\\s/g,'').length > 45 && !n.closest('label')", "t1");
  const before = await plain(p, T), ans0 = await answers(p);
  const st = await tb(p);
  ck("01", where, "toolbar ẩn khi mở bài (getComputedStyle = none), chỉ có một toolbar", st.length === 1 && st[0].hidden && st[0].display === "none", st);
  let s = await drag(p, T, 0, 3); ck("02", where, "chọn một từ thì toolbar hiện", (await shown(p)) === 1 && (await tb(p))[0].display === "block");
  const lap = await p.evaluate(() => { const a = document.querySelector(".an-toolbar").getBoundingClientRect(), b = getSelection().getRangeAt(0).getBoundingClientRect(); return { h: a.height, over: a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right, inView: a.left >= 0 && a.right <= innerWidth && a.top >= 0 && a.bottom <= innerHeight }; });
  ck("02", where, "toolbar 38–44px, không che chữ đang chọn, nằm trong màn hình", lap.h >= 38 && lap.h <= 44 && !lap.over && lap.inView, lap);
  await p.keyboard.press("Escape"); await wait(p, 350);
  ck("08, 21", where, "Escape đóng toolbar và toolbar không tự hiện lại", (await shown(p)) === 0);
  await drag(p, T, 0, 14); ck("03", where, "chọn một cụm từ thì toolbar hiện", (await shown(p)) === 1);
  await act(p, "close"); await wait(p, 350); ck("09, 21", where, "nút X đóng toolbar, không tự hiện lại", (await shown(p)) === 0);
  await drag(p, T, 0, 14); await p.mouse.click(3, 300); await wait(p, 350); ck("10, 21", where, "bấm ra ngoài đóng toolbar", (await shown(p)) === 0);
  await drag(p, T, 0, 14); await color(p); await wait(p, 300);
  let it = await items(p);
  ck("05", where, "chọn màu vàng: tô, lưu, đóng toolbar, bỏ vùng chọn", (await shown(p)) === 0 && (await hls(p, T)) >= 1 && it.length === 1 && it[0].color === "yellow" && await p.evaluate(() => getSelection().isCollapsed), it);
  ck("05", where, "màu nền đúng #FFEB81, chữ gốc không đổi", (await p.locator(`${T} .an-hl`).first().evaluate((n) => getComputedStyle(n).backgroundColor)) === "rgb(255, 235, 129)" && (await plain(p, T)) === before);
  if (!mock) {
    await drag(p, T, 16, 22); await color(p, "green"); await drag(p, T, 24, 30, { back: true }); await color(p, "blue"); it = await items(p);
    ck("06, 07", where, "tô xanh lá và xanh dương (kéo ngược từ phải sang trái vẫn đúng)", it.map((i) => i.color).join() === "yellow,green,blue" && it[2].ranges[0].x.replace(/\s/g, "").length === 6, it.map((i) => [i.color, i.text]));
  } else ck("05", where, "thi thử chỉ có màu vàng", (await p.locator(`${TB} .an-sw`).count()) === 1);
  // bấm vào đoạn đã tô
  await p.locator(`${T} .an-hl`).first().click(); await wait(p, 100);
  ck("11", where, "bấm vào đoạn đã tô mở menu, không đổi đáp án", (await shown(p)) === 1 && (await p.locator(`${TB} [data-act="delete"]`).isVisible()) && (await answers(p)) === ans0);
  if (!mock) { await color(p, "blue"); await wait(p, 60); ck("12", where, "đổi màu đoạn đã tô", (await items(p)).find((i) => i.ranges[0].a === it[0].ranges[0].a).color === "blue"); } else await p.keyboard.press("Escape");
  // xóa một phần rồi xóa cả đoạn
  const len0 = (await items(p)).filter((i) => i.kind === "hl").reduce((n, i) => n + i.ranges.reduce((m, r) => m + r.b - r.a, 0), 0), cnt0 = (await items(p)).length;
  await drag(p, T, 4, 8); await act(p, "erase"); it = await items(p);
  const len1 = it.filter((i) => i.kind === "hl").reduce((n, i) => n + i.ranges.reduce((m, r) => m + r.b - r.a, 0), 0);
  ck("14", where, "tẩy giữa đoạn: phần còn lại giữ nguyên hai bên", it.length === cnt0 + 1 && len0 - len1 >= 4 && len0 - len1 <= 6 && (await plain(p, T)) === before, [len0, len1, it.length]);
  await p.locator(".an-undo button").click(); ck("14", where, "Hoàn tác khôi phục đoạn vừa tẩy", (await items(p)).length === cnt0);
  await p.locator(`${T} .an-hl`).first().click(); await act(p, "delete"); await wait(p, 60);
  ck("13", where, "xóa một highlight, các đoạn khác còn nguyên", (await items(p)).length === cnt0 - 1);
  // chồng lấn
  await drag(p, T, 0, 12); await color(p); await drag(p, T, 6, 20); await color(p, mock ? "yellow" : "green"); it = (await items(p)).filter((i) => i.kind === "hl");
  const over = it.some((x, i) => it.some((y, j) => i !== j && x.part === y.part && x.ranges.some((r) => y.ranges.some((q) => q.t === r.t && r.a < q.b && q.a < r.b))));
  ck("15", where, "tô chồng: màu mới thay phần giao, không có thẻ lồng nhau, chữ không đổi", !over && !(await p.locator(".an-m .an-m").count()) && (await plain(p, T)) === before, it.map((i) => i.ranges));
  // ghi chú
  await drag(p, T, 32, 44); await act(p, "note"); await p.waitForSelector(".an-pop textarea");
  ck("23", where, "ô ghi chú mở, con trỏ nằm sẵn trong ô, có trích đoạn", await p.evaluate(() => document.activeElement.matches(".an-pop textarea")) && (await p.locator(".an-pop .an-quote").innerText()).length > 5);
  const VI = "Từ đồng nghĩa: “giảm đáng kể”\nđổi sang thứ Năm <b>x</b>";
  await p.locator(".an-pop .an-sec:has-text('Hủy')").click(); await wait(p, 60);
  ck("28", where, "Hủy: không tạo ghi chú hay highlight thừa", !(await items(p)).some((i) => i.kind === "note") && !(await p.locator(".an-pre").count()));
  await drag(p, T, 32, 44); await note(p, VI); it = await items(p); const n1 = it.find((i) => i.kind === "note");
  ck("23, 24, 25", where, "lưu ghi chú nhiều dòng, tiếng Việt có dấu, giữ nguyên ký tự", n1 && n1.note === VI && (await p.locator(`${T} .an-dot`).count()) === 1 && (await plain(p, T)) === before && /\(1\)/.test(await p.locator(".an-open").first().innerText()), n1);
  await dotClick(p, `${T} .an-dot`); await wait(p, 60); ck("26", where, "bấm dấu ghi chú: thấy bản xem trước dạng chữ (không chạy HTML)", (await p.locator(".an-preview").innerText()).includes("<b>x</b>"));
  await act(p, "note"); await p.locator(".an-pop textarea").fill("Đã sửa: Thursday"); await p.keyboard.press("Control+Enter"); await wait(p, 60);
  ck("26", where, "sửa ghi chú, Ctrl+Enter lưu", (await items(p)).find((i) => i.kind === "note").note === "Đã sửa: Thursday" && (await items(p)).filter((i) => i.kind === "note").length === 1);
  await drag(p, T, 30, 45); await color(p); await drag(p, T, 30, 45); await act(p, "erase"); await wait(p, 60);
  ck("34", where, "tẩy màu trên đoạn có ghi chú: ghi chú còn nguyên", (await items(p)).some((i) => i.kind === "note") && (await p.locator(`${T} .an-dot`).count()) === 1);
  // Esc khi đang gõ dở
  await drag(p, T, 0, 5); await act(p, "note"); await p.keyboard.insertText("dở dang"); await p.keyboard.press("Escape");
  ck("28", where, "Esc khi có chữ chưa lưu thì hỏi lại, không mất chữ", (await p.locator(".an-ask").isVisible()) && (await p.locator(".an-pop textarea").inputValue()) === "dở dang");
  await p.locator(".an-ask button:has-text('Bỏ ghi chú')").click();
  // ghi chú nhanh + bảng
  await openPanel(p); ck("30", where, "mở bảng ghi chú, thấy ghi chú trên văn bản", (await p.locator(".an-item").count()) === 1 && /Section|Passage/.test(await p.locator(".an-item-where").first().innerText()));
  await p.locator(".an-add").click(); await p.locator(".an-quick textarea").fill("Q12: Tuesday → Thursday"); await p.locator(".an-panel .an-x").click(); await openPanel(p);
  ck("29, 33", where, "đóng rồi mở lại: ghi chú nhanh đang gõ còn nguyên", (await p.locator(".an-quick textarea").inputValue()) === "Q12: Tuesday → Thursday");
  await p.locator(".an-quick .an-pri").click(); await wait(p, 60); ck("29", where, "lưu ghi chú nhanh, số đếm đúng", (await p.locator(".an-item").count()) === 2 && /\(2\)/.test(await p.locator(".an-open").first().innerText()));
  await p.locator('.an-chip[data-filter="quick"]').click(); const nq = await p.locator(".an-item").count(); await p.locator('.an-chip[data-filter="all"]').click(); ck("30", where, "bộ lọc Ghi chú nhanh", nq === 1);
  const a1 = await answers(p);
  await p.locator(".an-item:has(.an-quote) [data-do=go]").click(); await wait(p, 150);
  const seen = await p.locator(`${T} .an-note`).first().evaluate((n) => { const r = n.getClientRects()[0], e = document.elementFromPoint(r.left + 2, r.top + r.height / 2); return r.top > 0 && r.bottom < innerHeight && !!e && (n.contains(e) || e.contains(n)) && n.classList.contains("an-flash"); });
  ck("31, 32", where, "Đi tới: tới đúng chỗ, không bị che, nháy nhẹ, không đổi đáp án", seen && (await answers(p)) === a1);
  await openIf(p); await p.locator(".an-item:has-text('Q12') [data-do=del]").click(); await wait(p, 60); ck("27", where, "xóa ghi chú trong bảng", (await p.locator(".an-item").count()) === 1);
  await p.locator(".an-panel .an-x").click();
  ck("32", where, "đáp án không đổi sau mọi thao tác highlight, ghi chú", (await answers(p)) === ans0);
  // chọn nhiều dòng
  const long = await mark(p, root, "n.getClientRects().length && n.offsetHeight > parseFloat(getComputedStyle(n).lineHeight || 24) * 1.9 && n.textContent.replace(/\\s/g,'').length > 70 && !n.closest('label')", "t2");
  if (long) { s = await drag(p, long, 2, 64); const r = await p.evaluate(() => { const a = document.querySelector(".an-toolbar").getBoundingClientRect(); return [a.top, a.bottom]; }); ck("04", where, "chọn nhiều dòng: toolbar ngay trên hoặc dưới vùng chọn", (await shown(p)) === 1 && (r[1] <= s.top + 3 || r[0] >= s.bottom - 3), [r, s.top, s.bottom]); await p.keyboard.press("Escape"); }
  return { T, ans0 };
}
const openIf = async (p) => { if (!(await p.locator(".an-panel:visible").count())) await openPanel(p); };
/** Chữ trong phương án: kéo không chọn, bấm vẫn chọn, bấm lên đoạn đã tô thì mở menu. */
async function option(p, where, type, no) {
  const sel = await p.evaluate(([t, r]) => { const l = [...document.querySelectorAll(r)].flatMap((x) => [...x.querySelectorAll("label")]).find((x) => x.querySelector(`input[type=${t}]`) && x.getClientRects().length && x.textContent.replace(/\s/g, "").length > 8); if (!l) return null; l.setAttribute("data-kt", "op-" + t); return `[data-kt="op-${t}"]`; }, [type, Q_ROOT]);
  if (!sel) return false;
  const on = () => p.locator(sel + " input").isChecked(), a0 = await answers(p);
  await drag(p, sel, 1, 8); const tbOn = await shown(p); await color(p); await wait(p, 60);
  ck(`17, ${no}`, where, `tô chữ trong phương án (${type}) không chọn đáp án`, tbOn === 1 && !(await on()) && (await answers(p)) === a0 && (await hls(p, sel)) >= 1);
  await p.locator(`${sel} .an-hl`).first().click(); await wait(p, 60); ck(`11, ${no}`, where, "bấm vào chữ đã tô trong phương án: mở menu, không chọn đáp án", (await shown(p)) === 1 && !(await on())); await p.keyboard.press("Escape");
  await p.locator(sel + " input").click(); ck(no, where, "bấm bình thường vẫn chọn được đáp án", await on());
  if (type === "checkbox") await p.locator(sel + " input").click();
  return true;
}
/** Ô nhập: bôi đen trong ô không hiện toolbar; bắt đầu gõ thì toolbar đóng, không mất con trỏ. */
async function field(p, where, T) {
  const f = p.locator(".ie-blank-input:visible, .il-input:visible").first(); if (!(await f.count())) return;
  await f.fill("some answer here"); await f.click(); await f.press("Control+a"); await wait(p, 300);
  ck("20", where, "bôi đen trong ô trả lời không hiện toolbar", (await shown(p)) === 0);
  await drag(p, T, 20, 26); const on = await shown(p); await f.click(); await wait(p, 200); await p.keyboard.type("x");
  ck("21", where, "bấm vào ô trả lời và gõ: toolbar đóng, con trỏ vẫn ở trong ô", on === 1 && (await shown(p)) === 0 && await f.evaluate((n) => n === document.activeElement && n.value.includes("x")));
  await f.fill("");
}
/** Cuộn, đổi kích thước, gần mép dưới. */
async function moving(p, where, T) {
  await drag(p, T, 0, 8); await p.mouse.wheel(0, 60); await wait(p, 200);
  const g = await p.evaluate(() => { const t = document.querySelector(".an-toolbar"); if (t.hidden) return null; const a = t.getBoundingClientRect(), b = getSelection().getRangeAt(0).getBoundingClientRect(); return Math.min(Math.abs(b.top - a.bottom), Math.abs(a.top - b.bottom)); });
  ck("21", where, "cuộn trang: toolbar đi theo vùng chọn hoặc tự đóng", g === null || g < 14, g);
  await p.keyboard.press("Escape"); await drag(p, T, 0, 8, { block: "end" }); const r = await p.locator(TB).boundingBox(); const vp = p.viewportSize();
  ck("22", where, "chữ sát mép dưới: toolbar không tràn màn hình", r && r.y >= 0 && r.y + r.height <= vp.height && r.x >= 0 && r.x + r.width <= vp.width, r);
  await p.setViewportSize({ width: vp.width - 200, height: vp.height - 60 }); await wait(p, 200); const r2 = await p.locator(TB).boundingBox();
  ck("22", where, "đổi kích thước cửa sổ: toolbar vẫn trong màn hình hoặc đóng", !r2 || (r2.x >= 0 && r2.x + r2.width <= vp.width - 200)); await p.setViewportSize(vp); await p.keyboard.press("Escape");
}
const done = async (p, where) => { ck("console", where, "không có lỗi console", !p.errs.length, p.errs); await p.context().close(); };
/** Đếm listener đang gắn trên document / window (để bắt trường hợp tăng dần). */
const COUNT = () => { const n = { v: 0 }; window.__lis = n; for (const t of [document, window]) { const add = t.addEventListener; t.addEventListener = function (e, f, o) { n.v++; if (o && o.signal) o.signal.addEventListener("abort", () => { n.v--; }); return add.call(this, e, f, o); }; const rm = t.removeEventListener; t.removeEventListener = function (e, f, o) { n.v--; return rm.call(this, e, f, o); }; } };

const JOBS = {
  ...Object.fromEntries(Object.keys(LESSONS).map((k) => [k, async (b) => {
    const w = "Reading " + k, p = await page(b); await open.reading(p, k);
    const { T } = await suite(p, w, { root: PASS_ROOT });
    await option(p, w, "radio", "18"); await option(p, w, "checkbox", "19");
    // cột câu hỏi + tiêu đề + nhiều đoạn liên tiếp
    const Q = await mark(p, Q_ROOT, "!n.closest('label') && n.textContent.replace(/[\\s_]/g,'').length > 14", "q1");
    await drag(p, Q, 0, 9); await color(p, "green"); ck("17", w, "tô được chữ ở cột câu hỏi", (await hls(p, Q)) >= 1 && (await shown(p)) === 0);
    await drag(p, ".ie-passage-title", 0, 5); await color(p); ck("17", w, "tô được tiêu đề bài đọc", (await hls(p, ".ie-passage-title")) >= 1);
    const n0 = (await items(p)).length;
    await p.evaluate(() => { const t = document.querySelectorAll(".ie-para-text"), r = document.createRange(); const f = (n) => document.createTreeWalker(n, 4).nextNode(); r.setStart(f(t[1]), 5); r.setEnd(f(t[2]), 12); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }); await wait(p, 300); await color(p, "green");
    const multi = (await items(p)).at(-1); ck("04", w, "một lần tô qua hai đoạn văn: chia theo từng đoạn, quản lý chung một mục", (await items(p)).length === n0 + 1 && multi.ranges.length === 2, multi);
    await p.evaluate(() => { const r = document.createRange(); r.setStart(document.querySelector(".ie-para-text").firstChild, 0); const q = document.querySelector(".ie-pane-questions [data-an]"); r.setEnd(document.createTreeWalker(q, 4).nextNode(), 3); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }); await wait(p, 350);
    ck("20", w, "vùng chọn kéo qua hai cột: không hiện toolbar", (await shown(p)) === 0); await p.evaluate(() => getSelection().removeAllRanges());
    await field(p, w, T); await moving(p, w, T);
    // chuyển câu, tải lại
    await drag(p, T, 0, 5); await p.locator(".ie-qbtn").nth(3).click(); await wait(p, 250); ck("21", w, "bấm chuyển câu: toolbar đóng", (await shown(p)) === 0);
    const a = await items(p), a0 = await answers(p), h = await hls(p); await p.reload(); await p.waitForSelector(".ie-qnav"); await wait(p, 200);
    ck("37, 38", w, "tải lại trang: đủ highlight, ghi chú, đáp án", (await hls(p)) === h && JSON.stringify(await items(p)) === JSON.stringify(a) && (await answers(p)) === a0, [h, await hls(p)]);
    if (k === "P2") await shot(p, "p16-reading-passage");
    // xóa tất cả màu có xác nhận
    await openPanel(p); await p.locator('[data-clear="all"]').click(); await p.locator('dialog button:has-text("Hủy")').click(); const keep = (await items(p)).length; await openIf(p); await p.locator('[data-clear="all"]').click(); await p.locator('dialog [data-value="yes"]').click(); await wait(p, 80);
    const left = await items(p); ck("13", w, "xóa hết highlight phải xác nhận; ghi chú không bị xóa", keep === a.length && left.length && left.every((i) => i.kind !== "hl"), left);
    await p.locator(".an-undo button").click(); await wait(p, 60); ck("13", w, "Hoàn tác xóa hết highlight", (await items(p)).length === a.length);
    if (await p.locator(".an-panel:visible").count()) await p.keyboard.press("Escape");
    // nộp, xem lại
    await p.locator(".ie-submit").click(); await p.locator('dialog [data-value="submit"]').click(); await p.waitForSelector(".ie-rtabs"); await wait(p, 200);
    ck("40, 41", w, "sau khi nộp: highlight bài đọc và ghi chú còn nguyên", (await hls(p, ".ie-pane-passage")) > 0 && (await p.locator(".ie-pane-passage .an-dot").count()) === 1 && JSON.stringify((await items(p)).map((i) => i.id)) === JSON.stringify(a.map((i) => i.id)));
    ck("60", w, "bản gửi Google Sheets không chứa ghi chú hay highlight", !/Đã sửa|highlight|annotation|"note/i.test(JSON.stringify(p.posts)));
    await drag(p, ".ie-pane-passage .ie-para-text", 0, 9); await wait(p, 200); ck("41", w, "xem lại là chỉ đọc: bôi đen không hiện toolbar", (await shown(p)) === 0);
    const bg = () => p.locator(".ie-pane-passage .an-hl").first().evaluate((n) => getComputedStyle(n).backgroundColor), c0 = await bg();
    await p.locator(".an-layer.an-off-hl input").click(); const c1 = await bg(); await p.locator(".an-layer.an-off-hl input").click();
    ck("42", w, "tắt rồi bật lại lớp Highlight, dữ liệu không đổi", c1 === "rgba(0, 0, 0, 0)" && (await bg()) === c0 && (await items(p)).length === a.length);
    await p.locator(".an-layer.an-off-note input").click(); const dot = await dotOn(p, ".ie-pane-passage .an-dot"); await p.locator(".an-layer.an-off-note input").click(); ck("42", w, "tắt rồi bật lại lớp Ghi chú", !dot && await dotOn(p, ".ie-pane-passage .an-dot"));
    await dotClick(p, ".ie-pane-passage .an-dot"); ck("41", w, "bấm dấu ghi chú khi xem lại: đọc được, không sửa được", (await p.locator(".an-pop .an-note-text").innerText()) === "Đã sửa: Thursday" && !(await p.locator(".an-pop textarea").count())); await p.keyboard.press("Escape");
    await p.locator('[data-rtab="review"]').click(); await p.locator('.rn-filter[data-filter="all"]').click(); await p.locator('.ie-rv-mode[data-mode="list"]').click(); await wait(p, 100);
    ck("41", w, "thẻ chữa bài hiện đề gốc kèm phần đã tô ở cột câu hỏi", (await hls(p, ".an-sheet")) > 0 && !(await p.locator(".an-sheet input:not([disabled]), .an-sheet select:not([disabled])").count()));
    const ev = p.locator(".ie-ev-row button").first(); if (await ev.count()) { await ev.click(); await wait(p, 700); ck("41", w, "bằng chứng và highlight cá nhân cùng hiện, không xóa nhau", (await p.locator(".ie-ev").count()) > 0 && (await hls(p, ".ie-pane-passage")) > 0); await shot(p, "p16-reading-chua-" + k); }
    // làm lại
    await p.locator('a:has-text("Làm lại")').first().click(); await p.locator("text=Bắt đầu làm bài").click(); await p.waitForSelector(".ie-qnav");
    ck("43", w, "làm lại: highlight và ghi chú trống", (await hls(p)) === 0 && /\(0\)/.test(await p.locator(".an-open").innerText()));
    await p.goBack().catch(() => {}); await p.goto(p.base + `ielts/lesson.html?p=${LESSONS[k][0]}&l=${LESSONS[k][1]}&view=review`); await p.waitForSelector(".ie-rtabs"); ck("43", w, "mở lại lượt cũ: vẫn thấy highlight, ghi chú", (await hls(p, ".ie-pane-passage")) > 0 && /\(1\)/.test(await p.locator(".an-open").innerText()));
    await done(p, w);
  }])),
  ...Object.fromEntries(Object.keys(SECTIONS).map((k) => [k, async (b) => {
    const w = "Listening " + k, p = await page(b); await open.listening(p, k);
    let { T } = await suite(p, w, { root: Q_ROOT });
    // chữ in đậm trong hướng dẫn
    await p.evaluate(() => { const s = document.querySelector(".il-group-ins strong"); if (s) { const g = s.closest(".il-group-ins"); g.setAttribute("data-kt", ((g.getAttribute("data-kt") || "") + " ins").trim()); } });
    if (await p.locator('[data-kt~="ins"]').count()) { const t0 = await plain(p, '[data-kt~="ins"]'), len = t0.replace(/\s/g, "").length; await drag(p, '[data-kt~="ins"]', 1, len - 1); await color(p); ck("16", w, "tô xuyên qua chữ in đậm: giữ thẻ đậm, chữ không đổi", (await p.locator('[data-kt~="ins"] strong').count()) >= 1 && (await hls(p, '[data-kt~="ins"]')) >= 2 && (await plain(p, '[data-kt~="ins"]')) === t0); }
    await option(p, w, "radio", "18"); await option(p, w, "checkbox", "19"); await field(p, w, T); await moving(p, w, T);
    const a = await items(p), h = await hls(p); if (k === "S2") await shot(p, "p16-listening-section");
    await p.reload(); await open.listening(p, k); await wait(p, 150); ck("37, 38", w, "thoát rồi tiếp tục: đủ highlight, ghi chú", (await hls(p)) === h && (await items(p)).length === a.length, [h, await hls(p)]);
    T = await mark(p, Q_ROOT, "n.textContent.replace(/\\s/g,'').length > 45 && !n.closest('label')", "t1");
    // audio
    const au = () => p.evaluate(() => [...document.querySelectorAll("audio")].map((x) => ({ t: x.currentTime, paused: x.paused, rate: x.playbackRate, vol: x.volume, src: x.src })));
    await p.locator(".il-ab-play").first().click(); await wait(p, 900); const a0 = await au();
    await p.evaluate(() => { window.__ev = []; const x = document.querySelector("audio"); for (const e of ["pause", "seeking", "loadstart", "emptied", "ratechange", "volumechange"]) x.addEventListener(e, () => window.__ev.push(e)); });
    await drag(p, T, 48, 54).catch(() => drag(p, T, 20, 26)); await color(p, "green"); await drag(p, T, 34, 40); await note(p, "ghi khi đang nghe"); await p.locator(`${T} .an-hl`).first().click(); await act(p, "delete"); await quick(p, "Q14: £35"); const a1 = await au(), ev = await p.evaluate(() => window.__ev);
    ck("46, 47, 48, 50, 51, 52", w, "tô, ghi chú, xóa, mở bảng khi audio đang phát: không dừng, không tua, không tạo audio mới", a0.length === 1 && a1.length === 1 && !a0[0].paused && !a1[0].paused && a1[0].t > a0[0].t && a1[0].src === a0[0].src && a1[0].rate === a0[0].rate && a1[0].vol === a0[0].vol && !ev.length, [a0, a1, ev]);
    const b2 = await items(p);
    await p.locator(".il-submit").click(); await p.locator('dialog [data-value="ok"]').click(); await p.waitForSelector(".rs"); await wait(p, 200);
    ck("40", w, "nộp xong: ghi chú và highlight còn trong kho của lượt này", (await items(p)).length === b2.length && new RegExp(`\\(${b2.filter((i) => i.kind !== "hl").length}\\)`).test(await p.locator(".an-open").first().innerText()));
    ck("60", w, "bản gửi Google Sheets không chứa ghi chú hay highlight", !/đang nghe|£35|highlight|annotation/i.test(JSON.stringify(p.posts)));
    await openPanel(p); await p.locator(".an-item:has(.an-quote) [data-do=go]").first().click(); await p.waitForSelector(".rw-paper"); await wait(p, 300);
    ck("41", w, "trang chữa: Đi tới mở đúng câu, thấy phần đã tô", (await hls(p, ".rw-paper")) + (await p.locator(".rw-paper .an-note").count()) > 0); if (k === "S2") await shot(p, "p16-listening-chua");
    ck("42", w, "ba lớp hiển thị, bằng chứng chỉ có khi có dữ liệu", (await p.locator(".an-layer:visible").count()) === ((await p.locator(".rw-line.is-proof").count()) ? 3 : 2));
    await p.locator(".an-layer.an-off-hl input").click(); const off = await p.locator(".rw-paper .an-hl").first().evaluate((n) => getComputedStyle(n).backgroundColor).catch(() => "rgba(0, 0, 0, 0)"); await p.locator(".an-layer.an-off-hl input").click(); ck("42", w, "tắt, bật lớp Highlight ở trang chữa", off === "rgba(0, 0, 0, 0)");
    await p.locator(".rw-open-full").click(); await wait(p, 200); ck("41", w, "Xem toàn bộ đề cũng có phần đã tô", (await hls(p, ".rw-full")) > 0); await p.keyboard.press("Escape");
    await p.goto(p.base + `ielts/listening/practice.html?s=section-${k[1]}&t=${SECTIONS[k]}&new=1`); await p.waitForSelector(".il-exam"); ck("43", w, "làm lại: highlight và ghi chú trống", (await hls(p)) === 0 && /\(0\)/.test(await p.locator(".an-open").innerText()));
    await done(p, w);
  }])),
  async RF(b) {
    const w = "Reading Full (luyện tập)", p = await page(b); await p.addInitScript(COUNT); await open.readingFull(p);
    const L0 = await p.evaluate(() => window.__lis.v); const { T } = await suite(p, w, { root: PASS_ROOT });
    await option(p, w, "radio", "18"); await option(p, w, "checkbox", "19"); await field(p, w, T); await moving(p, w, T);
    const h1 = await hls(p, PASS_ROOT.split(", ")[1]);
    const clock = () => p.locator(".rf-clock-v").innerText().then((t) => t.split(":").reduce((m, x) => m * 60 + Number(x), 0)); const t0 = await clock();
    await drag(p, T, 0, 6); await p.locator(".rf-ptab").nth(1).click(); await wait(p, 300); ck("21, 36", w, "chuyển Passage: toolbar của Passage cũ đóng, không hiện ở Passage mới", (await shown(p)) === 0 && (await tb(p)).length === 1);
    const T2 = await mark(p, PASS_ROOT, "n.textContent.length > 80", "t9"); await drag(p, T2, 0, 10); await color(p, "green"); const Q2 = await mark(p, Q_ROOT, "!n.closest('label') && n.textContent.replace(/[\\s_]/g,'').length > 14", "q9"); await drag(p, Q2, 0, 9); await note(p, "ghi chú câu hỏi P2");
    for (let i = 0; i < 12; i++) await p.locator(".rf-ptab").nth(i % 3).click(); await p.locator(".rf-ptab").nth(0).click(); await wait(p, 100);
    ck("36", w, "quay lại Passage 1: highlight còn nguyên, mỗi Passage lưu riêng", (await hls(p, PASS_ROOT.split(", ")[1])) === h1 && new Set((await items(p)).map((i) => i.part)).size === 2);
    ck("55", w, "chuyển Passage không reset đồng hồ", (await clock()) >= t0); ck("listener", w, "đổi Passage 13 lần: số listener không tăng", (await p.evaluate(() => window.__lis.v)) <= L0, [L0, await p.evaluate(() => window.__lis.v)]);
    await openPanel(p); await p.locator('.an-chip[data-filter="here"]').click(); const here = await p.locator(".an-item").count(); await p.locator('.an-chip[data-filter="all"]').click(); const all = await p.locator(".an-item").count(); ck("30", w, "bảng có ghi chú của cả đề, lọc được Passage hiện tại", here < all, [here, all]); await shot(p, "p16-reading-full-bang");
    await p.locator(".an-item:has-text('ghi chú câu hỏi P2') [data-do=go]").click(); await wait(p, 200); ck("31", w, "Đi tới ghi chú ở Passage khác", (await p.locator(".rf-ptab.is-on").getAttribute("data-p")) === "2" && await visibleAt(p.locator(`${Q2} .an-note`).first()));
    const a = await items(p), h = await hls(p); await p.reload(); await open.readingFull(p); await wait(p, 200); ck("37, 38", w, "tải lại, tiếp tục: đủ highlight cả 3 Passage", (await hls(p)) === h && (await items(p)).length === a.length);
    await p.locator(".rf-submit").click(); await p.locator('dialog [data-value="ok"]').click(); await p.waitForSelector(".lf-res-actions"); await wait(p, 200);
    const nn = a.filter((i) => i.kind !== "hl").length; ck("40", w, "trang tổng quan liệt kê đủ ghi chú", new RegExp(`\\(${nn}\\)`).test(await p.locator(".rf-notes-sum summary").innerText())); ck("60", w, "bản gửi Google Sheets không chứa ghi chú hay highlight", !/Đã sửa|ghi chú câu|highlight|annotation/i.test(JSON.stringify(p.posts)));
    await p.locator("text=Xem toàn bộ bài").first().click(); await p.waitForSelector(".rf-ritem"); await p.locator('.rn-filter[data-filter="all"]').click(); await p.locator(".rf-ptab").nth(1).click(); await wait(p, 100);
    ck("41", w, "chữa bài: highlight trên bài đọc và trên câu hỏi", (await hls(p, ".rf-pane-in:not([hidden]) .rf-passage-host")) > 0 && (await p.locator(".an-sheet .an-note").count()) > 0); if (await p.locator(".rf-ev-btn").count()) { await p.locator(".rf-ev-btn").first().click(); await wait(p, 700); }
    await shot(p, "p16-reading-full-chua"); const g = await p.locator(".ie-ev").first().evaluate((n) => getComputedStyle(n).borderBottomColor).catch(() => ""); await p.locator(".an-layer.an-off-ev input:visible").click(); const g2 = await p.locator(".ie-ev").first().evaluate((n) => getComputedStyle(n).borderBottomWidth).catch(() => ""); ck("42", w, "bằng chứng gạch chân xanh lá, tắt được riêng", /21, 128, 61|109, 40, 217/.test(g) && g2 === "0px", [g, g2]);
    await p.goto(p.base + "ielts/reading-full/exam.html?id=CAM20-T03"); await open.readingFull(p); ck("43", w, "làm lại đề: trống", (await hls(p)) === 0);
    await open.readingFull(p, "practice", "CAM15-T01"); ck("45", w, "đề khác không thấy highlight của đề này", (await hls(p)) === 0 && /\(0\)/.test(await p.locator(".an-open").innerText()));
    await done(p, w);
  },
  async RFM(b) {
    const w = "Reading Full (thi thử)", p = await page(b); await p.clock.install({ time: new Date("2026-03-01T08:00:00Z") }); await open.readingFull(p, "mock");
    await p.clock.runFor(1000);
    const { T } = await suiteMock(p, w, PASS_ROOT);
    const left = () => p.locator(".rf-clock-v").innerText().then((t) => t.split(":").reduce((m, x) => m * 60 + Number(x), 0));
    const t0 = await left(); await openPanel(p); await p.clock.runFor(5000); const t1 = await left(); await p.locator(".an-panel .an-x").click(); await p.clock.runFor(3000); const t2 = await left();
    ck("53, 54", w, "mở, đóng bảng ghi chú: đồng hồ vẫn chạy đúng", t0 - t1 >= 4 && t0 - t1 <= 7 && t0 - t2 >= 7 && t0 - t2 <= 11, [t0, t1, t2]); await p.locator(".rf-ptab").nth(1).click(); ck("55", w, "chuyển Passage không reset đồng hồ", t2 - (await left()) <= 1);
    ck("60", w, "không có đáp án, transcript hay lời giải trong giờ thi", !(await p.locator(".ie-ev, .ie-explain, .rf-key").count()));
    await p.locator(".rf-ptab").nth(0).click(); await drag2(p, T, 20, 28); await act(p, "note"); await p.locator(".an-pop textarea").pressSequentially("đang gõ dở khi hết giờ"); 
    await p.clock.fastForward(3600 * 1000); await p.waitForURL(/result\.html/); await p.clock.runFor(2000); await p.waitForSelector(".lf-res-actions");
    const h = await p.evaluate((id) => JSON.parse(localStorage.getItem(`ieltsReadingFull:v1:${id}:history`)), PROFILE.id);
    ck("57", w, "hết giờ khi đang gõ ghi chú: chữ đang gõ được lưu", (await items(p)).some((i) => i.note === "đang gõ dở khi hết giờ")); ck("58", w, "tự nộp đúng một lần, đúng giờ", h.length === 1 && h[0].autoSubmitted && h[0].durationSeconds === 3600 && p.posts.filter((x) => x.attemptId === h[0].attemptId || JSON.stringify(x).includes(h[0].attemptId)).length <= 1, [h.length, h[0].durationSeconds, p.posts.length]);
    await done(p, w);
  },
  async LF(b) {
    const w = "Listening Full (luyện tập)", p = await page(b); await p.addInitScript(COUNT); await open.listeningFull(p);
    const { T } = await suite(p, w, { root: Q_ROOT }); await field(p, w, T); await moving(p, w, T);
    const au = () => p.evaluate(() => [...document.querySelectorAll("audio")].map((x) => ({ s: x.dataset.section, t: x.currentTime, paused: x.paused, rate: x.playbackRate, src: x.src })));
    await p.locator(".il-ab-play").first().click(); await wait(p, 900); const a0 = await au(), h1 = await hls(p, "#lf-panel-1"), L0 = await p.evaluate(() => window.__lis.v);
    await p.locator("#lf-tab-3").click(); await option(p, w, "radio", "18"); await option(p, w, "checkbox", "19");
    const T3 = await mark(p, Q_ROOT, "!n.closest('label') && n.textContent.replace(/\\s/g,'').length > 20", "t3"); await drag(p, T3, 0, 9); await color(p, "green"); await drag(p, T3, 10, 18); await note(p, "ghi ở Section 3"); await quick(p, "nghe lại đoạn cuối");
    const it = await items(p), n3 = it.find((i) => i.note === "ghi ở Section 3"), q3 = it.find((i) => i.kind === "quick"), a1 = await au(), pl = (x) => x.filter((y) => !y.paused).map((y) => y.s).join();
    ck("49", w, "audio Section 1, ghi chú ở Section 3: lưu vào Section 3, audio không nhảy", n3.part === "3" && q3.part === "3" && pl(a0) === "1" && pl(a1) === "1" && a1.find((x) => x.s === "1").t > a0.find((x) => x.s === "1").t, [n3 && n3.part, q3 && q3.part, a0, a1]);
    ck("50, 51, 52", w, "audio không dừng, không reset, không thêm trình phát", a0.length === a1.length && a0.every((x, i) => x.src === a1[i].src && x.rate === a1[i].rate));
    for (let i = 0; i < 12; i++) await p.locator(`#lf-tab-${(i % 4) + 1}`).click(); await p.locator("#lf-tab-1").click(); ck("35, 56", w, "chuyển Section rồi quay lại: highlight, ghi chú còn nguyên", (await hls(p, "#lf-panel-1")) === h1 && (await items(p)).length === it.length);
    ck("listener", w, "đổi Section 13 lần: số listener không tăng", (await p.evaluate(() => window.__lis.v)) <= L0); 
    await openPanel(p); await shot(p, "p16-listening-full-bang"); await p.locator(".an-item:has-text('ghi ở Section 3') [data-do=go]").click(); await wait(p, 200); ck("31", w, "Đi tới ghi chú Section 3 từ Section 1, audio vẫn phát Section 1", !(await p.locator("#lf-panel-3").evaluate((n) => n.hidden)) && pl(await au()) === "1" && await visibleAt(p.locator(`${T3} .an-note`).first()));
    await p.waitForTimeout(500); await p.reload(); await open.listeningFull(p); ck("37, 38", w, "tải lại, tiếp tục: đủ dữ liệu", (await items(p)).length === it.length && (await hls(p, "#lf-panel-1")) === h1);
    await p.locator(".lf-submit").click(); await p.locator('dialog [data-value="ok"]').click(); await p.waitForSelector(".rs"); await wait(p, 200); ck("60", w, "bản gửi Google Sheets không chứa ghi chú hay highlight", !/ghi ở|nghe lại đoạn|highlight|annotation/i.test(JSON.stringify(p.posts)));
    await openPanel(p); await p.locator(".an-item:has-text('ghi ở Section 3') [data-do=go]").click(); await p.waitForSelector(".rw-paper"); await wait(p, 300); ck("40, 41", w, "trang chữa: Đi tới mở đúng Section 3, còn highlight, ghi chú", /Section 3/.test(await p.locator(".rw-num").innerText()) && (await p.locator(".rw-paper .an-note").count()) > 0 && (await hls(p, ".rw-paper")) > 0); await shot(p, "p16-listening-full-chua");
    await p.keyboard.press("ArrowRight"); await wait(p, 100); ck("41", w, "phím → vẫn chuyển câu ở trang chữa", !/Câu 21\b/.test(await p.locator(".rw-num").innerText()));
    await open.listeningFull(p); ck("43", w, "làm lại: trống", (await hls(p)) === 0);
    await done(p, w);
  },
  async LFM(b) {
    const w = "Listening Full (thi thử)", p = await page(b); await open.listeningFull(p, "mock"); await p.locator(".lf-gate-go").click(); await wait(p, 900);
    const au = () => p.evaluate(() => [...document.querySelectorAll("audio")].map((x) => ({ s: x.dataset.section, t: x.currentTime, paused: x.paused, rate: x.playbackRate }))); const a0 = await au();
    const { T } = await suite(p, w, { root: Q_ROOT, mock: true }); const a1 = await au(), x0 = a0.find((x) => !x.paused), x1 = a1.find((x) => !x.paused);
    ck("46, 47, 48, 50, 51", w, "audio thi thử chạy liền, tốc độ 1.0x, không có transcript, đáp án", x0 && x1 && x1.s === x0.s && x1.t > x0.t && x1.rate === 1 && !(await p.locator(".rw-line, .il-rkey").count()), [a0, a1]);
    // tới phần kiểm tra 2 phút rồi hết giờ khi đang gõ
    await p.evaluate(() => { const now = Date.now; let add = 0; Date.now = () => now.call(Date) + add; window.__skip = (ms) => { add += ms; }; });
    await p.evaluate((id) => { const k = `ieltsListeningFull:v1:${id}:CAM16-T01:draft`; const d = JSON.parse(localStorage.getItem(k)); window.__d = d; }, PROFILE.id);
    await p.waitForTimeout(500); await p.goto(p.base + "ielts/index.html");
    await p.evaluate((id) => { const k = `ieltsListeningFull:v1:${id}:CAM16-T01:draft`, d = JSON.parse(localStorage.getItem(k)); d.phase = "review"; d.reviewEndsAt = Date.now() + 9000; localStorage.setItem(k, JSON.stringify(d)); }, PROFILE.id);
    await open.listeningFull(p, "mock"); const T2 = await mark(p, Q_ROOT, "n.textContent.replace(/\\s/g,'').length > 30 && !n.closest('label')", "t7"); await drag(p, T2, 20, 27); await act(p, "note"); await p.locator(".an-pop textarea").pressSequentially("gõ dở khi hết giờ nghe"); const open1 = await p.locator(".an-pop:visible").count();
    await p.waitForURL(/result/, { timeout: 15000 }); await p.waitForSelector(".rs"); const h = await p.evaluate((id) => JSON.parse(localStorage.getItem(`ieltsListeningFull:v1:${id}:history`)), PROFILE.id);
    ck("57, 58", w, "hết giờ khi đang gõ: lưu chữ, đóng ô, tự nộp đúng một lần", open1 === 1 && (await items(p)).some((i) => i.note === "gõ dở khi hết giờ nghe") && h.length === 1 && h[0].autoSubmitted === true, [h.length, open1]);
    await done(p, w);
  },
  async RM(b) {   // Passage lẻ, thi thử, hết giờ khi đang ghi
    const w = "Reading P1 (thi thử)", p = await page(b); await p.clock.install({ time: new Date("2026-03-01T08:00:00Z") }); await open.reading(p, "P1", "mock"); await p.clock.runFor(1000);
    const { T } = await suiteMock(p, w, PASS_ROOT); await drag2(p, T, 20, 28); await act(p, "note"); await p.locator(".an-pop textarea").pressSequentially("chưa kịp lưu"); await p.clock.fastForward(3600 * 1000); await p.clock.runFor(1500); await p.waitForSelector(".ie-rtabs");
    const n = await p.evaluate(() => Object.keys(localStorage).filter((k) => /:attempt:/.test(k)).length); ck("57, 58", w, "hết giờ khi đang gõ: lưu chữ, tự nộp đúng một lần, ô ghi chú đóng", (await items(p)).some((i) => i.note === "chưa kịp lưu") && n === 1 && !(await p.locator(".an-pop:visible").count())); await done(p, w);
  },
  async data(b) {
    const w = "Lưu trữ";
    // dữ liệu cũ
    const fs = require("fs"), path = require("path"), R = path.resolve(__dirname, "../../ielts"), L = JSON.parse(fs.readFileSync(path.join(R, "reading-p2/data/reading/passage-2", JSON.parse(fs.readFileSync(R + "/reading-p2/data/reading/passage-2/index.json")).lessons.find((l) => l.id === LESSONS.P2[1]).file)));
    const key = `ttb:ielts:v2:draft:${PROFILE.id}:${encodeURIComponent(PROFILE.classCode)}:${L.id}:r${L.revision}:practice`, P0 = L.paragraphs[0].id;
    const old = { [key]: { v: 2, attemptId: "a-cu", profileId: PROFILE.id, name: PROFILE.name, classCode: PROFILE.classCode, lessonId: L.id, revision: L.revision, mode: "practice", startedAt: "2026-01-01T00:00:00Z", deadline: null, elapsedMs: 5000, runningSince: null, paused: false, lastSavedAt: Date.now(), answers: {}, flags: {},
      highlights: [{ id: "h1", pid: P0, start: 3, end: 15, color: "yellow", note: "ghi chú cũ" }, { id: "h2", pid: P0, start: 20, end: 30, color: "blue", note: "" }, { id: "h3", pid: P0, start: 5, end: 99999, color: "blue", note: "" }, { id: "h4", pid: "khong-co", start: 0, end: 3, color: "blue" }], scroll: {}, tab: "passage" } };
    let p = await page(b, { storage: old }); await open.reading(p, "P2");
    ck("39", w, "highlight và ghi chú cũ của Reading hiện đúng chữ, mục hỏng bị bỏ qua", (await p.locator('.an-m[data-an-hl="h1"]').allInnerTexts()).join("") === L.paragraphs[0].text.slice(3, 15) && (await p.locator('.an-m[data-an-hl="h2"]').innerText()) === L.paragraphs[0].text.slice(20, 30) && (await p.locator(".an-dot").count()) === 1 && !(await p.locator('[data-an-hl="h3"]').count()));
    await drag(p, ".ie-para-text", 40, 46); await color(p, "green"); await wait(p, 400); const d = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key); ck("39", w, "trường highlights cũ trong bản nháp vẫn được giữ và cập nhật", d.highlights.length === 4 && d.highlights.some((h) => h.note === "ghi chú cũ") && d.attemptId === "a-cu", d.highlights);
    // dữ liệu hỏng, đề đổi chữ
    await p.evaluate((ns) => { const k = Object.keys(localStorage).find((x) => x.startsWith(ns)), r = JSON.parse(localStorage.getItem(k)); r.items.push(null, { id: 1 }, { id: "x", kind: "hl", updatedAt: "2026", ranges: [{ t: "p:x", a: 5, b: 2, x: "" }] }, { ...r.items[0], id: "sai", ranges: [{ ...r.items[0].ranges[0], a: 50, b: 62 }] }); localStorage.setItem(k, JSON.stringify(r)); }, NS); await p.reload(); await p.waitForSelector(".ie-qnav");
    ck("39", w, "bản ghi hỏng hoặc không khớp chữ: không sập, không tô nhầm chỗ", !(await p.locator('[data-an-hl="sai"]').count()) && (await p.locator('[data-an-hl="h2"]').count()) === 1);
    // học sinh khác, lớp khác
    await p.evaluate(() => { const l = JSON.parse(localStorage.getItem("ttb:ielts:v2:profiles")); l.push({ id: "hs-khac", name: "Bạn Khác", classCode: "IELTS K2" }); localStorage.setItem("ttb:ielts:v2:profiles", JSON.stringify(l)); localStorage.setItem("ttb:ielts:v2:active-profile", '"hs-khac"'); });
    await open.reading(p, "P2"); ck("44", w, "học sinh khác trên cùng máy: không thấy gì của người trước", (await hls(p)) === 0 && /\(0\)/.test(await p.locator(".an-open").innerText()));
    await open.reading(p, "P1"); ck("45", w, "bài khác: trống", (await hls(p)) === 0); await done(p, w);
    // hai thẻ cùng bài
    p = await page(b); await open.reading(p, "P2"); const q = await p.context().newPage(); await q.goto(p.url()); await q.waitForSelector(".ie-qnav");
    await drag(p, ".ie-para-text", 0, 8); await color(p); await wait(q, 200); const sync = await hls(q); await drag(q, ".ie-para-text", 20, 28); await color(q, "blue"); await drag(p, ".ie-para-text", 40, 48); await color(p, "green"); await wait(p, 200);
    ck("35", w, "hai thẻ cùng bài: không ghi đè nhau", sync === 1 && (await items(p)).length === 3 && (await hls(q)) === 3, [sync, (await items(p)).length, await hls(q)]);
    // đóng trang khi đang gõ
    await drag(p, ".ie-para-text", 60, 70); await act(p, "note"); await p.keyboard.insertText("gõ rồi đóng thẻ"); await p.reload(); await p.waitForSelector(".ie-qnav"); ck("38", w, "đóng trang khi đang gõ: chữ được giữ thành ghi chú", (await items(p)).some((i) => i.note === "gõ rồi đóng thẻ")); await p.context().close();
    // hết dung lượng
    p = await page(b); await open.reading(p, "P2"); await p.evaluate((ns) => { const s = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.startsWith(ns)) throw new DOMException("x", "QuotaExceededError"); return s.call(this, k, v); }; }, NS);
    await drag(p, ".ie-para-text", 0, 8); await color(p); const t = await p.locator(".ie-toast").innerText(); await p.locator(".ie-submit").click(); await p.locator('dialog [data-value="submit"]').click(); await p.waitForSelector(".ie-rtabs");
    ck("40", w, "bộ nhớ từ chối lưu: báo ngắn gọn, vẫn nộp được, vẫn thấy highlight ngay sau khi nộp", /Không lưu được/.test(t) && (await hls(p, ".ie-pane-passage")) === 1, t); await done(p, w);
  },
  // so điểm, lịch sử, bản gửi với mã cũ: cùng đáp án, bản mới có thêm highlight + ghi chú
  async parity(b) {
    if (!process.env.OLD) return;
    const strip = (o) => JSON.stringify(o, (k, v) => (["attemptId", "submissionId", "startedAt", "submittedAt", "durationSec", "durationSeconds", "passageSeconds", "sentAt", "clientSentAt", "queuedAt", "updatedAt", "highlights", "notes", "sentAtClient", "timestamp", "time"].includes(k) ? undefined : v));
    const hist = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => /:attempt:|:history$/.test(k)).sort().map((k) => [k.replace(/:[^:]*$/, ""), JSON.parse(localStorage.getItem(k))]));
    const fill = (p) => p.evaluate(() => { const L = "A,B,C,D,TRUE,FALSE".split(","); let i = 0; for (const x of document.querySelectorAll(".ie-app input, .rf-app input, .il-exam input, .ie-app select, .rf-app select, .il-exam select")) { i++; if (x.closest("header, .ls-player, .an-ui")) continue; if (x.type === "text") { x.value = L[i % 4] + " test"; x.dispatchEvent(new Event("input", { bubbles: true })); } else if (x.tagName === "SELECT") { x.value = x.options[1 + (i % (x.options.length - 1))].value; x.dispatchEvent(new Event("change", { bubbles: true })); } else if (x.type === "radio" && i % 3 === 0 && !x.disabled) x.click(); } });
    const cases = [["Reading P2", (p) => open.reading(p, "P2"), ".ie-submit", "submit", ".ie-rtabs"], ["Reading Full", (p) => open.readingFull(p), ".rf-submit", "ok", ".lf-res-actions"], ["Listening S2", (p) => open.listening(p, "S2"), ".il-submit", "ok", ".rs"], ["Listening Full", (p) => open.listeningFull(p), ".lf-submit", "ok", ".rs"]];
    await Promise.all(cases.map(async ([w, go, btn, val, end]) => {
      const out = [];
      for (const oldCode of [true, false]) {
        const p = await page(b, { old: oldCode }); await go(p); await fill(p);
        if (!oldCode) { const T = await mark(p, PASS_ROOT + ", " + Q_ROOT, "n.textContent.replace(/\\s/g,'').length > 40 && !n.closest('label')", "t"); await drag(p, T, 0, 9); await color(p); await drag(p, T, 12, 22); await note(p, "RIÊNG-TƯ"); await quick(p, "RIÊNG-TƯ 2"); }
        await p.locator(btn).click(); await p.locator(`dialog [data-value="${val}"]`).click(); await p.waitForSelector(end); await wait(p, 1200);
        out.push([strip(await hist(p)), strip(p.posts), p.posts.length, JSON.stringify(p.posts)]); await p.context().close();
      }
      ck("59", w, "điểm, band, lịch sử giống hệt mã cũ", out[0][0] === out[1][0] && out[0][0].length > 300, out.map((x) => x[0].slice(0, 900)));
      ck("60", w, `bản gửi giống hệt mã cũ (${out[1][2]} bản), không có ghi chú`, out[0][1] === out[1][1] && !/RIÊNG/.test(out[1][3]), out.map((x) => x[1].slice(0, 900)));
    }));
  },
  async sizes(b, only) {
    const V = [[360, 800, 1], [390, 844, 1], [414, 896, 1], [768, 1024, 1], [1024, 768, 0], [1280, 720, 0], [1366, 768, 0], [1440, 900, 0], [1920, 1080, 0], [1093, 614, 0, "zoom 125%"], [911, 512, 0, "zoom 150%"]];
    const S = [["Reading P2", (p) => open.reading(p, "P2"), ".ie-submit"], ["Reading Full", (p) => open.readingFull(p), ".rf-submit"], ["Listening S2", (p) => open.listening(p, "S2"), ".il-submit"], ["Listening Full", (p) => open.listeningFull(p), ".lf-submit"]];
    for (const [nm, go, sub] of only ? [S[only - 1]] : S) await Promise.all([V.slice(0, 4), V.slice(4, 8), V.slice(8)].map(async (chunk) => { for (const [W, H, touch, z] of chunk) {
      const w = `${nm} ${W}×${H}${z ? " (" + z + ")" : ""}`, p = await page(b, { vp: [W, H], touch: !!touch }); await go(p);
      const T = await mark(p, PASS_ROOT + ", " + Q_ROOT, "n.textContent.replace(/\\s/g,'').length > 40 && !n.closest('label')", "t1");
      ck("rsp", w, "không cuộn ngang, thấy nút Ghi chú và Nộp bài", (await overflowX(p)) <= 0 && await visibleAt(p.locator(".an-open:visible").first()) && await visibleAt(p.locator(sub)), await overflowX(p));
      if (touch) await touchSel(p, T, 2, 16); else await drag(p, T, 2, 16);
      const g = await p.evaluate(() => { const t = [...document.querySelectorAll(".an-toolbar")].filter((x) => getComputedStyle(x).display !== "none"); if (t.length !== 1) return t.length; const a = t[0].getBoundingClientRect(), s = getSelection().getRangeAt(0).getBoundingClientRect(), n = document.querySelector(".ie-qnav, .rf-sheet, .ls-bottom"), nb = n && n.getBoundingClientRect(); return { in: a.left >= 0 && a.right <= innerWidth && a.top >= 0 && a.bottom <= innerHeight, over: a.bottom > s.top && a.top < s.bottom && a.right > s.left && a.left < s.right, nav: !!nb && nb.top > innerHeight / 2 && a.bottom > nb.top + 1, h: a.height, tran: Math.max(0, ...[...t[0].querySelectorAll('button')].map((x) => x.getBoundingClientRect().right - a.right + 2)) }; });
      ck("rsp", w, "một toolbar, trong màn hình, không che chữ chọn, không đè thanh số câu", g.in && !g.over && !g.nav && !g.tran, g);
      if (W === 390) await shot(p, "p16-dt-toolbar-" + nm.replace(/\s/g, ""));
      const sc0 = await p.evaluate(() => [...document.querySelectorAll(".ie-pane, .rf-pane, .ls-main")].map((n) => n.scrollTop).join());
      await act(p, "note"); await p.waitForSelector(".an-pop textarea"); const f = await p.evaluate(() => { const t = document.querySelector(".an-pop textarea"), s = document.querySelector(".an-pop .an-pri").getBoundingClientRect(), r = document.querySelector(".an-pop").getBoundingClientRect(); return { fs: parseFloat(getComputedStyle(t).fontSize), ok: s.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && r.top >= 0 }; });
      if (W === 390) await shot(p, "p16-dt-ghichu-" + nm.replace(/\s/g, ""));
      await p.keyboard.insertText("ghi chú thử"); await p.locator(".an-pop .an-pri").click(); await wait(p, 60);
      ck("rsp", w, "ô ghi chú ≥ 16px, nút Lưu không bị che, giữ vị trí cuộn", f.fs >= 16 && f.ok && sc0 === await p.evaluate(() => [...document.querySelectorAll(".ie-pane, .rf-pane, .ls-main")].map((n) => n.scrollTop).join()), f);
      await openPanel(p); const pn = await p.evaluate((s) => { const a = document.querySelector(".an-panel").getBoundingClientRect(), b2 = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length).getBoundingClientRect(); return { w: a.width, in: a.left >= 0 && a.right <= innerWidth + 1 && a.bottom <= innerHeight + 1, cover: a.right > b2.left && a.left < b2.right && a.bottom > b2.top && a.top < b2.bottom }; }, sub);
      ck("rsp", w, "bảng ghi chú trong màn hình, không che nút Nộp bài", pn.in && !pn.cover && (W > 640 ? pn.w >= 320 && pn.w <= 380 : pn.w === W), pn); if ([390, 768, 1366].includes(W)) await shot(p, `p16-bang-${W}-` + nm.replace(/\s/g, ""));
      await p.locator(".an-item [data-do=go]").first().click(); await wait(p, 150); if (W < 420) { await drag(p, T, 2, 16); await wait(p, 300); await color(p); await p.locator(`${T} .an-hl`).first().click(); await wait(p, 80); const m = await p.evaluate(() => { const t = document.querySelector(".an-toolbar"), a = t.getBoundingClientRect(); return [a.left, a.right, ...[...t.querySelectorAll("button")].map((x) => x.getBoundingClientRect().right)]; }); ck("rsp", w, "menu của đoạn đã tô vừa màn hình", m[0] >= 0 && m[1] <= W && m.slice(2).every((x) => x <= m[1]), m); if (W === 360) await shot(p, "p16-dt-menu-" + nm.replace(/\s/g, "")); await act(p, "close"); }
      ck("rsp", w, "Đi tới: đích không bị thanh dính che", await p.locator(`${T} .an-note`).first().evaluate((n) => { const r = n.getClientRects()[0], e = document.elementFromPoint(r.left + 2, r.top + r.height / 2); return !!e && (n.contains(e) || e.contains(n)); }));
      ck("rsp", w, "không có lỗi console", !p.errs.length, p.errs); await p.context().close();
    } }));
  },
  async touch(b) {   // giả lập chạm: giữ để chọn, kéo tay nắm, không chọn đáp án
    const w = "Cảm ứng (giả lập)", p = await page(b, { vp: [390, 844], touch: true }); await open.listening(p, "S2");
    const T = await mark(p, Q_ROOT, "n.textContent.replace(/\\s/g,'').length > 40 && !n.closest('label')", "t1"); await touchSel(p, T, 0, 5); const one = await shown(p); await touchSel(p, T, 0, 18, true); ck("rsp", w, "kéo dài vùng chọn: toolbar vẫn mở", one === 1 && (await shown(p)) === 1);
    await p.locator(`${TB} [data-color="green"]`).tap(); await wait(p, 100); const it = await items(p); ck("rsp", w, "chạm chọn màu: tô đúng cả vùng đã kéo", it.length === 1 && it[0].ranges[0].b - it[0].ranges[0].a === 18 && (await shown(p)) === 0, it);
    await wait(p, 500); ck("rsp", w, "toolbar không tự hiện lại", (await shown(p)) === 0);
    const c = p.locator(".il-opt").first(); await c.tap(); ck("rsp", w, "chạm bình thường vẫn chọn đáp án", await c.locator("input").isChecked()); await p.locator(`${T} .an-hl`).first().tap(); await wait(p, 80); ck("rsp", w, "chạm vào đoạn đã tô mở menu", (await shown(p)) === 1); await act(p, "note"); await p.waitForSelector(".an-pop textarea"); await p.setViewportSize({ width: 390, height: 480 }); await wait(p, 250);
    const kb = await p.evaluate(() => { const t = document.querySelector(".an-pop textarea").getBoundingClientRect(), s = document.querySelector(".an-pop .an-pri").getBoundingClientRect(); return [t.top, t.height, s.bottom, innerHeight]; }); ck("rsp", w, "vùng nhìn còn 480px như khi bàn phím mở: ô nhập và nút Lưu vẫn thấy", kb[0] >= 0 && kb[1] >= 60 && kb[2] <= kb[3], kb); await done(p, w);
  },
  /** Mọi đề trong kho: mã data-an không trùng trong một phần, phần tô được có chữ, màn làm và màn xem lại cùng một chuỗi. */
  async all(b) {
    const p = await page(b); await p.goto(p.base + "ielts/index.html");
    const r = await p.evaluate(async (base) => {
      const V = "?v=20261222h", U = await import(base + "ielts/js/annotations/annotation-utils.js" + V), Q = await import(base + "ielts/listening/js/question-renderer.js" + V), R = await import(base + "ielts/js/renderers.js" + V), C = await import(base + "ielts/js/catalog.js?v=20261222p1"), PV = await import(base + "ielts/js/passage-view.js" + V);
      const bad = []; let nL = 0, nR = 0, targets = 0; const host = document.createElement("div"); document.body.append(host);
      const read = (root) => { const m = new Map(); for (const t of root.querySelectorAll("[data-an]")) { const k = t.dataset.an; if (m.has(k)) return "trùng mã " + k; if (t.parentElement.closest("[data-an]")) return "lồng nhau " + k; m.set(k, U.mapOf(t).text); } return m; };
      for (let s = 1; s <= 4; s++) { const dir = `${base}ielts/data/ielts-listening/section-${s}/`, ix = await (await fetch(dir + "index.json")).json(); for (const t of ix.tests) {
        const q = await (await fetch(dir + t.questionsPath)).json(); const A = read(Q.renderTest(q, { mode: "practice", baseUrl: dir + t.questionsPath, responses: {} }).el), B = read(Q.renderTest(q, { mode: "review", baseUrl: dir + t.questionsPath, responses: {}, review: { stateOf: () => "wrong", keyOf: () => ["A"] } }).el);
        if (typeof A === "string" || typeof B === "string") bad.push([t.id, A, B]); else { targets += A.size; for (const [k, x] of A) if (B.get(k) !== x) bad.push([t.id, k, x, B.get(k)]); for (const g of q.groups) for (const it of g.questions) if (!/image/.test(JSON.stringify(g.blocks || "")) && ![...A.keys()].some((k) => k.startsWith(it.id) || k.startsWith(g.id))) bad.push([t.id, "câu không tô được", it.number]); } nL++; } }
      for (const ps of ["passage-1", "passage-2", "passage-3"]) { const L = await C.loadPassage(ps); for (const m of L.lessons) { const { lesson } = await C.loadLesson(ps, m.id); const d = document.createElement("div"); host.replaceChildren(d); d.append(...R.renderGroups(lesson, { answers: {}, flags: {}, onAnswer() {}, onFlag() {} })); const A = read(d); const e = document.createElement("div"); host.append(e); new PV.PassageView(e, lesson); const B = read(e); if (typeof A === "string" || typeof B === "string") bad.push([m.id, A, B]); else { targets += A.size + B.size; for (const pg of lesson.paragraphs) if (B.get("p:" + pg.id) !== pg.text) bad.push([m.id, pg.id]); for (const g of lesson.questionGroups) for (const q of g.questions) if (![...A.keys()].some((k) => k.startsWith(q.id) || k.startsWith(g.id + "/o") || k.startsWith(g.id + "/stem"))) bad.push([m.id, "câu", q.number]); } nR++; } }
      return { bad: bad.slice(0, 12), n: bad.length, nL, nR, targets };
    }, p.base);
    ck("kho đề", "Toàn bộ đề", `${r.nL} bài Listening, ${r.nR} bài Reading: ${r.targets} mẩu chữ có mã riêng, màn làm bài và xem lại khớp nhau`, r.n === 0 && r.nL === 80 && r.nR > 40, r); await p.context().close();
  },
};
const allSizes = JOBS.sizes; delete JOBS.sizes; for (const i of [1, 2, 3, 4]) JOBS["sizes" + i] = (b) => allSizes(b, i);
/** Chọn chữ kiểu cảm ứng: hệ điều hành đặt vùng chọn, trang chỉ nhận selectionchange. */
async function touchSel(p, sel, a, b, extend) {
  const s = await spot(p, sel, a, b, extend ? "nearest" : "center");
  await p.evaluate(([q, x, y]) => { const n = document.querySelector(q), w = document.createTreeWalker(n, 4), at = []; let t; while ((t = w.nextNode())) if (!t.parentElement.closest("input,select,button,.ie-blank-num,.ie-qnum,.il-qnum,.il-warn")) for (let i = 0; i < t.data.length; i++) if (/\S/.test(t.data[i])) at.push([t, i]); const g = getSelection(); g.setBaseAndExtent(at[x][0], at[x][1], at[y - 1][0], at[y - 1][1] + 1); }, [sel, a, b]); await wait(p, 420); return s;
}
/** Với đồng hồ giả lập: tự đẩy thời gian để các bước chờ của trang chạy. */
async function drag2(p, sel, a, b) { const s = await spot(p, sel, a, b); await p.mouse.move(s.x1, s.y1); await p.mouse.down(); await p.mouse.move(s.x2, s.y2, { steps: 6 }); await p.mouse.up(); await p.clock.runFor(300); return s; }
async function suiteMock(p, w, root) {
  const T = await mark(p, root, "n.textContent.replace(/\\s/g,'').length > 45 && !n.closest('label')", "t1"); ck("01", w, "toolbar ẩn khi mở bài", (await shown(p)) === 0 && (await tb(p)).length === 1);
  await drag2(p, T, 0, 10); const on = await shown(p); await color(p); await p.clock.runFor(300); ck("02, 05", w, "bôi đen, chọn màu vàng: tô và đóng toolbar", on === 1 && (await shown(p)) === 0 && (await hls(p, T)) === 1 && (await p.locator(`${TB} .an-sw`).count()) === 1);
  await drag2(p, T, 0, 14); await p.keyboard.press("Escape"); await p.clock.runFor(500); ck("08, 21", w, "Escape đóng, không tự hiện lại", (await shown(p)) === 0); await drag2(p, T, 2, 5); await act(p, "erase"); ck("14", w, "tẩy một phần", (await items(p)).length === 2);
  return { T };
}
run("Prompt 16 – Highlight & Ghi chú", async (b) => {
  const pick = process.argv.slice(2), names = Object.keys(JOBS).filter((k) => !pick.length || pick.includes(k));
  const next = async () => { for (let k = names.shift(); k; k = names.shift()) await JOBS[k](b).catch((e) => ck("chạy", "nhóm " + k, "chạy hết kịch bản", false, e.message.slice(0, 500))); };
  await Promise.all(Array.from({ length: Number(process.env.SONG_SONG) || 3 }, next));
  if (process.env.OUT) require("fs").writeFileSync(process.env.OUT, JSON.stringify(rowsOut));
});
