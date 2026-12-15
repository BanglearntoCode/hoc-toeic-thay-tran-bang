/*
 * TRANG DANH SÁCH BUỔI HỌC – dùng chung cho mọi khóa (grammar.html, tenses.html, ...)
 * Trang khai báo khóa bằng <body data-course="tenses">. Danh sách, thứ tự, tên buổi, trạng thái
 * đều đọc từ danh_sach_buoi.json của khóa đó – không viết cứng trong HTML.
 */
(function () {
  "use strict";

  // Trình duyệt có thể còn giữ bản cũ của common.js/config.js (bộ nhớ đệm) sau khi website cập nhật.
  // Khi đó báo học sinh tải lại trang thay vì đứng ở "Đang tải...".
  if (!window.App || !window.App.Courses || !window.SITE_CONFIG || !window.SITE_CONFIG.COURSES) {
    const box = document.getElementById("topicGrid");
    if (box) box.innerHTML = '<div class="card center"><h1 style="font-size:1.3rem">Website vừa được cập nhật</h1>' +
      '<p class="muted">Em vui lòng tải lại trang (nhấn Ctrl + F5, hoặc kéo xuống để tải lại trên điện thoại).</p>' +
      '<button class="btn" type="button" onclick="location.reload()">Tải lại trang</button></div>';
    return;
  }

  const { el, statusBadge, Course, Courses } = window.App;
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

  function lessonCard(l) {
    const counts = l.report && l.report.counts;
    const isTest = l.kind === "test";
    const head = el("div", { class: "lesson-head" },
      el("span", { class: "topic-code" }, (isTest ? "📋 " : "") + "Buổi " + String(l.number).padStart(2, "0")),
      el("span", { class: "lesson-badges" },
        l.label ? el("span", { class: "badge badge-label" + (isTest ? " badge-test" : "") }, l.label) : null,
        statusBadge(l.available ? "open" : "updating")));

    let desc;
    if (l.available) {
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
        ? el("span", { class: "btn btn-sm" }, "Vào làm bài →")
        : el("button", { class: "btn btn-sm btn-ghost", type: "button", disabled: true }, "Đang cập nhật"))
    ];
    const cls = "card topic-card" + (isTest ? " is-test" : "");
    return l.available
      ? el("a", { class: cls, href: Course.lessonUrl(l) }, inner)
      : el("div", { class: cls + " is-locked", title: l.status === "ready" ? l.reasons.join("\n") : null, "aria-disabled": "true" }, inner);
  }

  Course.loadCourse(course).then(({ list }) => {
    grid.innerHTML = "";
    if (!list.length) { grid.append(el("div", { class: "card muted" }, "Chưa có buổi học nào.")); return; }
    list.forEach((l) => grid.append(lessonCard(l)));
  }).catch((e) => {
    console.error(e);
    grid.innerHTML = "";
    grid.append(el("div", { class: "card alert alert-error" }, "Không tải được danh sách buổi học. " + e.message));
  });
})();
