/*
 * TRANG CHỦ: phần mở rộng "Khóa học sắp ra mắt" sau sáu thẻ khóa học – chỉ tải ở index.html, sau content.js. Chỉ đọc, không ghi localStorage.
 * Lấy các lớp trong content.js (window.SITE.courses) và window.OTHER_COURSES (data/topics.js). TOEIC, IELTS đã mở nên không hiện ở đây.
 * Khóa đang mở nằm trong assets/js/course-registry.js, dựng bởi landing-courses.js.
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

  var host = document.querySelector("[data-soon-courses]");
  if (!host) return;
  var S = window.SITE || {};
  var items = [];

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
    soon.appendChild(document.createTextNode("Sắp ra mắt"));
    top.appendChild(soon);
    card.appendChild(top);
    card.appendChild(el("h4", null, x.title));
    if (x.text) card.appendChild(el("p", null, x.text));
    host.appendChild(card);
  });

  var block = document.getElementById("sap-ra-mat");
  if (block && !items.length) block.hidden = true;
  // Liên kết cũ tới #sap-ra-mat: mở sẵn phần này
  function reveal() { if (block && location.hash === "#sap-ra-mat") block.open = true; }
  addEventListener("hashchange", reveal);
  reveal();
})();
