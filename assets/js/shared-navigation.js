/*
 * ĐIỀU HƯỚNG DÙNG CHUNG – header, mega menu, menu điện thoại, breadcrumb, thanh chuyển mục trong khóa, bảng chọn khóa học
 * và thanh dưới cùng trên điện thoại. Mọi tên mục và đường dẫn lấy từ course-registry.js (nạp ngay trước tệp này).
 * ----------------------------------------------------------------------------------------------------------------
 *  - Nạp ngay sau </header>, chạy đồng bộ: menu và breadcrumb có mặt từ lần vẽ đầu tiên nên trang không bị giật.
 *    Không có JavaScript thì các liên kết viết sẵn trong <header> và chân trang vẫn dùng được.
 *  - Chỉ hiển thị. Không đọc nội dung bài làm, không ghi localStorage, không đụng audio, đồng hồ hay bản nháp.
 *    sessionStorage chỉ giữ vị trí cuộn và bộ lọc của trang danh sách (khóa "tn-list:…").
 *  - Trang làm bài ẩn toàn bộ phần này qua lớp trên <body>: tn-focus, ls-focus, toeic-focus, iw-writing, iv-session (xem shared-navigation.css).
 */
(function () {
  "use strict";

  const R = window.TTBRegistry;
  const script = document.currentScript;
  const header = document.querySelector("[data-tn]");
  if (!R || !script || !header || window.TTBNav) return;

  // ---------------------------------------------------------------- đường dẫn
  const ROOT = new URL("../../", script.src);
  const rel = decodeURIComponent(location.pathname).startsWith(decodeURIComponent(ROOT.pathname))
    ? decodeURIComponent(location.pathname).slice(decodeURIComponent(ROOT.pathname).length) : "";
  const PREFIX = "../".repeat((rel.match(/\//g) || []).length);
  const url = (path) => PREFIX + path;
  const LANDING = header.dataset.tn === "landing";
  const here = () => R.resolve(rel, location.search, location.hash);

  // ---------------------------------------------------------------- tiện ích
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    });
    n.append(...kids.flat(Infinity).filter((x) => x != null && x !== false));
    return n;
  }
  const ICONS = {
    home: "M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5",
    grammar: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M9 7h6M9 11h6",
    clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
    target: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 12h.01",
    academic: "M12 4L2 9l10 5 10-5zM6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5M22 9v6",
    headphones: "M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z",
    play: "M7 4.5v15l12-7.5z",
    chart: "M4 20V10M10 20V4M16 20v-8M21 20H3",
    courses: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z",
    menu: "M4 7h16M4 12h16M4 17h16",
    close: "M6 6l12 12M18 6L6 18",
    caret: "M6 9l6 6 6-6",
    arrow: "M5 12h14M13 6l6 6-6 6",
    note: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"
  };
  function icon(name, cls) {
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false"); svg.setAttribute("class", "tn-i" + (cls ? " " + cls : ""));
    p.setAttribute("d", ICONS[name] || ICONS.arrow); svg.append(p);
    return svg;
  }
  const soonBadge = () => el("span", { class: "tn-soon" }, "Sắp ra mắt");
  /** Liên kết tới một mục; mục chưa mở là chữ thường kèm nhãn, không bấm được. */
  function itemLink(x, text, cls, path) {
    return x.soon ? el("span", { class: cls + " is-soon", "data-id": x.id }, el("span", {}, text), soonBadge())
      : el("a", { class: cls, href: url(path || x.path), "data-id": x.id }, text);
  }

  // ---------------------------------------------------------------- bài đang làm dở (chỉ xem có hay không)
  const DRAFTS = [
    [/^tb-lesson-draft-v1-/, "answers"], [/^tb-toeic-draft-v1-/, "answers", "picks"], [/^ttb:ielts:v2:draft:/, "answers"],
    [/^ieltsReadingFull:v1:.+:draft$/, "responses"], [/^ieltsListeningFull:v1:.+:draft$/, "responses"], [/^ieltsListening:v1:.+:draft$/, "responses", "answers"],
    [/^ielts:writing:v1:draft:/, "essay"], [/^listening-a1-b2:[^:]+:[^:]+:(?!vocab)[^:]+$/, "responses"]
  ];
  const filled = (v) => (typeof v === "string" ? v.trim() !== "" : !!v && typeof v === "object" && Object.values(v).some((x) => (Array.isArray(x) ? x.length > 0 : x != null && String(x).trim() !== "")));
  /** Máy này có bài làm dở của một học sinh đã khai tên hay không. Không cho biết của ai, không giữ lại nội dung nào. */
  const hasDraft = (function () {
    let known = null;
    return () => {
      if (known !== null) return known;
      known = false;
      try {
        for (let i = 0; i < localStorage.length && !known; i++) {
          const k = localStorage.key(i), rule = DRAFTS.find((r) => r[0].test(k));
          if (!rule || /:khach:/.test(k)) continue;
          const d = JSON.parse(localStorage.getItem(k));
          known = !!d && rule.slice(1).some((f) => filled(d[f]));
        }
      } catch (e) { /* trình duyệt chặn lưu: coi như không có */ }
      return known;
    };
  })();
  /** Người học đã tự xác nhận trong thẻ trình duyệt này (assets/js/viec-hoc/nguoi-hoc.mjs). */
  function identityKnown() {
    try { const v = JSON.parse(sessionStorage.getItem("tb-viec-hoc-xac-nhan-v1")); return !!(v && Array.isArray(v.ok) && v.ok.length); } catch (e) { return false; }
  }
  /* Nơi nút "Học tiếp" dẫn tới. Mặc định: trang Việc học của tôi (hỏi đúng người học trước khi mở bài).
     Trang chủ thay bằng bài gần nhất sau khi biết chắc người học (assets/js/hoc-tiep.mjs). */
  let resume = hasDraft() ? { href: url(R.PAGES.study.path), title: "" } : null;

  // ---------------------------------------------------------------- hộp thoại: menu điện thoại, bảng chọn khóa học
  let scrollLocks = 0;
  function lockScroll(on) {
    scrollLocks += on ? 1 : -1;
    const root = document.documentElement;
    if (on && scrollLocks === 1) { root.style.setProperty("--tn-sbw", innerWidth - root.clientWidth + "px"); root.classList.add("tn-lock"); }
    if (!on && scrollLocks === 0) root.classList.remove("tn-lock");
  }
  /** <dialog> modal: trình duyệt tự giữ focus bên trong, đóng bằng Escape và trả focus về nút vừa bấm. */
  function dialog(cls, label, build) {
    let box = null;
    return {
      open() {
        if (box && box.open) return;
        if (!box) {
          box = el("dialog", { class: cls, "aria-label": label });
          box.addEventListener("click", (e) => {
            if (e.target === box) box.close();                       // chạm ra ngoài khung
            else if (e.target.closest("a[href]")) box.close();
          });
          box.addEventListener("close", () => lockScroll(false));
          document.body.append(box);
        }
        box.replaceChildren(build(() => box.close()));
        lockScroll(true);
        box.showModal();
        const first = box.querySelector("[data-first]");
        if (first) first.focus({ preventScroll: true });
      }
    };
  }
  const closeBtn = (close) => el("button", { type: "button", class: "tn-close", "aria-label": "Đóng", onclick: close }, icon("close"));

  const picker = dialog("tn-dialog tn-picker", "Chọn khóa học", (close) => {
    const row = (ic, text, sub, href, cls, first) => el("li", {}, el("a", { class: "tn-pick" + (cls || ""), href, "data-first": first }, el("span", { class: "tn-pick-i" }, icon(ic)),
      el("span", { class: "tn-pick-t" }, text, sub ? el("small", {}, sub) : null), icon("arrow", "tn-pick-go")));
    return el("div", { class: "tn-dialog-in" },
      el("div", { class: "tn-dialog-head" }, el("h2", {}, "Bạn muốn học gì hôm nay?"), closeBtn(close)),
      el("ul", { class: "tn-picks" },
        resume ? row("play", "Tiếp tục bài đang học", resume.title, resume.href, " is-resume", true) : null,
        R.ENTRIES.map((x, i) => row(x.icon, x.label, "", url(x.path), "", !resume && i === 0))));
  });

  // ---------------------------------------------------------------- nội dung menu
  /** Một nhóm khóa trong menu xổ xuống: từng mục, mục con là các nút nhỏ. */
  function groupBody(g) {
    return el("ul", { class: "tn-items" }, g.items.map((x) => el("li", {},
      itemLink(x, x.label, "tn-item"),
      x.items ? el("ul", { class: "tn-subs" }, x.items.map((s) => el("li", {}, itemLink(s, s.menu || s.label, "tn-sub")))) : null)));
  }

  // ---------------------------------------------------------------- menu xổ xuống trên máy tính
  const menus = [];
  const hoverable = matchMedia("(hover: hover) and (pointer: fine)");
  function closeMenus(except) { menus.forEach((m) => { if (m !== except) m.set(false); }); }
  function dropdown(label, cls, panel, id) {
    const btn = el("button", { type: "button", class: "tn-top", "aria-expanded": "false", "aria-controls": id }, label, icon("caret", "tn-caret"));
    const box = el("div", { class: "tn-panel " + cls, id, hidden: true }, panel);
    const wrap = el("div", { class: "tn-drop" }, btn, box);
    let timer = 0, byHover = false;
    const me = {
      wrap, btn, open: false,
      set(on) {
        clearTimeout(timer);
        if (me.open === on) return;
        me.open = on; byHover = false;
        if (on) { closeMenus(me); box.hidden = false; place(); } else box.hidden = true;
        btn.setAttribute("aria-expanded", String(on));
      }
    };
    /** Giữ khung menu trong màn hình khi nút nằm sát mép phải. */
    function place() {
      if (cls === "tn-mega") return;
      box.style.left = "";
      const over = box.getBoundingClientRect().right - (document.documentElement.clientWidth - 12);
      if (over > 0) box.style.left = -over + "px";
    }
    btn.addEventListener("click", () => { if (me.open && byHover) byHover = false; else me.set(!me.open); });
    wrap.addEventListener("pointerenter", (e) => {
      if (!hoverable.matches || e.pointerType !== "mouse") return;
      clearTimeout(timer);
      if (!me.open) timer = setTimeout(() => { me.set(true); byHover = true; }, menus.some((m) => m.open) ? 0 : 90);
    });
    // Rời chuột: đợi một chút để đi chéo từ nút xuống menu không bị mất menu
    wrap.addEventListener("pointerleave", (e) => { if (e.pointerType !== "mouse") return; clearTimeout(timer); if (me.open) timer = setTimeout(() => me.set(false), 220); });
    wrap.addEventListener("focusout", (e) => { if (me.open && e.relatedTarget && !wrap.contains(e.relatedTarget)) me.set(false); });
    wrap.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && me.open) { e.stopPropagation(); me.set(false); btn.focus(); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      if (!me.open) me.set(true);
      const links = [...box.querySelectorAll("a[href]")], i = links.indexOf(document.activeElement);
      const next = links[e.key === "ArrowDown" ? i + 1 : i - 1];
      (next || (e.key === "ArrowUp" ? btn : links[links.length - 1])).focus();
    });
    box.addEventListener("click", (e) => { if (e.target.closest("a[href]")) me.set(false); });
    menus.push(me);
    return me;
  }
  document.addEventListener("pointerdown", (e) => { menus.forEach((m) => { if (m.open && !m.wrap.contains(e.target)) m.set(false); }); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenus(); });

  // ---------------------------------------------------------------- header
  const nav = header.querySelector(".tn-nav");
  const hash = (h) => (LANDING ? h : url(R.PAGES.home.path) + h);
  const resumeLink = (cls) => { const a = el("a", { class: cls, href: resume ? resume.href : url(R.PAGES.study.path), "data-tn-resume": true }, icon("play"), "Học tiếp"); a.hidden = !resume; return a; };
  if (LANDING) {
    const mega = dropdown("Khóa học", "tn-mega", el("div", { class: "tn-mega-in" }, R.GROUPS.map((g) => el("div", { class: "tn-col", "data-group": g.id },
      el("a", { class: "tn-col-h", href: url(g.path) }, icon(g.icon), g.title), groupBody(g)))), "tn-menu-khoa-hoc");
    const about = dropdown("Giới thiệu", "tn-small", el("ul", { class: "tn-items" }, R.LANDING.about.map((x) => el("li", {}, el("a", { class: "tn-item", href: x.hash }, x.label)))), "tn-menu-gioi-thieu");
    nav.replaceChildren(
      el("a", { class: "tn-top", href: "#top" }, "Trang chủ"), mega.wrap, about.wrap,
      el("a", { class: "tn-top", href: R.LANDING.students.hash }, R.LANDING.students.nav),
      el("a", { class: "tn-top", href: R.LANDING.contact.hash }, R.LANDING.contact.label),
      el("a", { class: "tn-cta", href: "#khoa-hoc", "data-open-picker": true }, "Vào học ngay"));
  } else {
    nav.replaceChildren(
      el("a", { class: "tn-top", href: url(R.PAGES.home.path) }, R.PAGES.home.label),
      ...R.GROUPS.map((g) => { const d = dropdown(g.nav, "tn-one", [el("a", { class: "tn-col-h", href: url(g.path) }, icon(g.icon), g.title), groupBody(g)], "tn-menu-" + g.id); d.btn.dataset.group = g.id; return d.wrap; }),
      resumeLink("tn-top tn-resume"));
  }

  // ---------------------------------------------------------------- menu điện thoại và máy tính bảng
  const drawer = dialog("tn-dialog tn-drawer", "Menu", (close) => {
    const cur = R.trailOf(here().id)[0];
    const acc = (id, head, body, open) => {
      const btn = el("button", { type: "button", class: "tn-acc-h", "aria-expanded": String(!!open), "aria-controls": id }, head, icon("caret", "tn-caret"));
      const box = el("div", { class: "tn-acc-b", id, hidden: !open }, body);
      btn.addEventListener("click", () => { const on = box.hidden; box.hidden = !on; btn.setAttribute("aria-expanded", String(on)); });
      return el("div", { class: "tn-acc" }, btn, box);
    };
    const link = (ic, text, href) => el("a", { class: "tn-line", href }, icon(ic), text);
    const L = R.LANDING;
    const box = el("div", { class: "tn-dialog-in" },
      el("div", { class: "tn-dialog-head" }, el("h2", {}, "Menu"), closeBtn(close)),
      el("div", { class: "tn-drawer-body" },
        resume ? link("play", "Học tiếp", resume.href) : null,
        link("home", R.PAGES.home.label, LANDING ? "#top" : url(R.PAGES.home.path)),
        el("p", { class: "tn-cap" }, "Khóa học"),
        R.GROUPS.map((g) => acc("tn-acc-" + g.id, [icon(g.icon), g.title], [g.items.some((x) => x.path === g.path) ? null : el("a", { class: "tn-item tn-all", href: url(g.path) }, "Tổng quan " + g.nav), groupBody(g)], cur && cur.id === g.id)),
        el("p", { class: "tn-cap" }, "Của em"),
        link("chart", R.PAGES.study.label, url(R.PAGES.study.path)), link("note", R.PAGES.notebook.label, url(R.PAGES.notebook.path)),
        LANDING ? [el("p", { class: "tn-cap" }, "Giới thiệu"), L.about.map((x) => el("a", { class: "tn-line", href: x.hash }, x.label)), el("a", { class: "tn-line", href: L.students.hash }, L.students.label), el("a", { class: "tn-line", href: L.contact.hash }, L.contact.label)] : null));
    mark(box);
    return box;
  });
  nav.dataset.ready = "";
  // Nút Đăng nhập hoặc menu tài khoản: assets/js/lms/account.js tự vẽ và tự cập nhật theo phiên đăng nhập.
  const accountSlot = el("div", { class: "ta-host" });
  if (window.TTBAccount) window.TTBAccount.mount(accountSlot);
  nav.after(accountSlot, el("button", { type: "button", class: "tn-burger", "aria-label": "Mở menu", "aria-haspopup": "dialog", onclick: () => drawer.open() }, icon("menu")));

  // ---------------------------------------------------------------- breadcrumb và thanh chuyển mục trong khóa
  const bar = LANDING ? null : el("div", { class: "tn-bar" });
  let extra = null;                 // breadcrumb riêng của trang: [{ text, href }]
  const notes = new Map();          // ghi chú cạnh tab: mã mục → chữ (vd số bài đã làm)
  function crumbs(w) {
    const trail = R.trailOf(w.id).map((x) => ({ text: x.nav || x.tab || x.short || x.label, href: x.path && url(x.path) }));
    const items = [{ text: R.PAGES.home.label, href: url(R.PAGES.home.path) }, ...trail, ...(extra || (w.leaf ? [{ text: w.leaf }] : []))];
    if (items.length < 2) return null;
    const ol = el("ol", {}, items.map((x, i) => {
      const last = i === items.length - 1;
      return el("li", {}, last ? el("span", { "aria-current": "page" }, x.text) : x.href ? el("a", { href: x.href }, x.text) : el("span", {}, x.text));
    }));
    if (items.length > 3) {
      const more = el("button", { type: "button", class: "tn-crumb-more", "aria-label": "Hiện đủ đường dẫn", "aria-expanded": "false", onclick: () => { ol.classList.add("is-full"); ol.querySelector("a").focus(); } }, "…");
      ol.prepend(el("li", { class: "tn-crumb-dots" }, more));
      ol.classList.add("is-long");
    }
    return el("nav", { class: "tn-crumbs", "aria-label": "Đường dẫn" }, ol);
  }
  function tabs(items, cur, label, cls) {
    return el("nav", { class: "tn-tabs " + cls, "aria-label": label }, el("ul", {}, items.map((x) => {
      const n = itemLink(x, x.tab || x.label, "tn-tab", x.tabPath), note = notes.get(x.id);
      if (x.name) n.title = x.label + " – " + x.name;
      if (note) n.append(el("small", {}, note));
      if (cur === x.id) { n.classList.add("is-on"); n.setAttribute("aria-current", "true"); }
      return el("li", {}, n);
    })));
  }
  function drawBar() {
    if (!bar) return;
    const w = here(), t = R.trailOf(w.id), page = R.PAGES;
    if (rel === page.study.path) extra = [{ text: page.study.label }];
    if (rel === page.notebook.path) extra = [{ text: page.study.label, href: url(page.study.path) }, { text: page.notebook.label }];
    const kids = [crumbs(w)];
    if (t.length) {
      kids.push(tabs(t[0].items, t[1] && t[1].id, "Các phần của " + t[0].title, "tn-tabs-1"));
      if (t[1] && t[1].items) kids.push(tabs(t[1].items, t[2] && t[2].id, "Các phần của " + t[1].label, "tn-tabs-2"));
    }
    bar.replaceChildren(el("div", { class: "tn-bar-in" }, kids.filter(Boolean)));
    bar.querySelectorAll(".tn-tab.is-on").forEach((n) => { const ul = n.closest("ul"); ul.scrollLeft = n.offsetLeft - (ul.clientWidth - n.offsetWidth) / 2; });
  }

  /** Tô mục đang mở theo đường dẫn trong header và menu điện thoại. */
  function mark(scope) {
    const w = here(), ids = R.trailOf(w.id).map((x) => x.id);
    scope.querySelectorAll("[data-id]").forEach((n) => {
      const i = ids.indexOf(n.dataset.id);
      if (i < 0) n.removeAttribute("aria-current"); else n.setAttribute("aria-current", i === ids.length - 1 && !w.leaf ? "page" : "true");
    });
    scope.querySelectorAll(".tn-top[data-group]").forEach((n) => n.classList.toggle("is-on", n.dataset.group === ids[0]));
  }

  // ---------------------------------------------------------------- thanh dưới cùng trên điện thoại
  function bottomBar() {
    const w = here();
    const btn = (ic, text, href, attrs) => el("a", { href, ...attrs }, icon(ic), el("span", {}, text));
    const kids = LANDING
      ? [btn("home", "Trang chủ", "#top"), btn("courses", "Khóa học", "#khoa-hoc", { "data-open-picker": true, class: "is-main" }),
        btn("play", "Học tiếp", resume ? resume.href : "#", { "data-tn-resume": true }),
        btn("chat", "Tư vấn", "#lien-he", { "data-consult": true, target: "_blank", rel: "noopener" })]
      : [btn("home", "Trang chủ", url(R.PAGES.home.path)), btn("courses", "Khóa học", url(R.PAGES.home.path) + "#khoa-hoc", { "data-open-picker": true }),
        resume ? btn("play", "Học tiếp", resume.href, { "data-tn-resume": true }) : identityKnown() ? null : btn("play", "Việc học", url(R.PAGES.study.path)),
        identityKnown() ? btn("chart", "Kết quả", url(R.PAGES.study.path)) : null];
    const n = el("nav", { class: "tn-bottom", "aria-label": "Điều hướng nhanh" }, kids.filter(Boolean));
    n.querySelectorAll("[data-tn-resume]").forEach((a) => { a.hidden = !resume; });
    if (!w.id && !LANDING) n.querySelector("a:nth-child(3)").setAttribute("aria-current", "page");
    return n;
  }

  // ---------------------------------------------------------------- trang danh sách: nhớ bộ lọc và vị trí cuộn
  /*
   * Bộ lọc: listState(khóa) → { get(), set(giá trị) }, sống trong thẻ trình duyệt.
   * Vị trí cuộn: tự lưu khi học sinh bấm một liên kết trong danh sách, tự trả lại khi quay về bằng bất kỳ đường nào
   * (nút Danh sách, breadcrumb, Back). Mỗi lần lưu chỉ dùng một lần. Danh sách vẽ bằng JavaScript nên đợi trang đủ cao rồi mới cuộn.
   */
  const store = {
    get(k) { try { return JSON.parse(sessionStorage.getItem("tn-list:" + k)); } catch (e) { return null; } },
    set(k, v) { try { if (v == null) sessionStorage.removeItem("tn-list:" + k); else sessionStorage.setItem("tn-list:" + k, JSON.stringify(v)); } catch (e) { /* bỏ qua: chỉ mất vị trí */ } }
  };
  const OWN_SCROLL = /^(luyen-nghe|ielts\/writing)\//;          // hai khóa này đã tự nhớ vị trí cuộn
  const scrollKey = () => { const w = here(); return w.list && !OWN_SCROLL.test(rel) ? "y:" + w.id : ""; };
  function restoreScroll() {
    const k = scrollKey(), y = k && store.get(k);
    if (!k) return;
    store.set(k, null);
    if (!y || location.hash.length > 1) return;
    const until = Date.now() + 4000;
    let stop = false;
    const off = () => { stop = true; };
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach((t) => addEventListener(t, off, { once: true, passive: true }));
    (function tick() {
      if (stop || Date.now() > until || scrollKey() !== k) return;
      if (document.documentElement.scrollHeight - innerHeight >= y && !document.body.classList.contains("toeic-focus")) { scrollTo({ top: y, behavior: "instant" }); return; }
      setTimeout(tick, 60);
    })();
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[href]"), k = a && scrollKey();
    if (k) store.set(k, a.closest("main") && scrollY > 0 ? Math.round(scrollY) : null);   // đi bằng menu thì lần sau mở từ đầu danh sách
  }, true);

  // ---------------------------------------------------------------- khởi động
  document.addEventListener("click", (e) => {
    const t = e.target.closest && e.target.closest("[data-open-picker]");
    if (!t || e.ctrlKey || e.metaKey || e.shiftKey || typeof HTMLDialogElement !== "function") return;   // trình duyệt cũ: đi theo liên kết #khoa-hoc
    e.preventDefault();
    closeMenus();
    picker.open();
  });
  if (bar) header.after(bar);
  drawBar();
  mark(header);
  addEventListener("hashchange", () => { if (LANDING) return; extra = null; drawBar(); mark(header); restoreScroll(); });
  document.body.classList.add("tn-has-bottom");
  document.addEventListener("DOMContentLoaded", () => {
    document.body.append(bottomBar());
    document.querySelectorAll("[data-current-year]").forEach((n) => { n.textContent = String(new Date().getFullYear()); });
    restoreScroll();
  });
  // Bàn phím ảo đang mở: cất thanh dưới để không che ô nhập
  const typing = (n) => !!n && n.matches && n.matches("textarea, select, input:not([type=radio]):not([type=checkbox]):not([type=button]):not([type=range])");
  document.addEventListener("focusin", (e) => document.body.classList.toggle("tn-typing", typing(e.target)));
  document.addEventListener("focusout", () => document.body.classList.remove("tn-typing"));

  window.TTBNav = {
    url, icon, el, itemLink, registry: R,
    openPicker: () => picker.open(),
    hasDraft, identityKnown,
    /** Trang chủ gọi sau khi biết chắc người học. null = không có bài dở. */
    setResume(r) {
      resume = r;
      document.querySelectorAll("[data-tn-resume]").forEach((a) => { a.hidden = !r; if (r) a.href = r.href; });
    },
    /** Đổi phần cuối breadcrumb cho tới lần đổi hash sau: [{ text, href }] */
    setCrumbs(items) { extra = items; drawBar(); },
    /** Ghi chú nhỏ trên tab, ví dụ số bài đã làm của một cấp độ. */
    note(id, text) { if (notes.get(id) !== text) { notes.set(id, text); drawBar(); } },
    listState: (key) => ({ get: () => store.get("f:" + key), set: (v) => store.set("f:" + key, v) })
  };
})();
