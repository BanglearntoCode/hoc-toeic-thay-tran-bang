/*
 * LISTENING PART 1 – PHOTOGRAPHS (MÔ TẢ TRANH) – module làm bài
 * ============================================================
 * Được toeic-part.js tải khi mở toeic-part.html?part=1 (danh_sach_part.json: status "available",
 * module "assets/js/toeic/parts/part-1.js"). Chỉ đăng ký qua App.Toeic.registerPartModule, không tạo biến toàn cục.
 *
 * Dữ liệu (data/KHOA_LUYEN_DE_TOEIC/LISTENING/PART_1/):
 *   index.json                 danh sách 10 đề (chỉ tải khi vào danh sách)
 *   test_XX/data.json          câu hỏi của một đề (chỉ tải đề được chọn)
 *   test_XX/audio/test_XX.mp3  MỘT file nghe chung cho cả đề
 *   test_XX/questions/qNN.pdf  tranh từng câu (PDF) – dùng khi ảnh WebP lỗi
 *   test_XX/preview/qNN.webp   tranh từng câu (WebP) – hiển thị chính
 * Mọi URL tính bằng new URL(..., <URL tuyệt đối của file chứa nó>), nên chạy được trong thư mục con
 * của GitHub Pages (/hoc-toeic-thay-tran-bang/).
 *
 * Màn hình (theo hash, để nút Quay lại của trình duyệt hoạt động):
 *   (trống)                      danh sách đề
 *   #test-01                     làm cả đề
 *   #test-01-ket-qua             kết quả + chữa bài lần làm cả đề gần nhất
 *   #test-01-luyen-lai           luyện câu sai và bỏ trống
 *   #test-01-luyen-lai-ket-qua   kết quả lần luyện lại gần nhất (không ghi đè điểm bài gốc)
 *
 * Lưu trên máy học sinh (localStorage; website không có tài khoản nên lưu theo trình duyệt):
 *   tb-toeic-draft-v1-TOEIC_L_P1-<ID đề>[-retry]   bài đang làm
 *   tb-toeic-history-v1-TOEIC_L_P1                 lịch sử đã nộp (theo ID đề)
 * Khóa riêng, không dùng chung với khóa tb-lesson-... của hai khóa ngữ pháp.
 *
 * Đáp án, lời chép, bản dịch, giải thích, từ vựng chỉ được hiển thị sau khi nộp. Dữ liệu từ JSON luôn được
 * hiển thị dưới dạng văn bản (App.el → textContent), không bao giờ dùng như HTML.
 */
(function () {
  "use strict";

  const App = window.App || {};
  if (!App.Toeic || !App.el) return;
  const { el, Toeic } = App;
  const LS = window.ListeningUI;   // khung giao diện tập trung dùng chung của Listening

  const PART_ID = "TOEIC_L_P1";
  // Đổi giá trị này khi thay database Part 1: bài đang làm của bản cũ sẽ không được khôi phục nhầm.
  const DATA_VERSION = "P1-2026-12-15";
  const LETTERS = ["A", "B", "C", "D"];
  const DRAFT_PREFIX = "tb-toeic-draft-v1-" + PART_ID + "-";
  const HISTORY_KEY = "tb-toeic-history-v1-" + PART_ID;
  const MAX_HISTORY_PER_TEST = 20;
  const SPEEDS = [0.75, 0.9, 1, 1.1, 1.25];
  const CAN_STORE = typeof App.storageAvailable === "function" ? App.storageAvailable() : false;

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
  function attemptsOf(testId, mode) {
    const list = readHistory()[testId];
    return (Array.isArray(list) ? list : []).filter((a) => a && a.dataVersion === DATA_VERSION && (!mode || a.mode === mode));
  }
  const latestAttempt = (testId, mode) => { const l = attemptsOf(testId, mode); return l.length ? l[l.length - 1] : null; };
  function saveAttempt(att) {
    const h = readHistory();
    const list = Array.isArray(h[att.testId]) ? h[att.testId] : [];
    if (list.some((a) => a && a.attemptId === att.attemptId)) return true; // chống ghi trùng
    list.push(att);
    h[att.testId] = list.slice(-MAX_HISTORY_PER_TEST);
    return writeJson(HISTORY_KEY, h);
  }

  // ================= Tải dữ liệu =================
  let indexURL = "";
  let baseDir = "";
  let indexPromise = null;
  const dataCache = {};

  async function fetchJson(url) {
    let res;
    try { res = await fetch(url, { cache: "no-cache" }); }
    catch (e) { throw new Error("Không kết nối được tới máy chủ."); }
    if (!res.ok) throw new Error("Máy chủ trả về lỗi " + res.status + ".");
    try { return await res.json(); }
    catch (e) { throw new Error("Dữ liệu không đúng định dạng JSON."); }
  }
  /** URL tài nguyên tính từ URL của file chứa nó; chỉ nhận tài nguyên nằm trong thư mục dữ liệu Part 1. */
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
        .filter((t) => t && /^P1_T\d{2}$/.test(t.id) && Number.isInteger(t.test) && typeof t.data === "string")
        .map((t) => ({
          id: t.id,
          number: t.test,
          slug: String(t.test).padStart(2, "0"),
          title: String(t.title || "Test " + String(t.test).padStart(2, "0")),
          totalQuestions: Number(t.totalQuestions) || 0,
          dataURL: resolveInside(t.data, indexURL)
        }))
        .sort((a, b) => a.number - b.number);
      if (!tests.length) throw new Error("Danh sách đề trống.");
      return tests;
    });
    indexPromise.catch(() => { indexPromise = null; }); // lỗi → cho phép thử lại
    return indexPromise;
  }

  function loadTest(test) {
    if (dataCache[test.id]) return dataCache[test.id];
    const p = fetchJson(test.dataURL).then((d) => {
      if (!d || !Array.isArray(d.questions) || !d.questions.length) throw new Error("Đề không có câu hỏi.");
      const audioURL = resolveInside(d.audio, test.dataURL);
      const seen = {};
      const questions = d.questions.map((q, i) => {
        if (!q || typeof q.id !== "string" || !q.id || seen[q.id]) throw new Error("Mã câu hỏi bị thiếu hoặc trùng (câu " + (i + 1) + ").");
        seen[q.id] = true;
        const m = /_Q(\d+)$/.exec(q.id);
        const image = String(q.image || "");
        return {
          id: q.id,
          number: m ? Number(m[1]) : i + 1,
          question: String(q.question || ""),
          options: Array.isArray(q.options) && q.options.length ? q.options.map(String).filter((x) => LETTERS.indexOf(x) !== -1) : LETTERS.slice(),
          correctAnswer: LETTERS.indexOf(q.correctAnswer) !== -1 ? q.correctAnswer : "",
          pdfURL: image ? resolveInside(image, test.dataURL) : "",
          imgURL: image ? resolveInside(image.replace(/^questions\//, "preview/").replace(/\.pdf$/i, ".webp"), test.dataURL) : "",
          raw: q // transcript, translation, explanation, vocabulary: chỉ đọc ở màn hình kết quả
        };
      });
      return { test, audioURL, questions };
    });
    dataCache[test.id] = p;
    p.catch(() => { delete dataCache[test.id]; });
    return p;
  }

  // ================= Tiện ích giao diện =================
  const fmtScore = (a) => a.correct + "/" + a.total + " (" + a.percent + "%)";
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  }
  function fmtDate(iso) {
    const d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
  }
  const txt = (v) => (v == null ? "" : String(v));
  function pick(obj, k) { return obj && typeof obj === "object" && obj[k] != null ? String(obj[k]) : ""; }

  // ================= Bộ điều khiển chính =================
  let C = null;        // { container, ctx }
  let session = null;  // màn hình làm bài / kết quả đang mở

  function mount(container, part, ctx) {
    if (!LS) throw new Error("Chưa tải được listening-ui.js");
    C = { container, ctx: ctx || {} };
    indexURL = new URL(String(C.ctx.dataRoot || "").replace(/\/*$/, "/") + "index.json", document.baseURI).href;
    baseDir = new URL(".", indexURL).href;
    window.addEventListener("hashchange", route);
    window.addEventListener("pagehide", () => { if (session && session.persist) session.persist(); });
    route();
  }

  function parseHash() {
    const m = /^#test-(\d{2})(-luyen-lai)?(-ket-qua)?$/.exec(location.hash || "");
    if (!m) return { view: "list" };
    return { view: m[3] ? "result" : "test", slug: m[1], mode: m[2] ? "retry" : "full" };
  }
  const hashFor = (test, mode, result) => "#test-" + test.slug + (mode === "retry" ? "-luyen-lai" : "") + (result ? "-ket-qua" : "");
  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function teardown() {
    if (!session) { closeApp(); return; }
    try { if (session.persist) session.persist(); } catch (e) { /* bỏ qua */ }
    try { if (session.cleanup) session.cleanup(); } catch (e) { /* bỏ qua */ }
    session = null;
    closeApp();
  }

  let routeToken = 0;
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
        if (r.view === "result") showResult(data, r.mode);
        else showTest(data, r.mode);
      });
    }).catch((e) => {
      if (token !== routeToken) return;
      console.error("[TOEIC Part 1]", e);
      showError("Không tải được dữ liệu", e.message + " Em kiểm tra mạng rồi bấm Thử lại nhé.", route);
    });
  }

  // ================= Khung làm việc tập trung (assets/js/listening/listening-ui.js) =================
  let app = null;
  function closeApp() { if (app) { app.destroy(); app = null; } }
  /** Dựng khung header gọn | audio | nội dung cuộn | thanh dưới. Đổi khung trong cùng một nhịp nên audio đang phát không bị ngắt. */
  function openApp(o) {
    closeApp();
    app = LS.createApp({
      className: "is-p1" + (o.result ? " is-result" : ""),
      header: LS.createHeader({
        back: { href: "#", text: "Danh sách", label: "Về danh sách đề" },
        title: ["TOEIC", "Part 1", o.title], shortTitle: "Part 1 · " + o.title.replace(/^.*?(Test \d+)$/i, "$1"),
        badge: o.badge ? el("span", { class: "ls-badge" }, o.badge) : null,
        status: o.status, submit: o.submit, settings: o.settings
      }),
      player: o.player.box, notice: o.notice, main: o.main, bottom: o.bottom
    });
    C.container.innerHTML = "";
    C.container.append(app.el);
  }

  function setFocus(on) {
    if (C.ctx.setFocus) C.ctx.setFocus(on);
    if (on) window.scrollTo(0, 0);
  }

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

  // ================= 1. Danh sách đề =================
  function showList(token) {
    setFocus(false);
    showLoading("Đang tải danh sách đề...");
    loadIndex().then((tests) => {
      if (token !== routeToken) return;
      C.container.innerHTML = "";
      if (!CAN_STORE) C.container.append(el("p", { class: "alert alert-warn" }, "Trình duyệt đang chặn bộ nhớ cục bộ nên bài làm dở và điểm sẽ không được lưu lại."));
      C.container.append(
        el("p", { class: "p1-intro" }, "Chọn một đề để luyện tập. Mỗi đề có " + (tests[0].totalQuestions || 10) + " câu và một file nghe chung cho cả đề."),
        el("ul", { class: "p1-test-grid" }, tests.map(testCard)));
    }).catch((e) => {
      if (token !== routeToken) return;
      console.error("[TOEIC Part 1]", e);
      showError("Không tải được danh sách đề", e.message + " Em kiểm tra mạng rồi bấm Thử lại nhé.", route);
    });
  }

  function testCard(t) {
    const draft = readJson(draftKey(t.id, "full"));
    const hasDraft = draft && draft.dataVersion === DATA_VERSION && draft.answers;
    const answered = hasDraft ? Object.keys(draft.answers).length : 0;
    const last = latestAttempt(t.id, "full");
    const count = attemptsOf(t.id, "full").length;
    let progress, cls;
    if (hasDraft) { progress = "Đang làm: đã chọn " + answered + "/" + (draft.ids || []).length + " câu"; cls = "is-doing"; }
    else if (last) { progress = "Đã nộp " + count + " lần"; cls = "is-done"; }
    else { progress = "Chưa làm"; cls = "is-new"; }
    return el("li", { class: "p1-test-card " + cls },
      el("div", { class: "p1-test-top" },
        el("h3", { class: "p1-test-title" }, t.title),
        el("span", { class: "p1-test-count" }, t.totalQuestions + " câu")),
      el("p", { class: "p1-test-progress" }, progress),
      el("p", { class: "p1-test-score" }, last ? ["Điểm gần nhất: ", el("strong", {}, fmtScore(last))] : "Chưa có điểm"),
      el("div", { class: "p1-test-actions" },
        el("a", { class: "btn btn-sm", href: hashFor(t, "full") }, hasDraft ? "Tiếp tục làm" : (last ? "Làm lại" : "Bắt đầu"),
          el("span", { class: "sr-only" }, " " + t.title)),
        last ? el("a", { class: "btn btn-sm btn-outline", href: hashFor(t, "full", true) }, "Xem kết quả",
          el("span", { class: "sr-only" }, " " + t.title)) : null));
  }

  // ================= Trình phát audio dùng chung cho một đề =================
  /** Một phần tử <audio> duy nhất cho cả đề. Không tự phát, không tải trước (preload="none"). */
  function createPlayer(data, opts) {
    const audio = el("audio", { class: "p1-audio-el", preload: "none", src: data.audioURL });
    audio.setAttribute("aria-label", "Audio " + data.test.title);
    const bar = LS.createAudioBar(audio, {
      speeds: SPEEDS, resumeAt: opts && opts.resumeAt, startLabel: opts && opts.startLabel, onStart: opts && opts.onStart,
      onBlocked: () => App.toast && App.toast("Chưa phát được audio. Em bấm nút phát lần nữa nhé.")
    });
    return {
      box: bar.el, audio,
      stop() { try { audio.pause(); audio.removeAttribute("src"); audio.load(); } catch (e) { /* bỏ qua */ } }
    };
  }

  // ================= Tranh của câu =================
  let zoomDialog = null;
  function openZoom(q) {
    if (!zoomDialog) {
      const img = el("img", { alt: "" });
      zoomDialog = el("dialog", { class: "p1-zoom", "aria-label": "Tranh phóng to" },
        el("button", { class: "p1-zoom-close", type: "button", "aria-label": "Đóng", onclick: () => zoomDialog.close() }, "×"),
        img);
      zoomDialog.addEventListener("click", (e) => { if (e.target === zoomDialog) zoomDialog.close(); });
      document.body.append(zoomDialog);
    }
    const img = zoomDialog.querySelector("img");
    img.src = q.imgURL;
    img.alt = "Câu " + q.number + " (phóng to)";
    if (typeof zoomDialog.showModal === "function") zoomDialog.showModal();
    else window.open(q.imgURL, "_blank", "noopener");
  }

  function figure(q) {
    const pdfFallback = () => {
      fig.innerHTML = "";
      fig.append(
        q.pdfURL ? el("object", { class: "p1-pdf", data: q.pdfURL, type: "application/pdf", "aria-label": "Câu " + q.number },
          el("p", {}, "Không hiển thị được tranh.")) : el("p", {}, "Không hiển thị được tranh."),
        q.pdfURL ? el("a", { class: "p1-pdf-link", href: q.pdfURL, target: "_blank", rel: "noopener" }, "Mở bản PDF của câu " + q.number) : null);
    };
    const img = el("img", { src: q.imgURL, alt: "Câu " + q.number, decoding: "async" });
    img.addEventListener("error", pdfFallback, { once: true });
    const fig = el("figure", { class: "p1-figure" },
      el("button", { class: "p1-zoom-btn", type: "button", title: "Phóng to tranh", onclick: () => openZoom(q) },
        img, el("span", { class: "p1-zoom-hint", "aria-hidden": "true" }, "⤢ Phóng to"),
        el("span", { class: "sr-only" }, "Phóng to tranh câu " + q.number)));
    if (!q.imgURL) pdfFallback();
    return fig;
  }

  /** Giữ focus bàn phím khi vẽ lại câu: nút số câu đang chọn, hoặc nút Câu trước/Câu sau. */
  function focusMemo() {
    const a = document.activeElement;
    const inNav = a && a.closest && a.closest(".p1-nav");
    const moveIdx = a && a.closest && a.closest(".p1-q-move") ? Array.prototype.indexOf.call(a.parentNode.children, a) : -1;
    return (box, nav) => {
      let t = null;
      if (inNav) t = nav.querySelector(".p1-nav-btn.is-current");
      else if (moveIdx !== -1) {
        const btns = box.querySelectorAll(".p1-q-move button");
        t = btns[moveIdx] && !btns[moveIdx].disabled ? btns[moveIdx] : box.querySelector(".p1-q-move button:not([disabled])");
      }
      if (t) t.focus({ preventScroll: true });
    };
  }

  // ================= 2. Làm bài =================
  function showTest(data, mode, student) {
    const test = data.test;
    const allIds = data.questions.map((q) => q.id);
    const byId = {};
    data.questions.forEach((q) => { byId[q.id] = q; });

    // ----- Bài đang làm -----
    const key = draftKey(test.id, mode);
    let draft = readJson(key);
    const valid = draft && draft.dataVersion === DATA_VERSION && draft.testId === test.id && draft.mode === mode &&
      Array.isArray(draft.ids) && draft.ids.join(",") === allIds.join(",") &&
      Array.isArray(draft.scope) && draft.scope.length && draft.scope.every((id) => byId[id]) && draft.answers && typeof draft.answers === "object";
    if (!valid) draft = null;
    const resumed = !!draft;
    // [Gửi kết quả TOEIC] Lượt làm cả đề cần họ tên + lớp trước khi bắt đầu (bài dở cũ chưa có thì hỏi rồi làm tiếp).
    const Sub = App.ToeicSubmit;
    if (mode === "full" && Sub && !student && !(draft && Sub.validStudent(draft.student))) {
      setFocus(true);
      return Sub.ask(C.container, { part: 1, testNumber: test.number, resumed }, (s) => showTest(data, mode, s));
    }
    if (!draft && mode === "retry") {
      const base = latestAttempt(test.id, "full");
      const scope = base ? allIds.filter((id) => base.results && base.results[id] !== "correct") : [];
      if (!scope.length) {
        return showError("Không có câu để luyện lại",
          base ? "Lần làm gần nhất em đã đúng tất cả các câu." : "Em cần làm và nộp cả đề trước khi luyện câu sai.", null);
      }
      draft = newDraft(test, mode, allIds, scope);
    }
    if (!draft) draft = newDraft(test, "full", allIds, allIds);
    if (mode === "full" && student) draft.student = student;
    // Bỏ đáp án không còn hợp lệ
    Object.keys(draft.answers).forEach((id) => { if (!byId[id] || LETTERS.indexOf(draft.answers[id]) === -1) delete draft.answers[id]; });
    const scope = draft.scope;
    let cur = Math.min(Math.max(0, Number(draft.current) || 0), scope.length - 1);
    let dirty = resumed;
    let submitted = false;

    const persist = () => {
      if (!dirty || submitted) return;
      draft.current = cur;
      if (player.audio.currentTime > 0) draft.audioTime = Math.floor(player.audio.currentTime);
      draft.updatedAt = new Date().toISOString();
      writeJson(key, draft);
    };

    setFocus(true);
    const answeredCount = () => scope.filter((id) => draft.answers[id]).length;
    const progress = el("span", { class: "ls-count p1-progress" });
    const player = createPlayer(data, {
      resumeAt: resumed ? draft.audioTime : 0,
      onStart: () => { dirty = true; persist(); }
    });
    let lastSave = 0;
    player.audio.addEventListener("timeupdate", () => {
      const now = Date.now();
      if (dirty && now - lastSave > 5000) { lastSave = now; persist(); }
    });
    player.audio.addEventListener("pause", persist);

    const qBox = el("div", { class: "p1-question-box" });
    const nav = el("nav", { class: "p1-nav", "aria-label": "Chọn câu" });
    const submitBtn = el("button", { class: "btn p1-submit", type: "button", onclick: confirmSubmit }, "Nộp bài");

    function setAnswer(id, letter) {
      if (submitted) return;
      draft.answers[id] = letter;
      dirty = true;
      persist();
      renderNav();
      updateProgress();
      const qn = qBox.querySelector('input[value="' + letter + '"]');
      if (qn) qn.checked = true;
      qBox.querySelectorAll(".p1-choice").forEach((l) => l.classList.toggle("is-selected", l.querySelector("input").checked));
    }

    function renderQuestion() {
      const q = byId[scope[cur]];
      const name = "p1-answer-" + q.id;
      qBox.innerHTML = "";
      qBox.append(
        el("div", { class: "p1-q-layout" },
          figure(q),
          el("div", { class: "p1-q-side" },
            el("p", { class: "p1-q-num" }, "Câu " + q.number, el("span", {}, " / " + allIds.length)),
            q.question ? el("p", { class: "p1-q-text" }, q.question) : null,
            el("fieldset", { class: "p1-choices" },
              el("legend", { class: "sr-only" }, "Chọn đáp án cho câu " + q.number),
              q.options.map((L) => {
                const input = el("input", { type: "radio", name, value: L, checked: draft.answers[q.id] === L, onchange: () => setAnswer(q.id, L) });
                return el("label", { class: "p1-choice" + (draft.answers[q.id] === L ? " is-selected" : "") }, input, el("span", {}, L));
              })),
            el("div", { class: "p1-q-move" },
              el("button", { class: "btn btn-ghost", type: "button", disabled: cur === 0, onclick: () => moveTo(cur - 1) }, "← Câu trước"),
              el("button", { class: "btn btn-outline", type: "button", disabled: cur === scope.length - 1, onclick: () => moveTo(cur + 1) }, "Câu sau →")))));
    }

    function renderNav() {
      nav.innerHTML = "";
      nav.append(el("ul", {}, scope.map((id, i) => {
        const q = byId[id];
        const a = draft.answers[id];
        const isCur = i === cur;
        return el("li", {}, el("button", {
          type: "button",
          class: "p1-nav-btn" + (isCur ? " is-current" : "") + (a ? " is-answered" : " is-blank"),
          "aria-current": isCur ? "step" : null,
          "aria-label": "Câu " + q.number + (a ? ", đã chọn " + a : ", chưa chọn"),
          onclick: () => moveTo(i)
        }, String(q.number), a ? el("small", { "aria-hidden": "true" }, a) : null));
      })));
    }
    function updateProgress() { progress.textContent = answeredCount() + "/" + scope.length; progress.title = "Đã chọn " + progress.textContent + " câu"; }

    function moveTo(i) {
      if (i < 0 || i >= scope.length || i === cur) return;
      const keep = focusMemo();
      cur = i;
      if (dirty) persist();
      renderQuestion();
      renderNav();
      keep(qBox, nav);
      LS.scrollQuestionIntoVisibleArea(qBox);
    }

    function onKey(e) {
      if (submitted || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === "SELECT" || t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && t.type !== "radio") || t.tagName === "AUDIO")) return;
      if (document.querySelector("dialog[open], .modal-backdrop")) return;
      const k = e.key.toUpperCase();
      if (LETTERS.indexOf(k) !== -1) {
        const q = byId[scope[cur]];
        if (q.options.indexOf(k) !== -1) { e.preventDefault(); setAnswer(q.id, k); }
      } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !(t && t.type === "radio")) {
        e.preventDefault();
        moveTo(cur + (e.key === "ArrowRight" ? 1 : -1));
      }
    }
    document.addEventListener("keydown", onKey);

    let submitting = false;
    async function confirmSubmit() {
      if (submitted || submitting) return;
      const blanks = scope.filter((id) => !draft.answers[id]).map((id) => byId[id].number);
      const ok = await App.modal({
        title: "Nộp bài?",
        body: el("div", {},
          el("p", {}, "Em đã chọn " + (scope.length - blanks.length) + "/" + scope.length + " câu."),
          blanks.length ? el("p", { class: "alert alert-warn" }, "Còn " + blanks.length + " câu bỏ trống: câu " + blanks.join(", ") + ". Câu bỏ trống không được tính điểm.") : null,
          el("p", { class: "muted" }, "Sau khi nộp, em không đổi được đáp án của lần làm này.")),
        confirmText: "Nộp bài",
        cancelText: "Làm tiếp"
      });
      if (!ok || submitted || submitting) return;
      submitting = true;
      submitBtn.disabled = true;
      const results = {};
      let correct = 0, wrong = 0, blank = 0;
      scope.forEach((id) => {
        const a = draft.answers[id] || "";
        const right = byId[id].correctAnswer;
        if (!a) { results[id] = "blank"; blank++; }
        else if (a === right) { results[id] = "correct"; correct++; }
        else { results[id] = "wrong"; wrong++; }
      });
      const total = scope.length;
      const attempt = {
        attemptId: draft.attemptId, testId: test.id, mode, dataVersion: DATA_VERSION,
        startedAt: draft.startedAt, submittedAt: new Date().toISOString(),
        ids: scope.slice(), answers: Object.assign({}, draft.answers), results,
        total, correct, wrong, blank, percent: total ? Math.round((correct / total) * 1000) / 10 : 0
      };
      const saved = saveAttempt(attempt);
      submitted = true;
      removeKey(key);
      if (!saved) App.toast && App.toast("Không lưu được kết quả trên máy này. Kết quả chỉ hiển thị lần này.");
      // [Gửi kết quả TOEIC] Gửi tóm tắt kết quả đã chấm (chỉ lượt làm cả đề). Câu bỏ trống tính là câu sai.
      if (mode === "full" && Sub) {
        Sub.submit({ attemptId: attempt.attemptId, part: 1, testNumber: test.number, student: draft.student,
          submittedAt: attempt.submittedAt, correct, total,
          wrong: scope.filter((id) => results[id] !== "correct").map((id) => byId[id].number) });
      }
      // Chuyển sang kết quả, giữ nguyên trình phát audio đang dùng (không phát lại từ đầu).
      const keep = player;
      session.cleanup = () => { document.removeEventListener("keydown", onKey); };
      session.persist = null;
      teardown();
      history.replaceState(null, "", hashFor(test, mode, true));
      showResult(data, mode, { attempt, player: keep });
    }

    openApp({
      title: data.test.title, badge: mode === "retry" ? "Luyện lại" : null,
      status: progress, submit: submitBtn, player,
      settings: LS.createSettings({
        guide: [
          mode === "retry" ? "Audio phát đầy đủ cả đề như bài gốc. Em tự tua đến đoạn của câu cần nghe." : "Audio chỉ phát khi em bấm Bắt đầu. Chuyển câu hay chọn đáp án không làm audio phát lại từ đầu.",
          "Thanh số câu: ô viền đậm là câu đang xem, ô đỏ nhạt là câu đã chọn, ô nét đứt là câu chưa chọn.",
          "Bấm vào tranh để phóng to.",
          CAN_STORE ? "Bài làm dở được tự lưu trên trình duyệt này." : null
        ],
        shortcuts: [["A B C D", "Chọn đáp án"], ["← →", "Câu trước, câu sau"]]
      }),
      notice: CAN_STORE ? null : el("p", { class: "alert alert-warn" }, "Trình duyệt đang chặn bộ nhớ cục bộ nên bài làm dở sẽ không được lưu."),
      main: qBox, bottom: nav
    });
    if (resumed && Object.keys(draft.answers).length && App.toast) App.toast("Đang làm tiếp bài dở, đã chọn " + answeredCount() + "/" + scope.length + " câu.");
    renderQuestion();
    renderNav();
    updateProgress();

    session = {
      persist,
      cleanup: () => { document.removeEventListener("keydown", onKey); player.stop(); if (zoomDialog && zoomDialog.open) zoomDialog.close(); }
    };
  }

  function newDraft(test, mode, ids, scope) {
    return {
      v: 1, dataVersion: DATA_VERSION, testId: test.id, mode, ids: ids.slice(), scope: scope.slice(),
      answers: {}, current: 0, audioTime: 0,
      attemptId: typeof App.uid === "function" ? App.uid() : String(Date.now()) + Math.random().toString(16).slice(2),
      startedAt: new Date().toISOString()
    };
  }

  // ================= 3. Kết quả và chữa bài =================
  function showResult(data, mode, passed) {
    const test = data.test;
    const byId = {};
    data.questions.forEach((q) => { byId[q.id] = q; });
    const att = (passed && passed.attempt) || latestAttempt(test.id, mode);
    if (!att) return showError("Chưa có kết quả", mode === "retry" ? "Em chưa nộp lần luyện lại nào của đề này." : "Em chưa nộp bài đề này.", null);
    const ids = (att.ids || []).filter((id) => byId[id]);
    if (!ids.length) return showError("Không đọc được kết quả", "Kết quả đã lưu không khớp với dữ liệu đề hiện tại.", null);
    setFocus(true);

    const player = (passed && passed.player) || createPlayer(data, { startLabel: "Nghe lại" });
    let cur = 0;
    const reviewBox = el("div", { class: "p1-question-box" });
    const nav = el("nav", { class: "p1-nav", "aria-label": "Chọn câu để xem lại" });
    const STATUS = {
      correct: { label: "Đúng", cls: "is-correct" },
      wrong: { label: "Sai", cls: "is-wrong" },
      blank: { label: "Bỏ trống", cls: "is-blank" }
    };
    const statusOf = (id) => STATUS[att.results && att.results[id]] || STATUS.blank;

    function renderNav() {
      nav.innerHTML = "";
      nav.append(el("ul", {}, ids.map((id, i) => {
        const s = statusOf(id);
        return el("li", {}, el("button", {
          type: "button",
          class: "p1-nav-btn " + s.cls + (i === cur ? " is-current" : ""),
          "aria-current": i === cur ? "step" : null,
          "aria-label": "Câu " + byId[id].number + ", " + s.label,
          onclick: () => reviewMove(i)
        }, String(byId[id].number), el("small", { "aria-hidden": "true" }, s.cls === "is-correct" ? "✓" : s.cls === "is-wrong" ? "✗" : "–")));
      })));
    }

    function renderReview() {
      const q = byId[ids[cur]];
      const raw = q.raw || {};
      const mine = (att.answers && att.answers[q.id]) || "";
      const right = q.correctAnswer;
      const s = statusOf(q.id);
      const vocab = Array.isArray(raw.vocabulary) ? raw.vocabulary.filter((v) => v && typeof v === "object") : [];
      const summary = pick(raw.explanation, "summary");
      reviewBox.innerHTML = "";
      reviewBox.append(el("div", { class: "p1-q-layout" },
        figure(q),
        el("div", { class: "p1-q-side" },
          el("p", { class: "p1-q-num" }, "Câu " + q.number, el("span", {}, " / " + data.questions.length),
            el("span", { class: "p1-badge " + s.cls }, s.label)),
          el("p", { class: "p1-verdict" },
            mine ? ["Em chọn: ", el("strong", { class: s.cls }, mine)] : el("strong", { class: "is-blank" }, "Em bỏ trống câu này"),
            el("br"), "Đáp án đúng: ", el("strong", { class: "is-correct" }, right || "(chưa có)")),
          summary ? el("p", { class: "p1-summary" }, el("strong", {}, "Giải thích: "), summary) : null)),
      el("ol", { class: "p1-review-options", "aria-label": "Lời nghe, bản dịch và giải thích từng phương án" },
        q.options.map((L) => {
          const isRight = L === right, isMine = L === mine;
          const tags = [];
          if (isRight) tags.push(el("span", { class: "p1-tag tag-right" }, "Đáp án đúng"));
          if (isMine) tags.push(el("span", { class: "p1-tag " + (isRight ? "tag-right" : "tag-wrong") }, "Em chọn"));
          const tr = pick(raw.transcript, L), vi = pick(raw.translation, L), ex = pick(raw.explanation, L);
          return el("li", { class: "p1-opt" + (isRight ? " is-right" : "") + (isMine && !isRight ? " is-picked-wrong" : "") },
            el("div", { class: "p1-opt-head" }, el("span", { class: "p1-opt-letter" }, L), tags),
            el("p", { class: "p1-opt-en", lang: "en" }, tr || "(chưa có lời chép)"),
            vi ? el("p", { class: "p1-opt-vi" }, vi) : null,
            ex ? el("p", { class: "p1-opt-ex" }, ex) : null);
        })),
      vocab.length ? el("section", { class: "p1-vocab", "aria-label": "Từ vựng" },
        el("h3", {}, "Từ vựng"),
        el("ul", {}, vocab.map((v) => el("li", { class: "p1-vocab-card" },
          el("p", { class: "p1-vocab-word" }, el("strong", { lang: "en" }, txt(v.word)),
            v.ipa ? el("span", { class: "p1-vocab-ipa" }, " " + txt(v.ipa)) : null,
            v.type ? el("span", { class: "p1-vocab-type" }, txt(v.type)) : null),
          v.meaning ? el("p", { class: "p1-vocab-meaning" }, txt(v.meaning)) : null,
          v.example ? el("p", { class: "p1-vocab-ex", lang: "en" }, txt(v.example)) : null,
          v.exampleTranslation ? el("p", { class: "p1-vocab-extr" }, txt(v.exampleTranslation)) : null)))) : null,
      el("div", { class: "p1-q-move" },
        el("button", { class: "btn btn-ghost", type: "button", disabled: cur === 0, onclick: () => reviewMove(cur - 1) }, "← Câu trước"),
        el("button", { class: "btn btn-outline", type: "button", disabled: cur === ids.length - 1, onclick: () => reviewMove(cur + 1) }, "Câu sau →")));
    }

    function reviewMove(i) {
      if (i < 0 || i >= ids.length) return;
      const keep = focusMemo();
      cur = i;
      renderReview();
      renderNav();
      keep(reviewBox, nav);
      LS.scrollQuestionIntoVisibleArea(reviewBox);
    }

    const toRetry = ids.filter((id) => att.results && att.results[id] !== "correct");
    const startRetry = () => {
      const all = data.questions.map((q) => q.id);
      writeJson(draftKey(test.id, "retry"), newDraft(test, "retry", all, toRetry));
      go(hashFor(test, "retry"));
    };
    const restartFull = () => { removeKey(draftKey(test.id, "full")); go(hashFor(test, "full")); };

    openApp({
      result: true, title: data.test.title, badge: att.mode === "retry" ? "Kết quả luyện lại" : "Kết quả", player,
      status: el("span", { class: "ls-count" }, att.correct + "/" + att.total),
      settings: LS.createSettings({ guide: ["Nghe lại audio của cả đề, em có thể tua đến đoạn cần nghe.", "Thanh số câu bên dưới: ✓ đúng, ✗ sai, – bỏ trống. Bấm vào số để xem chữa câu đó."] }),
      main: [el("section", { class: "p1-score", "aria-label": "Điểm" },
        el("div", { class: "p1-score-main" },
          el("span", { class: "p1-score-num" }, att.correct + "/" + att.total),
          el("span", { class: "p1-score-pct" }, att.percent + "%")),
        el("ul", { class: "p1-score-chips" },
          el("li", { class: "is-correct" }, "Đúng: " + att.correct),
          el("li", { class: "is-wrong" }, "Sai: " + att.wrong),
          el("li", { class: "is-blank" }, "Bỏ trống: " + att.blank)),
        att.mode === "retry" ? el("p", { class: "muted p1-score-note" }, "Điểm luyện lại được lưu riêng, không thay điểm bài làm cả đề.") : null,
        att.submittedAt ? el("p", { class: "muted p1-score-note" }, "Nộp lúc " + fmtDate(att.submittedAt)) : null),
      el("div", { class: "p1-result-actions btn-row" },
        el("button", { class: "btn", type: "button", onclick: restartFull }, "Làm lại cả đề"),
        el("button", { class: "btn btn-outline", type: "button", disabled: !toRetry.length, onclick: startRetry },
          toRetry.length ? "Luyện câu sai và bỏ trống (" + toRetry.length + ")" : "Không có câu sai hoặc bỏ trống")),
      reviewBox],
      bottom: nav
    });
    renderNav();
    renderReview();
    // [Gửi kết quả TOEIC] Trạng thái gửi kết quả cho giáo viên (chỉ hiện với lượt có bản gửi).
    const sendSt = att.mode === "full" && App.ToeicSubmit ? App.ToeicSubmit.statusNode(att.attemptId) : null;
    if (sendSt) C.container.querySelector(".p1-score").after(sendSt);
    session = { persist: null, cleanup: () => { player.stop(); if (zoomDialog && zoomDialog.open) zoomDialog.close(); } };
  }

  Toeic.registerPartModule(PART_ID, { mount });
})();
