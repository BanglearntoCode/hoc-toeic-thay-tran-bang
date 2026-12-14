/* Hiển thị nội dung từ content.js và testimonials.js. Thường không cần sửa tệp này. */
(function () {
  "use strict";
  var S = window.SITE;
  if (!S) return;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") node.textContent = attrs[k];
      else if (k === "class") node.className = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return node;
  }
  function icon(name) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "i");
    svg.setAttribute("aria-hidden", "true");
    var use = document.createElementNS(ns, "use");
    use.setAttribute("href", "#i-" + name);
    svg.appendChild(use);
    return svg;
  }
  function setText(sel, value) { $$(sel).forEach(function (n) { n.textContent = value; }); }
  function fill(sel, items, make) {
    var host = $(sel);
    if (!host) return;
    items.forEach(function (it, i) { host.appendChild(make(it, i)); });
  }

  var c = S.contact;

  // Thông tin chung
  setText("[data-brand-name]", S.brand.name);
  setText("[data-brand-short]", S.brand.shortName);
  setText("[data-brand-team]", S.brand.team);
  setText("[data-address]", c.address);
  setText("[data-year]", String(new Date().getFullYear()));

  // Mọi nút tư vấn/đăng ký → fanpage
  $$("[data-consult]").forEach(function (a) { a.href = c.fanpageLink; });
  $$("[data-maps]").forEach(function (a) { a.href = c.mapsLink; });
  $$("[data-zalo-info]").forEach(function (a) { a.href = c.zaloLink; a.textContent = c.zaloNumber; });
  $$("[data-map-embed]").forEach(function (f) { f.src = c.mapsEmbed; });
  $$("[data-phone]").forEach(function (a) { if (c.phoneLink) { a.href = c.phoneLink; a.hidden = false; } });

  // Trang đầu
  var h = S.hero;
  setText("[data-hero-audience]", h.audience);
  setText("[data-hero-name]", h.teacherName);
  setText("[data-hero-lead]", h.lead);
  var hp = $("[data-hero-photo]");
  if (hp) { hp.src = h.photo; hp.width = h.photoWidth; hp.height = h.photoHeight; }
  fill("[data-achievements]", h.achievements, function (a) {
    return el("li", {}, [el("strong", { text: a.value }), el("span", { text: a.label })]);
  });

  // Ưu đãi: còn hạn hay không (hết ngày endDate theo giờ máy người xem)
  var p = S.promo || {};
  var promoActive = false;
  if (p.enabled && p.endDate) {
    var parts = p.endDate.split("-").map(Number);
    var end = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59);
    promoActive = new Date() <= end;
  }
  $$("[data-promo-only]").forEach(function (n) { n.hidden = !promoActive; });
  $$("[data-no-promo-only]").forEach(function (n) { n.hidden = promoActive; });
  setText("[data-promo-label]", p.label || "");
  setText("[data-promo-price]", p.price || "");
  setText("[data-promo-saving]", p.saving || "");

  // TOEIC
  var t = S.toeic;
  setText("[data-toeic-tag]", t.tag);
  setText("[data-toeic-commit]", t.commitment);
  setText("[data-toeic-title]", t.title);
  setText("[data-toeic-original]", t.originalPrice);
  setText("[data-toeic-team]", t.teamNote);
  fill("[data-toeic-facts]", t.facts, function (f) {
    return el("div", { class: "fact" }, [el("dt", { text: f.label }), el("dd", { text: f.value })]);
  });
  fill("[data-toeic-schedules]", t.schedules, function (s) {
    return el("div", { class: "schedule" }, [
      el("span", { class: "schedule-name", text: s.name }),
      el("strong", { text: s.days }),
      el("span", { class: "schedule-time" }, [icon("clock"), s.time]),
    ]);
  });

  // IELTS
  var ie = S.ielts;
  setText("[data-ielts-tag]", ie.tag);
  setText("[data-ielts-title]", ie.title);
  setText("[data-ielts-text]", ie.text);
  setText("[data-ielts-price]", ie.price);
  fill("[data-ielts-levels]", ie.levels, function (l) { return el("li", { text: l }); });

  // Các lớp khác
  fill("[data-courses]", S.courses, function (k) {
    return el("article", { class: "course-card" }, [
      el("span", { class: "pill pill-soft", text: k.tag }),
      el("h4", { text: k.title }),
      el("p", { text: k.text }),
      el("a", { class: "course-cta", href: c.fanpageLink, target: "_blank", rel: "noopener", text: "Tư vấn lớp này →" }),
    ]);
  });

  // Điểm nổi bật
  fill("[data-highlights]", S.highlights, function (x) {
    return el("div", { class: "highlight" }, [
      el("div", { class: "icon" }, [icon(x.icon)]),
      el("h3", { text: x.title }),
      el("p", { text: x.text }),
    ]);
  });

  // Giáo viên
  fill("[data-teachers]", S.teachers, function (tc) {
    var btn = el("button", { class: "teacher-more", type: "button", text: "Xem hồ sơ →" });
    btn.addEventListener("click", function () { openProfile(tc); });
    var scores = [];
    if (tc.ielts) scores.push(el("span", { class: "teacher-score", text: "IELTS " + tc.ielts }));
    if (tc.extra) scores.push(el("span", { class: "teacher-score", text: tc.extra }));
    return el("article", { class: "teacher" }, [
      el("div", { class: "teacher-photo" }, [
        el("img", { src: tc.portrait, alt: tc.name, width: "480", height: "750", loading: "lazy", decoding: "async" }),
        el("div", { class: "teacher-scores" }, scores),
      ]),
      el("div", { class: "teacher-body" }, [
        el("h3", { text: tc.name }),
        tc.role ? el("p", { class: "teacher-role", text: tc.role }) : null,
        el("ul", {}, tc.bio.map(function (b) { return el("li", { text: b }); })),
        tc.profile ? btn : null,
      ]),
    ]);
  });

  // Phản hồi học viên: chỉ hiện bản đã xác minh; ?xem-mau=1 để xem trước bản nháp
  var preview = /[?&]xem-mau=1\b/.test(window.location.search);
  var all = window.TESTIMONIALS || [];
  var shown = all.filter(function (x) { return x.verified || preview; });
  if (shown.length) {
    $("[data-testimonials-section]").hidden = false;
    $$("[data-nav-testimonials]").forEach(function (a) { a.hidden = false; });
    var anyDraft = shown.some(function (x) { return !x.verified; });
    $("[data-sample-banner]").hidden = !anyDraft;
    fill("[data-testimonials]", shown, function (x) {
      var words = (x.name || "").trim().split(/\s+/);
      var initial = x.verified && words[0] ? words[words.length - 1].charAt(0).toUpperCase() : "?";
      var avatar = x.photo
        ? el("img", { class: "avatar", src: x.photo, alt: x.name, width: "56", height: "56", loading: "lazy" })
        : el("span", { class: "avatar", "aria-hidden": "true", text: initial });
      return el("figure", { class: "testimonial" + (x.verified ? "" : " is-sample") }, [
        x.verified ? null : el("span", { class: "sample-stamp", text: "Nội dung mẫu · chưa xác minh" }),
        el("div", { class: "testimonial-result" }, [
          el("strong", { text: x.result }),
          x.goal ? el("span", { text: x.goal }) : null,
        ]),
        el("blockquote", {}, [icon("quote"), el("p", { text: x.quote })]),
        el("figcaption", {}, [avatar, el("div", {}, [el("strong", { text: x.name }), el("span", { text: x.school })])]),
      ]);
    });
  }

  // Các bước đăng ký
  fill("[data-steps]", S.steps, function (s) {
    return el("li", {}, [el("strong", { text: s.title }), el("span", { text: s.text })]);
  });

  // Xem hồ sơ (lightbox)
  var lb = $("#lightbox");
  var lbImg = lb && $("img", lb);
  function openProfile(tc) {
    if (!lb || typeof lb.showModal !== "function") { window.open(tc.profile, "_blank"); return; }
    lbImg.src = tc.profile;
    lbImg.alt = "Hồ sơ " + tc.name;
    lb.showModal();
  }
  if (lb) {
    $(".lightbox-close", lb).addEventListener("click", function () { lb.close(); });
    lb.addEventListener("click", function (e) { if (e.target === lb) lb.close(); });
  }

  // Menu điện thoại
  var toggle = $(".nav-toggle");
  var nav = $("#nav");
  function setNav(open) {
    nav.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.setAttribute("aria-label", open ? "Đóng menu" : "Mở menu");
  }
  toggle.addEventListener("click", function () { setNav(!nav.classList.contains("open")); });
  $$("a", nav).forEach(function (a) { a.addEventListener("click", function () { setNav(false); }); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") setNav(false); });

  // Tô sáng mục menu của phần đang xem
  var navLinks = $$('a[href^="#"]', nav).filter(function (a) { return a.getAttribute("href").length > 1; });
  if ("IntersectionObserver" in window) {
    var byId = {};
    navLinks.forEach(function (a) { byId[a.getAttribute("href").slice(1)] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        navLinks.forEach(function (a) { a.classList.toggle("active", false); a.setAttribute("aria-current", "false"); });
        var link = byId[en.target.id];
        if (link) { link.classList.toggle("active", true); link.setAttribute("aria-current", "true"); }
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    $$("main [id]").forEach(function (sec) { if (byId[sec.id]) io.observe(sec); });
  }

  // Đổ bóng thanh điều hướng khi cuộn
  var header = $(".site-header");
  function onScroll() {
    header.classList.toggle("scrolled", window.scrollY > 8);
    // Ở đầu trang: chưa tô sáng mục nào
    if (window.scrollY < 300) navLinks.forEach(function (a) { a.classList.toggle("active", false); });
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
})();
