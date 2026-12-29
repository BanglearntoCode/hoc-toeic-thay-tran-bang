/*
 * READING PART 6 – TEXT COMPLETION (HOÀN THÀNH ĐOẠN VĂN) – module làm bài
 * =====================================================================
 * Được toeic-part.js tải khi mở toeic-part.html?part=6 (danh_sach_part.json: status "available",
 * module "assets/js/toeic/parts/part-6.js"). Chỉ đăng ký qua App.Toeic.registerPartModule.
 * Dùng lại giao diện Part 1–5 (lớp p1-, p2-, p3-, p5- trong toeic.css) + lớp p6-….
 *
 * Dữ liệu (data/KHOA_LUYEN_DE_TOEIC/READING/PART_6/), sinh từ gói giáo viên (rebuild.py), KHÔNG sửa tay:
 *   index.json               tests[] {testId, version, totalQuestions, totalPassages, questions, answers}
 *   test_XX/questions.json   {testId, version, passages[] {id, position, genre, body, source, questionIds},
 *                             questions[] {id, passageId, number, options {A,B,C,D}}}
 *                            body chứa đúng một dấu {{<id câu>}} cho mỗi câu của đoạn (vd {{P6_T01_Q141}}).
 *   test_XX/answers.json     {testId, version, status, answers {id: {correctAnswer, explanation, vocabulary, needsReview}}, passageNotes {mã đoạn: {translation[]}}}
 * URL: indexURL tuyệt đối (document.baseURI) → new URL(t.questions, indexURL), new URL(t.answers, indexURL).
 * answers.json CHỈ được tải khi nộp bài (hoặc xem lại bài đã nộp). Web tĩnh: ai cũng mở được tệp này qua mạng.
 *
 * Chấm điểm: score(paper, key, picks) – chuyển nguyên quy tắc từ score.mjs của gói (kiểm tra testId/version,
 *   chấm theo key.answers[q.id].correctAnswer – mã gốc, tách đúng/sai/trống, percent = 100 * đúng / tổng).
 * Đảo phương án (tùy chọn khi bắt đầu lượt mới): lưu một lần mảng mã gốc của từng câu (vd ["C","A","D","B"]).
 *   Radio: name = q.id, value = mã gốc. Nhãn hiển thị A–D theo vị trí. Thứ tự đoạn và chỗ trống luôn giữ như Word.
 * Luyện lại: chỉ các câu sai/bỏ trống, hiển thị trong đoạn gốc; các chỗ trống khác bị khóa (điền sẵn đáp án).
 *
 * Màn hình (hash):  (trống) danh sách · #test-01 làm bài (hoặc màn bắt đầu) · #test-01-ket-qua lượt gần nhất
 *                   #test-01-luot-N lượt N · #test-01-luyen-lai luyện lại câu sai/bỏ trống
 * Lưu trên trình duyệt (website chưa có tài khoản học sinh):
 *   tb-toeic-draft-v1-TOEIC_R_P6-<testId>[-retry]   bài đang làm (testId, version, attemptId, câu, thứ tự phương án,
 *                                                   picks, cờ, đoạn đang xem, thời gian)
 *   tb-toeic-history-v1-TOEIC_R_P6                  lịch sử đã nộp (mỗi lượt riêng, chống ghi trùng theo attemptId)
 */
(function () {
  "use strict";

  const App = window.App || {};
  if (!App.Toeic || !App.el) return;
  const { el, Toeic } = App;
  const RD = App.ToeicReading, LS = window.ListeningUI;   // khung làm bài và chữa bài dùng chung của Reading

  const V = App.ToeicStaffView || null;   // giáo viên đang xem một bài học sinh đã nộp (?bai-nop=)
  const PART_ID = "TOEIC_R_P6";
  const CODES = ["A", "B", "C", "D"];
  const DRAFT_PREFIX = "tb-toeic-draft-v1-" + PART_ID + "-";
  const HISTORY_KEY = "tb-toeic-history-v1-" + PART_ID;
  const MAX_HISTORY_PER_TEST = 30;
  const CAN_STORE = typeof App.storageAvailable === "function" ? App.storageAvailable() : false;
  const PRACTICE_MSG = "Đáp án luyện tập chưa đối chiếu đáp án chính thức";
  const SUPPLEMENT = "Đoạn bổ sung";
  const MARK_RE = /\{\{([^{}]+)\}\}/g;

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
      result.details.push(Object.assign({ id: q.id, selected, status }, answer, { answerText: q.options[answer.correctAnswer] }));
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
      const tests = (idx && Array.isArray(idx.tests) ? idx.tests : [])
        .filter((t) => t && /^P6_T\d{2}$/.test(t.testId) && isText(t.version) && Number.isInteger(t.test) && isText(t.questions) && isText(t.answers))
        .map((t) => ({
          testId: t.testId,
          version: t.version,
          number: t.test,
          slug: String(t.test).padStart(2, "0"),
          title: String(t.title || "Test " + String(t.test).padStart(2, "0")),
          totalQuestions: Number(t.totalQuestions) || 0,
          totalPassages: Number(t.totalPassages) || 0,
          questionsURL: resolveInside(t.questions, indexURL),
          answersURL: resolveInside(t.answers, indexURL)
        }))
        .sort((a, b) => a.number - b.number);
      if (!tests.length) throw new Error("Danh sách đề trống.");
      return { tests };
    });
    indexPromise.catch(() => { indexPromise = null; });
    return indexPromise;
  }

  /** Tải và kiểm tra questions.json: testId, version, đoạn – câu – dấu chỗ trống khớp nhau, đủ 4 lựa chọn. */
  function loadPaper(test, signal) {
    if (paperCache[test.testId]) return paperCache[test.testId];
    const p = fetchJson(test.questionsURL, signal).then((d) => {
      if (!d || typeof d !== "object") bad("không đọc được nội dung");
      if (d.testId !== test.testId) bad("mã đề không khớp (" + d.testId + ")");
      if (d.version !== test.version) bad("phiên bản đề không khớp danh sách");
      if (!Array.isArray(d.questions) || !d.questions.length) bad("không có câu hỏi");
      if (!Array.isArray(d.passages) || !d.passages.length) bad("không có đoạn văn");
      const byId = new Map();
      const questions = d.questions.map((q, i) => {
        if (!q || !isText(q.id)) bad("câu thứ " + (i + 1) + " thiếu mã");
        if (byId.has(q.id)) bad("mã câu bị trùng " + q.id);
        if (!Number.isInteger(q.number)) bad("câu " + q.id + " thiếu số câu");
        if (!isText(q.passageId)) bad("câu " + q.number + " thiếu mã đoạn");
        const o = q.options;
        if (!o || typeof o !== "object" || Array.isArray(o) || Object.keys(o).length !== 4 || !CODES.every((c) => isText(o[c]))) bad("câu " + q.number + " cần đúng 4 lựa chọn A–D");
        const qq = { id: q.id, number: q.number, passageId: q.passageId, options: { A: o.A, B: o.B, C: o.C, D: o.D } };
        byId.set(q.id, qq);
        return qq;
      });
      const pSeen = new Set(), owner = new Map();
      const passages = d.passages.map((ps, i) => {
        if (!ps || !isText(ps.id)) bad("đoạn thứ " + (i + 1) + " thiếu mã");
        if (pSeen.has(ps.id)) bad("mã đoạn bị trùng " + ps.id);
        pSeen.add(ps.id);
        if (!isText(ps.body)) bad("đoạn " + ps.id + " thiếu nội dung");
        if (!Array.isArray(ps.questionIds) || !ps.questionIds.length) bad("đoạn " + ps.id + " không có câu hỏi");
        ps.questionIds.forEach((id) => {
          const q = byId.get(id);
          if (!q) bad("đoạn " + ps.id + " nhắc tới câu không có " + id);
          if (owner.has(id)) bad("câu " + id + " thuộc nhiều đoạn");
          owner.set(id, ps.id);
          if (q.passageId !== ps.id) bad("câu " + q.number + " có passageId không khớp đoạn " + ps.id);
          if (ps.body.split("{{" + id + "}}").length !== 2) bad("đoạn " + ps.id + " phải chứa đúng một chỗ trống {{" + id + "}}");
        });
        const marks = (ps.body.match(MARK_RE) || []).map((m) => m.slice(2, -2));
        if (marks.length !== ps.questionIds.length || marks.some((m) => ps.questionIds.indexOf(m) === -1)) bad("đoạn " + ps.id + " có dấu chỗ trống lạ");
        const qIds = marks.slice(); // thứ tự chỗ trống trong đoạn
        return { id: ps.id, position: ps.position, genre: isText(ps.genre) ? ps.genre : "", source: ps.source === "supplement" ? "supplement" : String(ps.source || ""), body: ps.body, questionIds: qIds };
      });
      questions.forEach((q) => { if (!owner.has(q.id)) bad("câu " + q.number + " không thuộc đoạn nào"); });
      if (test.totalQuestions && questions.length !== test.totalQuestions) bad("số câu (" + questions.length + ") khác danh sách (" + test.totalQuestions + ")");
      if (test.totalPassages && passages.length !== test.totalPassages) bad("số đoạn (" + passages.length + ") khác danh sách (" + test.totalPassages + ")");
      // Thứ tự câu theo thứ tự đoạn và vị trí chỗ trống (như Word).
      const ordered = [];
      passages.forEach((ps) => ps.questionIds.forEach((id) => ordered.push(byId.get(id))));
      const pById = new Map(passages.map((x) => [x.id, x]));
      return { test, testId: d.testId, version: d.version, passages, pById, questions: ordered, byId };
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
  const genreLabel = (g) => (g ? g.charAt(0) + g.slice(1).toLowerCase() : "");
  /** Tách body thành các nút text và nút chỗ trống (gapFn(id) trả về phần tử). Không dùng innerHTML. */
  function passageNodes(body, gapFn) {
    const out = [];
    let last = 0, m;
    MARK_RE.lastIndex = 0;
    while ((m = MARK_RE.exec(body))) {
      if (m.index > last) out.push(document.createTextNode(body.slice(last, m.index)));
      out.push(gapFn(m[1]));
      last = m.index + m[0].length;
    }
    if (last < body.length) out.push(document.createTextNode(body.slice(last)));
    return out;
  }
  const passageMeta = (ps) => [
    ps.genre ? el("span", { class: "p6-genre" }, genreLabel(ps.genre)) : null,
    ps.source === "supplement" ? el("span", { class: "p6-supp" }, SUPPLEMENT) : null];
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
    loadIndex().then(({ tests }) => {
      if (token !== routeToken) return;
      const test = tests.find((t) => t.slug === r.slug);
      if (!test) return showError("Không tìm thấy đề", "Đường dẫn không đúng. Em quay về danh sách và chọn lại đề nhé.", null);
      return loadPaper(test, signal).then((paper) => {
        if (token !== routeToken) return; // đã chuyển sang màn khác: bỏ kết quả cũ
        if (r.view === "result") return showResult(paper, r.attempt, null, token);
        showTest(paper, r.mode);
      });
    }).catch((e) => {
      if (token !== routeToken || (e && e.name === "AbortError")) return;
      console.error("[TOEIC Part 6]", e);
      showError("Không tải được dữ liệu", e.message + " Bài làm dở (nếu có) vẫn được giữ. Em kiểm tra mạng rồi bấm Tải lại nhé.", route);
    });
  }

  /** [Giáo viên] Dựng màn hình chữa bài từ bài học sinh đã nộp trên hệ thống. */
  function showSubmission(token) {
    setFocus(true);
    showLoading("Đang tải bài đã nộp...");
    Promise.all([V.load(), loadIndex()]).then(([s, { tests }]) => {
      const test = tests.find((t) => t.testId === s.exerciseId);
      if (!test) throw new Error("Bài nộp này không thuộc Part 6.");
      return loadPaper(test).then((paper) => { if (token === routeToken) showResult(paper, 0, { attempt: s.attempt(paper) }, token); });
    }).catch((e) => {
      if (token !== routeToken) return;
      console.warn("[TOEIC Part 6]", e);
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
      Array.isArray(d.passages) && d.passages.length && d.passages.every((id) => paper.pById.has(id)) &&
      d.optOrder && typeof d.optOrder === "object" && d.order.every((id) => Array.isArray(d.optOrder[id]) && d.optOrder[id].length === 4 && CODES.every((c) => d.optOrder[id].indexOf(c) !== -1)) &&
      d.picks && typeof d.picks === "object" && (!d.locked || typeof d.locked === "object");
  }

  // ================= 1. Danh sách đề =================
  function showList(token) {
    setFocus(false);
    showLoading("Đang tải danh sách đề...");
    loadIndex().then(({ tests }) => {
      if (token !== routeToken) return;
      C.container.innerHTML = "";
      appendAll(C.container,
        el("p", { class: "p1-intro" }, "Chọn một đề để luyện tập. Mỗi đề gồm các đoạn văn có chỗ trống đánh số; em đọc cả đoạn rồi chọn từ, cụm từ hoặc câu phù hợp cho từng chỗ trống. Không có audio."),
        storageNote(),
        el("ul", { class: "p1-test-grid" }, tests.map(testCard)));
    }).catch((e) => {
      if (token !== routeToken) return;
      console.error("[TOEIC Part 6]", e);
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
        el("span", { class: "p1-test-count" }, (t.totalPassages ? t.totalPassages + " đoạn · " : "") + t.totalQuestions + " câu")),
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
  const SUBTITLE = "Reading Part 6 · Text Completion – Hoàn thành đoạn văn";

  // ================= 2. Bắt đầu / làm bài =================
  function showTest(paper, mode) {
    const test = paper.test;
    const key = draftKey(test.testId, mode);
    const stored = readJson(key);
    if (validDraft(stored, paper, mode)) {
      // [Gửi kết quả TOEIC] Bài làm dở cũ chưa có thông tin học sinh: hỏi rồi làm tiếp đúng bài đó (không tạo lượt mới).
      const Sub = App.ToeicSubmit;
      if (mode === "full" && Sub && !Sub.validStudent(stored.student)) {
        setFocus(true);
      return Sub.ask(C.container, { part: 6, testNumber: test.number, resumed: true }, (s) => {
          stored.student = s;
          writeJson(key, stored);
          runTest(paper, mode, stored, true);
        });
      }
      return runTest(paper, mode, stored, true);
    }
    const staleVersion = stored && stored.testId === test.testId && stored.version && stored.version !== paper.version;
    if (stored) removeKey(key); // không ghép bài khác phiên bản / sai cấu trúc
    if (mode === "retry") {
      return showError("Không có bài luyện lại", "Em mở phần luyện lại từ trang kết quả (nút \"Luyện lại câu sai và bỏ trống\") nhé.", null);
    }
    showStart(paper, staleVersion);
  }

  function showStart(paper, staleVersion) {
    const test = paper.test;
    setFocus(true);
    const shufO = el("input", { type: "checkbox" });
    const startBtn = el("button", { class: "btn", type: "button" }, "Bắt đầu làm bài");
    // [Gửi kết quả TOEIC] Form thông tin học sinh ngay trên màn hình bắt đầu.
    const Sub = App.ToeicSubmit;
    const F = Sub ? Sub.fields({ part: 6, testNumber: test.number }) : null;
    startBtn.addEventListener("click", () => {
      const student = F ? F.read() : null;
      if (F && !student) return; // chưa đủ thông tin: chưa tạo lượt, chưa bấm giờ
      const d = newDraft(paper, "full", paper.questions.map((q) => q.id), paper.passages.map((p) => p.id), shufO.checked, null, { shuffleOptions: shufO.checked });
      if (student) d.student = student;
      writeJson(draftKey(test.testId, "full"), d);
      runTest(paper, "full", d, false);
    });
    const qs = paper.questions;
    C.container.innerHTML = "";
    appendAll(C.container,
      header(paper, SUBTITLE),
      F ? el("div", { class: "tsub-start-card" }, F.node) : null,
      staleVersion ? el("p", { class: "alert alert-warn" }, "Đề đã được cập nhật phiên bản mới. Bài làm dở của phiên bản cũ không thể ghép vào nên em bắt đầu lượt mới nhé.") : null,
      el("section", { class: "p5-start" },
        el("p", {}, "Đề có " + paper.passages.length + " đoạn văn, " + qs.length + " câu (câu " + qs[0].number + "–" + qs[qs.length - 1].number + "). Mỗi chỗ trống chọn một trong bốn phương án A–D."),
        paper.passages.some((p) => p.source === "supplement") ? el("p", { class: "muted" }, "Đề này có đoạn được đánh dấu \"" + SUPPLEMENT + "\" (biên soạn bổ sung, không có trong bản in gốc).") : null,
        el("fieldset", { class: "p3-modes p5-opts-set" },
          el("legend", {}, "Tùy chọn cho lượt mới"),
          el("label", { class: "p3-check" }, shufO, " Đảo thứ tự phương án")),
        el("p", { class: "muted" }, "Mặc định giữ nguyên thứ tự như đề in. Thứ tự đoạn và chỗ trống luôn giữ như đề; thứ tự phương án đã chọn được giữ cố định trong cả lượt."),
        keyNote(),
        storageNote(),
        el("div", { class: "btn-row" }, startBtn, F ? el("a", { class: "btn btn-ghost", href: "#" }, "Quay lại") : null)));
    if (F) F.focus(); else startBtn.focus();
  }

  function newDraft(paper, mode, order, passages, shuffleOptions, locked, settings) {
    const optOrder = {};
    order.forEach((id) => { optOrder[id] = shuffleOptions ? shuffled(CODES) : CODES.slice(); });
    const now = new Date().toISOString();
    return {
      v: 1, testId: paper.testId, version: paper.version, mode, attemptId: uid(),
      order: order.slice(), passages: passages.slice(), locked: locked || {}, optOrder, picks: {}, flags: {}, pos: 0, cur: order[0],
      settings: settings || {}, startedAt: now, updatedAt: now, elapsedMs: 0
    };
  }

  function runTest(paper, mode, draft, resumed) {
    const test = paper.test;
    const key = draftKey(test.testId, mode);
    const order = draft.order;
    const inOrder = new Set(order);
    const qs = order.map((id) => paper.byId.get(id));
    const passages = draft.passages.map((id) => paper.pById.get(id));
    const locked = draft.locked || {};
    Object.keys(draft.picks).forEach((id) => { if (!inOrder.has(id) || CODES.indexOf(draft.picks[id]) === -1) delete draft.picks[id]; });
    if (!draft.flags || typeof draft.flags !== "object") draft.flags = {};
    Object.keys(draft.flags).forEach((id) => { if (!inOrder.has(id) || draft.flags[id] !== true) delete draft.flags[id]; });
    if (!(draft.pos >= 0 && draft.pos < passages.length)) draft.pos = 0;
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
    // ---- Đoạn văn: mỗi chỗ trống gắn với một câu theo ID; bấm chỗ trống tới câu, chọn câu thì chỗ trống nổi lên ----
    let gaps = {};
    const gapLabel = (id) => {
      const q = paper.byId.get(id), pick = draft.picks[id];
      return "Chỗ trống " + q.number + ": " + (pick ? "đã điền " + q.options[pick] : "chưa chọn") + (draft.flags[id] ? ", đánh dấu" : "") + ". Bấm để tới câu " + q.number + ".";
    };
    const passageText = (ps, api) => {
      gaps = {};
      return el("div", { class: "p6-text", lang: "en" }, passageNodes(ps.body, (id) => {
        const q = paper.byId.get(id), num = el("span", { class: "p6-gap-num" }, "(" + q.number + ")");
        if (!inOrder.has(id)) {
          // Ngoài lượt luyện: khóa, điền sẵn đáp án để giữ ngữ cảnh.
          return el("span", { class: "p6-gap is-locked", "data-locked": "1", "data-qid": id }, num, " ",
            el("span", { class: "p6-gap-fill" }, locked[id] ? q.options[locked[id]] : "______"), el("span", { class: "sr-only" }, " (đã khóa, không thuộc lượt luyện)"));
        }
        return (gaps[id] = el("button", { class: "p6-gap", type: "button", "data-qid": id, onclick: () => api.goTo(id) }, num, " ", el("span", { class: "p6-gap-fill" }, "______")));
      }));
    };
    let shownGap = null;
    const exam = RD.groupExam({
      noun: "Đoạn", groups: passages, draft, persist, busy: () => submitted || submitting,
      questionsOf: (ps) => ps.questionIds.filter((id) => inOrder.has(id)).map((id) => paper.byId.get(id)),
      meta: passageMeta, text: passageText,
      prompt: (q) => [el("span", { class: "p3-q-num" }, "Câu " + q.number), el("button", { class: "rd-link p6-to-gap", type: "button", onclick: () => {
        exam.split.setTab("left");
        LS.scrollQuestionIntoVisibleArea(gaps[q.id], { scroller: exam.split.left }); gaps[q.id].focus({ preventScroll: true });
      } }, "Xem chỗ trống (" + q.number + ")")],
      onUpdate(api) {
        Object.keys(gaps).forEach((id) => {
          const g = gaps[id], pick = draft.picks[id];
          g.querySelector(".p6-gap-fill").textContent = pick ? paper.byId.get(id).options[pick] : "______";
          g.classList.toggle("is-filled", !!pick);
          g.classList.toggle("is-flagged", !!draft.flags[id]);
          g.classList.toggle("is-current", id === draft.cur);
          g.setAttribute("aria-label", gapLabel(id));
        });
        if (draft.cur !== shownGap) { shownGap = draft.cur; if (gaps[shownGap] && api.split.left.clientHeight && document.activeElement !== gaps[shownGap]) LS.scrollQuestionIntoVisibleArea(gaps[shownGap], { scroller: api.split.left }); }
      }
    });

    const errBox = el("div", { class: "alert alert-error", role: "alert", hidden: true });
    async function confirmSubmit() {
      if (submitted || submitting) return;
      persist();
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
      const lock = exam.lock;
      lock(true);
      const unlock = () => { lock(false); submitting = false; submitBtn.disabled = false; submitBtn.textContent = "Nộp bài"; };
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
        if (token !== routeToken) return;
        unlock();
        errBox.textContent = "Chưa chấm được: " + e.message + " Bài làm của em vẫn được giữ. Em kiểm tra mạng rồi bấm Nộp bài lại nhé.";
        errBox.hidden = false;
        return;
      }
      if (token !== routeToken) return; // đã rời trang
      let res;
      try {
        res = score({ testId: paper.testId, version: paper.version, questions: qs }, k, picks);
      } catch (e) {
        unlock();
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
        settings: draft.settings || {}, order: order.slice(), passages: draft.passages.slice(), locked: Object.assign({}, locked),
        optOrder: draft.optOrder, picks, flags: Object.assign({}, draft.flags),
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
        App.ToeicSubmit.submit({ attemptId: att.attemptId, part: 6, testNumber: test.number, student: draft.student,
          submittedAt: att.submittedAt, correct: res.correct, total: res.total,
          wrong: res.details.filter((d) => d.status !== "correct").map((d) => paper.byId.get(d.id).number) });
      }
      session.persist = null;
      teardown();
      const n = attemptsOf(test.testId).findIndex((a) => a.attemptId === att.attemptId) + 1;
      history.replaceState(null, "", hashFor(test, "result", n > 0 ? n : 0));
      showResult(paper, n > 0 ? n : 0, { attempt: att, key: k }, routeToken);
    }

    if (window.LMS && window.LMS.on) window.LMS.track(test.testId, order.length, () => Object.keys(draft.picks).length);
    const submitBtn = el("button", { class: "btn p1-submit", type: "button", onclick: confirmSubmit }, "Nộp bài");
    const newBtn = mode === "full" ? el("button", { class: "btn btn-sm btn-outline", type: "button", onclick: async () => {
      const ok = await App.modal({ title: "Bắt đầu lượt mới?", body: el("p", {}, "Bài đang làm dở của đề này sẽ bị xóa."), confirmText: "Bắt đầu lượt mới", cancelText: "Giữ bài đang làm" });
      if (!ok) return;
      submitted = true; removeKey(key); session.persist = null; route();
    } }, "Bỏ bài này, làm lượt mới") : null;

    shell = RD.openApp(C.container, {
      part: 6, title: test.title, badge: mode === "retry" ? "Luyện lại" : null, status: exam.counter, submit: submitBtn, sheetMode: "popup", fit: true,
      settings: LS.createSettings({
        sections: [exam.settings(), newBtn ? { title: "Bài đang làm", nodes: newBtn } : null],
        guide: [
          "Bấm một chỗ trống trong đoạn để tới câu đó. Từ em chọn hiện ngay trong đoạn văn.",
          draft.settings && draft.settings.shuffleOptions ? "Lượt này đã đảo thứ tự phương án. Thứ tự được giữ cố định trong cả lượt." : null,
          mode === "retry" ? "Chỉ các câu sai hoặc bỏ trống được mở. Các chỗ trống khác đã khóa và điền sẵn đáp án để em đọc đủ ngữ cảnh." : null,
          keyNote(), CAN_STORE ? storageNote() : null]
      }),
      notice: [errBox, CAN_STORE ? null : storageNote()],
      main: exam.split.el, sheet: exam.sheet, bottom: exam.bar
    });
    exam.closeSheet = shell.closeSheet;
    exam.start(resumed);
    const done = Object.keys(draft.picks).length;
    if (resumed && (done || Object.keys(draft.flags).length) && App.toast) App.toast("Đang làm tiếp bài dở, đã chọn " + done + "/" + order.length + " câu.");

    session = { persist, cleanup: () => { document.removeEventListener("visibilitychange", onVis); } };
  }

  // ================= 3. Kết quả và chữa bài =================
  function showResult(paper, n, passed, token) {
    const test = paper.test;
    const list = V ? [] : attemptsOf(test.testId);   // giáo viên xem bài đã nộp: không trộn lượt làm thử trên máy này
    let att = passed && passed.attempt;
    if (!att) att = n ? list[n - 1] : list[list.length - 1];
    if (!att) return showError("Chưa có bài đã nộp", "Em chưa nộp bài đề này trên trình duyệt này.", null);
    const attIndex = list.findIndex((a) => a.attemptId === att.attemptId) + 1;
    setFocus(true);
    const subtitle = (att.mode === "retry" ? "Lượt luyện lại câu sai" : "Bài làm cả đề") + (attIndex ? " · lượt " + attIndex : "") + (att.submittedAt ? " · nộp lúc " + fmtDate(att.submittedAt) : "");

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
      const inAtt = new Set(qs.map((q) => q.id));
      let res;
      try { res = score({ testId: paper.testId, version: paper.version, questions: qs }, k, att.picks || {}); }
      catch (e) { return showError("Không chấm lại được để chữa bài", e.message, route); }
      const sc = att.score || res; // điểm đã lưu của lượt
      const det = {};
      res.details.forEach((d) => { det[d.id] = d; });
      const pIds = Array.isArray(att.passages) && att.passages.length ? att.passages : paper.passages.map((p) => p.id);
      const passages = pIds.map((id) => paper.pById.get(id)).filter(Boolean);

      const lockedCode = (id) => (att.locked && att.locked[id]) || (k.answers[id] && k.answers[id].correctAnswer);
      let textMode = RD.prefs("p6", { mode: "done" }).get().mode;
      /** Ba cách xem đoạn văn. Chỉ thay nội dung tại các chỗ trống đã gắn với câu; phần còn lại của đoạn giữ nguyên. */
      function reviewText(ps, cur) {
        return el("div", { class: "p6-text", lang: "en" }, passageNodes(ps.body, (id) => {
          const q = paper.byId.get(id), d = det[id], num = el("span", { class: "p6-gap-num" }, "(" + q.number + ")");
          if (!d) { const c = textMode === "blank" ? null : lockedCode(id); return el("span", { class: "p6-gap is-locked" }, num, " ", el("span", { class: "p6-gap-fill" }, c ? q.options[c] : "______")); }
          let word = "______", cls = "";
          if (textMode === "mine") { word = d.selected ? q.options[d.selected] : "______"; cls = " is-" + d.status; }
          else if (textMode === "done" && !d.needsReview) { word = q.options[d.correctAnswer]; cls = " is-key"; }
          return el("button", { class: "p6-gap p6-rgap" + cls + (id === cur.id ? " is-current" : ""), type: "button", "data-qid": id, onclick: () => { review.nav.show(review.nav.find(id)); review.split.setTab("right"); } },
            num, " ", el("span", { class: "p6-gap-fill" }, word),
            textMode === "mine" ? el("span", { class: "p6-rgap-mark", "aria-hidden": "true" }, " " + window.ReviewNav.STATUS[d.status][1]) : null,
            textMode === "done" && d.needsReview ? el("span", { class: "p6-rgap-mark" }, " ⚠ cần rà soát") : null,
            el("span", { class: "sr-only" }, " – " + window.ReviewNav.statusText(d.status)));
        }));
      }
      const modeBtns = [["blank", "Đề gốc"], ["mine", V ? "Bài học sinh" : "Bài của tôi"], ["done", "Bài hoàn chỉnh"]].map(([m, t]) => el("button", { type: "button", class: "ls-seg-btn", "data-mode": m, onclick: () => {
        textMode = m; RD.prefs("p6").set({ mode: m }); paintMode(); review.refreshText(null, true);
      } }, t));
      const paintMode = () => modeBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === textMode)));
      paintMode();

      const toRetry = res.details.filter((d) => d.status !== "correct").map((d) => d.id);
      const startRetry = () => {
        const set = new Set(toRetry);
        const order = paper.questions.map((q) => q.id).filter((id) => set.has(id));
        const pList = paper.passages.filter((p) => p.questionIds.some((id) => set.has(id)));
        const lockedMap = {};
        pList.forEach((p) => p.questionIds.forEach((id) => { if (!set.has(id)) lockedMap[id] = k.answers[id] && k.answers[id].correctAnswer; }));
        const d = newDraft(paper, "retry", order, pList.map((p) => p.id), false, lockedMap, { shuffleOptions: false, from: att.attemptId });
        writeJson(draftKey(test.testId, "retry"), d);
        go(hashFor(test, "retry"));
      };
      const summary = App.ToeicReview.createSummary({
        main: sc.correct + "/" + sc.total, percent: pct(sc),
        chips: [["is-correct", "Đúng " + sc.correct], ["is-wrong", "Sai " + sc.wrong], ["is-blank", "Bỏ trống " + sc.blank]],
        actions: V ? V.backLink() : [
          toRetry.length ? el("button", { class: "btn btn-outline rd-retry", type: "button", onclick: startRetry }, "Luyện câu sai, trống (" + toRetry.length + ")") : null,
          el("a", { class: "btn btn-outline", href: hashFor(test, "full") }, "Làm lại đề")],
        notice: V ? V.info : null,
        status: !V && att.mode === "full" && App.ToeicSubmit ? App.ToeicSubmit.statusNode(att.attemptId) : null,
        details: [
          el("p", {}, subtitle + "."),
          el("p", {}, "Điểm luyện tập. " + PRACTICE_MSG + ". Không quy đổi sang thang điểm TOEIC."),
          att.elapsedMs >= 1000 ? el("p", {}, "Thời gian làm: " + fmtDuration(att.elapsedMs)) : null,
          att.mode === "retry" ? el("p", {}, "Lượt luyện lại chỉ chấm các câu đang luyện và được lưu riêng, không thay kết quả bài làm cả đề.") : null,
          historyBlock(test, list, attIndex)]
      });
      const review = RD.groupReview(C.container, {
        part: 6, title: test.title, att, det, groups: passages, noun: "Đoạn", summary, textPerItem: true,
        badge: V ? "Bài đã nộp" : att.mode === "retry" ? "Kết quả luyện lại" : "Kết quả", status: el("span", { class: "ls-count" }, sc.correct + "/" + sc.total),
        questionsOf: (ps) => ps.questionIds.filter((id) => inAtt.has(id)).map((id) => paper.byId.get(id)),
        meta: passageMeta, text: (ps, cur) => el("div", {}, reviewText(ps, cur), RD.passageTranslation(k, ps.id)),
        tools: el("div", { class: "ls-seg p6-modes", role: "group", "aria-label": "Cách xem đoạn văn" }, modeBtns),
        afterText(x, split) { const g = split.left.querySelector('[data-qid="' + x.id + '"]'); if (g && split.left.clientHeight) LS.scrollQuestionIntoVisibleArea(g, { scroller: split.left, smooth: false }); },
        prompt: () => null,
        notes: (d) => [
          d.needsReview ? el("p", { class: "alert alert-warn p5-note" }, "Câu này cần rà soát: đáp án vẫn tính trong điểm luyện tập nhưng có thể có cách hiểu khác. Bài hoàn chỉnh giữ nguyên chỗ trống này.") : null,
          isText(d.explanation) ? el("div", { class: "rv-expl" }, el("h3", {}, "Giải thích"), el("p", {}, d.explanation)) : null].concat(RD.answerNotes(d)),
        guide: ["Bấm một chỗ trống trong đoạn để xem chữa câu đó.", "Chọn bộ lọc thì nút trước, sau chỉ đi qua các câu trong bộ lọc, kể cả ở đoạn khác.", V ? V.guide : "Nhãn A–D là thứ tự em đã thấy khi làm bài.", V ? null : keyNote()]
      });
      shell = review;
      session = { persist: null, cleanup: null };
    }
  }

  function historyBlock(test, list, attIndex) {
    if (list.length < 2) return null;
    return el("details", { class: "p2-history" },
      el("summary", {}, "Lịch sử các lượt nộp (" + list.length + ")"),
      el("ol", {}, list.map((a, i) => el("li", {},
        i + 1 === attIndex ? el("strong", {}, "Lượt " + (i + 1) + " (đang xem)") : el("a", { href: hashFor(test, "result", i + 1) }, "Lượt " + (i + 1)),
        " · " + fmtDate(a.submittedAt) + " · " + (a.mode === "retry" ? "luyện lại câu sai · " : "") +
          (a.score ? fmtScore(a) : "chưa chấm") + (a.version !== test.version ? " · phiên bản cũ" : "")))));
  }

  Toeic.registerPartModule(PART_ID, { mount, score });
})();
