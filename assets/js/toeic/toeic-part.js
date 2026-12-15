/*
 * TRANG RIÊNG CỦA TỪNG PART (toeic-part.html?part=1 … ?part=7)
 * ------------------------------------------------------------
 *  - ?part= chỉ nhận 1–7 (App.Toeic.parsePartParam). Giá trị khác → thông báo + nút quay lại khóa TOEIC.
 *  - Tham số URL KHÔNG bao giờ được ghép vào đường dẫn file: Part được tra trong danh_sach_part.json.
 *  - status "updating": hiện thông báo đang cập nhật, không có nút làm bài.
 *  - status "available" (giai đoạn sau): gọi module làm bài của Part đã đăng ký qua
 *    App.Toeic.registerPartModule(); module lỗi chỉ ảnh hưởng Part đó.
 *    ctx gửi cho module: { course, dataRoot, section (thẻ "Danh sách đề luyện tập"), setFocus(bool) }.
 */
(function () {
  "use strict";

  const root = document.getElementById("toeicPartRoot");
  const App = window.App || {};
  if (!root) return;

  if (!App.el || !App.Courses || !App.Toeic) {
    root.innerHTML = '<div class="card center"><h1 style="font-size:1.3rem">Website vừa được cập nhật</h1>' +
      '<p class="muted">Em vui lòng tải lại trang (nhấn Ctrl + F5, hoặc kéo xuống để tải lại trên điện thoại).</p>' +
      '<button class="btn" type="button" onclick="location.reload()">Tải lại trang</button></div>';
    return;
  }

  const { el, Courses, Toeic } = App;
  Courses.renderNav(Toeic.COURSE_KEY);
  const course = Toeic.course() || {};
  const COURSE_TITLE = course.TITLE || "Luyện đề TOEIC";
  const SITE = "Học TIẾNG ANH cùng thầy Trần Bằng";

  const backToCourse = () => el("a", { class: "btn", href: Toeic.courseUrl() }, Toeic.icon("back"), "Quay lại khóa TOEIC");
  const backHome = () => el("a", { class: "btn btn-outline", href: "index.html" }, Toeic.icon("home"), "Về trang chủ");

  function showError(title, message) {
    document.title = title + " – " + SITE;
    root.innerHTML = "";
    root.append(
      Toeic.breadcrumb([{ text: "Trang chủ", href: "index.html" }, { text: COURSE_TITLE, href: Toeic.courseUrl() }, { text: title }]),
      Toeic.errorCard(title, message, [backToCourse(), backHome()]));
  }

  /** Thanh chuyển nhanh giữa 7 Part (chỉ dùng số Part đã kiểm tra). */
  function partSwitcher(parts, current) {
    return el("nav", { class: "toeic-switcher", "aria-label": "Chuyển nhanh giữa các Part" },
      el("span", { class: "toeic-switcher-label" }, "Các Part khác:"),
      el("ul", {}, parts.map((p) => el("li", {},
        p.part === current
          ? el("span", { class: "toeic-chip is-current skill-" + p.skill, "aria-current": "page", title: p.label + " – " + p.title }, "Part " + p.part)
          : el("a", { class: "toeic-chip skill-" + p.skill, href: Toeic.partUrl(p.part), title: p.label + " – " + p.title }, "Part " + p.part)))));
  }

  function updatingNotice() {
    return el("div", { class: "toeic-empty", role: "status" },
      el("span", { class: "toeic-empty-icon" }, Toeic.icon("clock")),
      el("p", {}, "Nội dung luyện tập đang được thầy Trần Bằng cập nhật. Các em vui lòng quay lại sau nhé!"));
  }

  /** Khu "Danh sách đề luyện tập". Part chưa sẵn sàng → thông báo; đã sẵn sàng → module riêng của Part. */
  function renderPractice(container, part) {
    container.innerHTML = "";
    if (part.status !== "available") { container.append(updatingNotice()); return; }

    const mountModule = () => {
      const mod = Toeic.getPartModule(part.id);
      if (!mod) { container.append(updatingNotice()); return; }
      try {
        mod.mount(container, part, {
          course,
          dataRoot: String(course.DATA_ROOT || "").replace(/\/+$/, "") + "/" + part.dataRoot,
          section: container.closest(".toeic-practice"),
          // Chế độ làm bài: ẩn phần giới thiệu Part, nút và thanh chuyển Part để dành chỗ cho bài làm.
          setFocus: (on) => document.body.classList.toggle("toeic-focus", !!on)
        });
      } catch (e) {
        console.error("[TOEIC] Module " + part.id + " lỗi:", e);
        container.innerHTML = "";
        container.append(el("div", { class: "alert alert-error" }, "Không mở được phần luyện tập của Part này. Em vui lòng tải lại trang hoặc quay lại sau."));
      }
    };
    if (Toeic.getPartModule(part.id) || !part.module) return mountModule();
    container.append(el("p", { class: "muted" }, "Đang tải phần luyện tập..."));
    App.loadScript(part.module)
      .then(() => { container.innerHTML = ""; mountModule(); })
      .catch((e) => {
        console.error("[TOEIC]", e);
        container.innerHTML = "";
        container.append(updatingNotice());
      });
  }

  function render(part, parts) {
    document.title = part.label + " – " + part.title + " | " + COURSE_TITLE + " – " + SITE;
    const practice = el("div", { class: "toeic-practice-body" });
    root.innerHTML = "";
    root.append(
      Toeic.breadcrumb([{ text: "Trang chủ", href: "index.html" }, { text: COURSE_TITLE, href: Toeic.courseUrl() }, { text: part.label }]),
      el("section", { class: "toeic-part-hero skill-" + part.skill },
        el("div", { class: "toeic-part-hero-text" },
          el("div", { class: "toeic-part-hero-badges" },
            el("span", { class: "toeic-skill-pill skill-" + part.skill }, "TOEIC " + part.skillLabel),
            Toeic.statusBadge(part.status)),
          el("h1", { class: "toeic-part-h1" },
            el("span", { class: "toeic-part-h1-main" }, part.label),
            el("span", { class: "toeic-part-h1-sub" }, part.title + " – " + part.titleVi)),
          el("p", { class: "toeic-part-lead" }, part.description)),
        el("span", { class: "toeic-part-hero-icon" }, Toeic.icon(part.icon))),
      el("section", { class: "card toeic-practice", "aria-labelledby": "toeicPracticeTitle" },
        el("h2", { class: "toeic-practice-title", id: "toeicPracticeTitle" }, "Danh sách đề luyện tập"),
        practice),
      el("div", { class: "btn-row toeic-actions" }, backToCourse(), backHome()),
      partSwitcher(parts, part.part));
    renderPractice(practice, part);
  }

  const n = Toeic.parsePartParam();
  if (n == null) {
    const has = new URLSearchParams(location.search).has("part");
    showError(has ? "Không tìm thấy Part" : "Chưa chọn Part",
      has ? "Đường dẫn không hợp lệ. Khóa Luyện đề TOEIC chỉ có Part 1 đến Part 7. Em quay lại khóa TOEIC và chọn lại Part nhé."
          : "Em quay lại khóa TOEIC và chọn một Part để xem nhé.");
    return;
  }

  Toeic.loadMeta().then(({ parts }) => {
    const part = parts.find((p) => p.part === n);
    if (!part) return showError("Không tìm thấy Part", "Part " + n + " chưa được khai báo. Em quay lại khóa TOEIC nhé.");
    render(part, parts);
  }).catch((e) => {
    console.error("[TOEIC]", e);
    showError("Không tải được thông tin Part", "Em vui lòng kiểm tra kết nối mạng rồi tải lại trang nhé.");
  });
})();
