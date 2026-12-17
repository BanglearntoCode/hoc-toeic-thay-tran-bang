/*
 * KẾT NỐI GIAO DIỆN LANDING PAGE VỚI HỆ THỐNG KHÓA HỌC CỦA WEB BÀI TẬP – chỉ tải ở index.html.
 *
 * Chạy SAU assets/js/home.js và assets/landing/js/main.js. Chỉ đọc dữ liệu, không ghi:
 *  - window.SITE_CONFIG / App.Courses (config.js, common.js): không sửa.
 *  - window.OTHER_COURSES (data/topics.js): chỉ đọc.
 *  - window.SITE (content.js của Landing Page): chỉ đọc.
 *  - Không dùng localStorage / sessionStorage.
 *
 * Việc làm:
 *  1. Khóa mới khai báo trong config.js (có PAGE, HOME) mà home.js tự thêm vào lưới #courses dưới dạng
 *     thẻ .course-tile → đổi sang giao diện thẻ .online-course của Landing Page. Giữ nguyên phần tử
 *     [data-status] để home.js vẫn cập nhật được trạng thái "Đang mở" / "Đang cập nhật".
 *  2. Dựng khu "Khóa học sắp ra mắt": TOEIC, IELTS, các lớp khác (content.js) + window.OTHER_COURSES
 *     (bỏ mục trùng TOEIC/IELTS). Không có nút vào học, không có lịch khai giảng, học phí hay ưu đãi.
 *     Khi khóa Luyện đề TOEIC đã khai báo trong config.js thì không hiện thẻ TOEIC "Coming soon".
 */
(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  function icon(name) {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "i");
    svg.setAttribute("aria-hidden", "true");
    var use = document.createElementNS(SVG_NS, "use");
    use.setAttribute("href", "#i-" + name);
    svg.appendChild(use);
    return svg;
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // ----- 1. Thẻ khóa học do home.js tự thêm (khóa mới trong config.js) -----
  var grid = document.getElementById("courses");
  var Courses = window.App && window.App.Courses;
  if (grid && Courses) {
    Array.prototype.slice.call(grid.querySelectorAll(".course-tile[data-course]")).forEach(function (card) {
      var c = Courses.get(card.getAttribute("data-course"));
      if (!c) return;
      var H = c.HOME || {};
      var title = H.TITLE || c.TITLE;
      var status = card.querySelector("[data-status]") || el("span", "badge badge-coming course-status", "Đang cập nhật");
      status.setAttribute("data-status", "");

      var badges = el("div", "online-badges");
      badges.appendChild(status);
      badges.appendChild(el("span", "pill pill-gold", "Bài tập trực tuyến"));
      var head = el("div", "online-head");
      head.appendChild(badges);
      head.appendChild(el("h3", "online-title", title));
      if (H.DESCRIPTION) head.appendChild(el("p", "online-desc", H.DESCRIPTION));

      var body = el("div", "online-body");
      if ((H.FEATURES || []).length) {
        var ul = el("ul", "online-list");
        H.FEATURES.forEach(function (f) {
          var li = el("li");
          li.appendChild(icon("check"));
          li.appendChild(document.createTextNode(f));
          ul.appendChild(li);
        });
        body.appendChild(ul);
      }
      var go = el("a", "btn btn-primary btn-lg btn-block online-go", H.BUTTON || "Vào học ngay");
      go.href = c.PAGE;
      var sr = el("span", "visually-hidden", " " + title);
      go.appendChild(sr);
      go.appendChild(icon("arrow"));
      body.appendChild(go);

      // Đổi giao diện tại chỗ (giữ nguyên phần tử <article> mà home.js đang giữ tham chiếu)
      while (card.firstChild) card.removeChild(card.firstChild);
      card.className = "online-course";
      card.appendChild(head);
      card.appendChild(body);
    });
  }

  // ----- 2. Khóa học sắp ra mắt -----
  var host = document.querySelector("[data-soon-courses]");
  if (!host) return;
  var S = window.SITE || {};
  var items = [];

  // Khóa Luyện đề TOEIC đã mở trên web bài tập (config.js → COURSES.toeic): thẻ TOEIC nằm ở lưới #courses,
  // không hiện thêm thẻ TOEIC "Coming soon" ở đây để tránh trùng.
  var toeicOpen = !!(Courses && Courses.get("toeic"));
  if (S.toeic && !toeicOpen) {
    items.push({ tag: "TOEIC", title: S.toeic.title, text: S.toeic.teamNote });
  }
  // Khóa IELTS đã mở (thẻ [data-course="ielts"] trong lưới #courses, trỏ tới ielts/): không hiện thẻ IELTS "Coming soon".
  var ieltsOpen = !!(grid && grid.querySelector('[data-course="ielts"]'));
  if (S.ielts && !ieltsOpen) {
    items.push({
      tag: S.ielts.tag || "IELTS",
      title: S.ielts.title,
      text: S.ielts.text,
      chips: S.ielts.levels || [],
    });
  }
  (S.courses || []).forEach(function (k) {
    items.push({ tag: k.tag, title: k.title, text: k.text });
  });

  // Khóa sắp ra mắt của web bài tập (data/topics.js). Bỏ các mục TOEIC/IELTS để không trùng với Landing Page.
  var seen = items.map(function (x) { return String(x.title || "").toLowerCase(); });
  (window.OTHER_COURSES || []).forEach(function (o) {
    var t = String(o.title || "");
    if (!t || /toeic|ielts/i.test(t) || seen.indexOf(t.toLowerCase()) !== -1) return;
    items.push({ tag: "Khác", title: t, text: o.description || "" });
  });

  items.forEach(function (x) {
    var card = el("article", "course-card soon-card");
    var top = el("div", "soon-top");
    top.appendChild(el("span", "pill pill-soft", x.tag));
    var soon = el("span", "soon-badge");
    soon.appendChild(icon("hourglass"));
    soon.appendChild(document.createTextNode("Coming soon"));
    top.appendChild(soon);
    card.appendChild(top);
    card.appendChild(el("h4", null, x.title));
    if (x.text) card.appendChild(el("p", null, x.text));
    if (x.chips && x.chips.length) {
      var ul = el("ul", "soon-chips");
      x.chips.forEach(function (c) { ul.appendChild(el("li", null, c)); });
      card.appendChild(ul);
    }
    card.appendChild(el("p", "soon-foot", "Sắp ra mắt trên hệ thống bài tập trực tuyến"));
    host.appendChild(card);
  });

  if (!items.length) {
    var block = document.getElementById("sap-ra-mat");
    if (block) block.hidden = true;
  }
})();
