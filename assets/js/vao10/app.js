// Khóa Ôn thi vào 10: hai mục Luyện theo chuyên đề và Luyện đề. Mọi dữ liệu đọc và ghi qua các hàm hp10_* trên Supabase.
import { LMS, TYPES, typeName, isGroup, h, btn, pick, bar, num, point, clock, spent, when } from "./kit.js?v=20261225a";
import { runner, leave } from "./run.js?v=20261229a";
import { paper } from "./paper.js?v=20261225a";
const root = document.getElementById("vao10"), rpc = (f, a) => LMS.rpc("hp10_" + f, a), go = (x) => { if (location.hash === "#" + x) draw(); else location.hash = x; };
const view = { set: "all", status: "all", topic: {} }; let turn = 0, flash = "", ticker = null, live = null;
const focus = (on) => document.body.classList.toggle("tn-focus", on);
const put = (...n) => { root.replaceChildren(...n.flat().filter(Boolean)); root.removeAttribute("aria-busy"); };
const banner = () => { const t = flash; flash = ""; return t ? h("p", { class: "alert alert-ok", role: "status" }, t) : null; };
const err = (e) => h("div", { class: "card", role: "alert" }, h("h2", {}, e.code === "42501" ? "Chưa mở được" : e.network ? "Mất kết nối" : "Chưa tải được dữ liệu"), h("p", {}, e.message, e.network ? " Kiểm tra mạng rồi bấm Thử lại." : ""), h("div", { class: "btn-row" }, btn("Thử lại", draw), h("a", { class: "btn btn-ghost", href: "hoc-tap.html" }, "Về góc học tập")));
/** Bấm nút gọi máy chủ: khóa nút, báo lỗi bằng hộp thoại, có nút thử lại đúng việc vừa hỏng. */
const act = (label, fn, cls) => { const b = btn(label, async () => { b.disabled = true; try { await fn(); } catch (e) { LMS.notice("Chưa làm được", e.message, [["Thử lại", () => b.click()], ["Đóng", null]]); } finally { b.disabled = false; } }, cls); return b; };
/** Admin và giáo viên được làm thử hay không: máy chủ quyết định. Máy chủ chưa có hàm này thì coi như không. */
let trying = null; const canTry = (o) => !o.staff ? Promise.resolve(false) : (trying ||= rpc("try_open").catch((e) => { if (e.network) trying = null; return false; }));
const live_ = (d) => { live = d; focus(true); put(runner(d, { done: (id, msg) => { live = null; flash = msg; go("ket-qua/" + id); }, back: () => { live = null; go(d.kind === "exam" ? "de" : d.task ? "bai/" + d.task : "chuyen-de/" + d.type); } })); scrollTo(0, 0); };
const openRun = (d) => { if (d.done) return go("ket-qua/" + d.id); live = d; go("lam/" + d.id); };

// ---------- Đầu trang khóa ----------
function head(o) {
  const ready = o.exams.filter((e) => e.ready), did = ready.filter((e) => e.n).length, t = Object.values(o.topics), av = t.reduce((a, x) => a + x.available, 0), done = t.reduce((a, x) => a + x.done, 0), best = Math.max(...o.exams.map((e) => e.best ?? -1));
  clearInterval(ticker); let act_ = null;
  if (o.active) {
    const skew = Date.parse(o.active.now) - Date.now(), c = h("b", {}), tick = () => { const s = (Date.parse(o.active.deadline) - skew - Date.now()) / 1000; c.textContent = clock(s); if (s <= -11) { clearInterval(ticker); draw(); } }; tick(); ticker = setInterval(tick, 500);
    act_ = h("div", { class: "v-live", role: "status" }, h("p", {}, h("strong", {}, "Em đang thi " + o.active.label), " Còn ", c), act("Làm tiếp", async () => openRun({ ...(await rpc("resume", { p_id: o.active.id })), id: o.active.id })));
  }
  const stat = (t, v) => h("div", {}, h("dt", {}, t), h("dd", {}, v));
  return [banner(), h("section", { class: "v-hero", "aria-labelledby": "v-h1" }, h("div", {}, h("h1", { id: "v-h1" }, "Ôn thi vào 10 Hải Phòng"), h("p", {}, "Luyện từng dạng câu hỏi rồi làm trọn đề 60 phút.")),
    o.staff ? h("p", { class: "v-role" }, h("span", { class: "v-chip" }, LMS.me.admin ? "Quản trị viên" : "Giáo viên"), h("a", { href: "quan-ly.html#vao10" }, "Quản lý đề và báo cáo"))
      : h("dl", {}, stat("Đề đã làm", `${did}/${ready.length}`), stat("Câu đã luyện", `${done}/${av}`), best >= 0 ? stat("Điểm cao nhất", point(best)) : null)), act_];
}

// ---------- Bài chuyên đề thầy giao ----------
const dueOf = (t) => (t.due_at ? (Date.parse(t.due_at) < Date.now() ? "Quá hạn " : "Hạn nộp ") + when(t.due_at) : "Không đặt hạn");
function given(o) {
  const l = (o.tasks || []).filter((t) => !t.n && (t.open || t.session)); if (!l.length) return null;
  return h("section", { class: "v-given", "aria-labelledby": "v-g" }, h("h2", { id: "v-g" }, `Bài thầy giao (${l.length})`), h("ul", { class: "v-lots" }, l.map((t) => h("li", {}, h("div", {}, h("strong", {}, t.title), h("span", { class: "v-sub" }, `${t.assignment}. ${t.total} câu. ${dueOf(t)}`)), t.session ? bar(t.answered, t.total, "Đã làm") : null, h("a", { class: "btn" + (t.session ? "" : " btn-outline"), href: "#bai/" + t.id, "aria-label": `${t.session ? "Làm tiếp" : "Làm bài"}: ${t.title}` }, t.session ? "Làm tiếp" : "Làm bài")))));
}
async function task(id, mine) {
  const o = await rpc("overview"); if (mine !== turn) return; const l = (o.tasks || []).filter((t) => t.id === id), t = l.find((x) => x.open && !x.n) || l.find((x) => x.open || x.session) || l[0], on = t && (t.open || t.session), begin = async () => openRun(await rpc("task", { p_exercise: id }));
  put(banner(), h("a", { class: "v-back", href: "hoc-tap.html#bai-tap" }, "Bài tập thầy giao"), !t ? h("p", { class: "v-empty" }, o.staff ? "Trang này dành cho học sinh được giao bài. Thầy cô xem câu hỏi ở mục Luyện theo chuyên đề." : "Bài này không còn được giao. Em xem lại bài đã nộp ở mục Kết quả trong Góc học tập.") : h("div", { class: "card v-intro" }, h("h1", {}, t.title), h("span", { class: "v-chip is-" + (t.session ? "live" : t.n ? "done" : "new") }, t.session ? "Đang làm" : t.n ? "Đã nộp" : "Chưa làm"),
    h("ul", {}, h("li", {}, `Nhiệm vụ: ${t.assignment}. ${dueOf(t)}${t.due_at && t.allow_late ? ", có nhận nộp muộn" : ""}.`), h("li", {}, `${t.total} câu trắc nghiệm, không giới hạn thời gian.${t.max_attempts ? ` Tối đa ${t.max_attempts} lần làm.` : ""}`), h("li", {}, "Bài tự lưu. Tải lại trang hoặc đổi máy vẫn làm tiếp được. Nộp rồi thì điểm được gửi cho thầy.")), t.note ? h("p", {}, "Thầy nhắn: " + t.note) : null,
    t.n ? h("p", { class: "v-sub" }, `Em đã nộp ${t.n} lần, cao nhất ${num(t.best)}/${t.total} câu đúng.`) : null, on ? null : h("p", {}, t.n ? "Em đã dùng hết số lần làm hoặc bài đã hết hạn." : "Bài đã hết hạn nộp."), h("div", { class: "btn-row" }, on ? act(t.session ? "Làm tiếp" : t.n ? "Làm lại" : "Bắt đầu làm bài", begin) : null, t.last_id ? h("a", { class: "btn btn-outline", href: "#ket-qua/" + t.last_id }, "Xem bài đã nộp") : null)));
}

// ---------- 1. Luyện theo chuyên đề ----------
function topics(o, tryIt) {
  const card = ([t, name]) => {
    const x = o.topics[t]; if (!x) return null;
    return h("a", { class: "v-card", href: "#chuyen-de/" + t }, h("h3", {}, name), h("p", {}, `${x.available} câu${isGroup(t) ? `, ${x.lots} văn bản` : `, ${x.lots} lượt`}`), o.staff ? null : bar(x.done, x.available, `Đã luyện ${name}`), o.staff ? null : h("p", { class: "v-sub" }, `Đã luyện ${x.done}/${x.available}`, x.wrong ? `, còn ${x.wrong} câu sai` : ""), x.resume ? h("span", { class: "v-chip is-live" }, `Đang làm dở ${x.resume.answered}/${x.resume.total}`) : null, h("span", { class: "v-go" }, !o.staff ? "Vào luyện tập" : tryIt ? "Làm thử" : "Xem các lượt"));
  };
  return h("section", { "aria-labelledby": "v-t" }, h("h2", { id: "v-t", class: "v-sr" }, "Luyện theo chuyên đề"), o.practice ? h("div", { class: "v-cards" }, TYPES.map(card)) : h("p", { class: "v-empty" }, "Thầy chưa mở phần luyện theo chuyên đề."));
}
async function topic(type, mine) {
  const s = view.topic[type] ||= { filter: "all" }, [o, d] = await Promise.all([rpc("overview"), rpc("topic", { p_type: type, p_filter: s.filter })]); if (mine !== turn) return; const tryIt = await canTry(o); if (mine !== turn) return; const x = o.topics[type]; if (!x) return put(h("a", { class: "v-back", href: "#chuyen-de" }, "Tất cả chuyên đề"), h("h1", {}, typeName(type)), h("p", { class: "v-empty" }, "Dạng này chưa có câu hỏi.")); const start = (a) => async () => openRun(await rpc("practice", { p_type: type, ...a }));
  const list = h("ul", { class: "v-lots" }), more = h("div", { class: "btn-row" }), row = (l) => h("li", {}, h("div", {}, h("strong", {}, isGroup(type) ? l.label : "Lượt " + l.lot), h("span", { class: "v-sub" }, `${l.n} câu`, l.done ? `, đã làm ${l.done}` : "", l.wrong ? `, sai ${l.wrong}` : "")), o.staff ? null : bar(l.done, l.n, "Đã làm"), o.staff ? (tryIt ? h("a", { class: "btn btn-outline", href: `#thu/chuyen-de/${type}/${l.lot}`, "aria-label": `Làm thử ${isGroup(type) ? l.label : "lượt " + l.lot}` }, "Làm thử") : null) : act(l.session ? "Làm tiếp" : l.done >= l.n ? "Làm lại" : "Làm bài", start({ p_lot: l.lot }), l.session ? "" : "btn-outline"));
  let shown = 0; const add = (r) => { shown += r.lots.length; list.append(...r.lots.map(row)); more.replaceChildren(...(shown < r.total ? [act(`Xem thêm (còn ${r.total - shown})`, async () => add(await rpc("topic", { p_type: type, p_filter: s.filter, p_offset: shown })), "btn-ghost")] : [])); }; add(d);
  put(banner(), h("a", { class: "v-back", href: "#chuyen-de" }, "Tất cả chuyên đề"), h("h1", {}, typeName(type)), h("p", {}, `${x.available} câu dùng được trên ${x.total} câu của dạng này.`, x.available < x.total ? " Câu còn lại đang rà soát." : ""),
    o.staff ? null : h("div", { class: "v-panel" }, bar(x.done, x.available, "Tiến độ"), h("p", { class: "v-sub" }, `Đã luyện ${x.done}/${x.available}, còn ${x.wrong} câu sai. Điểm luyện không tính vào điểm thi.`), h("div", { class: "btn-row" }, x.resume ? act(`Tiếp tục (${x.resume.answered}/${x.resume.total})`, async () => openRun({ ...(await rpc("resume", { p_id: x.resume.id })), id: x.resume.id })) : null, x.done < x.available ? act("Luyện câu chưa làm", start({ p_filter: "new" }), x.resume ? "btn-outline" : "") : null, x.wrong ? act("Làm lại câu sai", start({ p_filter: "wrong" }), "btn-outline") : null)),
    o.staff ? null : pick("Lọc lượt luyện", [["all", "Tất cả"], ["new", "Chưa làm"], ["wrong", "Có câu sai"]], s.filter, (v) => { s.filter = v; draw(); }), d.total ? list : h("p", { class: "v-empty" }, s.filter === "wrong" ? "Em không còn câu sai nào ở dạng này." : s.filter === "new" ? "Em đã làm hết các lượt ở dạng này." : "Dạng này chưa có lượt luyện nào mở."), more,
    d.runs.length ? h("section", {}, h("h2", {}, "Lượt đã chấm gần đây"), h("ul", { class: "v-runs" }, d.runs.map((r) => h("li", {}, h("a", { href: "#ket-qua/" + r.id }, r.filter === "task" ? `Lượt ${r.lot}, bài thầy giao` : r.lot ? "Lượt " + r.lot : r.filter === "wrong" ? "Câu sai" : "Câu chưa làm"), h("span", {}, `${r.correct}/${r.total} (${Math.round((r.correct / r.total) * 100)}%)`), h("span", { class: "v-sub" }, when(r.submitted_at)))))) : null);
}

// ---------- 2. Luyện đề ----------
const stateOf = (o, e) => (o.active && o.active.exercise_id === e.id ? "live" : !e.ready ? "review" : !e.open ? "closed" : e.n ? "done" : "new");
const STATE = { live: "Đang làm", review: "Đang rà soát", closed: "Chưa mở", done: "Đã làm", new: "Chưa làm" };
function exams(o, tryIt) {
  const grid = h("div", { class: "v-exams" }), tools = h("div", { class: "v-tools" }), card = (e) => {
    const s = stateOf(o, e), on = o.staff ? tryIt && s !== "review" : ["live", "done", "new"].includes(s), body = [h("strong", {}, e.label), h("span", { class: "v-chip is-" + s }, o.staff && s !== "review" ? "Đang mở" : STATE[s]), e.n ? h("small", {}, `${e.n} lần, cao nhất ${point(e.best)}`) : h("small", {}, `${e.questions} câu`), o.staff && on ? h("span", { class: "v-go" }, "Làm thử") : null];
    return on ? h("a", { class: "v-exam", href: "#de/" + e.id }, body) : h("div", { class: "v-exam is-off", "aria-disabled": "true" }, body);
  };
  // Đề đang rà soát nằm riêng ở dưới, không lẫn với đề thi được
  const ready = o.exams.filter((e) => stateOf(o, e) !== "review"), review = o.exams.filter((e) => stateOf(o, e) === "review");
  const paintList = () => {
    const l = ready.filter((e) => (view.set === "all" || e.set === view.set) && (o.staff || view.status === "all" || (view.status === "todo" ? ["new", "live"].includes(stateOf(o, e)) : !!e.n)));
    tools.replaceChildren(...[pick("Lọc theo bộ đề", [["all", "Cả hai bộ"], ["A", "Bộ A"], ["B", "Bộ B"]], view.set, (v) => { view.set = v; paintList(); }), o.staff ? null : pick("Lọc theo trạng thái", [["all", "Tất cả"], ["todo", "Chưa làm"], ["done", "Đã làm"]], view.status, (v) => { view.status = v; paintList(); }), h("span", { class: "v-sub", role: "status" }, `${l.length} đề`)].filter(Boolean));
    grid.replaceChildren(...(l.length ? l.map(card) : [h("p", { class: "v-empty" }, "Không có đề nào khớp bộ lọc.")]));
  }; paintList();
  return h("section", { "aria-labelledby": "v-e" }, h("h2", { id: "v-e", class: "v-sr" }, "Luyện đề"), h("p", { class: "v-lead" }, "Mỗi đề 40 câu, 60 phút, mỗi câu đúng 0,25 điểm."), tools, grid,
    review.length ? h("details", { class: "v-review" }, h("summary", {}, `Đề đang rà soát (${review.length})`), h("p", { class: "v-sub" }, "Các đề này chưa thi được, sẽ mở sau khi thầy duyệt xong. ", LMS.me.admin ? h("a", { href: "quan-ly.html#vao10/duyet-de" }, "Mở mục Duyệt đề") : null), h("div", { class: "v-exams" }, review.map(card))) : null);
}
async function exam(id, mine) {
  const o = await rpc("overview"); if (mine !== turn) return; const tryIt = await canTry(o); if (mine !== turn) return; const e = o.exams.find((x) => x.id === id), s = e && stateOf(o, e), begin = async () => { const d = await rpc("start", { p_exercise: id }); if (d.other) return LMS.notice("Em đang thi đề khác", `Nộp ${d.other.label} xong rồi mới bắt đầu đề này nhé.`, [["Mở " + d.other.label, () => go("de/" + d.other.exercise_id)], ["Đóng", null]]); openRun(d); };
  put(banner(), h("a", { class: "v-back", href: "#de" }, "Tất cả đề"), !e ? h("p", { class: "v-empty" }, "Không có đề này.") : h("div", { class: "card v-intro" }, h("h1", {}, e.label), h("span", { class: "v-chip is-" + s }, o.staff && s !== "review" ? "Đang mở" : STATE[s]),
    o.staff ? [tryIt && s !== "review" ? [h("p", {}, `Làm thử giống học sinh: ${e.questions} câu, 60 phút, chấm và xem lời giải ngay. Không ghi điểm, tiến độ hay báo cáo.`), h("div", { class: "btn-row" }, h("a", { class: "btn", href: "#thu/de/" + id }, "Bắt đầu làm thử"))] : h("p", {}, s === "review" ? "Đề này đang rà soát nên chưa làm thử được." : "Phần làm thử chưa bật trên máy chủ. Hãy báo Admin."), LMS.me.admin ? h("p", {}, h("a", { href: "quan-ly.html#vao10/de/" + id }, "Xem nội dung đề ở trang quản lý")) : null] : s === "review" ? h("p", {}, "Đề này đang được thầy rà soát nên chưa thi được.") : s === "closed" ? h("p", {}, "Thầy chưa mở đề này cho em.") : [h("ul", {}, h("li", {}, `${e.questions} câu trắc nghiệm, 60 phút tính từ lúc bấm bắt đầu.`), h("li", {}, "Mỗi câu đúng 0,25 điểm. Câu sai hoặc bỏ trống không có điểm."), h("li", {}, "Bài tự lưu. Tải lại trang hoặc đổi máy vẫn làm tiếp được, đồng hồ không dừng."), h("li", {}, "Hết giờ bài tự nộp. Đáp án và lời giải chỉ hiện sau khi nộp.")),
      e.n ? h("p", { class: "v-sub" }, `Em đã làm ${e.n} lần, cao nhất ${point(e.best)}, gần nhất ${point(e.last)}.`) : null, h("div", { class: "btn-row" }, act(s === "live" ? "Làm tiếp" : e.n ? "Thi lại" : "Bắt đầu làm bài", begin))]));
}

// ---------- Kết quả và chữa bài ----------
async function result(id, mine) {
  const d = await rpc("result", { p_id: id }); if (mine === turn) showResult(d);
}
/** again: phần nút thay cho nút của học sinh khi đây là bài làm thử. */
function showResult(d, again) {
  const isExam = d.kind === "exam", wrong = d.total - d.correct - d.blank, cell = (t, v, c) => h("div", { class: c || "" }, h("dt", {}, t), h("dd", {}, v));
  const top = [banner(), h("a", { class: "v-back", href: isExam ? "#de" : d.task ? "hoc-tap.html#bai-tap" : "#chuyen-de/" + d.type }, isExam ? "Tất cả đề" : d.task ? "Bài tập thầy giao" : typeName(d.type)), h("h1", {}, d.trial ? "Kết quả làm thử " : "Kết quả ", isExam || d.task ? d.label : typeName(d.type) + (d.lot ? ", lượt " + d.lot : "")), d.student ? h("p", {}, `${d.student.name} (${d.student.code})`) : null,
    h("dl", { class: "v-score" }, isExam ? cell("Điểm", h("span", {}, point(d.score), h("small", {}, "/10")), "is-main") : cell(d.task ? "Kết quả" : "Kết quả luyện", h("span", {}, `${d.correct}/${d.total}`, h("small", {}, ` ${Math.round((d.correct / d.total) * 100)}%`)), "is-main"), cell("Đúng", String(d.correct)), cell("Sai", String(wrong)), cell("Bỏ trống", String(d.blank)), cell("Thời gian", spent(d.seconds))), h("p", { class: "v-sub" }, d.trial ? "Bài làm thử, không ghi vào điểm, tiến độ hay báo cáo." : "Nộp lúc " + when(d.submitted_at), d.late ? ", nộp muộn so với hạn giao" : ""), again];
  if (d.locked) return put(top, h("p", { class: "alert alert-warn" }, d.task || isExam ? "Bài đã được lưu. Đáp án và lời giải sẽ mở theo lịch của thầy." : "Lượt này có câu nằm trong bài thầy đang giao. Đáp án và lời giải sẽ mở theo lịch của thầy."));
  const by = d.sections.map((s) => { const n = s.questions.filter((q) => d.answers[q.id] === q.correct).length, b = s.questions.filter((q) => !d.answers[q.id]).length; return h("tr", {}, h("th", { scope: "row" }, typeName(s.type)), h("td", {}, `${n}/${s.questions.length}`), h("td", {}, String(s.questions.length - n - b)), h("td", {}, String(b)), h("td", {}, bar(n, s.questions.length, "Tỉ lệ đúng " + typeName(s.type)))); });
  put(top, isExam ? h("div", { class: "v-scroll" }, h("table", { class: "v-table" }, h("caption", {}, "Kết quả theo dạng câu"), h("thead", {}, h("tr", {}, ["Dạng", "Đúng", "Sai", "Bỏ trống", "Tỉ lệ đúng"].map((t) => h("th", { scope: "col" }, t)))), h("tbody", {}, by))) : d.trial || d.student ? null : h("div", { class: "btn-row" }, d.again ? h("a", { class: "btn btn-outline", href: "#bai/" + d.task }, "Làm lại bài này") : null, wrong && d.self !== false ? act("Làm lại câu sai", async () => openRun(await rpc("practice", { p_type: d.type, p_filter: "wrong" }))) : null, d.self === false ? null : h("a", { class: "btn btn-outline", href: "#chuyen-de/" + d.type }, d.task ? "Tự luyện thêm" : "Chọn lượt khác")),
    h("h2", { class: "v-review-h" }, "Chữa bài"), paper(d, { review: true, choose() {}, changed() {}, locked: () => true }).node);
}

// ---------- Làm thử (Admin, giáo viên) ----------
/**
 * #thu/de/<mã đề> hoặc #thu/chuyen-de/<dạng>/<lượt>. Máy chủ chỉ trả đề và chấm, không lưu gì.
 * Bài đang làm và kết quả giữ trong sessionStorage của thẻ này nên tải lại trang không mất; đóng thẻ là hết.
 */
async function trial(kind, a, b, mine) {
  const isExam = kind === "de", args = isExam ? { p_exercise: a } : { p_type: a, p_lot: +b }, key = ["hp10:try", LMS.me.id, kind, a, b || ""].join(":"), home = isExam ? "de/" + a : "chuyen-de/" + a;
  let s = null; try { s = JSON.parse(sessionStorage.getItem(key)); } catch (e) { /* làm lại từ đầu */ }
  const keep = () => { try { sessionStorage.setItem(key, JSON.stringify(s)); } catch (e) { /* trình duyệt chặn lưu: tải lại trang thì làm lại */ } };
  const restart = () => { sessionStorage.removeItem(key); draw(); };
  if (s && s.result) { focus(false); return showResult(s.result, h("div", { class: "btn-row" }, btn("Làm thử lại", restart), h("a", { class: "btn btn-outline", href: "#" + (isExam ? "de" : home) }, isExam ? "Chọn đề khác" : "Chọn lượt khác"))); }
  if (!s) { const d = await rpc("try", args); if (mine !== turn) return; const now = Date.now(); s = { at: now, d: { ...d, id: "thu", now: new Date(now).toISOString(), deadline: isExam ? new Date(now + 36e5).toISOString() : null } }; keep(); }
  else s.d.now = new Date().toISOString();
  focus(true);
  put(runner(s.d, { trial: { keep, submit: async (answers) => { const r = await rpc("try_grade", { ...args, p_stamp: s.d.stamp, p_answers: answers }); s = { result: { ...r, ui: s.d.ui, seconds: Math.round((Date.now() - s.at) / 1000) } }; keep(); } }, done: (_, msg) => { flash = msg; draw(); scrollTo(0, 0); }, back: () => { sessionStorage.removeItem(key); go(home); } }));
  scrollTo(0, 0);
}

// ---------- Chuyển màn hình ----------
async function draw() {
  const [page, ...rest] = location.hash.slice(1).split("/"), id = rest.join("/"), mine = ++turn; clearInterval(ticker); leave();
  if (page === "lam" && live && live.id === id) return live_(live);
  live = null; root.setAttribute("aria-busy", "true");
  try {
    if (page === "lam") { const d = await rpc("resume", { p_id: id }); if (mine !== turn) return; if (d.done) return location.replace("#ket-qua/" + id); return live_(d); }
    if (page === "thu" && (rest[0] === "de" || rest[0] === "chuyen-de")) return await trial(rest[0], rest[1], rest[2], mine);
    focus(false); if (page === "ket-qua") await result(id, mine); else if (page === "bai" && id) await task(id, mine); else if (page === "de" && id) await exam(id, mine); else if (page === "chuyen-de" && TYPES.some((t) => t[0] === id)) await topic(id, mine); else { const o = await rpc("overview"), tryIt = await canTry(o); if (mine !== turn) return; put(head(o), given(o), page === "de" ? exams(o, tryIt) : topics(o, tryIt)); }
  } catch (e) { if (mine !== turn) return; console.warn("[Vào 10]", e.message); focus(false); put(err(e)); }
}
let last = location.hash; addEventListener("hashchange", () => { if (location.hash !== last) scrollTo(0, 0); last = location.hash; draw(); }); draw();
