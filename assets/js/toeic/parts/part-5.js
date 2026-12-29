/*
 * READING PART 5 – INCOMPLETE SENTENCES (HOÀN THÀNH CÂU) – module làm bài
 * =====================================================================
 * Được toeic-part.js tải khi mở toeic-part.html?part=5 (danh_sach_part.json: status "available",
 * module "assets/js/toeic/parts/part-5.js"). Chỉ đăng ký qua App.Toeic.registerPartModule.
 * Dùng lại giao diện Part 1–4 (lớp p1-, p2-, p3- trong toeic.css) + lớp p5-….
 *
 * Dữ liệu (data/KHOA_LUYEN_DE_TOEIC/READING/PART_5/), sinh từ gói giáo viên (rebuild.py), KHÔNG sửa tay:
 *   index.json                 skills {mã: tên nhóm}, tests[] {testId, version, totalQuestions, questions, answers}
 *   test_XX/questions.json     {testId, version, questions[] {id, number, question (có "____"), options {A,B,C,D}}}
 *   test_XX/answers.json       {testId, version, status, answers {id: {correctAnswer, skill, needsReview, note}}}
 * URL: indexURL tuyệt đối (document.baseURI) → new URL(t.questions, indexURL), new URL(t.answers, indexURL).
 * answers.json CHỈ được tải khi học sinh nộp bài (hoặc xem lại bài đã nộp). Web tĩnh: ai cũng mở được tệp này qua mạng.
 *
 * Chấm điểm: score(paper, key, picks) – chuyển nguyên quy tắc từ score.mjs của gói:
 *   paper.version === key.version, paper.testId === key.testId, chấm theo key.answers[q.id].correctAnswer (mã gốc),
 *   tách đúng/sai/trống, percent = 100 * đúng / tổng. Câu needsReview vẫn tính trong điểm luyện tập.
 * Đảo câu/đảo phương án: lưu thứ tự ID câu và mảng mã gốc của từng câu (vd ["C","A","D","B"]) một lần mỗi lượt.
 *   Radio: name = q.id, value = mã gốc. Nhãn hiển thị A–D theo vị trí. Không chấm theo chỉ số mảng.
 *
 * Màn hình (hash):  (trống) danh sách · #test-01 làm bài (hoặc màn bắt đầu) · #test-01-ket-qua lượt gần nhất
 *                   #test-01-luot-N lượt N · #test-01-luyen-lai làm lại câu sai/bỏ trống theo ID
 * Lưu trên trình duyệt (website chưa có tài khoản học sinh):
 *   tb-toeic-draft-v1-TOEIC_R_P5-<testId>[-retry]   bài đang làm (testId, version, attemptId, thứ tự, picks, cờ, vị trí, thời gian)
 *   tb-toeic-history-v1-TOEIC_R_P5                  lịch sử đã nộp (mỗi lượt riêng, chống ghi trùng theo attemptId)
 */
(function () {
  "use strict";

  const App = window.App || {};
  if (!App.Toeic || !App.el) return;
  const { el, Toeic } = App;
  const RD = App.ToeicReading, LS = window.ListeningUI;   // khung làm bài và chữa bài dùng chung của Reading

  const V = App.ToeicStaffView || null;   // giáo viên đang xem một bài học sinh đã nộp (?bai-nop=)
  const PART_ID = "TOEIC_R_P5";
  const CODES = ["A", "B", "C", "D"];
  const DRAFT_PREFIX = "tb-toeic-draft-v1-" + PART_ID + "-";
  const HISTORY_KEY = "tb-toeic-history-v1-" + PART_ID;
  const MAX_HISTORY_PER_TEST = 30;
  const CAN_STORE = typeof App.storageAvailable === "function" ? App.storageAvailable() : false;
  const PRACTICE_MSG = "Đáp án luyện tập chưa đối chiếu đáp án chính thức";

  // ================= Chấm điểm (chuyển từ score.mjs, cùng quy tắc) =================
  function score(paper, key, picks) {
    picks = picks || {};
    if (!paper.version || paper.version !== key.version || !paper.testId || paper.testId !== key.testId || !(paper.questions && paper.questions.length)) throw Error("Sai đề hoặc phiên bản");
    const result = { correct: 0, wrong: 0, blank: 0, total: paper.questions.length, details: [] }, seen = new Set();
    const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    for (const q of paper.questions) {
      const answer = key.answers[q.id], selected = picks[q.id] != null ? picks[q.id] : null;
      if (seen.has(q.id) || !answer || !has(q.options, answer.correctAnswer) || (selected !== null && !has(q.options, selected))) throw Error("Dữ liệu không hợp lệ " + q.id);
      seen.add(q.id);
      const status = selected === null ? "blank" : selected === answer.correctAnswer ? "correct" : "wrong";
      result[status]++;
      result.details.push(Object.assign({ id: q.id, selected, status }, answer, { completed: q.question.replace("____", () => q.options[answer.correctAnswer]) }));
    }
    result.percent = 100 * result.correct / result.total;
    return result;
  }

  // ================= Lưu trữ =================
  function readJson(key) {
    if (!CAN_STORE) return null;
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function writeJson(key, value) {
    if (!CAN_STORE) return false;
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function removeKey(key) { if (CAN_STORE) try { localStorage.removeItem(key); } catch (e) { /* bỏ qua */ } }
  const draftKey = (testId, mode) => DRAFT_PREFIX + testId + (mode === "retry" ? "-retry" : "");
  function readHistory() {
    const h = readJson(HISTORY_KEY);
    return h && typeof h === "object" && !Array.isArray(h) ? h : {};
  }
  function attemptsOf(testId) {
    const list = readHistory()[testId];
    return (Array.isArray(list) ? list : []).filter((a) => a && a.attemptId && a.testId === testId);
  }
  function saveAttempt(att) {
    const h = readHistory();
    const list = Array.isArray(h[att.testId]) ? h[att.testId] : [];
    if (list.some((a) => a && a.attemptId === att.attemptId)) return "dup"; // chống ghi trùng
    list.push(att);
    h[att.testId] = list.slice(-MAX_HISTORY_PER_TEST);
    return writeJson(HISTORY_KEY, h) ? "ok" : "fail";
  }
  const uid = () => (typeof App.uid === "function" ? App.uid() : String(Date.now()) + Math.random().toString(16).slice(2));
  function shuffled(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // ================= Tải dữ liệu =================
  let indexURL = "", baseDir = "", indexPromise = null;
  const paperCache = {}, keyCache = {};
  let inflight = null; // AbortController của request đang chạy cho màn hiện tại

  async function fetchJson(url, signal) {
    let res;
    try { res = await fetch(url, { cache: "no-cache", signal }); }
    catch (e) { if (e && e.name === "AbortError") throw e; throw new Error("Không kết nối được tới máy chủ."); }
    if (!res.ok) throw new Error("Máy chủ trả về lỗi " + res.status + ".");
    try { return await res.json(); }
    catch (e) { if (e && e.name === "AbortError") throw e; throw new Error("Dữ liệu không đúng định dạng JSON."); }
  }
  function resolveInside(rel, from) {
    if (typeof rel !== "string" || !rel) throw new Error("Thiếu đường dẫn tài nguyên.");
    const u = new URL(rel, from);
    if (!u.href.startsWith(baseDir)) throw new Error("Đường dẫn tài nguyên không hợp lệ: " + rel);
    return u.href;
  }
  const isText = (v) => typeof v === "string" && v.trim() !== "";
  function bad(msg) { throw new Error("Dữ liệu đề không hợp lệ: " + msg + "."); }

  function loadIndex() {
    if (indexPromise) return indexPromise;
    indexPromise = fetchJson(indexURL).then((idx) => {
      const skills = idx && idx.skills && typeof idx.skills === "object" ? idx.skills : {};
      const tests = (idx && Array.isArray(idx.tests) ? idx.tests : [])
        .filter((t) => t && /^P5_T\d{2}$/.test(t.testId) && isText(t.version) && Number.isInteger(t.test) && isText(t.questions) && isText(t.answers))
        .map((t) => ({
          testId: t.testId,
          version: t.version,
          number: t.test,
          slug: String(t.test).padStart(2, "0"),
          title: String(t.title || "Test " + String(t.test).padStart(2, "0")),
          totalQuestions: Number(t.totalQuestions) || 0,
          questionsURL: resolveInside(t.questions, indexURL),
          answersURL: resolveInside(t.answers, indexURL)
        }))
        .sort((a, b) => a.number - b.number);
      if (!tests.length) throw new Error("Danh sách đề trống.");
      return { tests, skills };
    });
    indexPromise.catch(() => { indexPromise = null; });
    return indexPromise;
  }

  /** Tải và kiểm tra questions.json (schema, testId, version, ID duy nhất, đủ 4 lựa chọn). */
  function loadPaper(test, signal) {
    if (paperCache[test.testId]) return paperCache[test.testId];
    const p = fetchJson(test.questionsURL, signal).then((d) => {
      if (!d || typeof d !== "object") bad("không đọc được nội dung");
      if (d.testId !== test.testId) bad("mã đề không khớp (" + d.testId + ")");
      if (d.version !== test.version) bad("phiên bản đề không khớp danh sách");
      if (!Array.isArray(d.questions) || !d.questions.length) bad("không có câu hỏi");
      const seen = new Set();
      const questions = d.questions.map((q, i) => {
        if (!q || !isText(q.id)) bad("câu thứ " + (i + 1) + " thiếu mã");
        if (seen.has(q.id)) bad("mã câu bị trùng " + q.id);
        seen.add(q.id);
        if (!Number.isInteger(q.number)) bad("câu " + q.id + " thiếu số câu");
        if (!isText(q.question)) bad("câu " + q.number + " thiếu nội dung");
        const o = q.options;
        if (!o || typeof o !== "object" || Array.isArray(o) || Object.keys(o).length !== 4 || !CODES.every((c) => isText(o[c]))) bad("câu " + q.number + " cần đúng 4 lựa chọn A–D");
        return { id: q.id, number: q.number, question: q.question, options: { A: o.A, B: o.B, C: o.C, D: o.D } };
      });
      if (test.totalQuestions && questions.length !== test.totalQuestions) bad("số câu (" + questions.length + ") khác danh sách (" + test.totalQuestions + ")");
      const byId = new Map(questions.map((q) => [q.id, q]));
      return { test, testId: d.testId, version: d.version, questions, byId };
    });
    paperCache[test.testId] = p;
    p.catch(() => { delete paperCache[test.testId]; });
    return p;
  }

  /** Tải answers.json – chỉ gọi khi nộp bài hoặc xem lại bài đã nộp. */
  function loadKey(test, signal) {
    if (keyCache[test.testId]) return keyCache[test.testId];
    const p = fetchJson(test.answersURL, signal).then((k) => {
      if (!k || typeof k !== "object" || !k.answers || typeof k.answers !== "object") bad("tệp đáp án không đúng cấu trúc");
      if (k.testId !== test.testId || k.version !== test.version) bad("tệp đáp án không khớp mã đề hoặc phiên bản");
      return k;
    });
    keyCache[test.testId] = p;
    p.catch(() => { delete keyCache[test.testId]; });
    return p;
  }

  // ================= Tiện ích =================
  function fmtDate(iso) {
    const d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
  }
  function fmtDuration(ms) {
    const s = Math.max(0, Math.round((ms || 0) / 1000));
    return Math.floor(s / 60) + " phút " + String(s % 60).padStart(2, "0") + " giây";
  }
  const pct = (r) => Math.round(r.percent * 10) / 10;
  const fmtScore = (a) => a.score.correct + "/" + a.score.total + " (" + pct(a.score) + "%)";
  function appendAll(parent, ...nodes) { parent.append(...nodes.flat().filter((n) => n != null && n !== false)); }
  /** Câu có chỗ trống "____" hiển thị bằng phần tử riêng (text an toàn). */
  function sentence(text, fill, cls) {
    const parts = String(text).split("____");
    const out = [];
    parts.forEach((p, i) => {
      out.push(p);
      if (i < parts.length - 1) out.push(fill != null
        ? el("mark", { class: "p5-fill " + (cls || "") }, fill)
        : el("span", { class: "p5-blank", "aria-label": "chỗ trống" }, "_____"));
    });
    return out;
  }

  // ================= Bộ điều khiển =================
  let C = null, session = null, routeToken = 0, shell = null;
  function closeShell() { if (shell) { shell.destroy(); shell = null; } }

  function mount(container, part, ctx) {
    C = { container, ctx: ctx || {} };
    indexURL = new URL(String(C.ctx.dataRoot || "").replace(/\/*$/, "/") + "index.json", document.baseURI).href;
    baseDir = new URL(".", indexURL).href;
    window.addEventListener("hashchange", route);
    window.addEventListener("pagehide", () => { if (session && session.persist) session.persist(); });
    route();
  }

  function parseHash() {
    const m = /^#test-(\d{2})(?:-(luyen-lai|ket-qua|luot-(\d{1,3})))?$/.exec(location.hash || "");
    if (!m) return { view: "list" };
    if (!m[2]) return { view: "test", slug: m[1], mode: "full" };
    if (m[2] === "luyen-lai") return { view: "test", slug: m[1], mode: "retry" };
    return { view: "result", slug: m[1], attempt: m[3] ? Number(m[3]) : 0 };
  }
  const hashFor = (test, kind, n) => "#test-" + test.slug + (kind === "retry" ? "-luyen-lai" : kind === "result" ? (n ? "-luot-" + n : "-ket-qua") : "");
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

  function teardown() {
    closeShell();
    if (inflight) { try { inflight.abort(); } catch (e) { /* bỏ qua */ } inflight = null; } // hủy request cũ
    if (!session) return;
    try { if (session.persist) session.persist(); } catch (e) { /* bỏ qua */ } // lưu nháp trước khi đổi đề
    try { if (session.cleanup) session.cleanup(); } catch (e) { /* bỏ qua */ }
    session = null;
  }

  function route() {
    teardown();
    const token = ++routeToken;
    if (V) return showSubmission(token);
    const r = parseHash();
    if (r.view === "list") return showList(token);
    showLoading(r.view === "result" ? "Đang tải kết quả..." : "Đang tải đề...");
    const ac = (inflight = typeof AbortController === "function" ? new AbortController() : null);
    const signal = ac ? ac.signal : undefined;
    loadIndex().then(({ tests, skills }) => {
      if (token !== routeToken) return;
      const test = tests.find((t) => t.slug === r.slug);
      if (!test) return showError("Không tìm thấy đề", "Đường dẫn không đúng. Em quay về danh sách và chọn lại đề nhé.", null);
      return loadPaper(test, signal).then((paper) => {
        if (token !== routeToken) return; // đã chuyển sang màn khác: bỏ kết quả cũ
        if (r.view === "result") return showResult(paper, skills, r.attempt, null, token);
        showTest(paper, skills, r.mode);
      });
    }).catch((e) => {
      if (token !== routeToken || (e && e.name === "AbortError")) return;
      console.error("[TOEIC Part 5]", e);
      showError("Không tải được dữ liệu", e.message + " Em kiểm tra mạng rồi bấm Tải lại nhé.", route);
    });
  }

  /** [Giáo viên] Dựng màn hình chữa bài từ bài học sinh đã nộp trên hệ thống. */
  function showSubmission(token) {
    setFocus(true);
    showLoading("Đang tải bài đã nộp...");
    Promise.all([V.load(), loadIndex()]).then(([s, { tests, skills }]) => {
      const test = tests.find((t) => t.testId === s.exerciseId);
      if (!test) throw new Error("Bài nộp này không thuộc Part 5.");
      return loadPaper(test).then((paper) => { if (token === routeToken) showResult(paper, skills, 0, { attempt: s.attempt(paper) }, token); });
    }).catch((e) => {
      if (token !== routeToken) return;
      console.warn("[TOEIC Part 5]", e);
      showError("Không mở được bài đã nộp", e.message, route);
    });
  }

  function setFocus(on) { if (C.ctx.setFocus) C.ctx.setFocus(on); if (on) window.scrollTo(0, 0); }
  function showLoading(msg) {
    C.container.innerHTML = "";
    C.container.append(el("div", { class: "p1-state", role: "status" }, el("span", { class: "p1-spinner", "aria-hidden": "true" }), msg));
  }
  function showError(title, msg, retry) {
    setFocus(!!V);
    C.container.innerHTML = "";
    C.container.append(el("div", { class: "p1-state p1-state-error", role: "alert" },
      el("strong", {}, title), el("p", {}, msg),
      el("div", { class: "btn-row" },
        retry ? el("button", { class: "btn", type: "button", onclick: retry }, "Tải lại") : null,
        V ? V.backLink() : el("a", { class: "btn btn-outline", href: "#" }, "Về danh sách đề"))));
  }
  const storageNote = () => el("p", { class: "p2-store-note" + (CAN_STORE ? "" : " alert alert-warn") }, CAN_STORE
    ? "Bài làm và lịch sử được lưu trên trình duyệt này (website chưa có tài khoản học sinh). Đổi máy, dùng trình duyệt khác hoặc xóa dữ liệu trình duyệt sẽ không thấy bài đã lưu."
    : "Trình duyệt đang chặn bộ nhớ cục bộ nên bài làm dở và lịch sử sẽ không được lưu.");
  const keyNote = () => el("p", { class: "p5-key-note muted" },
    PRACTICE_MSG + ". Đây là trang web tĩnh: tệp đáp án chỉ được tải khi em nộp bài, nhưng vẫn có thể mở trực tiếp qua mạng, nên kết quả chỉ dùng để luyện tập, không dùng xếp loại chính thức.");

  function validDraft(d, paper, mode) {
    return d && d.testId === paper.testId && d.version === paper.version && d.mode === mode && d.attemptId &&
      Array.isArray(d.order) && d.order.length && d.order.every((id) => paper.byId.has(id)) &&
      d.optOrder && typeof d.optOrder === "object" && d.order.every((id) => Array.isArray(d.optOrder[id]) && d.optOrder[id].length === 4 && CODES.every((c) => d.optOrder[id].indexOf(c) !== -1)) &&
      d.picks && typeof d.picks === "object";
  }

  // ================= 1. Danh sách đề =================
  function showList(token) {
    setFocus(false);
    showLoading("Đang tải danh sách đề...");
    loadIndex().then(({ tests }) => {
      if (token !== routeToken) return;
      C.container.innerHTML = "";
      appendAll(C.container,
        el("p", { class: "p1-intro" }, "Chọn một đề để luyện tập. Mỗi câu độc lập: chọn từ hoặc cụm từ phù hợp để điền vào chỗ trống. Không có audio."),
        storageNote(),
        el("ul", { class: "p1-test-grid" }, tests.map(testCard)));
    }).catch((e) => {
      if (token !== routeToken) return;
      console.error("[TOEIC Part 5]", e);
      showError("Không tải được danh sách đề", e.message + " Em kiểm tra mạng rồi bấm Tải lại nhé.", route);
    });
  }

  function testCard(t) {
    const draft = readJson(draftKey(t.testId, "full"));
    const hasDraft = draft && draft.testId === t.testId && draft.version === t.version && draft.picks && typeof draft.picks === "object";
    const answered = hasDraft ? Object.keys(draft.picks).length : 0;
    const all = attemptsOf(t.testId);
    const full = all.filter((a) => a.mode === "full");
    const last = full[full.length - 1];
    let progress, cls;
    if (hasDraft) { progress = "Đang làm: đã chọn " + answered + "/" + (draft.order ? draft.order.length : t.totalQuestions) + " câu"; cls = "is-doing"; }
    else if (full.length) { progress = "Đã nộp " + full.length + " lần"; cls = "is-done"; }
    else { progress = "Chưa làm"; cls = "is-new"; }
    const scoreLine = last && last.score
      ? ["Kết quả gần nhất: ", el("strong", {}, fmtScore(last)), last.version !== t.version ? " (phiên bản cũ)" : ""]
      : "Chưa có kết quả";
    return el("li", { class: "p1-test-card " + cls },
      el("div", { class: "p1-test-top" },
        el("h3", { class: "p1-test-title" }, t.title),
        el("span", { class: "p1-test-count" }, t.totalQuestions + " câu")),
      el("p", { class: "p1-test-progress" }, progress),
      el("p", { class: "p1-test-score" }, scoreLine),
      el("div", { class: "p1-test-actions" },
        el("a", { class: "btn btn-sm", href: hashFor(t, "full") }, hasDraft ? "Làm tiếp" : (full.length ? "Làm lại" : "Bắt đầu"),
          el("span", { class: "sr-only" }, " " + t.title)),
        all.length ? el("a", { class: "btn btn-sm btn-outline", href: hashFor(t, "result") }, "Xem lại",
          el("span", { class: "sr-only" }, " " + t.title)) : null));
  }

  function header(paper, subtitle) {
    return el("div", { class: "p1-head" },
      V ? V.backLink("btn btn-ghost btn-sm p1-back") : el("a", { class: "btn btn-ghost btn-sm p1-back", href: "#" }, "← Danh sách đề"),
      el("div", { class: "p1-head-text" },
        el("h2", { class: "p1-title" }, paper.test.title),
        el("p", { class: "p1-subtitle" }, subtitle)));
  }

  // ================= 2. Bắt đầu / làm bài =================
  function showTest(paper, skills, mode) {
    const test = paper.test;
    const key = draftKey(test.testId, mode);
    const stored = readJson(key);
    if (validDraft(stored, paper, mode)) {
      // [Gửi kết quả TOEIC] Bài làm dở cũ chưa có thông tin học sinh: hỏi rồi làm tiếp đúng bài đó (không tạo lượt mới).
      const Sub = App.ToeicSubmit;
      if (mode === "full" && Sub && !Sub.validStudent(stored.student)) {
        setFocus(true);
      return Sub.ask(C.container, { part: 5, testNumber: test.number, resumed: true }, (s) => {
          stored.student = s;
          writeJson(key, stored);
          runTest(paper, skills, mode, stored, true);
        });
      }
      return runTest(paper, skills, mode, stored, true);
    }
    const staleVersion = stored && stored.testId === test.testId && stored.version && stored.version !== paper.version;
    if (stored) removeKey(key); // không ghép bài khác phiên bản / sai cấu trúc
    if (mode === "retry") {
      return showError("Không có bài luyện lại", "Em mở phần luyện lại từ trang kết quả (nút \"Làm lại câu sai và bỏ trống\") nhé.", null);
    }
    showStart(paper, skills, staleVersion);
  }

  function showStart(paper, skills, staleVersion) {
    const test = paper.test;
    setFocus(true);
    const shufQ = el("input", { type: "checkbox" });
    const shufO = el("input", { type: "checkbox" });
    const startBtn = el("button", { class: "btn", type: "button" }, "Bắt đầu làm bài");
    // [Gửi kết quả TOEIC] Form thông tin học sinh ngay trên màn hình bắt đầu.
    const Sub = App.ToeicSubmit;
    const F = Sub ? Sub.fields({ part: 5, testNumber: test.number }) : null;
    startBtn.addEventListener("click", () => {
      const student = F ? F.read() : null;
      if (F && !student) return; // chưa đủ thông tin: chưa tạo lượt, chưa bấm giờ
      const ids = paper.questions.map((q) => q.id);
      const d = newDraft(paper, "full", shufQ.checked ? shuffled(ids) : ids, shufO.checked, { shuffleQuestions: shufQ.checked, shuffleOptions: shufO.checked });
      if (student) d.student = student;
      writeJson(draftKey(test.testId, "full"), d);
      runTest(paper, skills, "full", d, false);
    });
    C.container.innerHTML = "";
    appendAll(C.container,
      header(paper, "Reading Part 5 · Incomplete Sentences – Hoàn thành câu"),
      F ? el("div", { class: "tsub-start-card" }, F.node) : null,
      staleVersion ? el("p", { class: "alert alert-warn" }, "Đề đã được cập nhật phiên bản mới. Bài làm dở của phiên bản cũ không thể ghép vào nên em bắt đầu lượt mới nhé.") : null,
      el("section", { class: "p5-start" },
        el("p", {}, "Đề có " + paper.questions.length + " câu (câu " + paper.questions[0].number + "–" + paper.questions[paper.questions.length - 1].number + "). Mỗi câu chọn một trong bốn phương án A–D."),
        el("fieldset", { class: "p3-modes p5-opts-set" },
          el("legend", {}, "Tùy chọn cho lượt mới"),
          el("label", { class: "p3-check" }, shufQ, " Đảo thứ tự câu"),
          el("label", { class: "p3-check" }, shufO, " Đảo thứ tự phương án")),
        el("p", { class: "muted" }, "Mặc định giữ nguyên thứ tự như đề in. Thứ tự đã chọn được giữ cố định trong cả lượt làm."),
        keyNote(),
        storageNote(),
        el("div", { class: "btn-row" }, startBtn, F ? el("a", { class: "btn btn-ghost", href: "#" }, "Quay lại") : null)));
    if (F) F.focus(); else startBtn.focus();
  }

  function newDraft(paper, mode, order, shuffleOptions, settings) {
    const optOrder = {};
    order.forEach((id) => { optOrder[id] = shuffleOptions ? shuffled(CODES) : CODES.slice(); });
    const now = new Date().toISOString();
    return {
      v: 1, testId: paper.testId, version: paper.version, mode, attemptId: uid(),
      order: order.slice(), optOrder, picks: {}, flags: {}, pos: 0,
      settings: settings || {}, startedAt: now, updatedAt: now, elapsedMs: 0
    };
  }

  function runTest(paper, skills, mode, draft, resumed) {
    const test = paper.test;
    const key = draftKey(test.testId, mode);
    const order = draft.order;
    const qs = order.map((id) => paper.byId.get(id));
    Object.keys(draft.picks).forEach((id) => { if (order.indexOf(id) === -1 || CODES.indexOf(draft.picks[id]) === -1) delete draft.picks[id]; });
    if (!draft.flags || typeof draft.flags !== "object") draft.flags = {};
    Object.keys(draft.flags).forEach((id) => { if (order.indexOf(id) === -1 || draft.flags[id] !== true) delete draft.flags[id]; });
    let submitted = false, submitting = false;
    let openedAt = Date.now();

    const persist = () => {
      if (submitted) return;
      const now = Date.now();
      draft.elapsedMs = (draft.elapsedMs || 0) + (now - openedAt);
      openedAt = now;
      draft.updatedAt = new Date().toISOString();
      writeJson(key, draft);
    };
    const onVis = () => { if (document.visibilityState === "hidden") persist(); };
    document.addEventListener("visibilitychange", onVis);

    setFocus(true);
    const counter = el("span", { class: "ls-count", "aria-live": "polite" });
    const counts = el("p", { class: "rd-counts" });
    const boardBtns = {};
    const board = el("div", { class: "p3-board p5-board", role: "group", "aria-label": "Chuyển tới câu" }, qs.map((q, i) => {
      const b = el("button", { class: "p3-board-btn", type: "button" });
      b.addEventListener("click", () => { shell.closeSheet(); goTo(i, true); });
      boardBtns[q.id] = b;
      return b;
    }));
    const shownLabel = (q, code) => CODES[draft.optOrder[q.id].indexOf(code)];

    function updateStatus() {
      const a = order.filter((id) => draft.picks[id]).length;
      const f = order.filter((id) => draft.flags[id]).length;
      counter.textContent = a + "/" + order.length;
      counter.setAttribute("aria-label", "Đã làm " + a + " trên " + order.length + " câu");
      counts.textContent = "Còn trống " + (order.length - a) + " · Đánh dấu " + f;
      qs.forEach((q, i) => {
        const pick = draft.picks[q.id], fl = !!draft.flags[q.id];
        const b = boardBtns[q.id];
        b.className = "p3-board-btn" + (pick ? " is-answered" : "") + (fl ? " is-flagged" : "") + (i === cur ? " is-current" : "");
        if (i === cur) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
        b.textContent = "";
        b.append(el("span", { class: "p3-board-num" }, String(q.number)), el("span", { class: "p3-board-ans" }, (pick ? shownLabel(q, pick) : "–") + (fl ? " ⚑" : "")));
        b.setAttribute("aria-label", "Câu " + q.number + ": " + (pick ? "đã chọn " + shownLabel(q, pick) : "chưa làm") + (fl ? ", đánh dấu" : ""));
      });
    }

    function questionBlock(q, i) {
      const lgId = "p5-lg-" + q.id;
      const flagBtn = el("button", { class: "p2-flag p3-flag", type: "button", "aria-pressed": draft.flags[q.id] ? "true" : "false",
        "aria-label": "Đánh dấu câu " + q.number }, "⚑", el("span", { class: "p3-btn-text" }, " Đánh dấu"));
      const clearBtn = el("button", { class: "btn btn-sm btn-ghost p3-clear", type: "button", "aria-label": "Xóa lựa chọn câu " + q.number }, "Xóa lựa chọn");
      const fs = el("fieldset", { class: "p3-q p5-q" + (draft.picks[q.id] ? " is-answered" : "") + (draft.flags[q.id] ? " is-flagged" : ""), "data-number": String(q.number), "data-id": q.id, "aria-labelledby": lgId },
        el("div", { class: "p3-q-head" },
          el("p", { class: "p3-q-text p5-sentence", id: lgId }, el("span", { class: "p3-q-num" }, q.number + ". "), el("span", { lang: "en" }, sentence(q.question))),
          el("div", { class: "p3-q-tools" }, clearBtn, flagBtn)),
        el("div", { class: "p3-opts p5-opts", role: "radiogroup", "aria-labelledby": lgId }, draft.optOrder[q.id].map((code, k) => el("label", { class: "p3-opt" },
          el("input", { type: "radio", name: q.id, value: code, checked: draft.picks[q.id] === code, onchange: () => { choose(q, code, fs, i); maybeAdvance(i); } }),
          el("span", { class: "p3-opt-letter", "aria-hidden": "true" }, CODES[k]),
          el("span", { class: "p3-opt-text", lang: "en" }, el("span", { class: "sr-only" }, "(" + CODES[k] + ") "), q.options[code])))));
      clearBtn.addEventListener("click", () => {
        if (submitted || !draft.picks[q.id]) return;
        delete draft.picks[q.id];
        fs.querySelectorAll("input[type=radio]").forEach((x) => { x.checked = false; });
        fs.classList.remove("is-answered");
        setCur(i); persist(); updateStatus();
      });
      flagBtn.addEventListener("click", () => {
        if (submitted) return;
        if (draft.flags[q.id]) delete draft.flags[q.id]; else draft.flags[q.id] = true;
        flagBtn.setAttribute("aria-pressed", draft.flags[q.id] ? "true" : "false");
        fs.classList.toggle("is-flagged", !!draft.flags[q.id]);
        setCur(i); persist(); updateStatus();
      });
      fs.addEventListener("focusin", () => { if (cur !== i) { setCur(i); updateStatus(); } });
      fs.addEventListener("pointerdown", () => { pointer = true; if (cur !== i) { setCur(i); updateStatus(); } });
      return fs;
    }
    function choose(q, code, fs, i) {
      if (submitted) return;
      draft.picks[q.id] = code; // lưu MÃ GỐC, không phải nhãn hiển thị
      fs.classList.add("is-answered");
      setCur(i); persist(); updateStatus();
    }

    // ---- Trang câu hỏi. Khối câu dựng một lần rồi chỉ gắn vào/gỡ ra, nên đổi trang hay đổi kiểu xem không mất lựa chọn, không đảo lại phương án. ----
    const P = RD.prefs("p5", { view: 5, auto: false });
    let view = [1, 5, 0].indexOf(P.get().view) === -1 ? 5 : P.get().view;   // 0 = tất cả
    let cur = Math.min(Math.max(0, draft.pos | 0), qs.length - 1), page = -1, pointer = false, advanceTimer = 0;
    const size = () => view || qs.length;
    const pages = () => Math.ceil(qs.length / size());
    function setCur(i) {
      cur = i; draft.pos = i;
      blocks.forEach((b, k) => b.classList.toggle("is-current", k === i));
    }
    function showPage(p) {
      page = p;
      const from = p * size(), list = blocks.slice(from, from + size());
      qList.replaceChildren(...list);
      qList.dataset.view = String(view);
      prevBtn.disabled = p <= 0; nextBtn.disabled = p >= pages() - 1;
      const a = qs[from].number, b = qs[from + list.length - 1].number;
      const range = list.length === 1 ? "Câu " + a : draft.settings && draft.settings.shuffleQuestions ? "Câu thứ " + (from + 1) + "–" + (from + list.length) : "Câu " + a + "–" + b;
      pageText.replaceChildren(el("strong", {}, range), pages() > 1 ? el("span", {}, " · " + (view === 1 ? "" : "trang ") + (p + 1) + "/" + pages()) : "");
    }
    /** Mở đúng trang có câu thứ i rồi đưa câu vào vùng nhìn thấy. */
    function goTo(i, focus) {
      if (i < 0 || i >= qs.length) return;
      clearTimeout(advanceTimer);
      const p = Math.floor(i / size());
      setCur(i);
      if (p !== page) { showPage(p); if (shell) shell.app.scrollTop(); }
      const fs = blocks[i];
      if (focus) { const inp = fs.querySelector("input:checked") || fs.querySelector("input"); inp.focus({ preventScroll: true }); }
      LS.scrollQuestionIntoVisibleArea(fs, { smooth: false });
      persist(); updateStatus();
    }
    function turn(d) { const p = page + d; if (p >= 0 && p < pages()) goTo(p * size(), true); }
    function setView(v) { view = v; P.set({ view: v }); page = -1; goTo(cur, false); paintView(); }
    /** Tự sang câu sau: chỉ ở kiểu 1 câu, chỉ khi bấm chuột/chạm hoặc phím A–D (mũi tên trong nhóm A–D cũng đổi lựa chọn nên không tính). */
    function maybeAdvance(i) {
      if (!pointer || view !== 1 || !P.get().auto || i >= qs.length - 1) return;
      clearTimeout(advanceTimer);
      advanceTimer = setTimeout(() => { if (!submitted && !submitting && cur === i && view === 1 && !document.querySelector(".modal-backdrop")) goTo(i + 1, true); }, 350);
    }
    function onKey(e) {
      if (!/^(Tab|Shift)$/.test(e.key)) pointer = false;
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || submitted || submitting) return;
      const t = e.target;
      if (t && t.closest && t.closest("select, textarea, input:not([type=radio]), .ls-settings, [contenteditable=true]")) return;
      if (document.querySelector("dialog[open], .modal-backdrop, .ls-set-panel:not([hidden]), .is-sheet-open")) return;
      const k = e.key.toUpperCase(), at = CODES.indexOf(k), fs = blocks[cur];
      if (at !== -1 && fs.isConnected) {
        const inp = fs.querySelectorAll("input[type=radio]")[at];   // nhãn A–D theo thứ tự đang hiển thị
        inp.checked = true; inp.focus({ preventScroll: true });
        LS.scrollQuestionIntoVisibleArea(fs);
        choose(qs[cur], inp.value, fs, cur);
        pointer = true; maybeAdvance(cur); pointer = false;
      } else if (k === "N") goTo(cur + 1, true);
      else if (k === "P") goTo(cur - 1, true);
      else return;
      e.preventDefault();
    }
    function gotoBlank() {
      const idx = qs.map((q, i) => i).filter((i) => !draft.picks[qs[i].id]);
      shell.closeSheet();
      if (!idx.length) { App.toast && App.toast("Em đã chọn đáp án cho tất cả các câu."); return; }
      const after = idx.find((i) => i > cur);
      goTo(after != null ? after : idx[0], true);
    }

    const errBox = el("div", { class: "alert alert-error", role: "alert", hidden: true });
    const qList = el("section", { class: "p5-list", "aria-label": "Câu hỏi" });
    const pageText = el("p", { class: "rd-page-text", "aria-live": "polite" });
    const prevBtn = el("button", { class: "btn btn-outline rd-turn", type: "button", "aria-label": "Trang trước", onclick: () => turn(-1) }, "← ", el("span", {}, "Trước"));
    const nextBtn = el("button", { class: "btn btn-outline rd-turn", type: "button", "aria-label": "Trang sau", onclick: () => turn(1) }, el("span", {}, "Sau"), " →");
    const blocks = qs.map(questionBlock);
    async function confirmSubmit() {
      if (submitted || submitting) return;
      const blanks = qs.filter((q) => !draft.picks[q.id]).map((q) => q.number);
      const flagged = qs.filter((q) => draft.flags[q.id]).map((q) => q.number);
      const ok = await App.modal({
        title: "Nộp bài?",
        body: el("div", {},
          el("p", {}, "Em đã chọn " + (qs.length - blanks.length) + "/" + qs.length + " câu."),
          blanks.length ? el("p", { class: "alert alert-warn" }, "Còn " + blanks.length + " câu bỏ trống: câu " + blanks.join(", ") + ".") : null,
          flagged.length ? el("p", {}, "Câu đã đánh dấu: " + flagged.join(", ") + ".") : null),
        confirmText: "Nộp bài",
        cancelText: "Quay lại làm tiếp"
      });
      if (!ok || submitted || submitting) return;
      submitting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = "Đang chấm...";
      errBox.hidden = true;
      persist(); // giữ bài làm nếu chấm lỗi
      // Chốt bài làm tại thời điểm bấm Nộp: khóa lựa chọn trong lúc tải đáp án.
      const picks = {};
      order.forEach((id) => { if (draft.picks[id]) picks[id] = draft.picks[id]; });
      const lock = (on) => { blocks.forEach((b) => b.querySelectorAll("input, button").forEach((x) => { x.disabled = on; })); };
      lock(true);
      const token = routeToken;
      let k;
      try {
        // [LMS] Máy chủ nhận và chấm bài trước, sau đó mới cho tải đáp án.
        if (window.LMS && window.LMS.on && mode === "full") {
          const r = await window.LMS.submit(test.testId, { clientId: draft.attemptId, answers: picks, seconds: (draft.elapsedMs || 0) / 1000 });
          if (!r.released) { submitted = true; removeKey(key); session.persist = null; return window.LMS.submitted(r); }
        }
        k = await loadKey(test);
      }
      catch (e) {
        lock(false);
        submitting = false; submitBtn.disabled = false; submitBtn.textContent = "Nộp bài";
        errBox.textContent = "Chưa chấm được: " + e.message + " Bài làm của em vẫn được giữ. Em kiểm tra mạng rồi bấm Nộp bài lại nhé.";
        errBox.hidden = false;
        return;
      }
      if (token !== routeToken) return; // đã rời trang
      let res;
      try {
        res = score({ testId: paper.testId, version: paper.version, questions: qs }, k, picks);
      } catch (e) {
        lock(false);
        submitting = false; submitBtn.disabled = false; submitBtn.textContent = "Nộp bài";
        errBox.textContent = "Không chấm được vì dữ liệu đề hoặc đáp án không khớp (" + e.message + "). Bài làm vẫn được giữ, chưa ghi điểm.";
        errBox.hidden = false;
        return;
      }
      persist();
      const status = {};
      res.details.forEach((d) => { status[d.id] = d.status; });
      const att = {
        attemptId: draft.attemptId, testId: paper.testId, version: paper.version, mode,
        startedAt: draft.startedAt, submittedAt: new Date().toISOString(), elapsedMs: draft.elapsedMs,
        settings: draft.settings || {}, order: order.slice(), optOrder: draft.optOrder, picks, flags: Object.assign({}, draft.flags),
        score: { correct: res.correct, wrong: res.wrong, blank: res.blank, total: res.total, percent: res.percent },
        status, keyStatus: k.status || ""
      };
      if (App.ToeicSubmit && App.ToeicSubmit.stampOwner) App.ToeicSubmit.stampOwner(att, draft, readHistory()[att.testId]);
      const saved = saveAttempt(att);
      submitted = true;
      removeKey(key);
      if (saved === "fail") App.toast && App.toast("Không lưu được bài trên máy này. Kết quả chỉ hiển thị lần này.");
      // [Gửi kết quả TOEIC] Gửi tóm tắt kết quả vừa chấm (chỉ lượt làm cả đề). Số câu là số gốc trong đề
      // (không phụ thuộc thứ tự đảo); câu bỏ trống tính là câu sai.
      if (mode === "full" && App.ToeicSubmit) {
        App.ToeicSubmit.submit({ attemptId: att.attemptId, part: 5, testNumber: test.number, student: draft.student,
          submittedAt: att.submittedAt, correct: res.correct, total: res.total,
          wrong: res.details.filter((d) => d.status !== "correct").map((d) => paper.byId.get(d.id).number) });
      }
      session.persist = null;
      teardown();
      const n = attemptsOf(test.testId).findIndex((a) => a.attemptId === att.attemptId) + 1;
      history.replaceState(null, "", hashFor(test, "result", n > 0 ? n : 0));
      showResult(paper, skills, n > 0 ? n : 0, { attempt: att, key: k }, routeToken);
    }

    if (window.LMS && window.LMS.on) window.LMS.track(test.testId, order.length, () => Object.keys(draft.picks).length);
    const submitBtn = el("button", { class: "btn p1-submit", type: "button", onclick: confirmSubmit }, "Nộp bài");
    const newBtn = mode === "full" ? el("button", { class: "btn btn-sm btn-outline", type: "button", onclick: async () => {
      const ok = await App.modal({ title: "Bắt đầu lượt mới?", body: el("p", {}, "Bài đang làm dở của đề này sẽ bị xóa."), confirmText: "Bắt đầu lượt mới", cancelText: "Giữ bài đang làm" });
      if (!ok) return;
      submitted = true; removeKey(key); session.persist = null; route();
    } }, "Bỏ bài này, làm lượt mới") : null;

    const viewBtns = [[1, "1 câu"], [5, "5 câu"], [0, "Tất cả"]].map(([v, t]) => el("button", { type: "button", class: "ls-seg-btn", "data-view": String(v), onclick: () => setView(v) }, t));
    const autoInput = el("input", { type: "checkbox", checked: P.get().auto, onchange: () => P.set({ auto: autoInput.checked }) });
    const autoRow = LS.settingRow(autoInput, "Tự sang câu sau khi chọn (kiểu xem 1 câu)");
    function paintView() {
      viewBtns.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.view) === view)));
      autoInput.disabled = view !== 1;
    }
    const shuf = draft.settings && [draft.settings.shuffleQuestions ? "đã đảo thứ tự câu" : "", draft.settings.shuffleOptions ? "đã đảo thứ tự phương án" : ""].filter(Boolean).join(", ");
    shell = RD.openApp(C.container, {
      part: 5, title: test.title, badge: mode === "retry" ? "Làm lại câu sai" : null, status: counter, submit: submitBtn,
      settings: LS.createSettings({
        sections: [
          { title: "Số câu mỗi trang", nodes: el("div", { class: "ls-seg", role: "group", "aria-label": "Số câu mỗi trang" }, viewBtns) },
          { title: "Chuyển câu", nodes: autoRow },
          newBtn ? { title: "Bài đang làm", nodes: newBtn } : null],
        guide: [
          "Chọn từ hoặc cụm từ phù hợp để điền vào chỗ trống.",
          "Phím A, B, C, D chọn đáp án cho câu có viền đậm.",
          shuf ? "Lượt này " + shuf + ". Thứ tự được giữ cố định trong cả lượt." : null,
          keyNote(), CAN_STORE ? storageNote() : null],
        shortcuts: [["A B C D", "Chọn đáp án của câu đang làm"], ["N", "Câu sau"], ["P", "Câu trước"], ["Tab", "Chuyển giữa các câu"]]
      }),
      notice: [errBox, CAN_STORE ? null : storageNote()],
      main: qList,
      sheet: [el("div", { class: "rd-sheet-head" }, el("h2", {}, "Bảng câu"), counts), board,
        el("button", { class: "btn btn-sm btn-outline rd-blank", type: "button", onclick: gotoBlank }, "Tới câu chưa làm")],
      bottom: (sheetBtn) => el("div", { class: "rd-bar" }, prevBtn, pageText, sheetBtn, nextBtn)
    });
    document.addEventListener("keydown", onKey);
    paintView();
    goTo(cur, !resumed);
    const done = Object.keys(draft.picks).length;
    if (resumed && (done || Object.keys(draft.flags).length) && App.toast) App.toast("Đang làm tiếp bài dở, đã chọn " + done + "/" + order.length + " câu.");

    session = { persist, cleanup: () => { clearTimeout(advanceTimer); document.removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", onVis); } };
  }

  // ================= 3. Kết quả và chữa bài =================
  function showResult(paper, skills, n, passed, token) {
    const test = paper.test;
    const list = V ? [] : attemptsOf(test.testId);   // giáo viên xem bài đã nộp: không trộn lượt làm thử trên máy này
    let att = passed && passed.attempt;
    if (!att) att = n ? list[n - 1] : list[list.length - 1];
    if (!att) return showError("Chưa có bài đã nộp", "Em chưa nộp bài đề này trên trình duyệt này.", null);
    const attIndex = list.findIndex((a) => a.attemptId === att.attemptId) + 1;
    setFocus(true);
    const subtitle = (att.mode === "retry" ? "Lượt làm lại câu sai" : "Bài làm cả đề") + (attIndex ? " · lượt " + attIndex : "") + (att.submittedAt ? " · nộp lúc " + fmtDate(att.submittedAt) : "");

    if (att.version !== paper.version) {
      // Không ghép bài khác phiên bản: chỉ hiện điểm đã lưu.
      C.container.innerHTML = "";
      appendAll(C.container, header(paper, subtitle),
        el("p", { class: "alert alert-warn" }, "Lượt này làm trên phiên bản đề cũ. Đề đã được cập nhật nên không hiển thị chữa bài chi tiết."),
        att.score ? el("p", {}, "Kết quả đã lưu: ", el("strong", {}, fmtScore(att))) : null,
        historyBlock(test, list, attIndex),
        V ? V.backLink() : el("div", { class: "btn-row" }, el("a", { class: "btn", href: hashFor(test, "full") }, "Làm đề này"), el("a", { class: "btn btn-ghost", href: "#" }, "Quay về danh sách")));
      return;
    }
    if (passed && passed.key) return render(passed.key);
    showLoading("Đang tải đáp án...");
    const ac = (inflight = typeof AbortController === "function" ? new AbortController() : null);
    loadKey(test, ac ? ac.signal : undefined).then((k) => { if (token === routeToken) render(k); }).catch((e) => {
      if (token !== routeToken || (e && e.name === "AbortError")) return;
      showError("Không tải được đáp án", e.message + " Kết quả đã lưu vẫn còn. Em bấm Tải lại nhé.", route);
    });

    function render(k) {
      const qs = (att.order || []).map((id) => paper.byId.get(id)).filter(Boolean);
      let res;
      try { res = score({ testId: paper.testId, version: paper.version, questions: qs }, k, att.picks || {}); }
      catch (e) { return showError("Không chấm lại được để chữa bài", e.message, route); }
      const sc = att.score || res; // điểm đã lưu của lượt
      const det = {};
      res.details.forEach((d) => { det[d.id] = d; });

      // Thống kê theo kỹ năng
      const bySkill = {};
      res.details.forEach((d) => {
        const s = bySkill[d.skill] || (bySkill[d.skill] = { correct: 0, total: 0 });
        s.total++; if (d.status === "correct") s.correct++;
      });
      const skillTable = el("details", { class: "p5-skills" },
        el("summary", {}, "Theo nhóm kiến thức"),
        el("table", { class: "p5-skill-table" },
          el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Nhóm kiến thức"), el("th", { scope: "col" }, "Đúng"), el("th", { scope: "col" }, "Số câu"), el("th", { scope: "col" }, "%"))),
          el("tbody", {}, Object.keys(bySkill).map((s) => el("tr", {},
            el("th", { scope: "row" }, skills[s] || s),
            el("td", {}, String(bySkill[s].correct)),
            el("td", {}, String(bySkill[s].total)),
            el("td", {}, String(Math.round(100 * bySkill[s].correct / bySkill[s].total))))))));

      const optOrder = att.optOrder || {};
      const orderOf = (q) => (Array.isArray(optOrder[q.id]) ? optOrder[q.id] : CODES);
      const shown = (q, code) => CODES[orderOf(q).indexOf(code)] || code;
      const pick = (q, code, cls) => el("strong", { class: cls }, "(" + shown(q, code) + ") ", el("span", { lang: "en" }, q.options[code]));

      /** Chữa một câu: đủ bốn phương án theo thứ tự học sinh đã thấy, lời giải nếu dữ liệu có, phần phụ nằm trong mục mở rộng. */
      function solution(q) {
        const d = det[q.id], mine = d.selected, keyCode = d.correctAnswer;
        const vocab = (Array.isArray(d.vocabulary) ? d.vocabulary : []).filter((v) => v && isText(v.word));
        return el("article", { class: "rd-sol p5-sol", "data-id": q.id, "data-number": String(q.number), "data-status": d.status },
          el("div", { class: "rd-sol-head" },
            el("h2", { class: "rd-sol-num", tabindex: "-1" }, "Câu " + q.number),
            el("span", { class: "p1-badge is-" + d.status }, window.ReviewNav.statusText(d.status)),
            att.flags && att.flags[q.id] ? el("span", { class: "p2-flag-tag" }, "⚑ Đã đánh dấu") : null,
            d.needsReview ? el("span", { class: "p5-review-tag" }, "⚠ Cần rà soát") : null),
          el("p", { class: "rd-sol-q", lang: "en" }, sentence(q.question)),
          App.ToeicReading.optionList({ order: orderOf(q), text: (c) => q.options[c], mine, key: keyCode }),
          mine ? null : el("p", { class: "rd-sol-blank" }, (V ? "Học sinh" : "Em") + " bỏ trống câu này."),
          d.needsReview ? el("p", { class: "alert alert-warn p5-note" }, "Câu này cần rà soát: đáp án vẫn tính trong điểm luyện tập nhưng có thể có cách hiểu khác." + (isText(d.note) ? " Ghi chú: " + d.note : "")) : null,
          isText(d.explanation) ? el("div", { class: "rv-expl" }, el("h3", {}, "Giải thích"), el("p", {}, d.explanation)) : null,
          el("p", { class: "p5-completed" }, el("strong", {}, "Câu hoàn chỉnh: "), el("span", { lang: "en" }, sentence(q.question, q.options[keyCode], "is-key"))),
          el("details", { class: "rd-extra" }, el("summary", {}, "Kiến thức và ghi chú"),
            el("p", {}, "Nhóm kiến thức: " + (skills[d.skill] || d.skill || "chưa phân loại")),
            isText(d.translation) ? el("p", {}, "Bản dịch: " + d.translation) : null,
            vocab.length ? el("ul", {}, vocab.map((v) => el("li", {}, el("strong", { lang: "en" }, v.word), isText(v.meaning) ? ": " + v.meaning : ""))) : null,
            !d.needsReview && isText(d.note) ? el("p", {}, "Ghi chú: " + d.note) : null,
            isText(d.explanation) ? null : el("p", { class: "muted" }, "Đề này chưa có lời giải thích và bản dịch cho từng câu."),
            el("p", { class: "muted" }, PRACTICE_MSG + ".")));
      }
      const items = qs.map((q) => ({ id: q.id, q, number: q.number, status: det[q.id].status, flagged: !!(att.flags && att.flags[q.id]), review: !!det[q.id].needsReview }));
      const stage = el("div", { class: "rd-stage" });
      let listMode = false;
      const nav = window.ReviewNav.create({
        items, filters: V ? ["all", "wrong", "blank", "review"] : ["all", "wrong", "blank", "flag", "review"], start: (items.find((x) => x.status === "wrong") || items[0]).id,
        onShow(x) {
          if (shell) shell.closeSheet();
          if (!x) stage.replaceChildren(nav.emptyBox());
          else if (listMode) stage.replaceChildren(overview());
          else { stage.replaceChildren(solution(x.q)); if (shell) shell.app.scrollTop(); }
        }
      });
      /** Danh sách tổng hợp theo bộ lọc đang chọn. Bấm một dòng để mở chữa câu đó. */
      const overview = () => el("ol", { class: "rd-list" }, nav.visible().map((x) => {
        const d = det[x.id];
        return el("li", {}, el("button", { type: "button", class: "rd-row is-" + x.status + (x === nav.current ? " is-current" : ""), "data-id": x.id, onclick: () => { setList(false); nav.show(x); const h = stage.querySelector(".rd-sol-num"); if (h) h.focus({ preventScroll: true }); } },
          el("b", {}, String(x.number)),
          el("span", { class: "rd-row-q", lang: "en" }, sentence(x.q.question)),
          el("span", { class: "rd-row-a" }, d.selected ? [V ? "Học sinh chọn " : "Em chọn ", pick(x.q, d.selected, "is-" + x.status)] : "Bỏ trống",
            x.status === "correct" ? null : [el("br"), "Đáp án ", pick(x.q, d.correctAnswer, "is-correct")])));
      }));
      const listBtn = el("button", { type: "button", class: "btn btn-sm btn-outline rd-list-btn", onclick: () => { setList(!listMode); nav.show(nav.current || nav.visible()[0] || null); } });
      function setList(on) { listMode = on; listBtn.textContent = on ? "Chữa từng câu" : "Danh sách tổng hợp"; nav.stepper.hidden = on; }
      setList(false);

      const toRetry = res.details.filter((d) => d.status !== "correct").map((d) => d.id);
      const startRetry = () => {
        const order = paper.questions.map((q) => q.id).filter((id) => toRetry.indexOf(id) !== -1);
        const d = newDraft(paper, "retry", order, false, { shuffleQuestions: false, shuffleOptions: false, from: att.attemptId });
        writeJson(draftKey(test.testId, "retry"), d);
        go(hashFor(test, "retry"));
      };
      shell = RD.openApp(C.container, {
        part: 5, title: test.title, result: true, badge: V ? "Bài đã nộp" : att.mode === "retry" ? "Kết quả làm lại" : "Kết quả",
        status: el("span", { class: "ls-count" }, sc.correct + "/" + sc.total),
        settings: LS.createSettings({
          guide: ["Chọn một bộ lọc thì nút trước, sau chỉ đi qua các câu trong bộ lọc đó.", V ? V.guide : "Nhãn A–D là thứ tự em đã thấy khi làm bài.", V ? null : keyNote()],
          shortcuts: [["← →", "Câu trước, câu sau"]]
        }),
        main: [App.ToeicReview.createSummary({
          main: sc.correct + "/" + sc.total, percent: pct(sc),
          chips: [["is-correct", "Đúng " + sc.correct], ["is-wrong", "Sai " + sc.wrong], ["is-blank", "Bỏ trống " + sc.blank]],
          actions: V ? V.backLink() : [
            toRetry.length ? el("button", { class: "btn btn-outline rd-retry", type: "button", onclick: startRetry }, "Làm lại câu sai, trống (" + toRetry.length + ")") : null,
            el("a", { class: "btn btn-outline", href: hashFor(test, "full") }, "Làm lại đề")],
          notice: V ? V.info : null,
          status: !V && att.mode === "full" && App.ToeicSubmit ? App.ToeicSubmit.statusNode(att.attemptId) : null,
          details: [
            el("p", {}, subtitle + "."),
            el("p", {}, "Điểm luyện tập. " + PRACTICE_MSG + ". Không quy đổi sang thang 990."),
            att.elapsedMs >= 1000 ? el("p", {}, "Thời gian làm: " + fmtDuration(att.elapsedMs)) : null,
            att.mode === "retry" ? el("p", {}, "Lượt làm lại chỉ chấm các câu đang luyện và được lưu riêng, không thay kết quả bài làm cả đề.") : null,
            skillTable, historyBlock(test, list, attIndex)]
        }),
        el("div", { class: "rd-filterbar" }, nav.filterBar, listBtn), stage],
        sheet: [el("div", { class: "rd-sheet-head" }, el("h2", {}, "Bảng câu")), nav.grid, nav.legend],
        bottom: (sheetBtn) => el("div", { class: "rd-bar" }, sheetBtn, nav.stepper)
      });
      nav.start();
      session = { persist: null, cleanup: () => nav.destroy() };
    }
  }

  function historyBlock(test, list, attIndex) {
    if (list.length < 2) return null;
    return el("details", { class: "p2-history" },
      el("summary", {}, "Lịch sử các lượt nộp (" + list.length + ")"),
      el("ol", {}, list.map((a, i) => el("li", {},
        i + 1 === attIndex ? el("strong", {}, "Lượt " + (i + 1) + " (đang xem)") : el("a", { href: hashFor(test, "result", i + 1) }, "Lượt " + (i + 1)),
        " · " + fmtDate(a.submittedAt) + " · " + (a.mode === "retry" ? "làm lại câu sai · " : "") +
          (a.score ? fmtScore(a) : "chưa chấm") + (a.version !== test.version ? " · phiên bản cũ" : "")))));
  }

  Toeic.registerPartModule(PART_ID, { mount, score });
})();
