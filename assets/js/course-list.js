/*
 * TRANG DANH SÁCH BUỔI HỌC – dùng chung cho mọi khóa (grammar.html, tenses.html, ...)
 * Trang khai báo khóa bằng <body data-course="tenses">. Danh sách, thứ tự, tên buổi, trạng thái
 * đều đọc từ danh_sach_buoi.json của khóa đó – không viết cứng trong HTML.
 */
(function () {
  "use strict";

  // Trình duyệt có thể còn giữ bản cũ của common.js/config.js (bộ nhớ đệm) sau khi website cập nhật.
  // Khi đó báo học sinh tải lại trang thay vì đứng ở "Đang tải...".
  if (!window.App || !window.App.Courses || !window.App.LessonStore || !window.SITE_CONFIG || !window.SITE_CONFIG.COURSES) {
    const box = document.getElementById("topicGrid");
    if (box) box.innerHTML = '<div class="card center"><h1 style="font-size:1.3rem">Website vừa được cập nhật</h1>' +
      '<p class="muted">Em vui lòng tải lại trang (nhấn Ctrl + F5, hoặc kéo xuống để tải lại trên điện thoại).</p>' +
      '<button class="btn" type="button" onclick="location.reload()">Tải lại trang</button></div>';
    return;
  }

  const { el, statusBadge, Course, Courses, LessonStore } = window.App;
  const grid = document.getElementById("topicGrid");
  const r = Courses.resolve();
  Courses.renderNav(r.ok ? r.key : "");

  if (!r.ok) {
    grid.innerHTML = "";
    grid.append(el("div", { class: "card alert alert-error" }, "Khóa học không tồn tại hoặc chưa được khai báo."));
    return;
  }
  const course = r.course;
  // Khóa tổ chức theo Part (Luyện đề TOEIC) có trang riêng, không có danh sách buổi.
  if (Courses.isLessonCourse && !Courses.isLessonCourse(course)) {
    grid.innerHTML = "";
    grid.append(el("div", { class: "card center" },
      el("p", {}, "Khóa " + course.TITLE + " có trang riêng."),
      el("a", { class: "btn", href: Courses.listUrl(course.KEY) }, "Vào khóa " + course.TITLE)));
    return;
  }

  // Trạng thái lấy từ bản nháp và bài đã nộp trên máy này, theo học sinh đang dùng. Không có dữ liệu thì là "Chưa làm", không suy ra điểm.
  let me = LessonStore.active();
  function stateOf(l) {
    const draft = LessonStore.draft(course.ID, l.lesson_id);
    const list = me ? LessonStore.attempts(course.ID, l.lesson_id, me.id) : [], last = list[list.length - 1];
    if (draft) return { cls: "is-draft", text: "Đang làm", line: `Đã trả lời ${draft.answered}/${draft.total} câu`, btn: "Làm tiếp", draft };
    if (last) {
      const p = last.scores.provisional, wait = last.scores.pending;
      return { cls: wait ? "is-wait" : "is-sent", text: wait ? "Chờ giáo viên chấm" : "Đã nộp", line: (p.total ? `Điểm tạm tính ${p.correct}/${p.total}` : "Chưa có điểm tạm tính") + (wait ? ` · ${wait} câu chờ chấm` : ""), btn: "Xem lại hoặc làm đề mới" };
    }
    return { cls: "is-new", text: "Chưa làm", line: "", btn: "Vào làm bài" };
  }
  const resumeUrl = (l) => Course.lessonUrl(l).replace("#", "&tiep=1#");

  /** Bài dở gần nhất của khóa này, đưa lên đầu trang. */
  function resumeCard(list) {
    const x = list.filter((l) => l.available).map((l) => ({ l, d: LessonStore.draft(course.ID, l.lesson_id) })).filter((y) => y.d)
      .sort((a, b) => String(b.d.savedAt).localeCompare(String(a.d.savedAt)))[0];
    if (!x) return null;
    return el("section", { class: "card lx-resume", "aria-label": "Bài đang làm dở" },
      el("div", {}, el("p", { class: "topic-code" }, "Bài đang làm dở"),
        el("h2", {}, "Buổi " + String(x.l.number).padStart(2, "0") + " – " + x.l.title),
        el("p", { class: "muted lx-small" }, `${x.d.student.name} · Đã trả lời ${x.d.answered}/${x.d.total} câu` + (x.d.savedAt ? " · lưu lúc " + new Date(x.d.savedAt).toLocaleString("vi-VN") : ""))),
      el("a", { class: "btn", href: resumeUrl(x.l) }, "Tiếp tục"));
  }
  function whoLine() {
    return me ? el("p", { class: "muted lx-small lx-who" }, `Trạng thái theo bài làm của ${me.name} (${me.className}) trên máy này. `,
      el("button", { type: "button", class: "lx-link", onclick: () => { LessonStore.signOut(); me = null; draw(); } }, "Không phải em")) : null;
  }

  function lessonCard(l) {
    const st = l.available ? stateOf(l) : null;
    const counts = l.report && l.report.counts;
    const isTest = l.kind === "test";
    const head = el("div", { class: "lesson-head" },
      el("span", { class: "topic-code" }, (isTest ? "📋 " : "") + "Buổi " + String(l.number).padStart(2, "0")),
      el("span", { class: "lesson-badges" },
        l.label ? el("span", { class: "badge badge-label" + (isTest ? " badge-test" : "") }, l.label) : null,
        st ? el("span", { class: "badge lx-state " + st.cls }, st.text) : statusBadge("updating")));

    let desc;
    if (st && st.line) {
      desc = el("p", { class: "desc" }, st.line);
    } else if (l.available) {
      desc = el("p", { class: "desc" }, counts
        ? `Ngân hàng: ${counts.multiple_choice} trắc nghiệm · ${counts.fill_blank} tự điền · ${counts.translation} dịch`
        : "Chọn đề 30 câu, 50 câu hoặc đề full.");
    } else if (l.status === "ready") {
      // Buổi giáo viên đã mở nhưng dữ liệu còn lỗi: giữ thông tin cho giáo viên như trước
      desc = el("p", { class: "desc lesson-reason" }, "Chưa mở: " + l.reasons[0]);
    } else {
      desc = el("p", { class: "desc" }, "Nội dung buổi học đang được cập nhật.");
    }

    const inner = [
      head,
      el("h3", {}, l.title),
      l.title_en ? el("p", { class: "title-en" }, l.title_en) : null,
      desc,
      el("div", { class: "lesson-foot" }, l.available
        ? el("span", { class: "btn btn-sm" }, st.btn + " →")
        : el("button", { class: "btn btn-sm btn-ghost", type: "button", disabled: true }, "Đang cập nhật"))
    ];
    const cls = "card topic-card" + (isTest ? " is-test" : "");
    return l.available
      ? el("a", { class: cls, href: st.draft ? resumeUrl(l) : Course.lessonUrl(l) }, inner)
      : el("div", { class: cls + " is-locked", title: l.status === "ready" ? l.reasons.join("\n") : null, "aria-disabled": "true" }, inner);
  }

  let lessons = [];
  const lead = el("div", { id: "lessonLead" });
  grid.before(lead);
  function draw() {
    grid.innerHTML = "";
    if (!lessons.length) { grid.append(el("div", { class: "card muted" }, "Chưa có buổi học nào.")); return; }
    lead.replaceChildren(...[resumeCard(lessons), whoLine()].filter(Boolean));
    lessons.forEach((l) => grid.append(lessonCard(l)));
  }
  // Quay lại bằng nút Back: trình duyệt có thể khôi phục trang cũ, vẽ lại trạng thái cho đúng.
  window.addEventListener("pageshow", (e) => { if (e.persisted) { me = LessonStore.active(); draw(); } });

  Course.loadCourse(course).then(({ list }) => {
    lessons = list;
    draw();
  }).catch((e) => {
    console.error(e);
    grid.innerHTML = "";
    grid.append(el("div", { class: "card alert alert-error" }, "Không tải được danh sách buổi học. " + e.message));
  });
})();
