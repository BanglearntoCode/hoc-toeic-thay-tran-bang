/*
 * TRANG CHỦ – chỉ phục vụ hiển thị, không đụng tới làm bài / nộp bài / lưu tạm.
 *  1. Thanh điều hướng dựng từ cấu hình (App.Courses.renderNav).
 *  2. Trạng thái từng khóa ("Đang mở" / "Đang cập nhật") đọc từ danh_sach_buoi.json của khóa
 *     (khóa theo Part như Luyện đề TOEIC: đọc danh_sach_part.json).
 *  3. Khóa mới khai báo trong config.js (có PAGE và HOME) nhưng chưa có thẻ viết sẵn → tự thêm thẻ.
 *  4. Khóa sắp ra mắt: window.OTHER_COURSES trong data/topics.js.
 */
(function () {
  "use strict";

  const App = window.App || {};
  const el = App.el;
  const Courses = App.Courses; // thiếu khi trình duyệt còn bản common.js cũ: giữ nội dung tĩnh
  if (!el) return;
  if (Courses) Courses.renderNav("");

  const SVG_NS = "http://www.w3.org/2000/svg";
  function icon(paths) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    paths.forEach((d) => { const p = document.createElementNS(SVG_NS, "path"); p.setAttribute("d", d); svg.append(p); });
    return svg;
  }
  const ICON_CHECK = ["M20 6L9 17l-5-5"];
  const ICON_ARROW = ["M5 12h14", "M13 6l6 6-6 6"];
  const ICON_BOOK = ["M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z", "M4 19V5", "M9 7h6"];

  function setStatus(card, open) {
    const b = card.querySelector("[data-status]");
    if (!b) return;
    b.className = "badge course-status " + (open ? "badge-open" : "badge-coming");
    b.textContent = open ? "Đang mở" : "Đang cập nhật";
  }

  /** Khóa có ít nhất một buổi "ready" → Đang mở. Lỗi mạng → giữ nguyên trạng thái viết sẵn. */
  function loadStatus(course, card) {
    const root = String(course.DATA_ROOT || "").replace(/\/+$/, "");
    if (!root || location.protocol === "file:") return;
    // Khóa theo Part (Luyện đề TOEIC): chỉ đọc metadata danh_sach_part.json (không tải database từng Part).
    // Có ít nhất một Part "available" → Đang mở.
    if (Courses.isLessonCourse && !Courses.isLessonCourse(course)) {
      if (!course.PART_LIST) return;
      fetch(root + "/" + course.PART_LIST, { cache: "no-cache" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))))
        .then((data) => {
          const parts = data && Array.isArray(data.parts) ? data.parts : [];
          setStatus(card, parts.some((p) => p && p.status === "available"));
        })
        .catch((e) => console.warn("[Trang chủ] Không đọc được trạng thái khóa " + course.KEY + ":", e.message));
      return;
    }
    fetch(root + "/danh_sach_buoi.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))))
      .then((list) => {
        if (list && !Array.isArray(list)) list = list.lessons || list.buoi || [];
        if (Array.isArray(list)) setStatus(card, list.some((x) => x && x.status === "ready"));
      })
      .catch((e) => console.warn("[Trang chủ] Không đọc được trạng thái khóa " + course.KEY + ":", e.message));
  }

  function buildCard(c) {
    const H = c.HOME || {};
    const theme = /^(red|blue)$/.test(H.THEME || "") ? H.THEME : "red";
    const title = H.TITLE || c.TITLE;
    return el("article", { class: "course-tile theme-" + theme, "data-course": c.KEY },
      el("div", { class: "course-tile-main" },
        el("div", { class: "course-tile-text" },
          el("span", { class: "badge badge-coming course-status", "data-status": true }, "Đang cập nhật"),
          el("h3", { class: "course-tile-title" }, title),
          el("p", { class: "course-tile-desc" }, H.DESCRIPTION || "")),
        el("div", { class: "course-tile-art" },
          H.IMAGE ? el("img", { src: H.IMAGE, alt: "", width: 240, height: 200 }) : icon(ICON_BOOK))),
      el("div", { class: "course-tile-foot" },
        (H.FEATURES || []).length
          ? el("ul", { class: "course-facts", "aria-label": "Thông tin khóa học" },
              H.FEATURES.map((f) => el("li", {}, icon(ICON_CHECK), f)))
          : el("span"),
        el("a", { class: "btn course-go", href: c.PAGE }, (H.BUTTON || "Vào học") + " ",
          el("span", { class: "sr-only" }, title), icon(ICON_ARROW))));
  }

  // ----- Thẻ khóa học đang hoạt động -----
  const grid = document.getElementById("courses");
  if (Courses && grid) {
    Courses.list().filter((c) => c.PAGE && c.HOME).forEach((c) => {
      let card = grid.querySelector('[data-course="' + c.KEY + '"]');
      if (!card) {
        card = buildCard(c);
        const arrow = card.querySelector(".course-go svg");
        if (arrow) arrow.setAttribute("class", "arrow");
        grid.append(card);
      }
      loadStatus(c, card);
    });
    grid.classList.toggle("is-many", grid.children.length > 2);
  }

  // ----- Khóa học sắp ra mắt -----
  const box = document.getElementById("otherCourses");
  const others = window.OTHER_COURSES || [];
  if (box) {
    if (!others.length) {
      const sec = document.getElementById("upcomingSection");
      if (sec) sec.hidden = true;
    }
    others.forEach((c) => {
      box.append(el("li", { class: "upcoming-card" },
        el("span", { class: "upcoming-icon" }, icon(ICON_BOOK)),
        el("div", { class: "upcoming-body" },
          el("div", { class: "upcoming-head" },
            el("h3", {}, c.title),
            el("span", { class: "badge badge-soon" }, "Sắp ra mắt")),
          c.description ? el("p", {}, c.description) : null)));
    });
  }
})();
