/*
 * BÀI TẬP THEO BUỔI – dùng chung cho mọi khóa học
 *   bai-tap.html?course=<mã khóa>#<lesson_id>   (ví dụ bai-tap.html?course=tenses#B01)
 *   bai-tap.html#B01, bai-tap.html?buoi=B01      (đường dẫn cũ → khóa mặc định 25 chuyên đề)
 * Khóa học, đường dẫn dữ liệu, trang quay lại, khóa lưu tạm đều lấy từ cấu hình của khóa (config.js).
 * Luồng: chọn buổi → chọn dạng đề → nhập họ tên/lớp → bốc đề ngẫu nhiên → làm bài → nộp → kết quả chi tiết.
 * Trình duyệt chỉ có dữ liệu đề (de_bai.json). Đáp án và chấm điểm nằm ở Apps Script (sheet DAP_AN);
 * kết quả từng câu chỉ được trả về sau khi bài đã được ghi vào Google Spreadsheet.
 * Câu trả lời nằm trong draft.answers theo mã câu; mỗi trang chỉ vẽ một phần câu, nộp bài luôn lấy từ draft.
 */
(function () {
  "use strict";

  // Trình duyệt có thể còn giữ bản cũ của common.js/config.js (bộ nhớ đệm) sau khi website cập nhật.
  // Khi đó báo học sinh tải lại trang thay vì đứng ở "Đang tải...".
  if (!window.App || !window.App.Courses || !window.App.LessonStore || !window.ReviewNav || !window.SITE_CONFIG || !window.SITE_CONFIG.COURSES) {
    const box = document.getElementById("root");
    if (box) box.innerHTML = '<div class="card center"><h1 style="font-size:1.3rem">Website vừa được cập nhật</h1>' +
      '<p class="muted">Em vui lòng tải lại trang (nhấn Ctrl + F5, hoặc kéo xuống để tải lại trên điện thoại).</p>' +
      '<button class="btn" type="button" onclick="location.reload()">Tải lại trang</button></div>';
    return;
  }

  const { el, toast, modal, uid, storageAvailable, Course, Courses, LessonStore } = window.App;
  const CFG = window.SITE_CONFIG || {};
  const RESOLVED = Courses.resolve();          // khóa học hiện tại (?course=... hoặc mặc định)
  const COURSE = RESOLVED.ok ? RESOLVED.course : {};
  const LIST_PAGE = RESOLVED.ok ? Courses.listUrl(RESOLVED.key) : "index.html";
  Courses.renderNav(RESOLVED.ok ? RESOLVED.key : "");
  const TYPES = Course.TYPES;
  const INFO = Course.TYPE_INFO;
  const MAXLEN = { multiple_choice: 1, fill_blank: CFG.MAX_FILL_LENGTH || 200, translation: CFG.MAX_TRANSLATION_LENGTH || 1000 };
  const CAN_STORE = storageAvailable();
  const root = document.getElementById("root");
  const PAGE_SIZE = { multiple_choice: 10, fill_blank: 10, translation: 5 };

  const lessonId = decodeURIComponent((location.hash.slice(1) || new URLSearchParams(location.search).get("buoi") || "").trim());
  // Khóa lưu tạm gồm mã khóa học + mã buổi: B01 của hai khóa khác nhau không bao giờ dùng chung.
  // Khóa 25 chuyên đề giữ nguyên dạng cũ (tb-lesson-draft-v1-KHOA_NGU_PHAP_25_BUOI-B01).
  const DRAFT_KEY = "tb-lesson-draft-v1-" + (COURSE.ID || "") + "-" + lessonId;
  const RESULT_KEY = "tb-lesson-result-v1-" + (COURSE.ID || "") + "-" + lessonId;

  let entry = null;   // dòng trong danh_sach_buoi.json
  let nextLesson = null;
  let lesson = null;  // ngân hàng câu hỏi đã kiểm tra
  let draft = null;   // lượt làm hiện tại

  const backLink = () => el("a", { class: "btn btn-outline", href: LIST_PAGE }, "← Về danh sách buổi học");
  const fmtById = (id) => (CFG.EXAM_FORMATS || []).find((f) => f.id === id) || null;
  const lessonName = () => "Buổi " + String(entry.number).padStart(2, "0") + " – " + entry.title;

  // ================= Lưu tạm trên máy học sinh =================
  function readDraft() {
    if (!CAN_STORE) return null;
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY));
      if (!d || d.lessonId !== lessonId || !d.student || !d.drawn || !fmtById(d.format)) return null;
      if (d.courseId && d.courseId !== COURSE.ID) return null; // không bao giờ dùng bài của khóa khác
      // Đề đã bốc phải còn nguyên trong ngân hàng hiện tại, nếu không thì bỏ (tránh nộp đề lệch)
      const ok = TYPES.every((t) => Array.isArray(d.drawn[t]) && d.drawn[t].every((id) => lesson.byId[id] && lesson.byId[id].type === t));
      if (!ok) { localStorage.removeItem(DRAFT_KEY); return null; }
      return d;
    } catch (e) { return null; }
  }
  let saveTimer;
  function saveDraft(immediate) {
    if (!CAN_STORE || !draft) return;
    const write = () => {
      draft.savedAt = new Date().toISOString();
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        const s = document.getElementById("saveStatus");
        if (s) s.textContent = "Đã lưu tạm lúc " + new Date(draft.savedAt).toLocaleTimeString("vi-VN");
        if (s) s.classList.remove("is-error");
      } catch (e) {
        const s = document.getElementById("saveStatus");
        if (s) { s.textContent = "Chưa lưu được trên máy này (bộ nhớ đầy hoặc bị chặn). Em đừng đóng trang trước khi nộp."; s.classList.add("is-error"); }
      }
    };
    clearTimeout(saveTimer);
    if (immediate) write(); else saveTimer = setTimeout(write, 400);
  }
  function clearDraft() { if (CAN_STORE) localStorage.removeItem(DRAFT_KEY); }

  // Kết quả chỉ giữ trong tab hiện tại (sessionStorage) để tải lại trang vẫn xem được, đóng tab là mất.
  function readResult() {
    try {
      const r = JSON.parse(sessionStorage.getItem(RESULT_KEY));
      return r && r.lessonId === lessonId && (!r.courseId || r.courseId === COURSE.ID) ? r : null;
    }
    catch (e) { return null; }
  }
  function saveResult(r) { try { sessionStorage.setItem(RESULT_KEY, JSON.stringify(r)); } catch (e) { /* bỏ qua */ } }
  function clearResult() { try { sessionStorage.removeItem(RESULT_KEY); } catch (e) { /* bỏ qua */ } }

  // ================= Khởi động =================
  async function init() {
    if (!RESOLVED.ok) {
      return renderMessage("Không tìm thấy khóa học", "Đường dẫn có mã khóa học không đúng. Em quay về trang chủ và chọn lại khóa học nhé.", "index.html", "← Về trang chủ");
    }
    // Khóa theo Part (Luyện đề TOEIC) không làm bài theo buổi ở trang này.
    if (Courses.isLessonCourse && !Courses.isLessonCourse(COURSE)) {
      return renderMessage(COURSE.TITLE || "Khóa học", "Khóa này có trang luyện tập riêng.", LIST_PAGE, "Vào khóa " + (COURSE.TITLE || "học"));
    }
    if (!lessonId) return renderMessage("Chưa chọn buổi học", "Em quay lại danh sách và chọn một buổi nhé.");
    let course;
    try { course = await Course.loadCourse(COURSE); }
    catch (e) { return renderMessage("Không tải được khóa học", e.message); }
    entry = course.list.find((l) => l.lesson_id === lessonId) || null;
    nextLesson = course.list[course.list.indexOf(entry) + 1] || null;
    if (!entry) return renderMessage("Không tìm thấy buổi học", "Đường dẫn không đúng hoặc buổi học không tồn tại.");
    document.title = lessonName() + " – Tiếng Anh cùng thầy Trần Bằng";

    const saved = readResult();
    const wantsDraft = new URLSearchParams(location.search).get("tiep") === "1" && !!LessonStore.draft(COURSE.ID, lessonId);
    if (saved && !wantsDraft && !new URLSearchParams(location.search).get("xem")) return renderResult(saved);

    if (!entry.available) return renderUnavailable(entry.reasons);
    const res = await Course.loadLesson(entry, COURSE);
    if (!res.ok) return renderUnavailable(res.reasons);
    lesson = res.lesson;
    // ?xem=<mã lượt>: mở lại một lượt đã nộp của chính hồ sơ đang dùng (từ trang Việc học của tôi). Không tạo lượt mới.
    const me = LessonStore.active(), seeId = new URLSearchParams(location.search).get("xem");
    const seen = me && seeId ? LessonStore.attempts(COURSE.ID, lessonId, me.id).find((a) => a.attemptId === seeId && a.items) : null;
    if (seen) return renderResult(viewOf(seen, me), true);
    const existing = new URLSearchParams(location.search).get("tiep") === "1" && readDraft();
    if (existing) { draft = existing; return renderQuiz(true); }
    renderIntro();
  }

  /** Chế độ tập trung: khi làm bài chỉ còn bài và thanh tiến độ; đầu trang, menu, chân trang được cất đi (shared-navigation.css). */
  const focusMode = (on) => document.body.classList.toggle("tn-focus", on);

  function renderMessage(title, msg, href, linkText) {
    focusMode(false);
    root.innerHTML = "";
    root.append(el("div", { class: "card center" },
      el("h1", { style: "font-size:1.4rem" }, title), el("p", { class: "muted" }, msg),
      href ? el("a", { class: "btn btn-outline", href }, linkText) : backLink()));
  }

  function renderUnavailable(reasons) {
    focusMode(false);
    root.innerHTML = "";
    root.append(el("div", { class: "card" },
      el("span", { class: "badge badge-coming" }, "Chưa khả dụng"),
      el("h1", { style: "font-size:1.4rem;margin-top:10px" }, lessonName()),
      el("p", {}, entry.status === "ready" ? "Buổi này chưa mở để làm bài. Em quay lại sau nhé!" : "Nội dung buổi học đang được cập nhật. Em quay lại sau nhé!"),
      el("details", { class: "admin-details" },
        el("summary", {}, "Chi tiết cho giáo viên/quản trị viên"),
        el("ul", {}, reasons.map((r) => el("li", {}, r)))),
      el("div", { style: "margin-top:12px" }, backLink())));
  }

  function lessonHeader(extra) {
    return el("div", { class: "card" },
      el("div", { class: "topic-code" }, (COURSE.TITLE || "") + " · Buổi " + String(entry.number).padStart(2, "0"),
        entry.label ? el("span", { class: "badge badge-label" + (entry.kind === "test" ? " badge-test" : ""), style: "margin-left:8px" }, entry.label) : null),
      el("h1", { style: "margin:4px 0 6px;font-size:1.45rem" }, entry.title),
      entry.title_en ? el("p", { class: "title-en", style: "margin:-2px 0 8px" }, entry.title_en) : null,
      extra);
  }

  // ================= Giới thiệu buổi + chọn dạng đề =================
  function renderIntro() {
    focusMode(false);
    root.innerHTML = "";
    window.scrollTo(0, 0);
    const existing = readDraft();
    const statuses = Course.formatStatus(lesson.counts);
    const anyOk = statuses.some((s) => s.ok);

    const bank = el("ul", { class: "bank-list" }, TYPES.map((t) =>
      el("li", {}, el("strong", {}, INFO[t].label + ": "), lesson.counts[t] + " câu")));

    let resumeBox = null;
    if (existing) {
      const f = fmtById(existing.format);
      const when = existing.savedAt ? new Date(existing.savedAt).toLocaleString("vi-VN") : "";
      resumeBox = el("div", { class: "alert alert-warn" },
        el("strong", {}, "Em có bài làm chưa nộp trên máy này"),
        el("div", {}, `${existing.student.name} – ${existing.student.className} · ${f.label} · Mã đề ${existing.attemptCode}${when ? " · lưu lúc " + when : ""}`),
        el("div", { class: "btn-row", style: "margin-top:10px" },
          el("button", { class: "btn", onclick: () => { draft = existing; renderQuiz(true); } }, "Tiếp tục làm bài"),
          el("button", { class: "btn btn-ghost", onclick: async () => {
            const ok = await modal({ title: "Bỏ bài đang làm?", body: el("p", {}, "Bài làm chưa nộp sẽ bị xóa khỏi máy này. Em có thể tạo đề mới ngay sau đó."), confirmText: "Bỏ bài này", cancelText: "Không" });
            if (ok) { clearDraft(); renderIntro(); }
          } }, "Bỏ và tạo đề mới")));
    }

    const cards = el("div", { class: "format-grid" }, statuses.map((s) => {
      const f = s.format;
      const disabled = !s.ok || !!existing;
      return el("button", {
        class: "format-card" + (f.id === "full" ? " format-full" : ""), type: "button", disabled,
        "aria-label": f.label, onclick: () => renderForm(f)
      },
        el("span", { class: "format-name" }, f.label),
        el("span", { class: "format-total" }, (f.multiple_choice + f.fill_blank + f.translation) + " câu"),
        el("ul", {}, TYPES.map((t) => el("li", {}, el("b", {}, f[t]), " " + INFO[t].short))),
        !s.ok ? el("span", { class: "format-warn" }, "Không đủ câu: " + s.short.map((t) => `${INFO[t].short} (có ${lesson.counts[t]}/${f[t]})`).join(", ")) : null);
    }));

    root.append(
      lessonHeader(el("div", {},
        el("strong", {}, "Ngân hàng câu hỏi của buổi:"), bank,
        resumeBox)),
      theoryCard(),
      el("div", { class: "card" },
        el("h2", { style: "font-size:1.2rem;margin:0 0 4px" }, "Chọn dạng đề"),
        el("p", { class: "muted", style: "margin:0 0 12px" }, "Mỗi lần tạo đề, câu hỏi được bốc ngẫu nhiên từ ngân hàng của buổi này."),
        !anyOk ? el("div", { class: "alert alert-error" }, "Buổi này chưa đủ câu cho dạng đề nào. Số câu hiện có: " +
          TYPES.map((t) => `${lesson.counts[t]} ${INFO[t].short}`).join(", ") + ".") : null,
        existing ? el("p", { class: "muted", style: "font-size:.9rem" }, "Em cần nộp hoặc bỏ bài đang làm trước khi tạo đề mới.") : null,
        cards),
      historyCard(),
      el("div", {}, el("a", { href: LIST_PAGE }, "← Về danh sách buổi học"))
    );
  }

  /** Tài liệu lý thuyết (PDF) theo khóa: tai-lieu/<thư mục>/Buoi_NN_Ly_thuyet.pdf */
  function theoryCard() {
    const n = /^B(\d{2})$/.exec(lessonId);
    const t = {
      KHOA_NGU_PHAP_25_BUOI: { dir: "ngu-phap", count: 25 },
      KHOA_LUYEN_12_THI: { dir: "12-thi", count: 12 }
    }[COURSE.ID];
    if (!t || !n || +n[1] < 1 || +n[1] > t.count) return "";
    return el("div", { class: "card" },
      el("h2", { style: "font-size:1.2rem;margin:0 0 4px" }, "Lý thuyết"),
      el("p", { class: "muted", style: "margin:0 0 12px" }, "Đọc lý thuyết trước khi làm bài."),
      el("a", { class: "btn", href: "tai-lieu/" + t.dir + "/Buoi_" + n[1] + "_Ly_thuyet.pdf", target: "_blank", rel: "noopener" }, "Đọc lý thuyết (PDF)"));
  }

  /** Các lượt đã nộp trên máy này của học sinh đang dùng (chỉ xem lại, không gửi gì). */
  function historyCard() {
    const me = LessonStore.active();
    const list = me ? LessonStore.attempts(COURSE.ID, lessonId, me.id).slice().reverse() : [];
    if (!list.length) return "";
    return el("div", { class: "card" },
      el("h2", { class: "lx-h2" }, "Bài đã nộp trên máy này"),
      el("p", { class: "muted lx-small" }, `Học sinh: ${me.name} · ${me.className}`),
      el("ul", { class: "lx-history" }, list.map((a) => {
        const p = a.scores.provisional;
        return el("li", {},
          el("span", {}, el("strong", {}, a.formatLabel), " · " + new Date(a.submittedAt).toLocaleString("vi-VN"),
            el("br"), p.total ? `Điểm tạm tính ${p.correct}/${p.total}` : "Chưa có điểm tạm tính", a.scores.pending ? ` · ${a.scores.pending} câu chờ giáo viên` : ""),
          a.items ? el("button", { class: "btn btn-sm btn-outline", type: "button", onclick: () => renderResult(viewOf(a, me), true) }, "Xem lại") : null);
      })));
  }
  /** Dựng lại trang kết quả từ một lượt đã lưu: ghép với đề hiện có theo mã câu. */
  function viewOf(a, me) {
    return Object.assign({}, a, {
      courseId: COURSE.ID, courseTitle: COURSE.TITLE || "", lessonId, lessonTitle: lessonName(), receivedAt: a.submittedAt, student: me,
      items: a.items.filter((it) => lesson.byId[it.id]).map((it) => Object.assign({ prompt: lesson.byId[it.id].prompt, options: lesson.byId[it.id].options || null }, it))
    });
  }

  // ================= Nhập họ tên + lớp (giữ quy trình cũ) =================
  function renderForm(format) {
    if (window.LMS && window.LMS.on) return startAttempt(format, { name: window.LMS.identity.name, className: window.LMS.identity.className }); // [LMS]
    focusMode(false);
    root.innerHTML = "";
    window.scrollTo(0, 0);
    const nameInput = el("input", { class: "input", id: "studentName", type: "text", maxlength: "100", autocomplete: "name", placeholder: "Ví dụ: Nguyễn Văn A" });
    const classSelect = el("select", { class: "input", id: "studentClass" },
      el("option", { value: "" }, "-- Chọn lớp --"),
      (CFG.CLASSES || []).map((c) => el("option", { value: c }, c)));
    const nameErr = el("div", { class: "field-error", role: "alert" });
    const classErr = el("div", { class: "field-error", role: "alert" });

    const submit = (e) => {
      e.preventDefault();
      const name = nameInput.value.replace(/\s+/g, " ").trim();
      const className = classSelect.value;
      nameErr.textContent = ""; classErr.textContent = "";
      let ok = true;
      if (!name) { nameErr.textContent = "Em vui lòng nhập họ và tên."; ok = false; }
      else if (name.length < 2) { nameErr.textContent = "Họ và tên cần có ít nhất 2 ký tự."; ok = false; }
      else if (/[<>{}\[\]\\=]/.test(name)) { nameErr.textContent = "Họ và tên không được chứa ký tự đặc biệt."; ok = false; }
      if (!className || !(CFG.CLASSES || []).includes(className)) { classErr.textContent = "Em vui lòng chọn lớp của mình trong danh sách."; ok = false; }
      if (!ok) { (nameErr.textContent ? nameInput : classSelect).focus(); return; }
      startAttempt(format, { name, className });
    };

    root.append(
      lessonHeader(el("p", { class: "muted", style: "margin:0" }, `Dạng đề: ${format.label} – ${format.multiple_choice} trắc nghiệm, ${format.fill_blank} tự điền, ${format.translation} dịch Việt–Anh. Em nhập thông tin trước khi làm bài.`)),
      el("form", { class: "card", onsubmit: submit, novalidate: true },
        el("div", { class: "form-group" }, el("label", { for: "studentName" }, "Họ và tên *"), nameInput, nameErr),
        el("div", { class: "form-group" }, el("label", { for: "studentClass" }, "Lớp *"), classSelect, classErr),
        el("div", { class: "btn-row" },
          el("button", { class: "btn", type: "submit" }, "Tạo đề và làm bài"),
          el("button", { class: "btn btn-ghost", type: "button", onclick: renderIntro }, "Quay lại")))
    );
    nameInput.focus();
  }

  function startAttempt(format, student) {
    let drawn;
    try { drawn = Course.drawExam(lesson, format); }
    catch (e) { return modal({ title: "Không tạo được đề", body: el("p", {}, e.message), confirmText: "Đóng", cancelText: null }); }
    const attemptId = uid();
    const short = { de30: "D30", de50: "D50", full: "FULL" }[format.id] || format.id.toUpperCase();
    LessonStore.use(student);
    draft = {
      version: 1, courseId: COURSE.ID || "", lessonId, format: format.id,
      attemptId,
      // Mã đề: [tiền tố khóa-]B01-D30-XXXXXX. Khóa 25 chuyên đề không có tiền tố (giữ như cũ).
      attemptCode: (COURSE.CODE_PREFIX ? COURSE.CODE_PREFIX + "-" : "") + lessonId + "-" + short + "-" + attemptId.replace(/-/g, "").slice(0, 6).toUpperCase(),
      student, drawn, answers: {}, flags: {}, currentPart: TYPES.find((t) => drawn[t].length),
      startedAt: new Date().toISOString(), savedAt: null
    };
    saveDraft(true);
    renderQuiz();
  }

  // ================= Làm bài =================
  const allIds = () => TYPES.flatMap((t) => draft.drawn[t]);
  const isAnswered = (id) => typeof draft.answers[id] === "string" && draft.answers[id].trim() !== "";

  /** resume: mở lại bài dở thì tới câu vừa làm, hoặc câu trống đầu tiên. */
  function renderQuiz(resume) {
    focusMode(true);
    root.innerHTML = "";
    const format = fmtById(draft.format);
    const parts = TYPES.filter((t) => draft.drawn[t].length);
    const total = allIds().length;
    if (window.LMS && window.LMS.on) window.LMS.track((COURSE.ID === "KHOA_LUYEN_12_THI" ? "t12:" : "gr:") + lessonId, total, () => allIds().filter(isAnswered).length);
    const partOf = (id) => parts.find((t) => draft.drawn[t].includes(id));
    const page = {};                                  // trang đang mở của từng phần
    parts.forEach((t) => { page[t] = 0; });
    if (!parts.includes(draft.currentPart)) draft.currentPart = parts[0];
    const pageCount = (t) => (draft.viewAll ? 1 : Math.ceil(draft.drawn[t].length / PAGE_SIZE[t]));
    const idsOn = (t) => (draft.viewAll ? draft.drawn[t] : draft.drawn[t].slice(page[t] * PAGE_SIZE[t], (page[t] + 1) * PAGE_SIZE[t]));
    const rangeText = (t, p) => { const a = p * PAGE_SIZE[t] + 1, b = Math.min(draft.drawn[t].length, a + PAGE_SIZE[t] - 1); return a === b ? "Câu " + a : `Câu ${a}–${b}`; };

    const tabRefs = {};
    const tabs = el("div", { class: "tabs lx-tabs", role: "tablist", "aria-label": "Các phần của đề", style: `grid-template-columns:repeat(${parts.length},1fr)` }, parts.map((t) => {
      const sub = el("small", {}), bar = el("div", {});
      const tab = el("button", { class: "tab", type: "button", role: "tab", id: "lx-tab-" + t, "aria-controls": "lx-panel", onclick: () => go(t, page[t]) },
        el("strong", {}, INFO[t].part, el("span", { class: "lx-tab-name" }, " · " + INFO[t].label)), sub, el("div", { class: "progress" }, bar));
      tabRefs[t] = { tab, sub, bar };
      return tab;
    }));
    tabs.addEventListener("keydown", (e) => {
      const i = parts.indexOf(draft.currentPart), n = parts.length, j = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault(); go(parts[j], page[parts[j]]); tabRefs[parts[j]].tab.focus();
    });

    const overall = el("strong", {});
    const paletteBtns = {};
    const palettes = {};
    parts.forEach((t) => {
      palettes[t] = el("div", { class: "palette" }, draft.drawn[t].map((id, i) => (paletteBtns[id] = el("button", { type: "button", onclick: () => goTo(id) }, String(i + 1)))));
    });
    const paletteBox = el("div", {});
    const paletteWrap = el("details", { class: "lx-palette", open: window.matchMedia("(min-width: 761px)").matches },
      el("summary", {}, "Bảng số câu"), paletteBox,
      el("div", { class: "legend" },
        el("span", {}, el("i", { style: "background:var(--red)" }), "Đã trả lời"),
        el("span", {}, el("i", { style: "background:#fff;border:1.5px solid #cfd2d8" }), "Chưa trả lời"),
        el("span", {}, el("i", { style: "background:#f59e0b;border-radius:50%" }), "Chưa chắc")));
    const allBtn = el("button", { type: "button", class: "lx-link", onclick: () => { const id = firstVisible(); draft.viewAll = !draft.viewAll; saveDraft(); goTo(id, true); } });
    const heading = el("h2", { class: "lx-h2", tabindex: "-1" });
    const guide = el("p", { class: "muted lx-small" });
    const list = el("div", {});
    const pager = el("div", { class: "quiz-actions lx-pager" });
    const panel = el("section", { class: "card", id: "lx-panel", role: "tabpanel" }, el("div", { class: "lx-part-head" }, heading, allBtn), guide, paletteWrap, list, pager);
    const top = el("div", { class: "quiz-top" },
      el("div", { class: "overall" }, el("div", { class: "overall-text" }, overall),
        el("button", { class: "btn btn-sm", type: "button", onclick: () => confirmSubmit(goTo) }, "Nộp bài")),
      tabs);

    root.append(
      el("div", { class: "lx-head" },
        el("a", { class: "lx-exit", href: LIST_PAGE, title: "Bài đang làm được lưu trên máy này" }, "← Danh sách buổi"),
        el("h1", {}, lessonName()),
        el("p", { class: "muted lx-small" }, `${COURSE.TITLE ? COURSE.TITLE + " · " : ""}${format.label} · ${draft.student.name} · ${draft.student.className} · Mã đề ${draft.attemptCode}`)),
      top, panel,
      el("div", { class: "save-status", id: "saveStatus", role: "status" }, draft.savedAt ? "Đã lưu tạm lúc " + new Date(draft.savedAt).toLocaleTimeString("vi-VN") : ""));

    function refresh() {
      let done = 0;
      parts.forEach((t) => {
        const ids = draft.drawn[t], n = ids.filter(isAnswered).length;
        done += n;
        tabRefs[t].sub.textContent = `${n}/${ids.length}`;
        tabRefs[t].tab.setAttribute("aria-label", `${INFO[t].part}, ${INFO[t].label}, đã trả lời ${n}/${ids.length} câu`);
        tabRefs[t].bar.style.width = (n / ids.length) * 100 + "%";
        ids.forEach((id, i) => {
          const b = paletteBtns[id], has = isAnswered(id), flag = !!draft.flags[id];
          b.classList.toggle("answered", has); b.classList.toggle("flagged", flag);
          b.setAttribute("aria-label", `Câu ${i + 1}, ${has ? "đã trả lời" : "chưa trả lời"}${flag ? ", chưa chắc" : ""}`);
        });
      });
      overall.textContent = `Đã trả lời ${done}/${total} câu`;
    }

    /** Vẽ một trang của một phần. Câu trả lời luôn đọc từ draft nên đổi trang, đổi tab không mất gì. */
    function go(t, p) {
      draft.currentPart = t;
      page[t] = Math.max(0, Math.min(p, pageCount(t) - 1));
      parts.forEach((x) => { const on = x === t; tabRefs[x].tab.classList.toggle("active", on); tabRefs[x].tab.setAttribute("aria-selected", String(on)); tabRefs[x].tab.tabIndex = on ? 0 : -1; });
      panel.setAttribute("aria-labelledby", "lx-tab-" + t);
      heading.textContent = INFO[t].label + (pageCount(t) > 1 ? " · " + rangeText(t, page[t]) : "");
      guide.textContent = lesson.instructions[t] || "";
      allBtn.textContent = draft.viewAll ? "Chia trang" : "Xem tất cả";
      allBtn.hidden = !draft.viewAll && pageCount(t) < 2;
      paletteBox.replaceChildren(palettes[t]);
      const shown = idsOn(t);
      Object.entries(paletteBtns).forEach(([id, b]) => b.classList.toggle("lx-on-page", !draft.viewAll && shown.includes(id)));
      list.replaceChildren(...shown.map((id) => questionNode(t, id, draft.drawn[t].indexOf(id) + 1)));
      const i = parts.indexOf(t), last = page[t] >= pageCount(t) - 1;
      const prev = page[t] > 0 ? [rangeText(t, page[t] - 1), () => turn(t, page[t] - 1)] : i > 0 ? [INFO[parts[i - 1]].part, () => turn(parts[i - 1], pageCount(parts[i - 1]) - 1)] : null;
      const next = !last ? [rangeText(t, page[t] + 1), () => turn(t, page[t] + 1)] : parts[i + 1] ? [INFO[parts[i + 1]].part, () => turn(parts[i + 1], 0)] : null;
      pager.replaceChildren(
        prev ? el("button", { class: "btn btn-ghost", type: "button", onclick: prev[1] }, "← " + prev[0]) : el("span", {}),
        pageCount(t) > 1 ? el("span", { class: "lx-page" }, `Trang ${page[t] + 1}/${pageCount(t)}`) : "",
        next ? el("button", { class: "btn btn-outline", type: "button", onclick: next[1] }, next[0] + " →") : el("button", { class: "btn", type: "button", onclick: () => confirmSubmit(goTo) }, "Nộp bài"));
      saveDraft();
    }
    /** Sang trang bằng nút: về đầu phần câu và đưa focus tới tiêu đề. */
    function turn(t, p) { go(t, p); scrollBelowBar(panel); heading.focus({ preventScroll: true }); }
    function scrollBelowBar(node) {
      const bar = top.getBoundingClientRect().height + (parseFloat(getComputedStyle(top).top) || 0);
      window.scrollTo(0, Math.max(0, window.scrollY + node.getBoundingClientRect().top - bar - 8));
    }
    function goTo(id, keepFocus) {
      const t = partOf(id);
      go(t, draft.viewAll ? 0 : Math.floor(draft.drawn[t].indexOf(id) / PAGE_SIZE[t]));
      const node = document.getElementById("q-" + id);
      scrollBelowBar(node);
      const f = node.querySelector(".choices input:checked, .choices input, input.input, textarea");
      if (f && !keepFocus) f.focus({ preventScroll: true });
    }
    const firstVisible = () => { const lim = top.getBoundingClientRect().bottom; const n = [...list.children].find((x) => x.getBoundingClientRect().bottom > lim) || list.firstChild; return n.id.slice(2); };

    function questionNode(t, id, num) {
      const q = lesson.byId[id];
      const flag = el("input", { type: "checkbox" });
      flag.checked = !!draft.flags[id];
      const node = el("div", { class: "q" + (flag.checked ? " is-flagged" : ""), id: "q-" + id });
      const touch = () => { draft.lastId = id; refresh(); saveDraft(); };
      flag.addEventListener("change", () => {
        if (flag.checked) draft.flags[id] = true; else delete draft.flags[id];
        node.classList.toggle("is-flagged", flag.checked);
        touch();
      });
      const promptId = "p-" + id;
      node.append(el("div", { class: "q-head" },
        el("div", { class: "q-text", id: promptId }, el("span", { class: "q-num" }, "Câu " + num + "."), q.prompt),
        el("label", { class: "flag", title: "Đánh dấu để xem lại" }, flag, "Chưa chắc")));
      if (t === "multiple_choice") {
        const labels = [];
        node.append(el("div", { class: "choices", role: "radiogroup", "aria-labelledby": promptId }, q.options.map((o) => {
          const radio = el("input", { type: "radio", name: "ans-" + id, value: o.id });
          radio.checked = draft.answers[id] === o.id;
          const lab = el("label", { class: "choice" + (radio.checked ? " selected" : "") }, radio, el("b", {}, o.id + "."), el("span", {}, o.text));
          radio.addEventListener("change", () => { draft.answers[id] = o.id; labels.forEach((l) => l.classList.toggle("selected", l === lab)); touch(); });
          labels.push(lab);
          return lab;
        })));
      } else {
        const max = MAXLEN[t];
        const input = t === "fill_blank"
          ? el("input", { class: "input", type: "text", maxlength: max, autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "Nhập đáp án", "aria-labelledby": promptId })
          : el("textarea", { class: "input", maxlength: max, placeholder: "Nhập câu dịch tiếng Anh", "aria-labelledby": promptId });
        input.value = draft.answers[id] || "";
        const counter = t === "translation" ? el("div", { class: "char-count" }) : null;
        const upd = () => { if (counter) counter.textContent = `${input.value.length}/${max} ký tự`; };
        upd();
        input.addEventListener("input", () => { draft.answers[id] = input.value.slice(0, max); upd(); touch(); });
        node.append(input);
        if (counter) node.append(counter); // append(null) sẽ in ra chữ "null"
      }
      return node;
    }

    refresh();
    const blank = allIds().find((id) => !isAnswered(id));
    const at = resume ? (draft.lastId && partOf(draft.lastId) ? draft.lastId : blank) : null;
    if (at) { goTo(at, true); toast("Tiếp tục từ câu " + (draft.drawn[partOf(at)].indexOf(at) + 1) + ", " + INFO[partOf(at)].part); }
    else { go(draft.currentPart, 0); window.scrollTo(0, 0); }
  }

  // ================= Nộp bài =================
  let confirming = false;
  async function confirmSubmit(goTo) {
    if (confirming || submitting) return;
    confirming = true;
    saveDraft(true);
    let jump = null;
    const rows = TYPES.filter((t) => draft.drawn[t].length).map((t) => {
      const ids = draft.drawn[t];
      return { t, total: ids.length, blank: ids.filter((id) => !isAnswered(id)), missing: ids.filter((id) => !isAnswered(id)).length };
    });
    const missing = rows.reduce((s, r) => s + r.missing, 0);
    const flagged = Object.keys(draft.flags).length;
    const body = el("div", {},
      el("p", {}, missing ? `Em còn ${missing} câu bỏ trống:` : "Em đã trả lời tất cả các câu."),
      missing ? el("ul", { class: "lx-missing" }, rows.filter((r) => r.missing).map((r) => el("li", {}, `${INFO[r.t].part} (${INFO[r.t].short}): ${r.missing}/${r.total} câu`,
        el("div", {}, r.blank.map((id) => { const n = draft.drawn[r.t].indexOf(id) + 1; return el("button", { type: "button", "aria-label": `Tới câu ${n}, ${INFO[r.t].part}`, onclick: (e) => { jump = id; e.target.closest(".modal").querySelector(".btn-ghost").click(); } }, String(n)); }))))) : null,
      flagged ? el("p", {}, `Có ${flagged} câu em đánh dấu "Chưa chắc".`) : null,
      el("p", { class: "muted" }, "Sau khi nộp, em không sửa được bài này nữa. Em có chắc muốn nộp bài?"));
    const ok = await modal({ title: "Xác nhận nộp bài", body, confirmText: "Nộp bài", cancelText: "Xem lại" });
    confirming = false;
    if (ok) submit(); else if (jump) goTo(jump);
  }

  function buildPayload() {
    const items = [];
    TYPES.forEach((t) => draft.drawn[t].forEach((id) => {
      const raw = draft.answers[id];
      let v = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, MAXLEN[t]) : "";
      if (t === "multiple_choice" && !/^[A-H]$/.test(v)) v = "";
      items.push({ id, type: t, answer: v });
    }));
    return {
      action: "submit_lesson",
      submissionId: draft.attemptId,
      attemptCode: draft.attemptCode,
      courseId: draft.courseId,
      lessonId,
      lessonTitle: lessonName(),
      format: draft.format,
      student: { name: draft.student.name, className: draft.student.className },
      items,
      flagged: Object.keys(draft.flags),
      startedAt: draft.startedAt,
      clientSubmittedAt: new Date().toISOString()
    };
  }

  let submitting = false;
  async function submit() {
    if (submitting) return;
    const url = (CFG.APPS_SCRIPT_URL || "").trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
      return showSubmitError("Hệ thống nộp bài chưa được cấu hình nên bài CHƯA được lưu. Em vui lòng báo giáo viên. Bài làm của em vẫn được lưu tạm trên máy này.");
    }
    submitting = true;
    const overlay = el("div", { class: "modal-backdrop" },
      el("div", { class: "modal center" }, el("div", { class: "result-icon" }, "⏳"), el("h3", {}, "Đang nộp và chấm bài..."), el("p", { class: "muted" }, "Em vui lòng không đóng trang.")));
    document.body.append(overlay);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CFG.SUBMIT_TIMEOUT_MS || 45000);
    let result = null, errorMsg = "";
    const payload = buildPayload();
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" }, // tránh CORS preflight với Apps Script
        body: JSON.stringify(payload),
        redirect: "follow",
        signal: ctrl.signal
      });
      result = await res.json();
    } catch (e) {
      errorMsg = e.name === "AbortError"
        ? "Hệ thống phản hồi quá lâu. Em kiểm tra mạng rồi bấm \"Nộp lại\". Bài sẽ không bị nộp trùng."
        : "Không gửi được bài, có thể do mất kết nối mạng. Em kiểm tra mạng rồi bấm \"Nộp lại\".";
    } finally {
      clearTimeout(timer);
      overlay.remove();
      submitting = false;
    }

    if (result && result.ok === true && result.submissionId === draft.attemptId && result.result && Array.isArray(result.result.items)) {
      const format = fmtById(draft.format);
      const view = {
        attemptId: draft.attemptId, format: draft.format, flagged: payload.flagged,
        courseId: COURSE.ID || "",
        courseTitle: COURSE.TITLE || "",
        lessonId,
        lessonTitle: lessonName(),
        formatLabel: format.label,
        attemptCode: draft.attemptCode,
        submissionCode: result.submissionCode,
        receivedAt: result.receivedAt,
        duplicate: !!result.duplicate,
        student: draft.student,
        scores: result.result.scores,
        // Ghép kết quả với đúng câu hỏi học sinh đã thấy
        items: payload.items.map((it) => {
          const q = lesson.byId[it.id];
          const r = result.result.items.find((x) => x.id === it.id) || { status: "pending" };
          return Object.assign({ id: it.id, type: it.type, prompt: q.prompt, options: q.options || null, answer: it.answer }, r);
        })
      };
      clearDraft(); // xóa bài lưu tạm (gồm họ tên) như trước
      draft = null;
      saveResult(view);
      LessonStore.addAttempt(LessonStore.use(view.student).id, view, view.flagged);
      return renderResult(view);
    }
    if (!errorMsg) errorMsg = (result && result.message) || "Hệ thống chưa ghi nhận được bài. Em bấm \"Nộp lại\" hoặc báo giáo viên.";
    showSubmitError(errorMsg);
  }

  async function showSubmitError(msg) {
    const again = await modal({
      title: "Chưa nộp được bài",
      body: el("div", {}, el("div", { class: "alert alert-error" }, msg), el("p", { class: "muted" }, "Bài làm của em vẫn được giữ nguyên.")),
      confirmText: "Nộp lại", cancelText: "Đóng"
    });
    if (again) submit();
  }

  // ================= Kết quả =================
  const STATUS_VIEW = {
    correct: { text: "Đúng", cls: "st-correct" },
    incorrect: { text: "Sai", cls: "st-wrong" },
    blank: { text: "Bỏ trống", cls: "st-wrong" },
    pending: { text: "Chờ giáo viên chấm", cls: "st-pending" },
    skipped: { text: "Bỏ trống – chờ giáo viên", cls: "st-pending" }
  };

  /** past: xem lại một lượt đã lưu trên máy (không phải vừa nộp). */
  function renderResult(v, past) {
    focusMode(false);
    root.innerHTML = "";
    window.scrollTo(0, 0);
    const s = v.scores, trial = !!(window.LMS && window.LMS.on && window.LMS.staff);   // giáo viên làm thử, máy chủ không lưu bài
    const pct = s.provisional.total ? s.provisional.percent + "%" : "–";
    const part = (st) => st.graded ? `${st.correct}/${st.graded}` : (st.count ? "Chưa có đáp án" : "–");
    const flagged = new Set(v.flagged || []);
    const retry = v.items.filter((it) => (it.status === "incorrect" || it.status === "blank") && LessonStore.canRetry(it));

    const summary = el("div", { class: "card" },
      el("div", { class: "lx-done" },
        el("h1", {}, trial ? "Kết quả làm thử" : past ? "Xem lại bài đã nộp" : "Nộp bài thành công!"),
        el("p", { class: "muted lx-small" }, `${v.lessonTitle} · ${v.formatLabel} · ${v.student.name}`),
        v.duplicate ? el("p", { class: "muted lx-small" }, "Bài này đã được ghi nhận trước đó, không bị nộp trùng.") : null,
        trial ? el("p", { class: "muted lx-small" }, "Bài làm thử không ghi vào điểm, tiến độ hay báo cáo của học sinh.") : null),
      el("div", { class: "score-grid" },
        scoreBox("Điểm tạm tính", s.provisional.total ? `${s.provisional.correct}/${s.provisional.total}` : "–", pct, true),
        scoreBox("Trắc nghiệm", part(s.multiple_choice), ""),
        scoreBox("Tự điền (chấm tự động)", part(s.fill_blank), s.fill_blank.pending ? `+${s.fill_blank.pending} câu chờ GV` : ""),
        scoreBox("Câu chờ giáo viên chấm", String(s.pending), s.translation.count ? `${s.translation.pending} câu dịch` : ""),
        scoreBox("Đã trả lời", `${s.answered}/${s.total}`, `${s.unanswered} câu chưa trả lời`)),
      el("p", { class: "muted lx-small" }, "Điểm tạm tính chỉ gồm các câu được chấm tự động. Câu chờ giáo viên chưa tính vào điểm và không bị tính 0."),
      el("div", { class: "btn-row" },
        retry.length ? el("button", { class: "btn", type: "button", onclick: () => renderRetry(v, retry, past) }, `Luyện lại câu sai (${retry.length})`) : null,
        el("button", { class: "btn" + (retry.length ? " btn-outline" : ""), type: "button", onclick: () => { clearResult(); if (past) renderIntro(); else location.reload(); } }, past ? "Về buổi học" : "Làm đề mới"),
        el("a", { class: "btn btn-ghost", href: `so-tay.html?khoa=${encodeURIComponent(COURSE.KEY)}&bai=${encodeURIComponent(lessonId)}` }, "Sổ tay câu sai"),
        el("a", { class: "btn btn-ghost", href: LIST_PAGE }, "Về danh sách buổi học"),
        nextLesson && nextLesson.available ? el("a", { class: "btn btn-ghost", href: Course.lessonUrl(nextLesson) }, "Buổi tiếp theo") : null),
      el("details", { class: "lx-info" }, el("summary", {}, "Thông tin bài nộp"),
        el("dl", { class: "info-list" },
          el("dt", {}, "Học sinh"), el("dd", {}, v.student.name),
          el("dt", {}, "Lớp"), el("dd", {}, v.student.className),
          ...(v.courseTitle ? [el("dt", {}, "Khóa học"), el("dd", {}, v.courseTitle)] : []),
          el("dt", {}, "Buổi học"), el("dd", {}, v.lessonTitle),
          el("dt", {}, "Dạng đề"), el("dd", {}, v.formatLabel),
          el("dt", {}, "Mã đề"), el("dd", {}, v.attemptCode),
          ...(v.submissionCode ? [el("dt", {}, "Mã bài nộp"), el("dd", {}, v.submissionCode)] : []),
          el("dt", {}, "Thời gian nộp"), el("dd", {}, v.receivedAt ? new Date(v.receivedAt).toLocaleString("vi-VN") : ""))));

    // Chữa từng câu: một câu mỗi lần, nút trước/sau đi theo bộ lọc
    const LETTER = { multiple_choice: "A", fill_blank: "B", translation: "C" };
    const STATUS = { correct: "correct", incorrect: "wrong", blank: "blank", skipped: "blank", pending: "pending" };
    const count = {};
    const items = v.items.map((it) => { const n = count[it.type] = (count[it.type] || 0) + 1; return { id: it.id, it, n, number: LETTER[it.type] + n, label: INFO[it.type].label, status: STATUS[it.status] || "pending", flagged: flagged.has(it.id) }; });
    const box = el("div", { class: "lx-one" });
    const nav = window.ReviewNav.create({
      items, filters: ["all", "wrong", "blank", "pending"].concat(v.flagged ? ["flag"] : []),
      onShow: (x) => box.replaceChildren(x ? resultItem(x.it, x.n, true) : nav.emptyBox()),
      start: (items.find((x) => x.status === "wrong") || items.find((x) => x.status === "blank") || items[0] || {}).id
    });
    const one = el("div", {}, nav.filterBar, nav.grid, nav.legend, box, el("div", { class: "lx-foot" }, nav.stepper));
    const all = el("div", { hidden: true });
    const modes = [["one", "Từng câu"], ["all", "Cả bài"]].map(([id, text]) => el("button", { type: "button", class: "lx-mode", "aria-pressed": String(id === "one"), onclick: (e) => {
      modes.forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
      one.hidden = id !== "one"; all.hidden = id !== "all";
      if (id === "all" && !all.childElementCount) all.append(...TYPES.filter((t) => count[t]).map((t) => el("section", {},
        el("h3", { class: "lx-h3" }, `${INFO[t].part} – ${INFO[t].label}`), v.items.filter((it) => it.type === t).map((it, i) => resultItem(it, i + 1)))));
    } }, text));
    root.append(summary, el("section", { class: "card lx-review", "aria-label": "Chữa bài" },
      el("div", { class: "lx-part-head" }, el("h2", { class: "lx-h2" }, "Chữa bài"), el("div", { class: "lx-modes" }, modes)), one, all));
    nav.start();
  }

  /** So từng từ của bài làm với đáp án gần nhất. Trả về hai dãy nút, phần khác nhau nằm trong <mark>. Chỉ dùng cho câu điền đã chấm sai. */
  function diffWords(answer, accepted) {
    const cut = (s) => String(s).trim().split(/\s+/).filter(Boolean), key = LessonStore.normFill;
    const lcs = (a, b) => {
      const m = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
      for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) m[i][j] = key(a[i]) === key(b[j]) ? m[i + 1][j + 1] + 1 : Math.max(m[i + 1][j], m[i][j + 1]);
      return m;
    };
    const a = cut(answer);
    const best = accepted.map((x) => { const b = cut(x), m = lcs(a, b); return { x, b, m, score: m[0][0] / Math.max(a.length, b.length, 1) }; }).sort((p, q) => q.score - p.score)[0];
    const left = [], right = [];
    let i = 0, j = 0;
    const put = (out, w, same) => out.push(same ? w : el("mark", {}, w), " ");
    while (i < a.length || j < best.b.length) {
      if (i < a.length && j < best.b.length && key(a[i]) === key(best.b[j])) { put(left, a[i++], true); put(right, best.b[j++], true); }
      else if (j >= best.b.length || (i < a.length && best.m[i + 1][j] >= best.m[i][j + 1])) put(left, a[i++], false);
      else put(right, best.b[j++], false);
    }
    return { left, right, base: best.x };
  }

  // ================= Luyện lại câu sai (phiên phụ: không gửi, không lưu, không đổi điểm) =================
  function renderRetry(v, items, past) {
    let i = 0, right = 0;
    const view = () => {
      root.innerHTML = "";
      window.scrollTo(0, 0);
      const back = el("button", { class: "btn btn-ghost", type: "button", onclick: () => renderResult(v, past) }, "Về kết quả");
      if (i >= items.length) {
        root.append(el("div", { class: "card center" }, el("h1", { class: "lx-h2", tabindex: "-1" }, `Em làm đúng ${right}/${items.length} câu`),
          el("p", { class: "muted" }, "Lượt luyện này không gửi cho giáo viên và không đổi điểm bài đã nộp."),
          el("div", { class: "btn-row", style: "justify-content:center" }, el("button", { class: "btn", type: "button", onclick: () => renderRetry(v, items, past) }, "Luyện lại lần nữa"), back)));
        return root.querySelector("h1").focus({ preventScroll: true });
      }
      const it = items[i];
      let value = "", checked = false;
      const result = el("div", { role: "status" });
      const action = el("button", { class: "btn", type: "submit" }, "Kiểm tra");
      const field = it.type === "multiple_choice"
        ? el("div", { class: "choices", role: "radiogroup", "aria-labelledby": "lx-rq" }, it.options.map((o) => { const r = el("input", { type: "radio", name: "lx-r", value: o.id, onchange: (e) => { value = o.id; field.querySelectorAll(".choice").forEach((c) => c.classList.toggle("selected", c.contains(e.target))); } }); return el("label", { class: "choice" }, r, el("b", {}, o.id + "."), el("span", {}, o.text)); }))
        : el("input", { class: "input", type: "text", maxlength: MAXLEN.fill_blank, autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "Nhập đáp án", "aria-labelledby": "lx-rq", oninput: (e) => { value = e.target.value; } });
      root.append(el("form", { class: "card", novalidate: true, onsubmit: (e) => {
        e.preventDefault();
        if (checked) { i++; return view(); }
        if (!value.trim()) { result.replaceChildren(el("p", { class: "field-error" }, "Em trả lời trước rồi kiểm tra nhé.")); return; }
        checked = true;
        const ok = LessonStore.isRight(it, value);
        if (ok) right++;
        field.querySelectorAll("input").forEach((x) => { x.disabled = true; }); if (field.matches("input")) field.disabled = true;
        result.replaceChildren(resultItem(Object.assign({}, it, { answer: value.trim(), status: ok ? "correct" : "incorrect" }), i + 1, true));
        field.hidden = true; head.hidden = true;
        action.textContent = i + 1 < items.length ? "Câu tiếp →" : "Xem kết quả luyện";
        action.focus();
      } },
        el("div", { class: "lx-part-head" }, el("h1", { class: "lx-h2" }, `Luyện lại câu sai · ${i + 1}/${items.length}`)),
        ...[(head = el("div", { class: "q-text", id: "lx-rq" }, it.prompt))], field, result, el("div", { class: "quiz-actions" }, back, action)));
      const f = field.matches("input") ? field : field.querySelector("input"); f.focus({ preventScroll: true });
    };
    let head = null;
    view();
  }

  function scoreBox(label, value, sub, main) {
    return el("div", { class: "score-box" + (main ? " main" : "") },
      el("div", { class: "score-label" }, label), el("div", { class: "score-value" }, value), sub ? el("div", { class: "score-sub" }, sub) : null);
  }

  /** Một câu đã chấm. focus: chế độ từng câu (không kẻ vạch trái, không gạch ngăn). */
  function resultItem(it, num, focus) {
    const sv = STATUS_VIEW[it.status] || STATUS_VIEW.pending;
    const node = el("div", { class: "q result-q " + sv.cls + (focus ? " lx-focus" : "") },
      el("div", { class: "q-head" },
        el("div", { class: "q-text" }, el("span", { class: "q-num" }, "Câu " + num + "."), it.prompt),
        el("span", { class: "status-pill " + sv.cls }, sv.text)));
    const empty = () => el("em", {}, "(bỏ trống)");

    if (it.type === "multiple_choice" && it.options) {
      node.append(el("div", { class: "choices" }, it.options.map((o) => {
        const isCorrect = it.correctOption && o.id === it.correctOption;
        const isPicked = it.answer === o.id;
        const cls = "choice static" + (isCorrect ? " is-correct" : "") + (isPicked && !isCorrect ? " is-wrong" : "");
        return el("div", { class: cls }, el("b", {}, o.id + "."), el("span", {}, o.text),
          isPicked || isCorrect ? el("em", { class: "pick-tag" }, [isPicked ? "Em chọn" : "", isCorrect ? "Đáp án" : ""].filter(Boolean).join(" · ")) : null);
      })));
      if (!it.answer) node.append(el("div", { class: "ans-line" }, "Câu trả lời của em: ", empty()));
      if (!it.correctOption) node.append(el("div", { class: "ans-note" }, "Câu này chưa có đáp án trong hệ thống."));
    } else {
      const acc = it.accepted || [], samples = it.samples || [];
      const d = it.type === "fill_blank" && it.status === "incorrect" && it.answer && acc.length ? diffWords(it.answer, acc) : null;
      node.append(el("div", { class: "lx-pair" },
        el("div", { class: "lx-side " + sv.cls }, el("span", {}, "Bài của em"), it.answer ? el("strong", {}, d ? d.left : it.answer) : empty()),
        acc.length ? el("div", { class: "lx-side st-correct" }, el("span", {}, "Đáp án"), el("strong", {}, d ? d.right : acc[0]),
          acc.length > 1 ? el("small", {}, "Cũng được chấp nhận: " + acc.filter((x) => x !== (d ? d.base : acc[0])).join(" / ")) : null) : null,
        samples.length ? el("div", { class: "lx-side" }, el("span", {}, "Đáp án tham khảo"), el("strong", {}, samples[0]), samples.length > 1 ? el("small", {}, "Cách khác: " + samples.slice(1).join(" / ")) : null,
          el("small", {}, "Bài khác mẫu vẫn có thể đúng.")) : null,
        !acc.length && !samples.length ? el("div", { class: "lx-side" }, el("span", {}, "Đáp án"), "Chưa có trong hệ thống") : null));
    }
    if (it.reviewNote) node.append(el("div", { class: "ans-note" }, it.reviewNote));
    if (it.explanation) node.append(el("div", { class: "explain" }, el("b", {}, "Giải thích: "), it.explanation));
    return node;
  }

  // Điện thoại thường không gọi beforeunload: lưu cả khi trang bị ẩn.
  document.addEventListener("visibilitychange", () => { if (document.hidden && draft) saveDraft(true); });
  window.addEventListener("pagehide", () => { if (draft) saveDraft(true); });
  window.addEventListener("beforeunload", () => { if (draft) saveDraft(true); });
  window.addEventListener("hashchange", () => location.reload());

  init();
})();
