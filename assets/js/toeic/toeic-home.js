/*
 * TRANG TỔNG QUAN KHÓA LUYỆN ĐỀ TOEIC (toeic.html)
 * Vẽ 2 nhóm kỹ năng (Listening, Reading) và 7 thẻ Part từ data/KHOA_LUYEN_DE_TOEIC/danh_sach_part.json.
 * Chỉ đọc metadata; không tải database, audio, PDF hay hình ảnh đề thi.
 */
(function () {
  "use strict";

  const root = document.getElementById("toeicRoot");
  const App = window.App || {};
  if (!root) return;

  // Trình duyệt còn bản cũ của common.js/config.js trong bộ nhớ đệm → báo tải lại, không để trang trắng.
  if (!App.el || !App.Courses || !App.Toeic) {
    root.innerHTML = '<div class="card center"><h2>Website vừa được cập nhật</h2>' +
      '<p class="muted">Em vui lòng tải lại trang (nhấn Ctrl + F5, hoặc kéo xuống để tải lại trên điện thoại).</p>' +
      '<button class="btn" type="button" onclick="location.reload()">Tải lại trang</button></div>';
    return;
  }

  const { el, Courses, Toeic } = App;
  Courses.renderNav(Toeic.COURSE_KEY);

  function partCard(p) {
    const titleId = "toeic-part-title-" + p.part;
    return el("article", { class: "toeic-part-card skill-" + p.skill + " is-" + p.status, "aria-labelledby": titleId },
      el("div", { class: "toeic-part-top" },
        el("span", { class: "toeic-part-num", "aria-hidden": "true" }, el("small", {}, "PART"), String(p.part)),
        el("span", { class: "toeic-part-icon" }, Toeic.icon(p.icon))),
      Toeic.statusBadge(p.status),
      el("h3", { class: "toeic-part-title", id: titleId },
        el("span", { class: "sr-only" }, p.label + " – "), p.title),
      el("p", { class: "toeic-part-vi" }, p.titleVi),
      el("p", { class: "toeic-part-desc" }, p.description),
      el("a", { class: "btn btn-outline toeic-part-go", href: Toeic.partUrl(p.part) },
        "Xem Part " + p.part, Toeic.icon("arrow")));
  }

  function skillSection(s) {
    const headId = "toeic-skill-" + s.id;
    return el("section", { class: "toeic-skill skill-" + s.id, id: s.id, "aria-labelledby": headId },
      el("div", { class: "toeic-skill-head" },
        el("span", { class: "toeic-skill-icon" }, Toeic.icon(s.id === "listening" ? "headphones" : "book")),
        el("div", {},
          el("h2", { class: "toeic-skill-title", id: headId }, s.title),
          s.description ? el("p", { class: "toeic-skill-desc" }, s.description) : null)),
      s.parts.length
        ? el("div", { class: "toeic-part-grid count-" + s.parts.length }, s.parts.map(partCard))
        : el("p", { class: "muted" }, "Chưa có Part nào."));
  }

  Toeic.loadMeta().then(({ skills }) => {
    root.innerHTML = "";
    skills.forEach((s) => root.append(skillSection(s)));
    const target = /^#(listening|reading)$/.test(location.hash) && document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView();   // breadcrumb "Listening", "Reading" trỏ tới đây; danh sách vẽ sau khi trang đã mở
  }).catch((e) => {
    console.error("[TOEIC]", e);
    root.innerHTML = "";
    root.append(Toeic.errorCard("Không tải được danh sách Part",
      "Em vui lòng kiểm tra kết nối mạng rồi tải lại trang nhé.",
      [el("button", { class: "btn", type: "button", onclick: () => location.reload() }, "Tải lại trang"),
        el("a", { class: "btn btn-outline", href: "index.html" }, "Về trang chủ")]));
  });
})();
