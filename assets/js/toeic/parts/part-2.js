/*
 * LISTENING PART 2 – QUESTION–RESPONSE (HỎI – ĐÁP) – module làm bài
 * ==================================================================
 * Được toeic-part.js tải khi mở toeic-part.html?part=2 (danh_sach_part.json: status "available",
 * module "assets/js/toeic/parts/part-2.js"). Chỉ đăng ký qua App.Toeic.registerPartModule.
 * Dùng lại giao diện của Part 1 (lớp p1-… trong toeic.css: trình phát audio, thẻ đề, điểm) + lớp p2-… cho phiếu trả lời.
 *
 * Dữ liệu (data/KHOA_LUYEN_DE_TOEIC/LISTENING/PART_2/):
 *   index.json                  10 đề (tải khi vào danh sách)
 *   test_XX/data.json           30 câu (number 11–40 = số đọc trong audio, position 1–30), answerStatus
 *   test_XX/audio/Test_XX.mp3   một file nghe chung cho cả đề (chỉ tải khi học sinh bấm phát)
 * URL: indexURL tuyệt đối (theo document.baseURI) → new URL(test.data, indexURL) → new URL(data.audio, dataURL).
 *
 * CHẤM ĐIỂM: chỉ khi data.answerStatus === "verified" VÀ đủ đúng 30 câu có correctAnswer thuộc A/B/C.
 * Nếu không: bài vẫn được lưu để xem lại, điểm = null (không tính 0, không gắn đúng/sai).
 * Không bao giờ tự suy ra đáp án.
 *
 * Màn hình (hash):  (trống) danh sách · #test-01 làm bài · #test-01-ket-qua lượt gần nhất · #test-01-luot-N lượt thứ N
 *                   #test-01-luyen-lai luyện câu sai/bỏ trống (chỉ khi đã chấm được)
 * Lưu trên trình duyệt (website chưa có tài khoản):
 *   tb-toeic-draft-v1-TOEIC_L_P2-<ID đề>[-retry]    bài đang làm (lựa chọn, câu đánh dấu, vị trí nghe)
 *   tb-toeic-history-v1-TOEIC_L_P2                  lịch sử đã nộp
 */
(function () {
  "use strict";

  const App = window.App || {};
  if (!App.Toeic || !App.el) return;
  const { el, Toeic } = App;

  const PART_ID = "TOEIC_L_P2";
  const DATA_VERSION = "P2-2026-12-15"; // đổi khi thay bộ câu hỏi (không cần đổi khi chỉ bổ sung đáp án đã duyệt)
  const LETTERS = ["A", "B", "C"];
  const REQUIRED_QUESTIONS = 30;
  const DRAFT_PREFIX = "tb-toeic-draft-v1-" + PART_ID + "-";
  const HISTORY_KEY = "tb-toeic-history-v1-" + PART_ID;
  const MAX_HISTORY_PER_TEST = 30;
  const SPEEDS = [0.75, 0.9, 1, 1.1, 1.25];
  const CAN_STORE = typeof App.storageAvailable === "function" ? App.storageAvailable() : false;
  const NO_KEY_MSG = "Chưa có đáp án đã xác minh. Bài làm sẽ được lưu để xem lại.";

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
        .filter((t) => t && /^P2_T\d{2}$/.test(t.id) && Number.isInteger(t.test) && typeof t.data === "string")
        .map((t) => ({
          id: t.id,
          number: t.test,
          slug: String(t.test).padStart(2, "0"),
          title: String(t.title || "Test " + String(t.test).padStart(2, "0")),
          totalQuestions: Number(t.totalQuestions) || 0,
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

  function loadTest(test) {
    if (dataCache[test.id]) return dataCache[test.id];
    const p = fetchJson(test.dataURL).then((d) => {
      if (!d || !Array.isArray(d.questions) || !d.questions.length) throw new Error("Đề không có câu hỏi.");
      const audioURL = resolveInside(d.audio, test.dataURL);
      const seen = {};
      const questions = d.questions.map((q, i) => {
        if (!q || typeof q.id !== "string" || !q.id || seen[q.id]) throw new Error("Mã câu hỏi bị thiếu hoặc trùng (vị trí " + (i + 1) + ").");
        seen[q.id] = true;
        const number = Number.isInteger(q.number) ? q.number : 10 + i + 1;
        const opts = Array.isArray(q.options) ? q.options.map(String).filter((x) => LETTERS.indexOf(x) !== -1) : [];
        return {
          id: q.id,
          number,
          position: Number.isInteger(q.position) ? q.position : i + 1,
          options: opts.length ? opts : LETTERS.slice(),
          correctAnswer: LETTERS.indexOf(q.correctAnswer) !== -1 ? q.correctAnswer : null,
          raw: q
        };
      }).sort((a, b) => a.position - b.position);
      // Điều kiện chấm điểm: đáp án đã xác minh VÀ đủ đúng 30 câu có đáp án hợp lệ A/B/C.
      const gradable = d.answerStatus === "verified" && questions.length === REQUIRED_QUESTIONS &&
        questions.every((q) => q.correctAnswer !== null);
      return {
        test, audioURL, questions, gradable,
        title: String(d.title || test.title),
        instructions: typeof d.instructions === "string" ? d.instructions : ""
      };
    });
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
  function appendAll(parent, ...nodes) { parent.append(...nodes.filter((n) => n != null && n !== false)); }
  /** Văn bản có thật hay không (bỏ null, chuỗi rỗng, mảng/đối tượng rỗng). */
  const hasText = (v) => typeof v === "string" && v.trim() !== "";
  function textBlock(label, v, lang) {
    // v có thể là chuỗi hoặc đối tượng theo phương án { A, B, C } (+ summary)
    if (hasText(v)) return el("div", { class: "p2-extra" }, el("strong", {}, label + ": "), el("span", { lang }, v));
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const rows = [];
      if (hasText(v.summary)) rows.push(el("li", {}, v.summary));
      LETTERS.forEach((L) => { if (hasText(v[L])) rows.push(el("li", {}, el("b", {}, L + ". "), el("span", { lang }, v[L]))); });
      if (rows.length) return el("div", { class: "p2-extra" }, el("strong", {}, label + ":"), el("ul", {}, rows));
    }
    return null;
  }
  function vocabBlock(list) {
    const items = (Array.isArray(list) ? list : []).filter((v) => v && typeof v === "object" && hasText(v.word));
    if (!items.length) return null;
    return el("div", { class: "p2-extra" }, el("strong", {}, "Từ vựng:"),
      el("ul", {}, items.map((v) => el("li", {},
        el("b", { lang: "en" }, v.word),
        hasText(v.ipa) ? " " + v.ipa : null,
        hasText(v.type) ? " (" + v.type + ")" : null,
        hasText(v.meaning) ? ": " + v.meaning : null,
        hasText(v.example) ? el("div", { class: "p2-ex", lang: "en" }, v.example) : null,
        hasText(v.exampleTranslation) ? el("div", { class: "p2-ex-vi" }, v.exampleTranslation) : null))));
  }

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
      console.error("[TOEIC Part 2]", e);
      showError("Không tải được dữ liệu", e.message + " Em kiểm tra mạng rồi bấm Thử lại nhé.", route);
    });
  }

  function setFocus(on) { if (C.ctx.setFocus) C.ctx.setFocus(on); if (on) window.scrollTo(0, 0); }
  function showLoading(msg) {
    C.container.innerHTML = "";
    C.container.append(el("div", { class: "p1-state", role: "status" }, el("span", { class: "p1-spinner", "aria-hidden": "true" }), msg));
  }
  function showError(title, msg, retry) {
    setFocus(false);
    C.container.innerHTML = "";
    C.container.append(el("div", { class: "p1-state p1-state-error", role: "alert" },
      el("strong", {}, title), el("p", {}, msg),
      el("div", { class: "btn-row" },
        retry ? el("button", { class: "btn", type: "button", onclick: retry }, "Thử lại") : null,
        el("a", { class: "btn btn-outline", href: "#" }, "Về danh sách đề"))));
  }
  const storageNote = () => el("p", { class: "p2-store-note" + (CAN_STORE ? "" : " alert alert-warn") }, CAN_STORE
    ? "Bài làm và lịch sử được lưu trên trình duyệt này (website chưa có tài khoản học sinh). Đổi máy hoặc xóa dữ liệu trình duyệt sẽ mất bài đã lưu."
    : "Trình duyệt đang chặn bộ nhớ cục bộ nên bài làm dở và lịch sử sẽ không được lưu.");

  // ================= 1. Danh sách đề =================
  function showList(token) {
    setFocus(false);
    showLoading("Đang tải danh sách đề...");
    loadIndex().then((tests) => {
      if (token !== routeToken) return;
      C.container.innerHTML = "";
      appendAll(C.container,
        el("p", { class: "p1-intro" }, "Chọn một đề để luyện tập. Mỗi đề có " + (tests[0].totalQuestions || 30) + " câu (câu 11–40) và một file nghe chung cho cả đề."),
        storageNote(),
        el("ul", { class: "p1-test-grid" }, tests.map(testCard)));
    }).catch((e) => {
      if (token !== routeToken) return;
      console.error("[TOEIC Part 2]", e);
      showError("Không tải được danh sách đề", e.message + " Em kiểm tra mạng rồi bấm Thử lại nhé.", route);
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
    if (!last) scoreLine = "Chưa có điểm";
    else if (last.score) scoreLine = ["Điểm gần nhất: ", el("strong", {}, fmtScore(last))];
    else scoreLine = "Lần gần nhất: đã chọn " + last.answered + "/" + last.total + " (chưa chấm)";
    return el("li", { class: "p1-test-card " + cls },
      el("div", { class: "p1-test-top" },
        el("h3", { class: "p1-test-title" }, t.title),
        el("span", { class: "p1-test-count" }, t.totalQuestions + " câu" + (t.duration ? " · " + fmtTime(t.duration) : ""))),
      el("p", { class: "p1-test-progress" }, progress),
      el("p", { class: "p1-test-score" }, scoreLine),
      el("div", { class: "p1-test-actions" },
        el("a", { class: "btn btn-sm", href: hashFor(t, "full") }, hasDraft ? "Tiếp tục làm" : (full.length ? "Làm lại" : "Bắt đầu"),
          el("span", { class: "sr-only" }, " " + t.title)),
        all.length ? el("a", { class: "btn btn-sm btn-outline", href: hashFor(t, "result") }, "Xem lại",
          el("span", { class: "sr-only" }, " " + t.title)) : null));
  }

  // ================= Trình phát audio dùng chung =================
  function createPlayer(data, opts) {
    const audio = el("audio", { class: "p1-audio-el", controls: true, preload: "none", src: data.audioURL });
    audio.setAttribute("aria-label", "Audio " + data.test.title);
    const speed = el("select", { class: "p1-speed", "aria-label": "Tốc độ phát" },
      SPEEDS.map((s) => el("option", { value: String(s), selected: s === 1 }, s === 1 ? "1× (chuẩn)" : s + "×")));
    speed.addEventListener("change", () => { audio.playbackRate = Number(speed.value) || 1; });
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
    const box = el("section", { class: "p1-audio", "aria-label": "Trình phát audio của đề" },
      el("div", { class: "p1-audio-row" }, startBtn, audio, el("label", { class: "p1-speed-wrap" }, el("span", {}, "Tốc độ"), speed)),
      el("p", { class: "p1-audio-hint" }, (opts && opts.hint) || "Audio không tự phát. Em bấm Bắt đầu khi đã sẵn sàng."),
      errBox);
    return { box, audio, stop() { try { audio.pause(); audio.removeAttribute("src"); audio.load(); } catch (e) { /* bỏ qua */ } } };
  }

  function header(data, subtitle) {
    return el("div", { class: "p1-head" },
      el("a", { class: "btn btn-ghost btn-sm p1-back", href: "#" }, "← Danh sách đề"),
      el("div", { class: "p1-head-text" },
        el("h2", { class: "p1-title" }, data.title),
        el("p", { class: "p1-subtitle" }, subtitle)));
  }

  /** Chia câu thành 3 cột theo thứ tự (11–20, 21–30, 31–40). Thứ tự DOM = thứ tự bàn phím 11 → 40. */
  function columns(list) {
    const size = Math.ceil(list.length / 3) || 1;
    return [list.slice(0, size), list.slice(size, size * 2), list.slice(size * 2)].filter((c) => c.length);
  }

  // ================= 2. Làm bài =================
  function showTest(data, mode) {
    const test = data.test;
    const allIds = data.questions.map((q) => q.id);
    const byId = {};
    data.questions.forEach((q) => { byId[q.id] = q; });

    if (mode === "retry" && !data.gradable) {
      return showError("Chưa luyện lại được", "Đề này chưa có đáp án đã xác minh nên chưa xác định được câu sai.", null);
    }
    const key = draftKey(test.id, mode);
    let draft = readJson(key);
    const valid = draft && draft.dataVersion === DATA_VERSION && draft.testId === test.id && draft.mode === mode &&
      Array.isArray(draft.ids) && draft.ids.join(",") === allIds.join(",") &&
      Array.isArray(draft.scope) && draft.scope.length && draft.scope.every((id) => byId[id]) &&
      draft.answers && typeof draft.answers === "object";
    if (!valid) draft = null;
    const resumed = !!draft;
    if (!draft && mode === "retry") {
      const base = attemptsOf(test.id).filter((a) => a.mode === "full" && a.score).pop();
      const scope = base ? allIds.filter((id) => base.results && base.results[id] !== "correct") : [];
      if (!scope.length) return showError("Không có câu để luyện lại", base ? "Lần chấm gần nhất em đã đúng tất cả các câu." : "Em cần nộp cả đề (đã có đáp án xác minh) trước khi luyện câu sai.", null);
      draft = newDraft(test, mode, allIds, scope);
    }
    if (!draft) draft = newDraft(test, "full", allIds, allIds);
    if (!draft.flags || typeof draft.flags !== "object") draft.flags = {};
    Object.keys(draft.answers).forEach((id) => { if (!byId[id] || LETTERS.indexOf(draft.answers[id]) === -1) delete draft.answers[id]; });
    Object.keys(draft.flags).forEach((id) => { if (!byId[id] || draft.flags[id] !== true) delete draft.flags[id]; });
    const scope = draft.scope;
    const scopeQs = scope.map((id) => byId[id]);
    let dirty = resumed, submitted = false, submitting = false;

    const persist = () => {
      if (!dirty || submitted) return;
      if (player.audio.currentTime > 0) draft.audioTime = Math.floor(player.audio.currentTime);
      draft.updatedAt = new Date().toISOString();
      writeJson(key, draft);
    };

    setFocus(true);
    const player = createPlayer(data, {
      resumeAt: resumed ? draft.audioTime : 0,
      hint: mode === "retry"
        ? "Audio phát đầy đủ cả đề. Em tự tua đến đoạn của câu cần nghe lại."
        : "Audio không tự phát. Em bấm Bắt đầu; chọn đáp án hay đánh dấu không làm audio dừng hoặc phát lại từ đầu.",
      onStart: () => { dirty = true; persist(); }
    });
    let lastSave = 0;
    player.audio.addEventListener("timeupdate", () => {
      const now = Date.now();
      if (dirty && now - lastSave > 5000) { lastSave = now; persist(); }
    });
    player.audio.addEventListener("pause", persist);

    const counter = el("p", { class: "p2-counter", "aria-live": "polite" });
    const counterBottom = el("p", { class: "p1-progress" });
    const rows = {};
    const answeredCount = () => scope.filter((id) => draft.answers[id]).length;
    const flaggedCount = () => scope.filter((id) => draft.flags[id]).length;
    function updateCounter() {
      const a = answeredCount(), f = flaggedCount();
      counter.textContent = "Đã làm " + a + "/" + scope.length + " câu · Đánh dấu nghe lại: " + f;
      counterBottom.textContent = "Đã làm " + a + "/" + scope.length + " câu";
    }

    function row(q) {
      const name = "p2-" + q.id;
      const legendId = "p2-lg-" + q.id;
      const flagBtn = el("button", {
        class: "p2-flag", type: "button", "aria-pressed": draft.flags[q.id] ? "true" : "false",
        title: "Đánh dấu cần nghe lại", "aria-label": "Đánh dấu câu " + q.number + " cần nghe lại"
      }, "⚑");
      flagBtn.addEventListener("click", () => {
        if (submitted) return;
        if (draft.flags[q.id]) delete draft.flags[q.id]; else draft.flags[q.id] = true;
        flagBtn.setAttribute("aria-pressed", draft.flags[q.id] ? "true" : "false");
        r.classList.toggle("is-flagged", !!draft.flags[q.id]);
        dirty = true; persist(); updateCounter();
      });
      const r = el("div", { class: "p2-row" + (draft.answers[q.id] ? " is-answered" : "") + (draft.flags[q.id] ? " is-flagged" : ""), role: "group", "aria-labelledby": legendId, "data-number": String(q.number) },
        el("span", { class: "p2-num", id: legendId }, el("span", { class: "sr-only" }, "Câu "), String(q.number)),
        el("div", { class: "p2-opts", role: "radiogroup", "aria-labelledby": legendId }, q.options.map((L) => el("label", { class: "p2-opt" },
          el("input", { type: "radio", name, value: L, checked: draft.answers[q.id] === L, onchange: () => choose(q, L) }),
          el("span", { "aria-hidden": "true" }, L),
          el("span", { class: "sr-only" }, "Câu " + q.number + ", phương án " + L)))),
        flagBtn);
      rows[q.id] = r;
      return r;
    }
    function choose(q, L) {
      if (submitted) return;
      draft.answers[q.id] = L;
      rows[q.id].classList.add("is-answered");
      dirty = true; persist(); updateCounter();
    }
    function gotoBlank() {
      const active = document.activeElement;
      const fromIdx = active && active.closest ? scopeQs.findIndex((q) => rows[q.id] === active.closest(".p2-row")) : -1;
      const order = scopeQs.slice(fromIdx + 1).concat(scopeQs.slice(0, fromIdx + 1));
      const next = order.find((q) => !draft.answers[q.id]);
      if (!next) { App.toast && App.toast("Em đã chọn đáp án cho tất cả các câu."); return; }
      const input = rows[next.id].querySelector("input");
      rows[next.id].scrollIntoView({ block: "center", behavior: "smooth" });
      input.focus({ preventScroll: true });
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
        graded: false, score: null, results: null
      };
      if (data.gradable) {
        const results = {};
        let correct = 0, wrong = 0, blank = 0;
        scope.forEach((id) => {
          const a = answers[id];
          if (!a) { results[id] = "blank"; blank++; }
          else if (a === byId[id].correctAnswer) { results[id] = "correct"; correct++; }
          else { results[id] = "wrong"; wrong++; }
        });
        att.graded = true;
        att.results = results;
        att.score = { correct, wrong, blank, total: scope.length, percent: Math.round((correct / scope.length) * 1000) / 10 };
      }
      const saved = saveAttempt(att);
      submitted = true;
      removeKey(key);
      if (!saved) App.toast && App.toast("Không lưu được bài trên máy này. Kết quả chỉ hiển thị lần này.");
      const keep = player;
      session.cleanup = () => { document.removeEventListener("keydown", onKey); };
      session.persist = null;
      teardown();
      const n = attemptsOf(test.id).findIndex((a) => a.attemptId === att.attemptId) + 1;
      history.replaceState(null, "", hashFor(test, "result", n > 0 ? n : 0));
      showResult(data, n > 0 ? n : 0, { attempt: att, player: keep });
    }

    // Phím tắt: Alt không cần; chỉ dùng khi không gõ chữ. "n" = tới câu chưa làm.
    function onKey(e) {
      if (submitted || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === "SELECT" || t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && t.type !== "radio"))) return;
      if (document.querySelector("dialog[open], .modal-backdrop")) return;
      if (e.key === "n" || e.key === "N") { e.preventDefault(); gotoBlank(); }
    }
    document.addEventListener("keydown", onKey);

    const submitBtn = el("button", { class: "btn p1-submit", type: "button", onclick: confirmSubmit }, "Nộp bài");
    C.container.innerHTML = "";
    appendAll(C.container,
      header(data, mode === "retry" ? "Luyện câu sai và bỏ trống · " + scope.length + " câu" : "Listening Part 2 · Question–Response – Hỏi – Đáp"),
      data.instructions ? el("p", { class: "p2-instructions" }, data.instructions) : null,
      data.gradable ? null : el("p", { class: "alert alert-warn p2-nokey" }, NO_KEY_MSG),
      storageNote(),
      resumed && (answeredCount() || flaggedCount())
        ? el("p", { class: "alert alert-ok p1-resume" }, "Em đang tiếp tục bài làm dở (đã chọn " + answeredCount() + "/" + scope.length + " câu). Audio chỉ phát khi em bấm nút.")
        : null,
      player.box,
      el("div", { class: "p2-toolbar" }, counter,
        el("button", { class: "btn btn-sm btn-outline", type: "button", onclick: gotoBlank }, "Tới câu chưa làm")),
      el("div", { class: "p2-sheet", role: "group", "aria-label": "Phiếu trả lời" },
        columns(scopeQs).map((col) => el("div", { class: "p2-col" },
          el("p", { class: "p2-col-head", "aria-hidden": "true" }, "Câu " + col[0].number + "–" + col[col.length - 1].number),
          col.map(row)))),
      el("p", { class: "p1-keys muted" }, "Dùng Tab để chuyển câu, phím mũi tên để chọn A/B/C, phím N để tới câu chưa làm."),
      el("div", { class: "p1-submit-row" }, counterBottom, submitBtn));
    updateCounter();

    session = {
      persist,
      cleanup: () => { document.removeEventListener("keydown", onKey); player.stop(); }
    };
  }

  function newDraft(test, mode, ids, scope) {
    return {
      v: 1, dataVersion: DATA_VERSION, testId: test.id, mode, ids: ids.slice(), scope: scope.slice(),
      answers: {}, flags: {}, audioTime: 0, attemptId: uid(), startedAt: new Date().toISOString()
    };
  }

  // ================= 3. Xem lại bài đã nộp =================
  function showResult(data, n, passed) {
    const test = data.test;
    const byId = {};
    data.questions.forEach((q) => { byId[q.id] = q; });
    const list = attemptsOf(test.id);
    let att = passed && passed.attempt;
    if (!att) att = n ? list[n - 1] : list[list.length - 1];
    if (!att) return showError("Chưa có bài đã nộp", "Em chưa nộp bài đề này trên trình duyệt này.", null);
    const ids = (att.ids || []).filter((id) => byId[id]);
    if (!ids.length) return showError("Không đọc được bài đã nộp", "Bài đã lưu không khớp với dữ liệu đề hiện tại.", null);
    const attIndex = list.findIndex((a) => a.attemptId === att.attemptId) + 1;
    setFocus(true);

    const graded = !!(att.graded && att.score && att.results);
    const player = (passed && passed.player) || createPlayer(data, { startLabel: "▶ Nghe lại", hint: "Nghe lại audio của cả đề; em có thể tua đến đoạn cần nghe." });
    if (passed && passed.player) {
      const hint = player.box.querySelector(".p1-audio-hint");
      if (hint) hint.textContent = "Nghe lại audio của cả đề; em có thể tua đến đoạn cần nghe.";
    }
    const STATUS = { correct: ["Đúng", "is-correct"], wrong: ["Sai", "is-wrong"], blank: ["Bỏ trống", "is-blank"] };

    const reviewRow = (id) => {
      const q = byId[id];
      const mine = (att.answers && att.answers[id]) || "";
      const flagged = !!(att.flags && att.flags[id]);
      const st = graded ? STATUS[att.results[id]] || STATUS.blank : null;
      const extras = graded ? [
        textBlock("Lời thoại", q.raw.transcript, "en"),
        textBlock("Bản dịch", q.raw.translation),
        textBlock("Giải thích", q.raw.explanation),
        vocabBlock(q.raw.vocabulary)
      ].filter(Boolean) : [];
      return el("li", { class: "p2-rrow" + (st ? " " + st[1] : "") },
        el("div", { class: "p2-rline" },
          el("span", { class: "p2-num" }, String(q.number)),
          el("span", { class: "p2-rchoices", "aria-label": "Câu " + q.number }, q.options.map((L) => {
            const isMine = L === mine, isRight = graded && L === q.correctAnswer;
            return el("span", { class: "p2-rchoice" + (isMine ? " is-mine" : "") + (isRight ? " is-right" : "") + (isMine && graded && !isRight ? " is-wrong" : "") }, L);
          })),
          el("span", { class: "p2-rtext" },
            mine ? "Em chọn " + mine : "Bỏ trống",
            graded ? " · Đáp án: " + q.correctAnswer : null),
          st ? el("span", { class: "p1-badge " + st[1] }, st[0]) : null,
          flagged ? el("span", { class: "p2-flag-tag", title: "Đã đánh dấu cần nghe lại" }, "⚑ Nghe lại") : null),
        extras.length ? el("details", { class: "p2-details" }, el("summary", {}, "Lời thoại, bản dịch, giải thích"), extras) : null);
    };

    const scoreSection = graded
      ? el("section", { class: "p1-score", "aria-label": "Điểm" },
          el("div", { class: "p1-score-main" },
            el("span", { class: "p1-score-num" }, att.score.correct + "/" + att.score.total),
            el("span", { class: "p1-score-pct" }, att.score.percent + "%")),
          el("ul", { class: "p1-score-chips" },
            el("li", { class: "is-correct" }, "Đúng: " + att.score.correct),
            el("li", { class: "is-wrong" }, "Sai: " + att.score.wrong),
            el("li", { class: "is-blank" }, "Bỏ trống: " + att.score.blank)),
          att.mode === "retry" ? el("p", { class: "muted p1-score-note" }, "Lượt luyện lại được lưu riêng, không thay điểm bài làm cả đề.") : null)
      : el("section", { class: "p1-score p2-ungraded", "aria-label": "Tóm tắt bài làm" },
          el("p", { class: "p2-ungraded-msg" }, NO_KEY_MSG),
          el("ul", { class: "p1-score-chips" },
            el("li", { class: "is-blank" }, "Đã chọn: " + att.answered + "/" + att.total),
            el("li", { class: "is-blank" }, "Bỏ trống: " + att.blank),
            el("li", { class: "is-blank" }, "Đánh dấu: " + att.flagged)));

    const toRetry = graded ? ids.filter((id) => att.results[id] !== "correct") : [];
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

    C.container.innerHTML = "";
    appendAll(C.container,
      header(data, (att.mode === "retry" ? "Lượt luyện lại" : "Bài làm cả đề") + (attIndex ? " · lượt " + attIndex : "") + (att.submittedAt ? " · nộp lúc " + fmtDate(att.submittedAt) : "")),
      scoreSection,
      el("div", { class: "p1-result-actions btn-row" },
        el("button", { class: "btn", type: "button", onclick: restart }, "Làm lại đề"),
        graded ? el("button", { class: "btn btn-outline", type: "button", disabled: !toRetry.length, onclick: startRetry },
          toRetry.length ? "Luyện câu sai và bỏ trống (" + toRetry.length + ")" : "Không có câu sai hoặc bỏ trống") : null,
        el("a", { class: "btn btn-ghost", href: "#" }, "Quay về danh sách")),
      historyList,
      player.box,
      el("h3", { class: "p1-review-title" }, graded ? "Chữa bài" : "Lựa chọn của em"),
      el("div", { class: "p2-sheet p2-review" }, columns(ids).map((col) => el("ol", { class: "p2-col p2-rlist" }, col.map(reviewRow)))));
    session = { persist: null, cleanup: () => { player.stop(); } };
  }

  Toeic.registerPartModule(PART_ID, { mount });
})();
