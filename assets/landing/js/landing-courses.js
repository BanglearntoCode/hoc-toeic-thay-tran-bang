/*
 * TRANG CHỦ: khu "Bắt đầu học" và danh mục khóa học. Tên, đường dẫn, trạng thái lấy từ assets/js/course-registry.js.
 * Nạp ngay sau danh mục, chạy trước lần vẽ đầu nên không giật; không có JavaScript thì các thẻ viết sẵn trong index.html vẫn dùng được.
 */
(function () {
  "use strict";
  const T = window.TTBNav;
  if (!T) return;
  const { el, icon, itemLink, registry: R, url } = T;

  const quick = document.querySelector("[data-quick]");
  if (quick) {
    quick.replaceChildren(...R.ENTRIES.map((x) => el("a", { class: "quick-card", href: url(x.path), "data-id": x.id },
      icon(x.icon), el("strong", {}, x.title), el("span", {}, x.sub))));
  }

  /** Mục có mục con: tên kỹ năng rồi tới từng Part, Section… bấm được ngay. Mục lẻ: một dòng. */
  function skill(x) {
    if (!x.items) return el("li", {}, itemLink(x, x.label, "cat-row"));
    return el("li", { class: "cat-skill" }, itemLink(x, x.label, "cat-name"),
      el("ul", { class: "cat-links" }, x.items.map((s) => el("li", {}, itemLink(s, s.label, "cat-link")))));
  }
  const catalog = document.querySelector("[data-catalog]");
  if (catalog) {
    catalog.replaceChildren(...R.GROUPS.map((g) => el("article", { class: "cat-card", "data-group": g.id },
      el("div", { class: "cat-head" }, icon(g.icon), el("div", {}, el("h3", {}, g.title), el("p", {}, g.desc))),
      el("ul", { class: "cat-items" }, g.items.map(skill)),
      g.items.some((x) => x.path === g.path) ? null : el("a", { class: "cat-go", href: url(g.path) }, "Xem khóa học", icon("arrow")))));
  }

  // Máy có bài đang làm dở nhưng chưa biết của ai: chỉ mời mở trang chọn người học, không nêu tên hay tên bài.
  const box = document.querySelector("[data-resume]");
  if (box && T.hasDraft()) {
    box.querySelector("[data-resume-body]").replaceChildren(el("a", { class: "resume-ask", href: url(R.PAGES.study.path) }, icon("play"),
      el("span", {}, el("strong", {}, "Máy này có bài đang làm dở"), el("small", {}, "Chọn đúng tên của em để làm tiếp từ chỗ đã dừng.")), icon("arrow")));
    box.hidden = false;
  }
})();
