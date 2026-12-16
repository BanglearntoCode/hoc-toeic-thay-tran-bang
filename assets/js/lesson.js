/*
 * BÀI TẬP THEO BUỔI – dùng chung cho mọi khóa học
 *   bai-tap.html?course=<mã khóa>#<lesson_id>   (ví dụ bai-tap.html?course=tenses#B01)
 *   bai-tap.html#B01, bai-tap.html?buoi=B01      (đường dẫn cũ → khóa mặc định 25 chuyên đề)
 * Khóa học, đường dẫn dữ liệu, trang quay lại, khóa lưu tạm đều lấy từ cấu hình của khóa (config.js).
 * Luồng: chọn buổi → chọn dạng đề → nhập họ tên/lớp → bốc đề ngẫu nhiên → làm bài → nộp → kết quả chi tiết.
 * Trình duyệt chỉ có dữ liệu đề (de_bai.json). Đáp án và chấm điểm nằm ở Apps Script (sheet DAP_AN);
 * kết quả từng câu chỉ được trả về sau khi bài đã được ghi vào Google Spreadsheet.
 */
(function () {
  "use strict";

  // Trình duyệt có thể còn giữ bản cũ của common.js/config.js (bộ nhớ đệm) sau khi website cập nhật.
  // Khi đó báo học sinh tải lại trang thay vì đứng ở "Đang tải...".
  if (!window.App || !window.App.Courses || !window.SITE_CONFIG || !window.SITE_CONFIG.COURSES) {
    const box = document.getElementById("root");
    if (box) box.innerHTML = '<div class="card center"><h1 style="font-size:1.3rem">Website vừa được cập nhật</h1>' +
      '<p class="muted">Em vui lòng tải lại trang (nhấn Ctrl + F5, hoặc kéo xuống để tải lại trên điện thoại).</p>' +
      '<button class="btn" type="button" onclick="location.reload()">Tải lại trang</button></div>';
    return;
  }

  const { el, toast, modal, uid, storageAvailable, Course, Courses } = window.App;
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

  const lessonId = decodeURIComponent((location.hash.slice(1) || new URLSearchParams(location.search).get("buoi") || "").trim());
  // Khóa lưu tạm gồm mã khóa học + mã buổi: B01 của hai khóa khác nhau không bao giờ dùng chung.
  // Khóa 25 chuyên đề giữ nguyên dạng cũ (tb-lesson-draft-v1-KHOA_NGU_PHAP_25_BUOI-B01).
  const DRAFT_KEY = "tb-lesson-draft-v1-" + (COURSE.ID || "") + "-" + lessonId;
  const RESULT_KEY = "tb-lesson-result-v1-" + (COURSE.ID || "") + "-" + lessonId;

  let entry = null;   // dòng trong danh_sach_buoi.json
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
      } catch (e) { /* bộ nhớ đầy */ }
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
    if (!entry) return renderMessage("Không tìm thấy buổi học", "Đường dẫn không đúng hoặc buổi học không tồn tại.");
    document.title = lessonName() + " – Học TIẾNG ANH cùng thầy Trần Bằng";

    const saved = readResult();
    if (saved) return renderResult(saved);

    if (!entry.available) return renderUnavailable(entry.reasons);
    const res = await Course.loadLesson(entry, COURSE);
    if (!res.ok) return renderUnavailable(res.reasons);
    lesson = res.lesson;
    renderIntro();
  }

  function renderMessage(title, msg, href, linkText) {
    root.innerHTML = "";
    root.append(el("div", { class: "card center" },
      el("h1", { style: "font-size:1.4rem" }, title), el("p", { class: "muted" }, msg),
      href ? el("a", { class: "btn btn-outline", href }, linkText) : backLink()));
  }

  function renderUnavailable(reasons) {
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
          el("button", { class: "btn", onclick: () => { draft = existing; renderQuiz(); } }, "Tiếp tục làm bài"),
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
      el("div", { class: "card" },
        el("h2", { style: "font-size:1.2rem;margin:0 0 4px" }, "Chọn dạng đề"),
        el("p", { class: "muted", style: "margin:0 0 12px" }, "Mỗi lần tạo đề, câu hỏi được bốc ngẫu nhiên từ ngân hàng của buổi này."),
        !anyOk ? el("div", { class: "alert alert-error" }, "Buổi này chưa đủ câu cho dạng đề nào. Số câu hiện có: " +
          TYPES.map((t) => `${lesson.counts[t]} ${INFO[t].short}`).join(", ") + ".") : null,
        existing ? el("p", { class: "muted", style: "font-size:.9rem" }, "Em cần nộp hoặc bỏ bài đang làm trước khi tạo đề mới.") : null,
        cards),
      el("div", {}, el("a", { href: LIST_PAGE }, "← Về danh sách buổi học"))
    );
  }

  // ================= Nhập họ tên + lớp (giữ quy trình cũ) =================
  function renderForm(format) {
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

  function renderQuiz() {
    root.innerHTML = "";
    window.scrollTo(0, 0);
    const format = fmtById(draft.format);
    const parts = TYPES.filter((t) => draft.drawn[t].length);
    if (!parts.includes(draft.currentPart)) draft.currentPart = parts[0];
    const total = allIds().length;

    const tabs = el("div", { class: "tabs", role: "tablist" });
    const tabRefs = {}, sections = {};
    parts.forEach((t) => {
      const sub = el("small", {}), bar = el("div", {});
      const tab = el("button", { class: "tab", type: "button", role: "tab", onclick: () => switchPart(t) },
        el("strong", {}, INFO[t].part), el("small", {}, INFO[t].label), el("div", {}, sub), el("div", { class: "progress" }, bar));
      tabs.append(tab);
      tabRefs[t] = { tab, sub, bar };
      sections[t] = buildSection(t);
    });

    const overall = el("strong", {});
    const overallBar = el("div", {});
    const submitTop = el("button", { class: "btn btn-sm", type: "button", onclick: confirmSubmit }, "Nộp bài");

    root.append(
      el("div", { class: "card" },
        el("div", { class: "topic-code" }, (COURSE.TITLE ? COURSE.TITLE + " · " : "") + "Buổi " + String(entry.number).padStart(2, "0") + " · " + format.label),
        el("h1", { style: "font-size:1.25rem;margin:2px 0 6px" }, entry.title),
        el("div", { class: "muted", style: "font-size:.9rem" },
          "Học sinh: ", el("strong", {}, draft.student.name), " · Lớp: ", el("strong", {}, draft.student.className),
          " · Mã đề: ", el("strong", {}, draft.attemptCode))),
      el("div", { class: "quiz-top" },
        el("div", { class: "overall" },
          el("div", { class: "overall-text" }, overall, el("div", { class: "progress" }, overallBar)),
          submitTop),
        tabs),
      ...parts.map((t) => sections[t].node),
      el("div", { class: "save-status", id: "saveStatus" },
        draft.savedAt ? "Đã lưu tạm lúc " + new Date(draft.savedAt).toLocaleTimeString("vi-VN") : "")
    );

    function refresh(only) {
      let done = 0;
      parts.forEach((t) => {
        const ids = draft.drawn[t];
        const n = ids.filter(isAnswered).length;
        done += n;
        if (only && only !== t) return;
        tabRefs[t].sub.textContent = `Đã trả lời ${n}/${ids.length} câu`;
        tabRefs[t].bar.style.width = (ids.length ? (n / ids.length) * 100 : 0) + "%";
        sections[t].progress.textContent = `Đã trả lời ${n}/${ids.length} câu`;
        sections[t].refreshPalette();
      });
      overall.textContent = `Đã trả lời ${done}/${total} câu`;
      overallBar.style.width = (total ? (done / total) * 100 : 0) + "%";
    }

    function switchPart(t) {
      draft.currentPart = t;
      parts.forEach((p) => {
        const active = p === t;
        tabRefs[p].tab.classList.toggle("active", active);
        tabRefs[p].tab.setAttribute("aria-selected", active);
        sections[p].node.classList.toggle("hidden", !active);
      });
      saveDraft();
    }

    function buildSection(t) {
      const ids = draft.drawn[t];
      const progress = el("div", { style: "font-weight:700" });
      const palette = el("div", { class: "palette" });
      const paletteBtns = {}, qNodes = {};
      const list = el("div", {});

      ids.forEach((id, i) => {
        const q = lesson.byId[id];
        const num = i + 1;
        const pb = el("button", { type: "button", title: "Câu " + num, onclick: () => qNodes[id].scrollIntoView({ behavior: "smooth", block: "start" }) }, String(num));
        paletteBtns[id] = pb;
        palette.append(pb);

        const flag = el("input", { type: "checkbox" });
        flag.checked = !!draft.flags[id];
        const qNode = el("div", { class: "q" + (flag.checked ? " is-flagged" : ""), id: "q-" + id });
        flag.addEventListener("change", () => {
          if (flag.checked) draft.flags[id] = true; else delete draft.flags[id];
          qNode.classList.toggle("is-flagged", flag.checked);
          refresh(t); saveDraft();
        });
        qNode.append(el("div", { class: "q-head" },
          el("div", { class: "q-text" }, el("span", { class: "q-num" }, "Câu " + num + "."), q.prompt),
          el("label", { class: "flag", title: "Đánh dấu để xem lại" }, flag, "Chưa chắc")));

        if (t === "multiple_choice") {
          const choices = el("div", { class: "choices", role: "radiogroup" });
          const labels = [];
          q.options.forEach((o) => {
            const radio = el("input", { type: "radio", name: "ans-" + id, value: o.id });
            radio.checked = draft.answers[id] === o.id;
            const lab = el("label", { class: "choice" + (radio.checked ? " selected" : "") }, radio, el("b", {}, o.id + "."), el("span", {}, o.text));
            radio.addEventListener("change", () => {
              draft.answers[id] = o.id;
              labels.forEach((l) => l.classList.toggle("selected", l === lab));
              refresh(t); saveDraft();
            });
            labels.push(lab);
            choices.append(lab);
          });
          qNode.append(choices);
        } else {
          const max = MAXLEN[t];
          const input = t === "fill_blank"
            ? el("input", { class: "input", type: "text", maxlength: max, autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "Nhập đáp án" })
            : el("textarea", { class: "input", maxlength: max, placeholder: "Nhập câu dịch tiếng Anh" });
          input.value = draft.answers[id] || "";
          const counter = t === "translation" ? el("div", { class: "char-count" }) : null;
          const upd = () => { if (counter) counter.textContent = `${input.value.length}/${max} ký tự`; };
          upd();
          input.addEventListener("input", () => {
            draft.answers[id] = input.value.slice(0, max);
            upd(); refresh(t); saveDraft();
          });
          qNode.append(input);
          if (counter) qNode.append(counter); // append(null) sẽ in ra chữ "null"
        }
        qNodes[id] = qNode;
        list.append(qNode);
      });

      const idx = parts.indexOf(t);
      const prev = parts[idx - 1], next = parts[idx + 1];
      const nav = el("div", { class: "quiz-actions" },
        el("div", { class: "btn-row" },
          prev ? el("button", { class: "btn btn-ghost", type: "button", onclick: () => { switchPart(prev); window.scrollTo(0, 0); } }, "← " + INFO[prev].part) : null),
        // Phần A, B: chỉ có "Lưu và tiếp tục". Phần cuối: nút "Nộp bài".
        el("div", { class: "btn-row" },
          next
            ? el("button", { class: "btn btn-outline", type: "button", onclick: () => {
                saveDraft(true);
                switchPart(next); window.scrollTo(0, 0); toast("Đã lưu. Chuyển sang " + INFO[next].part);
              } }, "Lưu và tiếp tục →")
            : el("button", { class: "btn", type: "button", onclick: confirmSubmit }, "Nộp bài")));

      const node = el("section", { class: "card hidden" },
        el("h2", { style: "font-size:1.2rem;margin-bottom:4px" }, `${INFO[t].part} – ${INFO[t].label}`),
        lesson.instructions[t] ? el("p", { class: "muted", style: "margin:0 0 6px" }, lesson.instructions[t]) : null,
        progress, palette,
        el("div", { class: "legend" },
          el("span", {}, el("i", { style: "background:var(--red)" }), "Đã trả lời"),
          el("span", {}, el("i", { style: "background:#fff;border:1.5px solid #cfd2d8" }), "Chưa trả lời"),
          el("span", {}, el("i", { style: "background:#f59e0b;border-radius:50%" }), "Chưa chắc")),
        list, nav);

      function refreshPalette() {
        ids.forEach((id) => {
          paletteBtns[id].classList.toggle("answered", isAnswered(id));
          paletteBtns[id].classList.toggle("flagged", !!draft.flags[id]);
        });
      }
      return { node, progress, refreshPalette };
    }

    refresh();
    switchPart(draft.currentPart);
  }

  // ================= Nộp bài =================
  async function confirmSubmit() {
    saveDraft(true);
    const rows = TYPES.filter((t) => draft.drawn[t].length).map((t) => {
      const ids = draft.drawn[t];
      return { t, total: ids.length, missing: ids.filter((id) => !isAnswered(id)).length };
    });
    const missing = rows.reduce((s, r) => s + r.missing, 0);
    const flagged = Object.keys(draft.flags).length;
    const body = el("div", {},
      el("p", {}, missing ? `Em còn ${missing} câu bỏ trống:` : "Em đã trả lời tất cả các câu."),
      missing ? el("ul", {}, rows.filter((r) => r.missing).map((r) => el("li", {}, `${INFO[r.t].part} (${INFO[r.t].short}): ${r.missing}/${r.total} câu`))) : null,
      flagged ? el("p", {}, `Có ${flagged} câu em đánh dấu "Chưa chắc".`) : null,
      el("p", { class: "muted" }, "Sau khi nộp, em không sửa được bài này nữa. Em có chắc muốn nộp bài?"));
    const ok = await modal({ title: "Xác nhận nộp bài", body, confirmText: "Nộp bài", cancelText: "Xem lại" });
    if (ok) submit();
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

  function renderResult(v) {
    root.innerHTML = "";
    window.scrollTo(0, 0);
    const s = v.scores;
    const pct = s.provisional.total ? s.provisional.percent + "%" : "–";
    const part = (st) => st.graded ? `${st.correct}/${st.graded}` : (st.count ? "Chưa có đáp án" : "–");

    const summary = el("div", { class: "card" },
      el("div", { class: "center" },
        el("div", { class: "result-icon" }, "✅"),
        el("h1", { style: "font-size:1.45rem;margin:0" }, "Nộp bài thành công!"),
        v.duplicate ? el("p", { class: "muted" }, "Bài này đã được ghi nhận trước đó, không bị nộp trùng.") : null),
      el("dl", { class: "info-list" },
        el("dt", {}, "Học sinh"), el("dd", {}, v.student.name),
        el("dt", {}, "Lớp"), el("dd", {}, v.student.className),
        v.courseTitle ? el("dt", {}, "Khóa học") : null, v.courseTitle ? el("dd", {}, v.courseTitle) : null,
        el("dt", {}, "Buổi học"), el("dd", {}, v.lessonTitle),
        el("dt", {}, "Dạng đề"), el("dd", {}, v.formatLabel),
        el("dt", {}, "Mã đề"), el("dd", {}, v.attemptCode),
        el("dt", {}, "Mã bài nộp"), el("dd", {}, v.submissionCode || ""),
        el("dt", {}, "Thời gian nộp"), el("dd", {}, v.receivedAt ? new Date(v.receivedAt).toLocaleString("vi-VN") : "")),
      el("div", { class: "score-grid" },
        scoreBox("Điểm tạm tính", s.provisional.total ? `${s.provisional.correct}/${s.provisional.total}` : "–", pct, true),
        scoreBox("Trắc nghiệm", part(s.multiple_choice), ""),
        scoreBox("Tự điền (chấm tự động)", part(s.fill_blank), s.fill_blank.pending ? `+${s.fill_blank.pending} câu chờ GV` : ""),
        scoreBox("Câu chờ giáo viên chấm", String(s.pending), s.translation.count ? `${s.translation.pending} câu dịch` : ""),
        scoreBox("Đã trả lời", `${s.answered}/${s.total}`, `${s.unanswered} câu chưa trả lời`)),
      el("p", { class: "muted", style: "font-size:.9rem" },
        "Điểm tạm tính chỉ gồm các câu được chấm tự động. Các câu chờ giáo viên chấm (phần dịch và câu chưa thể chấm tự động) chưa được tính vào điểm tạm thời và không bị tính 0 điểm."),
      el("div", { class: "btn-row", style: "justify-content:center" },
        el("button", { class: "btn", type: "button", onclick: () => { clearResult(); location.reload(); } }, "Làm đề mới"),
        el("a", { class: "btn btn-ghost", href: LIST_PAGE }, "Về danh sách buổi học")));

    const sections = TYPES.map((t) => {
      const items = v.items.filter((it) => it.type === t);
      if (!items.length) return null;
      return el("section", { class: "card" },
        el("h2", { style: "font-size:1.2rem;margin-bottom:6px" }, `${INFO[t].part} – ${INFO[t].label}`),
        items.map((it, i) => resultItem(it, i + 1)));
    });

    root.append(summary, ...sections.filter(Boolean));
  }

  function scoreBox(label, value, sub, main) {
    return el("div", { class: "score-box" + (main ? " main" : "") },
      el("div", { class: "score-label" }, label), el("div", { class: "score-value" }, value), sub ? el("div", { class: "score-sub" }, sub) : null);
  }

  function resultItem(it, num) {
    const sv = STATUS_VIEW[it.status] || STATUS_VIEW.pending;
    const node = el("div", { class: "q result-q " + sv.cls },
      el("div", { class: "q-head" },
        el("div", { class: "q-text" }, el("span", { class: "q-num" }, "Câu " + num + "."), it.prompt),
        el("span", { class: "status-pill " + sv.cls }, sv.text)));

    if (it.type === "multiple_choice" && it.options) {
      node.append(el("div", { class: "choices" }, it.options.map((o) => {
        const isCorrect = it.correctOption && o.id === it.correctOption;
        const isPicked = it.answer === o.id;
        const cls = "choice static" + (isCorrect ? " is-correct" : "") + (isPicked && !isCorrect ? " is-wrong" : "");
        return el("div", { class: cls }, el("b", {}, o.id + "."), el("span", {}, o.text),
          isPicked ? el("em", { class: "pick-tag" }, "Em chọn") : null);
      })));
      if (!it.answer) node.append(el("div", { class: "ans-line" }, "Câu trả lời của em: ", el("em", {}, "(bỏ trống)")));
      if (it.correctOption) node.append(el("div", { class: "ans-line ok" }, "Đáp án đúng: ", el("strong", {}, it.correctOption + (it.correctText ? ". " + it.correctText : ""))));
    } else {
      node.append(el("div", { class: "ans-line" }, "Câu trả lời của em: ", it.answer ? el("strong", {}, it.answer) : el("em", {}, "(bỏ trống)")));
      if (it.accepted && it.accepted.length) {
        node.append(el("div", { class: "ans-line ok" }, it.accepted.length > 1 ? "Đáp án được chấp nhận: " : "Đáp án đúng: ",
          el("strong", {}, it.accepted.join(" / "))));
      }
      if (it.samples && it.samples.length) {
        node.append(el("div", { class: "ans-line sample" }, "Đáp án tham khảo (không phải đáp án duy nhất): ",
          el("strong", {}, it.samples.join(" / "))));
      }
    }
    if (it.reviewNote) node.append(el("div", { class: "ans-note" }, it.reviewNote));
    if (it.explanation) node.append(el("div", { class: "explain" }, el("b", {}, "Giải thích: "), it.explanation));
    return node;
  }

  window.addEventListener("beforeunload", () => { if (draft) saveDraft(true); });
  window.addEventListener("hashchange", () => location.reload());

  init();
})();
