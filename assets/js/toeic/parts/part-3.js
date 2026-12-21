/*
 * LISTENING PART 3 – CONVERSATIONS (HỘI THOẠI) – module làm bài
 * ===============================================================
 * Được toeic-part.js tải khi mở toeic-part.html?part=3 (danh_sach_part.json: status "available",
 * module "assets/js/toeic/parts/part-3.js"). Chỉ đăng ký qua App.Toeic.registerPartModule.
 * Dùng lại giao diện Part 1/2 (lớp p1-… và p2-… trong toeic.css) + lớp p3-….
 *
 * Dữ liệu (data/KHOA_LUYEN_DE_TOEIC/LISTENING/PART_3/):
 *   index.json                  10 đề (tải khi vào danh sách)
 *   test_XX/data.json           10 hội thoại (conversations[]) × 3 câu = 30 câu (number 41–70, position 1–30)
 *                               conversations[]: id, questionIds[3], startSec/endSec, transcript[] + translation[] (lượt A, B, A, B…)
 *                               questions[]: id, conversationId, question, options {A,B,C,D}, correctAnswer, scorable, answerStatus,
 *                               translation (dịch câu hỏi), explanation.summary, vocabulary[]
 *   test_XX/audio/Test_XX.mp3   một file nghe cho cả đề (chỉ tải khi học sinh bấm phát)
 * URL: indexURL tuyệt đối (theo document.baseURI) → new URL(test.data, indexURL) → new URL(data.audio, dataURL).
 *
 * CHẤM ĐIỂM LUYỆN TẬP:
 *   - Đề "practice"/"verified"; câu có scorable === true, answerStatus "practice"/"verified", correctAnswer thuộc options.
 *   - Câu khác không vào tử số/mẫu số. Mẫu số 0 → điểm null (không tính 0). Dữ liệu sai cấu trúc → báo lỗi, không chấm.
 *   - Lời thoại, đáp án, bản dịch, giải thích, từ vựng chỉ đưa vào DOM SAU khi nộp (qua textContent).
 *
 * Màn hình (hash):  (trống) danh sách · #test-01 làm bài · #test-01-ket-qua lượt gần nhất · #test-01-luot-N lượt N
 *                   #test-01-luyen-lai luyện câu sai/bỏ trống theo nhóm gốc
 * Lưu trên trình duyệt (website chưa có tài khoản học sinh):
 *   tb-toeic-draft-v1-TOEIC_L_P3-<ID đề>[-retry]    bài đang làm (lựa chọn, đánh dấu, nhóm đang xem, vị trí nghe, chế độ nghe)
 *   tb-toeic-history-v1-TOEIC_L_P3                  lịch sử đã nộp
 */
(function () {
  "use strict";

  const App = window.App || {};
  if (!App.Toeic || !App.el) return;
  const { el, Toeic } = App;

  const PART_ID = "TOEIC_L_P3";
  const DATA_VERSION = "P3-2026-12-15"; // đổi khi thay bộ câu hỏi (ID/thứ tự câu)
  const LETTERS = ["A", "B", "C", "D"];
  const EXPECT_GROUPS = 10, EXPECT_QUESTIONS = 30, PER_GROUP = 3;
  const DRAFT_PREFIX = "tb-toeic-draft-v1-" + PART_ID + "-";
  const HISTORY_KEY = "tb-toeic-history-v1-" + PART_ID;
  const MAX_HISTORY_PER_TEST = 30;
  const SPEEDS = [0.75, 0.9, 1, 1.1, 1.25];
  const CAN_STORE = typeof App.storageAvailable === "function" ? App.storageAvailable() : false;
  const SCORING_STATUSES = ["practice", "verified"];
  const PRACTICE_MSG = "Đáp án tham khảo từ audio";
  const VERIFIED_MSG = "Đáp án đã xác minh";
  const NO_KEY_MSG = "Đề chưa có đáp án hợp lệ để chấm. Bài làm sẽ được lưu để xem lại.";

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
    return (Array.isArray(list) ? list : []).filter((a) => a && a.dataVersion === DATA_VERSION && a.attemptId);
  }
  function saveAttempt(att) {
    const h = readHistory();
    const list = Array.isArray(h[att.testId]) ? h[att.testId] : [];
    if (list.some((a) => a && a.attemptId === att.attemptId)) return true; // chống ghi trùng
    list.push(att);
    h[att.testId] = list.slice(-MAX_HISTORY_PER_TEST);
    return writeJson(HISTORY_KEY, h);
  }
  const uid = () => (typeof App.uid === "function" ? App.uid() : String(Date.now()) + Math.random().toString(16).slice(2));

  // ================= Tải dữ liệu =================
  let indexURL = "", baseDir = "", indexPromise = null;
  const dataCache = {};

  async function fetchJson(url) {
    let res;
    try { res = await fetch(url, { cache: "no-cache" }); }
    catch (e) { throw new Error("Không kết nối được tới máy chủ."); }
    if (!res.ok) throw new Error("Máy chủ trả về lỗi " + res.status + ".");
    try { return await res.json(); }
    catch (e) { throw new Error("Dữ liệu không đúng định dạng JSON."); }
  }
  function resolveInside(rel, from) {
    if (typeof rel !== "string" || !rel) throw new Error("Thiếu đường dẫn tài nguyên.");
    const u = new URL(rel, from);
    if (!u.href.startsWith(baseDir)) throw new Error("Đường dẫn tài nguyên không hợp lệ: " + rel);
    return u.href;
  }

  function loadIndex() {
    if (indexPromise) return indexPromise;
    indexPromise = fetchJson(indexURL).then((idx) => {
      const tests = (idx && Array.isArray(idx.tests) ? idx.tests : [])
        .filter((t) => t && /^P3_T\d{2}$/.test(t.id) && Number.isInteger(t.test) && typeof t.data === "string")
        .map((t) => ({
          id: t.id,
          number: t.test,
          slug: String(t.test).padStart(2, "0"),
          title: String(t.title || "Test " + String(t.test).padStart(2, "0")),
          totalQuestions: Number(t.totalQuestions) || EXPECT_QUESTIONS,
          totalConversations: Number(t.totalConversations) || EXPECT_GROUPS,
          duration: Number(t.durationSeconds) || 0,
          dataURL: resolveInside(t.data, indexURL)
        }))
        .sort((a, b) => a.number - b.number);
      if (!tests.length) throw new Error("Danh sách đề trống.");
      return tests;
    });
    indexPromise.catch(() => { indexPromise = null; });
    return indexPromise;
  }

  const isText = (v) => typeof v === "string" && v.trim() !== "";
  function bad(msg) { throw new Error("Dữ liệu đề không hợp lệ: " + msg + "."); }

  /** Kiểm tra cấu trúc và dựng mô hình đề. Lỗi cấu trúc → ném lỗi (không chấm thành 0). */
  function buildTest(test, d) {
    if (!d || typeof d !== "object") bad("không đọc được nội dung");
    const convs = Array.isArray(d.conversations) ? d.conversations : [];
    const rawQs = Array.isArray(d.questions) ? d.questions : [];
    if (convs.length !== EXPECT_GROUPS) bad("cần " + EXPECT_GROUPS + " hội thoại, có " + convs.length);
    if (rawQs.length !== EXPECT_QUESTIONS) bad("cần " + EXPECT_QUESTIONS + " câu, có " + rawQs.length);
    const audioURL = resolveInside(d.audio, test.dataURL);
    const testScoring = SCORING_STATUSES.indexOf(d.answerStatus) !== -1;

    const qMap = new Map();
    rawQs.forEach((q, i) => {
      if (!q || !isText(q.id)) bad("câu thứ " + (i + 1) + " thiếu mã");
      if (qMap.has(q.id)) bad("mã câu bị trùng " + q.id);
      if (!Number.isInteger(q.number)) bad("câu " + q.id + " thiếu số câu");
      const o = q.options;
      if (!o || typeof o !== "object" || Array.isArray(o) || !LETTERS.every((L) => isText(o[L]))) bad("câu " + q.number + " thiếu phương án A–D");
      if (!isText(q.question)) bad("câu " + q.number + " thiếu nội dung câu hỏi");
      const correctAnswer = LETTERS.indexOf(q.correctAnswer) !== -1 ? q.correctAnswer : null;
      const qStatus = typeof q.answerStatus === "string" ? q.answerStatus : d.answerStatus;
      qMap.set(q.id, {
        id: q.id,
        number: q.number,
        position: Number.isInteger(q.position) ? q.position : i + 1,
        conversationId: q.conversationId,
        text: q.question,
        options: LETTERS.map((L) => ({ letter: L, text: o[L] })),
        correctAnswer,
        scorable: testScoring && q.scorable === true && SCORING_STATUSES.indexOf(qStatus) !== -1 && correctAnswer !== null,
        raw: q
      });
    });

    const used = new Set();
    const groups = convs.map((g, gi) => {
      if (!g || !isText(g.id)) bad("hội thoại thứ " + (gi + 1) + " thiếu mã");
      const ids = Array.isArray(g.questionIds) ? g.questionIds : [];
      if (ids.length !== PER_GROUP) bad("hội thoại " + g.id + " cần đúng " + PER_GROUP + " câu");
      const qs = ids.map((id) => {
        const q = qMap.get(id);
        if (!q) bad("không tìm thấy câu " + id);
        if (q.conversationId !== g.id) bad("câu " + q.number + " không thuộc hội thoại " + g.id);
        if (used.has(id)) bad("câu " + q.number + " nằm trong hai hội thoại");
        used.add(id);
        return q;
      });
      const start = Number(g.startSec), end = Number(g.endSec);
      const group = {
        id: g.id,
        index: gi,
        label: "Hội thoại " + String(gi + 1).padStart(2, "0"),
        range: "Câu " + qs[0].number + "–" + qs[qs.length - 1].number,
        questions: qs,
        clip: Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start ? { start, end } : null,
        raw: g
      };
      qs.forEach((q) => { q.group = group; });
      return group;
    });
    if (used.size !== qMap.size) bad("có câu không thuộc hội thoại nào");
    const questions = groups.flatMap((g) => g.questions); // thứ tự theo nhóm, không đảo
    const scoredCount = questions.filter((q) => q.scorable).length;
    return {
      test, audioURL, groups, questions, qMap, testScoring, scoredCount,
      gradable: scoredCount > 0,
      answerStatus: String(d.answerStatus || ""),
      scoreLabel: d.answerStatus === "verified" ? VERIFIED_MSG : PRACTICE_MSG,
      title: String(d.title || test.title),
      instructions: isText(d.instructions) ? d.instructions : ""
    };
  }

  function loadTest(test) {
    if (dataCache[test.id]) return dataCache[test.id];
    const p = fetchJson(test.dataURL).then((d) => buildTest(test, d));
    dataCache[test.id] = p;
    p.catch(() => { delete dataCache[test.id]; });
    return p;
  }

  // ================= Tiện ích =================
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  }
  function fmtDate(iso) {
    const d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
  }
  const fmtScore = (a) => a.score.correct + "/" + a.score.total + " (" + a.score.percent + "%)";
  function appendAll(parent, ...nodes) { parent.append(...nodes.flat().filter((n) => n != null && n !== false)); }

  // ================= Bộ điều khiển =================
  let C = null, session = null, routeToken = 0;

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
    if (!session) return;
    try { if (session.persist) session.persist(); } catch (e) { /* bỏ qua */ }
    try { if (session.cleanup) session.cleanup(); } catch (e) { /* bỏ qua */ }
    session = null;
  }

  function route() {
    teardown();
    const token = ++routeToken;
    const r = parseHash();
    if (r.view === "list") return showList(token);
    showLoading(r.view === "result" ? "Đang tải kết quả..." : "Đang tải đề...");
    loadIndex().then((tests) => {
      if (token !== routeToken) return;
      const test = tests.find((t) => t.slug === r.slug);
      if (!test) return showError("Không tìm thấy đề", "Đường dẫn không đúng. Em quay về danh sách và chọn lại đề nhé.", null);
      return loadTest(test).then((data) => {
        if (token !== routeToken) return;
        if (r.view === "result") showResult(data, r.attempt);
        else showTest(data, r.mode);
      });
    }).catch((e) => {
      if (token !== routeToken) return;
      console.error("[TOEIC Part 3]", e);
      showError("Không tải được dữ liệu", e.message + " Em kiểm tra mạng rồi bấm Tải lại nhé.", route);
    });
  }

  function setFocus(on) { if (C.ctx.setFocus) C.ctx.setFocus(on); if (on) window.scrollTo(0, 0); }
  // Bố cục rộng "một màn hình" (body.p3-wide): chỉ bật ở màn hình làm bài và chữa bài của Part 3.
  // Mọi CSS mới đều nằm dưới .toeic-page.p3-wide nên không ảnh hưởng Part khác hay khóa khác.
  function setWide(on) { document.body.classList.toggle("p3-wide", !!on); }
  function showLoading(msg) {
    setWide(false);
    C.container.innerHTML = "";
    C.container.append(el("div", { class: "p1-state", role: "status" }, el("span", { class: "p1-spinner", "aria-hidden": "true" }), msg));
  }
  function showError(title, msg, retry) {
    setFocus(false);
    setWide(false);
    C.container.innerHTML = "";
    C.container.append(el("div", { class: "p1-state p1-state-error", role: "alert" },
      el("strong", {}, title), el("p", {}, msg),
      el("div", { class: "btn-row" },
        retry ? el("button", { class: "btn", type: "button", onclick: retry }, "Tải lại") : null,
        el("a", { class: "btn btn-outline", href: "#" }, "Về danh sách đề"))));
  }
  const storageNote = () => el("p", { class: "p2-store-note" + (CAN_STORE ? "" : " alert alert-warn") }, CAN_STORE
    ? "Bài làm và lịch sử được lưu trên trình duyệt này (website chưa có tài khoản học sinh). Đổi máy hoặc xóa dữ liệu trình duyệt sẽ mất bài đã lưu."
    : "Trình duyệt đang chặn bộ nhớ cục bộ nên bài làm dở và lịch sử sẽ không được lưu.");

  // ================= 1. Danh sách đề =================
  function showList(token) {
    setFocus(false);
    setWide(false);
    showLoading("Đang tải danh sách đề...");
    loadIndex().then((tests) => {
      if (token !== routeToken) return;
      C.container.innerHTML = "";
      appendAll(C.container,
        el("p", { class: "p1-intro" }, "Chọn một đề để luyện tập. Mỗi đề có " + tests[0].totalConversations + " đoạn hội thoại, " +
          tests[0].totalQuestions + " câu (câu 41–70) và một file nghe chung cho cả đề."),
        storageNote(),
        el("ul", { class: "p1-test-grid" }, tests.map(testCard)));
    }).catch((e) => {
      if (token !== routeToken) return;
      console.error("[TOEIC Part 3]", e);
      showError("Không tải được danh sách đề", e.message + " Em kiểm tra mạng rồi bấm Tải lại nhé.", route);
    });
  }

  function testCard(t) {
    const draft = readJson(draftKey(t.id, "full"));
    const hasDraft = draft && draft.dataVersion === DATA_VERSION && draft.answers && typeof draft.answers === "object";
    const answered = hasDraft ? Object.keys(draft.answers).length : 0;
    const all = attemptsOf(t.id);
    const full = all.filter((a) => a.mode === "full");
    const last = full[full.length - 1];
    let progress, cls;
    if (hasDraft) { progress = "Đang làm: đã chọn " + answered + "/" + t.totalQuestions + " câu"; cls = "is-doing"; }
    else if (full.length) { progress = "Đã nộp " + full.length + " lần"; cls = "is-done"; }
    else { progress = "Chưa làm"; cls = "is-new"; }
    let scoreLine;
    if (!last) scoreLine = "Chưa có kết quả";
    else if (last.score) scoreLine = ["Kết quả gần nhất: ", el("strong", {}, fmtScore(last))];
    else scoreLine = "Lần gần nhất: đã chọn " + last.answered + "/" + last.total + " (chưa chấm)";
    return el("li", { class: "p1-test-card " + cls },
      el("div", { class: "p1-test-top" },
        el("h3", { class: "p1-test-title" }, t.title),
        el("span", { class: "p1-test-count" }, t.totalConversations + " hội thoại · " + t.totalQuestions + " câu" + (t.duration ? " · " + fmtTime(t.duration) : ""))),
      el("p", { class: "p1-test-progress" }, progress),
      el("p", { class: "p1-test-score" }, scoreLine),
      el("div", { class: "p1-test-actions" },
        el("a", { class: "btn btn-sm", href: hashFor(t, "full") }, hasDraft ? "Tiếp tục làm" : (full.length ? "Làm lại" : "Bắt đầu"),
          el("span", { class: "sr-only" }, " " + t.title)),
        all.length ? el("a", { class: "btn btn-sm btn-outline", href: hashFor(t, "result") }, "Xem lại",
          el("span", { class: "sr-only" }, " " + t.title)) : null));
  }

  // ================= Trình phát audio dùng chung (một phần tử cho cả đề) =================
  function createPlayer(data, opts) {
    const audio = el("audio", { class: "p1-audio-el", controls: true, preload: "none", src: data.audioURL });
    audio.setAttribute("aria-label", "Audio " + data.test.title);
    const speed = el("select", { class: "p1-speed", "aria-label": "Tốc độ phát" },
      SPEEDS.map((s) => el("option", { value: String(s), selected: s === 1 }, s === 1 ? "1× (chuẩn)" : s + "×")));
    speed.addEventListener("change", () => { audio.playbackRate = Number(speed.value) || 1; });
    const vol = el("input", { type: "range", class: "p3-volume", min: "0", max: "1", step: "0.05", value: "1", "aria-label": "Âm lượng" });
    vol.addEventListener("input", () => { audio.volume = Number(vol.value); });
    const resumeAt = opts && opts.resumeAt > 1 ? opts.resumeAt : 0;
    const startBtn = el("button", { class: "btn p1-start", type: "button" },
      resumeAt ? "▶ Nghe tiếp từ " + fmtTime(resumeAt) : (opts && opts.startLabel) || "▶ Bắt đầu");
    let started = false;
    const markStarted = () => { if (started) return; started = true; startBtn.hidden = true; if (opts && opts.onStart) opts.onStart(); };
    startBtn.addEventListener("click", () => {
      if (resumeAt && audio.currentTime < 1) {
        const seek = () => { try { audio.currentTime = resumeAt; } catch (e) { /* bỏ qua */ } };
        if (audio.readyState >= 1) seek(); else audio.addEventListener("loadedmetadata", seek, { once: true });
      }
      const p = audio.play();
      if (p && p.catch) p.catch(() => App.toast && App.toast("Chưa phát được audio. Em bấm nút phát trên thanh audio nhé."));
      markStarted();
    });
    audio.addEventListener("play", markStarted);
    const errBox = el("div", { class: "alert alert-error p1-audio-error", hidden: true },
      "Không tải được file nghe. ",
      el("button", { class: "btn btn-sm btn-outline", type: "button", onclick: () => { errBox.hidden = true; audio.load(); } }, "Thử lại"));
    audio.addEventListener("error", () => { if (audio.getAttribute("src")) errBox.hidden = false; });
    const hint = el("p", { class: "p1-audio-hint" }, (opts && opts.hint) || "Audio không tự phát. Em bấm Bắt đầu khi đã sẵn sàng.");
    const extra = el("div", { class: "p3-audio-extra" });
    // Hướng dẫn dài gom vào nút "i" (mở/đóng không đụng tới audio). Màn hình làm bài thêm ghi chú vào infoPop.
    const infoPop = el("div", { class: "p3-info-pop" }, hint);
    const info = el("details", { class: "p3-info" },
      el("summary", { class: "p3-info-btn", title: "Hướng dẫn làm bài và nghe audio", "aria-label": "Hướng dẫn làm bài và nghe audio" },
        el("span", { class: "p3-info-i", "aria-hidden": "true" }, "i"), el("span", { class: "p3-info-label" }, "Hướng dẫn")),
      infoPop);
    const closeInfo = (e) => {
      if (!info.open) return;
      if (e.type === "keydown" ? e.key === "Escape" : !info.contains(e.target)) info.open = false;
    };
    document.addEventListener("pointerdown", closeInfo);
    document.addEventListener("keydown", closeInfo);
    const box = el("section", { class: "p1-audio p3-player", "aria-label": "Trình phát audio của đề" },
      el("div", { class: "p1-audio-row" }, startBtn, audio,
        el("label", { class: "p1-speed-wrap" }, el("span", {}, "Tốc độ"), speed),
        el("label", { class: "p1-speed-wrap p3-vol-wrap" }, el("span", {}, "Âm lượng"), vol)),
      el("div", { class: "p3-bar2" }, extra, info),
      errBox);

    // ---- Phát một đoạn [start, end): đợi loadedmetadata, tua một lần, phát, dừng ở cuối đoạn ----
    let clip = null;
    function stopClip() {
      if (!clip) return;
      audio.removeEventListener("timeupdate", clip.onTime);
      audio.removeEventListener("seeked", clip.onSeek);
      audio.removeEventListener("ended", stopClip);
      if (clip.onMeta) audio.removeEventListener("loadedmetadata", clip.onMeta);
      const done = clip.onEnd;
      clip = null;
      if (done) done();
    }
    function playClip(range, onEnd) {
      stopClip();
      const { start, end } = range;
      const c = { seeking: true, onEnd };
      c.onTime = () => { if (audio.currentTime >= end) { audio.pause(); stopClip(); } };
      c.onSeek = () => {
        if (c.seeking) { c.seeking = false; return; }
        if (audio.currentTime < start - 0.5 || audio.currentTime > end + 0.5) stopClip(); // học sinh tự tua ra ngoài đoạn
      };
      const seek = () => { c.onMeta = null; try { audio.currentTime = start; } catch (e) { stopClip(); } };
      clip = c;
      audio.addEventListener("timeupdate", c.onTime);
      audio.addEventListener("seeked", c.onSeek);
      audio.addEventListener("ended", stopClip);
      if (audio.readyState >= 1) seek();
      else { c.onMeta = seek; audio.addEventListener("loadedmetadata", seek, { once: true }); }
      const p = audio.play();
      if (p && p.catch) p.catch(() => { stopClip(); App.toast && App.toast("Chưa phát được audio. Em bấm nút phát trên thanh audio nhé."); });
    }
    return {
      box, audio, hint, extra, infoPop, playClip, stopClip,
      clipActive: () => !!clip,
      stop() {
        document.removeEventListener("pointerdown", closeInfo);
        document.removeEventListener("keydown", closeInfo);
        stopClip(); try { audio.pause(); audio.removeAttribute("src"); audio.load(); } catch (e) { /* bỏ qua */ } }
    };
  }

  function header(data, subtitle, extra) {
    return el("div", { class: "p1-head" },
      el("a", { class: "btn btn-ghost btn-sm p1-back", href: "#" }, "← Danh sách đề"),
      el("div", { class: "p1-head-text" },
        el("h2", { class: "p1-title" }, data.title),
        el("p", { class: "p1-subtitle" }, subtitle)),
      extra || null);
  }

  // ================= 2. Làm bài =================
  function showTest(data, mode, student) {
    const test = data.test;
    const allIds = data.questions.map((q) => q.id);
    const byId = data.qMap;

    if (mode === "retry" && !data.gradable) {
      return showError("Chưa luyện lại được", "Đề này chưa có đáp án để chấm nên chưa xác định được câu sai.", null);
    }
    const key = draftKey(test.id, mode);
    let draft = readJson(key);
    const valid = draft && draft.dataVersion === DATA_VERSION && draft.testId === test.id && draft.mode === mode &&
      Array.isArray(draft.ids) && draft.ids.join(",") === allIds.join(",") &&
      Array.isArray(draft.scope) && draft.scope.length && draft.scope.every((id) => byId.has(id)) &&
      draft.answers && typeof draft.answers === "object";
    if (!valid) draft = null;
    const resumed = !!draft;
    // [Gửi kết quả TOEIC] Lượt làm cả đề (đề đã có đáp án) cần họ tên + lớp trước khi bắt đầu.
    const Sub = data.gradable ? App.ToeicSubmit : null;
    if (mode === "full" && Sub && !student && !(draft && Sub.validStudent(draft.student))) {
      setFocus(true);
      return Sub.ask(C.container, { part: 3, testNumber: test.number, resumed }, (s) => showTest(data, mode, s));
    }
    if (!draft && mode === "retry") {
      const base = attemptsOf(test.id).filter((a) => a.mode === "full" && a.score).pop();
      const scope = base ? retryIds(base, data) : [];
      if (!scope.length) return showError("Không có câu để luyện lại", base ? "Lần chấm gần nhất em đã đúng tất cả các câu." : "Em cần nộp cả đề trước khi luyện câu sai.", null);
      draft = newDraft(test, mode, allIds, scope);
    }
    if (!draft) draft = newDraft(test, "full", allIds, allIds);
    if (mode === "full" && student) draft.student = student;
    if (!draft.flags || typeof draft.flags !== "object") draft.flags = {};
    Object.keys(draft.answers).forEach((id) => { if (!byId.has(id) || LETTERS.indexOf(draft.answers[id]) === -1) delete draft.answers[id]; });
    Object.keys(draft.flags).forEach((id) => { if (!byId.has(id) || draft.flags[id] !== true) delete draft.flags[id]; });
    const scopeSet = new Set(draft.scope);
    // Nhóm hiển thị: giữ thứ tự gốc; ở chế độ luyện lại chỉ giữ nhóm có câu cần luyện, trong nhóm chỉ giữ câu đó.
    const groups = data.groups
      .map((g) => ({ g, qs: g.questions.filter((q) => scopeSet.has(q.id)) }))
      .filter((x) => x.qs.length);
    const scopeQs = groups.flatMap((x) => x.qs);
    const scope = scopeQs.map((q) => q.id);
    let cur = Number.isInteger(draft.group) && draft.group >= 0 && draft.group < groups.length ? draft.group : 0;
    let dirty = resumed, submitted = false, submitting = false;

    const persist = () => {
      if (!dirty || submitted) return;
      if (player.audio.currentTime > 0) draft.audioTime = Math.floor(player.audio.currentTime);
      draft.group = cur;
      draft.listenMode = listenMode;
      draft.follow = follow;
      draft.updatedAt = new Date().toISOString();
      writeJson(key, draft);
    };

    setFocus(true);
    setWide(true);
    const player = createPlayer(data, {
      resumeAt: resumed ? draft.audioTime : 0,
      hint: "Audio không tự phát. Chọn đáp án hay xem hội thoại khác không làm audio dừng, tua hay phát lại từ đầu.",
      onStart: () => { dirty = true; persist(); }
    });
    const audio = player.audio;
    let lastSave = 0;
    audio.addEventListener("timeupdate", () => {
      const now = Date.now();
      if (dirty && now - lastSave > 5000) { lastSave = now; persist(); }
    });
    audio.addEventListener("pause", persist);

    // ---- Chế độ nghe: cả đề (mặc định) / từng đoạn; theo dõi nhóm theo thời gian (mặc định tắt) ----
    let listenMode = mode === "retry" ? "segment" : (draft.listenMode === "segment" ? "segment" : "full");
    let follow = draft.follow === true;
    const modeName = "p3-mode-" + test.id;
    const modeFull = el("input", { type: "radio", name: modeName, value: "full", checked: listenMode === "full" });
    const modeSeg = el("input", { type: "radio", name: modeName, value: "segment", checked: listenMode === "segment" });
    const followBox = el("input", { type: "checkbox", checked: follow });
    const segBtn = el("button", { class: "btn btn-sm p3-seg-btn", type: "button", "aria-pressed": "false" });
    const followWrap = el("label", { class: "p3-check" }, followBox, " Tự chuyển tới hội thoại đang phát");
    function syncModeUI() {
      followWrap.hidden = listenMode !== "full";
      segBtn.hidden = listenMode !== "segment";
      const g = groups[cur].g;
      segBtn.disabled = !g.clip;
      segBtn.textContent = g.clip ? "▶ Phát đoạn " + g.label.replace("Hội thoại ", "") + " (" + g.range.replace("Câu ", "câu ") + ")" : "Đoạn này chưa có mốc thời gian, em tua thủ công";
    }
    function setListenMode(m) {
      if (m === listenMode) return;
      player.stopClip(); // dọn listener khi đổi chế độ
      listenMode = m;
      dirty = true; persist(); syncModeUI();
    }
    modeFull.addEventListener("change", () => setListenMode("full"));
    modeSeg.addEventListener("change", () => setListenMode("segment"));
    followBox.addEventListener("change", () => { follow = followBox.checked; dirty = true; persist(); });
    segBtn.addEventListener("click", () => {
      const g = groups[cur].g;
      if (!g.clip) return;
      if (player.clipActive()) { player.stopClip(); audio.pause(); return; }
      segBtn.setAttribute("aria-pressed", "true");
      player.playClip(g.clip, () => segBtn.setAttribute("aria-pressed", "false"));
    });
    audio.addEventListener("timeupdate", () => {
      if (!follow || listenMode !== "full" || audio.paused) return;
      const t = audio.currentTime;
      const idx = groups.findIndex((x) => x.g.clip && t >= x.g.clip.start && t < x.g.clip.end);
      if (idx !== -1 && idx !== cur) showGroup(idx, false);
    });
    // Đánh dấu hội thoại mà audio đang phát trên thanh 01–10 (chỉ đọc currentTime, không tua, không dừng).
    let playingIdx = -1;
    const markPlaying = () => {
      const t = audio.currentTime;
      const idx = audio.paused ? -1 : groups.findIndex((x) => x.g.clip && t >= x.g.clip.start && t < x.g.clip.end);
      if (idx === playingIdx) return;
      playingIdx = idx;
      navBtns.forEach((b, i) => b.classList.toggle("is-playing", i === idx));
    };
    audio.addEventListener("timeupdate", markPlaying);
    audio.addEventListener("pause", markPlaying);
    audio.addEventListener("play", markPlaying);
    const barCounter = el("p", { class: "p3-bar-counter", "aria-live": "polite" });
    appendAll(player.extra,
      el("fieldset", { class: "p3-modes" },
        el("legend", {}, "Chế độ nghe"),
        el("label", { class: "p3-check" }, modeFull, " Nghe cả đề", el("span", { class: "p3-more" }, " (phát liên tục)")),
        el("label", { class: "p3-check" }, modeSeg, " Luyện từng đoạn")),
      el("div", { class: "p3-mode-row" }, followWrap, segBtn),
      barCounter);
    // Hướng dẫn và ghi chú chung chuyển vào nút "i" của thanh audio; cảnh báo quan trọng vẫn hiện ngoài trang.
    appendAll(player.infoPop,
      data.instructions ? el("p", {}, data.instructions) : null,
      data.gradable ? el("p", {}, "Chấm điểm luyện tập: " + data.scoreLabel + ". Lời thoại, bản dịch và giải thích hiện sau khi nộp.") : null,
      CAN_STORE ? storageNote() : null);

    // ---- Phiếu: một nhóm ba câu mỗi lần ----
    const counter = el("p", { class: "p2-counter", "aria-live": "polite" });
    const counterBottom = el("p", { class: "p1-progress" });
    const groupTitle = el("h3", { class: "p3-group-title", tabindex: "-1" });
    const groupDone = el("span", { class: "p3-group-done" });
    const groupBody = el("div", { class: "p3-group-body p3-cols" });
    // Nút chuyển hội thoại: bộ trên nằm trong thanh tiêu đề; bộ dưới (cùng hàm showGroup) chỉ hiện trên điện thoại.
    const prevBtn = el("button", { class: "btn btn-outline", type: "button", "aria-label": "Hội thoại trước", onclick: () => showGroup(cur - 1, true) }, "← Trước");
    const nextBtn = el("button", { class: "btn btn-outline", type: "button", "aria-label": "Hội thoại tiếp theo", onclick: () => showGroup(cur + 1, true) }, "Sau →");
    const prevTop = el("button", { class: "btn btn-sm btn-outline p3-gbar-btn", type: "button", "aria-label": "Hội thoại trước", title: "Hội thoại trước", onclick: () => showGroup(cur - 1, true) }, "‹ Trước");
    const nextTop = el("button", { class: "btn btn-sm p3-gbar-btn", type: "button", "aria-label": "Hội thoại tiếp theo", title: "Hội thoại tiếp theo", onclick: () => showGroup(cur + 1, true) }, "Sau ›");
    const navBtns = groups.map((x, i) => el("button", { class: "p3-gnav-btn", type: "button", onclick: () => showGroup(i, true) }));
    const boardBtns = {};
    const board = el("div", { class: "p3-board" }, scopeQs.map((q) => {
      const b = el("button", { class: "p3-board-btn", type: "button" });
      b.addEventListener("click", () => {
        const gi = groups.findIndex((x) => x.qs.indexOf(q) !== -1);
        showGroup(gi, false);
        focusQuestion(q);
      });
      boardBtns[q.id] = b;
      return b;
    }));

    const answeredCount = () => scope.filter((id) => draft.answers[id]).length;
    const flaggedCount = () => scope.filter((id) => draft.flags[id]).length;
    function updateStatus() {
      const a = answeredCount(), f = flaggedCount();
      counter.textContent = "Đã làm " + a + "/" + scope.length + " câu · Còn trống " + (scope.length - a) + " · Đánh dấu nghe lại: " + f;
      counterBottom.textContent = "Đã làm " + a + "/" + scope.length + " câu";
      barCounter.textContent = "Đã làm " + a + "/" + scope.length + " câu" + (f ? " · ⚑ " + f : "");
      const gx = groups[cur];
      const gDone = gx.qs.filter((q) => draft.answers[q.id]).length;
      groupDone.textContent = "Đã trả lời " + gDone + "/" + gx.qs.length + " câu";
      groupDone.classList.toggle("is-done", gDone === gx.qs.length);
      scopeQs.forEach((q) => {
        const ans = draft.answers[q.id], fl = !!draft.flags[q.id];
        const b = boardBtns[q.id];
        b.className = "p3-board-btn" + (ans ? " is-answered" : "") + (fl ? " is-flagged" : "");
        b.textContent = "";
        b.append(el("span", { class: "p3-board-num" }, String(q.number)), el("span", { class: "p3-board-ans" }, (ans || "–") + (fl ? " ⚑" : "")));
        b.setAttribute("aria-label", "Câu " + q.number + ": " + (ans ? "đã chọn " + ans : "chưa làm") + (fl ? ", đánh dấu nghe lại" : ""));
      });
      groups.forEach((x, i) => {
        const done = x.qs.filter((q) => draft.answers[q.id]).length;
        const b = navBtns[i];
        b.textContent = "";
        b.append(el("span", {}, x.g.label.replace("Hội thoại ", "")), el("small", {}, done + "/" + x.qs.length));
        b.className = "p3-gnav-btn" + (i === cur ? " is-current" : "") + (done === x.qs.length ? " is-done" : done ? " is-partial" : "") +
          (i === playingIdx ? " is-playing" : "");
        if (i === cur) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
        b.setAttribute("aria-label", x.g.label + ", " + x.g.range + ", đã làm " + done + "/" + x.qs.length);
        b.title = x.g.label + " · " + x.g.range + " · đã làm " + done + "/" + x.qs.length;
      });
    }

    function questionBlock(q) {
      const name = "p3-" + q.id;
      const lgId = "p3-lg-" + q.id;
      const flagBtn = el("button", {
        class: "p2-flag p3-flag", type: "button", "aria-pressed": draft.flags[q.id] ? "true" : "false",
        "aria-label": "Đánh dấu câu " + q.number + " cần nghe lại", title: "Đánh dấu cần nghe lại"
      }, el("span", { "aria-hidden": "true" }, "⚑"), el("span", { class: "p3-btn-text" }, " Nghe lại"));
      const clearBtn = el("button", { class: "btn btn-sm btn-ghost p3-clear", type: "button", "aria-label": "Bỏ chọn câu " + q.number, title: "Bỏ chọn đáp án" },
        el("span", { class: "p3-clear-icon", "aria-hidden": "true" }, "✕"), el("span", { class: "p3-btn-text" }, "Bỏ chọn"));
      // Nút công cụ đứng trước nội dung câu hỏi trong DOM để nổi (float) ở góc phải, chữ câu hỏi chảy quanh.
      const fs = el("fieldset", { class: "p3-q" + (draft.answers[q.id] ? " is-answered" : "") + (draft.flags[q.id] ? " is-flagged" : ""), "data-number": String(q.number), "aria-labelledby": lgId },
        el("div", { class: "p3-q-head" },
          el("div", { class: "p3-q-tools" }, clearBtn, flagBtn),
          el("p", { class: "p3-q-text", id: lgId }, el("span", { class: "p3-q-num" }, q.number + ". "), el("span", { lang: "en" }, q.text))),
        el("div", { class: "p3-opts", role: "radiogroup", "aria-labelledby": lgId }, q.options.map((o) => el("label", { class: "p3-opt" },
          el("input", { type: "radio", name, value: o.letter, checked: draft.answers[q.id] === o.letter, onchange: () => choose(q, o.letter, fs) }),
          el("span", { class: "p3-opt-letter", "aria-hidden": "true" }, o.letter),
          el("span", { class: "p3-opt-text", lang: "en" }, el("span", { class: "sr-only" }, o.letter + ". "), o.text)))));
      clearBtn.addEventListener("click", () => {
        if (submitted || !draft.answers[q.id]) return;
        delete draft.answers[q.id];
        fs.querySelectorAll("input[type=radio]").forEach((i) => { i.checked = false; });
        fs.classList.remove("is-answered");
        dirty = true; persist(); updateStatus();
      });
      flagBtn.addEventListener("click", () => {
        if (submitted) return;
        if (draft.flags[q.id]) delete draft.flags[q.id]; else draft.flags[q.id] = true;
        flagBtn.setAttribute("aria-pressed", draft.flags[q.id] ? "true" : "false");
        fs.classList.toggle("is-flagged", !!draft.flags[q.id]);
        dirty = true; persist(); updateStatus();
      });
      return fs;
    }
    function choose(q, L, fs) {
      if (submitted) return;
      draft.answers[q.id] = L;
      fs.classList.add("is-answered");
      dirty = true; persist(); updateStatus();
    }
    function showGroup(i, moveFocus, initial) {
      if (i < 0 || i >= groups.length) return;
      cur = i;
      const x = groups[i];
      groupTitle.textContent = x.g.label + " · " + (x.qs.length === x.g.questions.length ? x.g.range : "Câu " + x.qs.map((q) => q.number).join(", "));
      groupBody.innerHTML = "";
      appendAll(groupBody, x.qs.map(questionBlock));
      prevBtn.disabled = prevTop.disabled = i === 0;
      nextBtn.disabled = nextTop.disabled = i === groups.length - 1;
      if (!initial) { dirty = true; persist(); }
      updateStatus(); syncModeUI();
      if (moveFocus) { groupTitle.focus({ preventScroll: true }); revealGroup(); }
    }
    // Chỉ cuộn khi thanh tiêu đề hội thoại bị khuất (sau thanh audio dính phía trên hoặc dưới mép màn hình).
    function revealGroup() {
      const bar = groupTitle.closest(".p3-gbar") || groupTitle;
      const r = bar.getBoundingClientRect();
      const pr = player.box.getBoundingClientRect();
      const topLimit = getComputedStyle(player.box).position === "sticky" ? pr.bottom : 0;
      if (r.top >= topLimit - 1 && r.top < window.innerHeight - 80) return;
      window.scrollBy({ top: r.top - topLimit - 8, behavior: "smooth" });
    }
    function focusQuestion(q) {
      const fs = groupBody.querySelector('.p3-q[data-number="' + q.number + '"]');
      if (!fs) return;
      const r = fs.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) fs.scrollIntoView({ block: "center", behavior: "smooth" });
      const inp = fs.querySelector("input:checked") || fs.querySelector("input");
      inp.focus({ preventScroll: true });
    }
    function gotoBlank() {
      const next = scopeQs.find((q) => !draft.answers[q.id]);
      if (!next) { App.toast && App.toast("Em đã chọn đáp án cho tất cả các câu."); return; }
      showGroup(groups.findIndex((x) => x.qs.indexOf(next) !== -1), false);
      focusQuestion(next);
    }

    async function confirmSubmit() {
      if (submitted || submitting) return;
      const blanks = scopeQs.filter((q) => !draft.answers[q.id]).map((q) => q.number);
      const flagged = scopeQs.filter((q) => draft.flags[q.id]).map((q) => q.number);
      const ok = await App.modal({
        title: "Nộp bài?",
        body: el("div", {},
          el("p", {}, "Em đã chọn " + (scope.length - blanks.length) + "/" + scope.length + " câu."),
          blanks.length ? el("p", { class: "alert alert-warn" }, "Còn " + blanks.length + " câu bỏ trống: câu " + blanks.join(", ") + ".") : null,
          flagged.length ? el("p", {}, "Câu đánh dấu cần nghe lại: " + flagged.join(", ") + ".") : null,
          data.gradable ? null : el("p", { class: "muted" }, NO_KEY_MSG)),
        confirmText: "Nộp bài",
        cancelText: "Quay lại làm tiếp"
      });
      if (!ok || submitted || submitting) return;
      submitting = true;
      const answers = {}, flags = {};
      scope.forEach((id) => { if (draft.answers[id]) answers[id] = draft.answers[id]; if (draft.flags[id]) flags[id] = true; });
      const answered = Object.keys(answers).length;
      const att = {
        attemptId: draft.attemptId, testId: test.id, mode, dataVersion: DATA_VERSION,
        startedAt: draft.startedAt, submittedAt: new Date().toISOString(),
        ids: scope.slice(), answers, flags,
        total: scope.length, answered, blank: scope.length - answered, flagged: Object.keys(flags).length,
        answerStatus: data.answerStatus, graded: false, score: null, results: null
      };
      const scored = scope.filter((id) => byId.get(id).scorable); // chỉ tính các câu đang làm/luyện
      if (data.gradable && scored.length) {
        const results = {};
        let correct = 0, wrong = 0, blank = 0;
        scope.forEach((id) => {
          const q = byId.get(id), a = answers[id];
          if (!q.scorable) { results[id] = "unscored"; return; }
          if (!a) { results[id] = "blank"; blank++; }
          else if (a === q.correctAnswer) { results[id] = "correct"; correct++; }
          else { results[id] = "wrong"; wrong++; }
        });
        att.graded = true;
        att.results = results;
        att.score = {
          correct, wrong, blank, total: scored.length, unscored: scope.length - scored.length,
          percent: Math.round((correct / scored.length) * 1000) / 10
        };
      }
      const saved = saveAttempt(att);
      submitted = true;
      removeKey(key);
      if (!saved) App.toast && App.toast("Không lưu được bài trên máy này. Kết quả chỉ hiển thị lần này.");
      // [Gửi kết quả TOEIC] Gửi tóm tắt kết quả đã chấm (chỉ lượt làm cả đề). Câu không tính điểm không vào tổng
      // và không vào danh sách câu sai; câu bỏ trống tính là câu sai.
      if (mode === "full" && Sub && att.graded) {
        Sub.submit({ attemptId: att.attemptId, part: 3, testNumber: test.number, student: draft.student,
          submittedAt: att.submittedAt, correct: att.score.correct, total: att.score.total,
          wrong: scope.filter((id) => att.results[id] === "wrong" || att.results[id] === "blank").map((id) => byId.get(id).number) });
      }
      const keep = player;
      keep.stopClip();
      session.cleanup = null;
      session.persist = null;
      teardown();
      const n = attemptsOf(test.id).findIndex((a) => a.attemptId === att.attemptId) + 1;
      history.replaceState(null, "", hashFor(test, "result", n > 0 ? n : 0));
      showResult(data, n > 0 ? n : 0, { attempt: att, player: keep });
    }

    const submitBtn = el("button", { class: "btn p1-submit", type: "button", onclick: confirmSubmit }, "Nộp bài");
    C.container.innerHTML = "";
    const resumeNote = resumed && (answeredCount() || flaggedCount())
      ? el("p", { class: "alert alert-ok p1-resume p3-resume", role: "status", title: "Audio chỉ phát khi em bấm nút." },
        "Đang làm tiếp bài dở (đã chọn " + answeredCount() + "/" + scope.length + " câu). Audio chỉ phát khi em bấm nút.")
      : null;
    appendAll(C.container,
      header(data, mode === "retry" ? "Luyện câu sai và bỏ trống · " + scope.length + " câu" : "Listening Part 3 · Conversations – Hội thoại", resumeNote),
      data.gradable ? null : el("p", { class: "alert alert-warn p2-nokey" }, NO_KEY_MSG),
      CAN_STORE ? null : storageNote(),
      player.box,
      el("section", { class: "p3-group", "aria-label": "Câu hỏi của hội thoại đang xem" },
        el("div", { class: "p3-gbar" },
          el("div", { class: "p3-gbar-title" }, groupTitle, groupDone),
          el("nav", { class: "p3-gnav", "aria-label": "Chọn hội thoại" }, navBtns),
          el("div", { class: "p3-gbar-pager" }, prevTop, nextTop)),
        groupBody,
        el("div", { class: "p3-pager" }, prevBtn, nextBtn)),
      el("div", { class: "p1-submit-row" }, counterBottom, submitBtn),
      el("section", { class: "p3-status", "aria-label": "Bảng trạng thái câu" },
        el("div", { class: "p2-toolbar" }, counter,
          el("button", { class: "btn btn-sm btn-outline", type: "button", onclick: gotoBlank }, "Tới câu chưa làm")),
        board,
        el("p", { class: "p3-legend muted" }, "Mỗi ô ghi số câu và đáp án đã chọn (– là chưa làm, ⚑ là cần nghe lại). Bấm vào ô để tới câu đó.")));
    showGroup(cur, false, true);

    session = { persist, cleanup: () => { player.stop(); } };
  }

  function retryIds(att, data) {
    return data.questions.filter((q) => q.scorable && att.results && (att.results[q.id] === "wrong" || att.results[q.id] === "blank")).map((q) => q.id);
  }
  function newDraft(test, mode, ids, scope) {
    return {
      v: 1, dataVersion: DATA_VERSION, testId: test.id, mode, ids: ids.slice(), scope: scope.slice(),
      answers: {}, flags: {}, group: 0, audioTime: 0, attemptId: uid(), startedAt: new Date().toISOString()
    };
  }

  // ================= 3. Kết quả và chữa bài =================
  function showResult(data, n, passed) {
    const test = data.test;
    const byId = data.qMap;
    const list = attemptsOf(test.id);
    let att = passed && passed.attempt;
    if (!att) att = n ? list[n - 1] : list[list.length - 1];
    if (!att) return showError("Chưa có bài đã nộp", "Em chưa nộp bài đề này trên trình duyệt này.", null);
    const idSet = new Set((att.ids || []).filter((id) => byId.has(id)));
    if (!idSet.size) return showError("Không đọc được bài đã nộp", "Bài đã lưu không khớp với dữ liệu đề hiện tại.", null);
    const attIndex = list.findIndex((a) => a.attemptId === att.attemptId) + 1;
    setFocus(true);
    setWide(true);

    const graded = !!(att.graded && att.score && att.results); // điểm đã lưu giữ nguyên, không tính lại
    const player = (passed && passed.player) || createPlayer(data, { startLabel: "▶ Nghe lại cả đề" });
    const audio = player.audio;
    player.hint.textContent = "Nghe lại cả đề, hoặc bấm \"Nghe lại đoạn này\" ở từng hội thoại bên dưới.";
    player.infoPop.replaceChildren(player.hint); // bỏ ghi chú của màn hình làm bài nếu dùng lại trình phát
    player.extra.innerHTML = "";
    let activeBtn = null;
    const resetActive = () => { if (activeBtn) { activeBtn.setAttribute("aria-pressed", "false"); activeBtn.classList.remove("is-playing"); activeBtn = null; } };
    const wholeBtn = el("button", { class: "btn btn-sm btn-outline", type: "button", onclick: () => {
      player.stopClip();
      const p = audio.play(); if (p && p.catch) p.catch(() => {});
    } }, "▶ Nghe tiếp cả bài");
    const viToggle = el("input", { type: "checkbox", checked: true });
    appendAll(player.extra, el("div", { class: "p3-mode-row" }, wholeBtn,
      el("label", { class: "p3-check" }, viToggle, " Hiện tiếng Việt")));

    const STATUS = {
      correct: ["Đúng", "is-correct"], wrong: ["Sai", "is-wrong"], blank: ["Bỏ trống", "is-blank"],
      unscored: ["Không tính điểm", "is-unscored"]
    };

    function transcriptBlock(g) {
      const en = Array.isArray(g.raw.transcript) ? g.raw.transcript : [];
      const vi = Array.isArray(g.raw.translation) ? g.raw.translation : [];
      const lines = en.map((line, i) => ({ line, vi: vi[i], speaker: i % 2 === 0 ? "A" : "B" })).filter((x) => isText(x.line));
      if (!lines.length) return null;
      return el("div", { class: "p3-transcript" },
        el("p", { class: "p3-sub" }, "Lời thoại"),
        el("ol", { class: "p3-lines" }, lines.map((x) => el("li", { class: "p3-line is-" + x.speaker.toLowerCase() },
          el("span", { class: "p3-speaker", "aria-label": "Người nói " + x.speaker }, x.speaker),
          el("div", {},
            el("p", { class: "p2-sol-en", lang: "en" }, x.line),
            isText(x.vi) ? el("p", { class: "p2-sol-vi p3-vi" }, x.vi) : null)))));
    }

    function reviewQuestion(q) {
      const mine = (att.answers && att.answers[q.id]) || "";
      const res = graded ? att.results[q.id] : null;
      const st = res ? STATUS[res] || null : null;
      const key = data.testScoring ? q.correctAnswer : null;
      const vocab = (Array.isArray(q.raw.vocabulary) ? q.raw.vocabulary : []).filter((v) => v && typeof v === "object" && isText(v.word));
      const sum = q.raw.explanation && isText(q.raw.explanation.summary) ? q.raw.explanation.summary : "";
      return el("div", { class: "p3-rq" + (st ? " " + st[1] : ""), "data-number": String(q.number) },
        el("div", { class: "p3-rq-head" },
          el("p", { class: "p3-q-text" }, el("span", { class: "p3-q-num" }, q.number + ". "), el("span", { lang: "en" }, q.text)),
          st ? el("span", { class: "p1-badge " + st[1] }, st[0]) : null,
          att.flags && att.flags[q.id] ? el("span", { class: "p2-flag-tag" }, "⚑ Nghe lại") : null),
        isText(q.raw.translation) ? el("p", { class: "p2-sol-vi p3-vi" }, q.raw.translation) : null,
        el("ul", { class: "p2-sol-opts" }, q.options.map((o) => {
          const isMine = o.letter === mine, isKey = key === o.letter;
          const tags = [];
          if (isMine) tags.push("em chọn");
          if (isKey) tags.push(q.scorable ? "đáp án tham khảo" : "gợi ý");
          return el("li", { class: "p2-sol-opt" + (isMine ? " is-mine" : "") + (isKey ? " is-key" : "") },
            el("b", { class: "p2-sol-letter" }, o.letter + "."),
            el("div", {}, el("p", { class: "p2-sol-en", lang: "en" }, o.text)),
            tags.length ? el("span", { class: "p2-sol-tag" }, tags.join(" · ")) : null);
        })),
        el("p", { class: "p2-rtext" }, mine ? "Em chọn " + mine : "Em bỏ trống", key ? " · Đáp án tham khảo: " + key : null),
        sum ? el("p", { class: "p2-sol-expl" }, el("strong", {}, "Giải thích: "), sum) : null,
        vocab.length ? el("div", { class: "p2-sol-vocab" }, el("strong", {}, "Từ vựng:"),
          el("ul", {}, vocab.map((v) => el("li", {},
            el("b", { lang: "en" }, v.word),
            isText(v.meaning) ? ": " + v.meaning : null,
            isText(v.example) ? el("div", { class: "p2-ex", lang: "en" }, v.example) : null,
            isText(v.exampleTranslation) ? el("div", { class: "p2-ex-vi p3-vi" }, v.exampleTranslation) : null)))) : null);
    }

    function groupSection(g) {
      const qs = g.questions.filter((q) => idSet.has(q.id));
      if (!qs.length) return null;
      let clipBtn;
      if (g.clip) {
        clipBtn = el("button", { class: "btn btn-sm btn-outline p3-clip", type: "button", "aria-pressed": "false",
          "aria-label": "Nghe lại " + g.label }, "▶ Nghe lại đoạn này");
        clipBtn.addEventListener("click", () => {
          if (activeBtn === clipBtn) { player.stopClip(); audio.pause(); return; }
          player.stopClip();
          activeBtn = clipBtn;
          clipBtn.setAttribute("aria-pressed", "true");
          clipBtn.classList.add("is-playing");
          player.playClip(g.clip, () => { if (activeBtn === clipBtn) resetActive(); });
        });
      } else clipBtn = el("span", { class: "p2-noclip muted" }, "Không có mốc thời gian, em tua thủ công");
      return el("section", { class: "p3-rgroup", "data-group": g.id },
        el("div", { class: "p3-rgroup-head" },
          el("h4", {}, g.label + " · " + g.range),
          clipBtn),
        // Ba câu chữa bài xếp ngang như lúc làm bài; lời thoại chung của hội thoại đặt bên dưới.
        el("div", { class: "p3-rq-grid p3-cols" }, qs.map(reviewQuestion)),
        transcriptBlock(g));
    }

    const chip = (cls, text) => el("li", { class: cls }, text);
    let scoreSection;
    if (graded) {
      const sc = att.score;
      scoreSection = el("section", { class: "p1-score", "aria-label": "Điểm" },
        el("p", { class: "p2-score-label" }, "Điểm luyện tập · " + (att.answerStatus === "verified" ? VERIFIED_MSG : PRACTICE_MSG)),
        el("div", { class: "p1-score-main" },
          el("span", { class: "p1-score-num" }, sc.correct + "/" + sc.total),
          el("span", { class: "p1-score-pct" }, sc.percent + "%")),
        el("ul", { class: "p1-score-chips" },
          chip("is-correct", "Đúng: " + sc.correct),
          chip("is-wrong", "Sai: " + sc.wrong),
          chip("is-blank", "Bỏ trống: " + sc.blank),
          sc.unscored ? chip("is-unscored", "Không tính điểm: " + sc.unscored) : null),
        att.mode === "retry" ? el("p", { class: "muted p1-score-note" }, "Lượt luyện lại chỉ tính các câu đang luyện và được lưu riêng, không thay kết quả bài làm cả đề.") : null);
    } else {
      scoreSection = el("section", { class: "p1-score p2-ungraded", "aria-label": "Tóm tắt bài làm" },
        el("p", { class: "p2-ungraded-msg" }, NO_KEY_MSG),
        el("ul", { class: "p1-score-chips" },
          chip("is-blank", "Đã chọn: " + att.answered + "/" + att.total),
          chip("is-blank", "Bỏ trống: " + att.blank),
          chip("is-blank", "Đánh dấu: " + att.flagged)));
    }

    // [Gửi kết quả TOEIC] Trạng thái gửi kết quả cho giáo viên (chỉ hiện với lượt có bản gửi).
    const sendSt = att.mode === "full" && App.ToeicSubmit ? App.ToeicSubmit.statusNode(att.attemptId) : null;
    const toRetry = graded ? retryIds(att, data) : [];
    const startRetry = () => {
      writeJson(draftKey(test.id, "retry"), newDraft(test, "retry", data.questions.map((q) => q.id), toRetry));
      go(hashFor(test, "retry"));
    };
    const restart = () => { removeKey(draftKey(test.id, "full")); go(hashFor(test, "full")); };

    const historyList = list.length > 1 ? el("details", { class: "p2-history" },
      el("summary", {}, "Lịch sử các lượt nộp (" + list.length + ")"),
      el("ol", {}, list.map((a, i) => el("li", {},
        i + 1 === attIndex
          ? el("strong", {}, "Lượt " + (i + 1) + " (đang xem)")
          : el("a", { href: hashFor(test, "result", i + 1) }, "Lượt " + (i + 1)),
        " · " + fmtDate(a.submittedAt) + " · " + (a.mode === "retry" ? "luyện lại · " : "") +
          (a.score ? "điểm " + fmtScore(a) : "đã chọn " + a.answered + "/" + a.total + " (chưa chấm)"))))) : null;

    const review = el("div", { class: "p3-review" }, data.groups.map(groupSection));
    viToggle.addEventListener("change", () => { review.classList.toggle("hide-vi", !viToggle.checked); });

    C.container.innerHTML = "";
    appendAll(C.container,
      header(data, (att.mode === "retry" ? "Lượt luyện lại" : "Bài làm cả đề") + (attIndex ? " · lượt " + attIndex : "") + (att.submittedAt ? " · nộp lúc " + fmtDate(att.submittedAt) : "")),
      scoreSection,
      sendSt || "",
      el("div", { class: "p1-result-actions btn-row" },
        el("button", { class: "btn", type: "button", onclick: restart }, "Làm lại đề"),
        graded ? el("button", { class: "btn btn-outline", type: "button", disabled: !toRetry.length, onclick: startRetry },
          toRetry.length ? "Luyện câu sai và bỏ trống (" + toRetry.length + ")" : "Không có câu sai hoặc bỏ trống") : null,
        el("a", { class: "btn btn-ghost", href: "#" }, "Quay về danh sách")),
      historyList,
      player.box,
      el("h3", { class: "p1-review-title" }, graded ? "Chữa bài" : "Lựa chọn của em"),
      review);
    session = { persist: null, cleanup: () => { resetActive(); player.stop(); } };
  }

  Toeic.registerPartModule(PART_ID, { mount });
})();
