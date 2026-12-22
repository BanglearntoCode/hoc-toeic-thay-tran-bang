/* Tiện ích dùng chung cho mọi trang */
(function () {
  "use strict";

  const STATUS = {
    open: { label: "Đang mở", cls: "badge-open" },
    coming: { label: "Sắp mở", cls: "badge-coming" },
    done: { label: "Đã hoàn thành", cls: "badge-done" },
    updating: { label: "Đang cập nhật", cls: "badge-coming" }
  };

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "html") node.innerHTML = v; // chỉ dùng với chuỗi do mình viết
      else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  function statusBadge(status) {
    const s = STATUS[status] || STATUS.coming;
    return el("span", { class: "badge " + s.cls }, s.label);
  }

  function findTopic(id) {
    return (window.GRAMMAR_TOPICS || []).find((t) => t.id === id) || null;
  }

  function canStart(topic) {
    return !!topic && topic.status === "open" && !!topic.dataFile;
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src + (src.includes("?") ? "&" : "?") + "v=" + Date.now();
      s.onload = resolve;
      s.onerror = () => reject(new Error("Không tải được " + src));
      document.head.appendChild(s);
    });
  }

  let toastTimer;
  function toast(msg) {
    let t = document.querySelector(".toast");
    if (!t) { t = el("div", { class: "toast", role: "status", "aria-live": "polite" }); document.body.append(t); }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  /** Chạm nhanh hai lần vào nút của hộp thoại: hộp thoại đóng ở lần đầu, bỏ lần thứ hai để không bấm nhầm thứ nằm phía sau. */
  function dropSecondTap(e) {
    if (!e || !e.detail) return;   // bấm bằng bàn phím
    const drop = (x) => { if (!x.target.closest("dialog, .modal") && Math.hypot(x.clientX - e.clientX, x.clientY - e.clientY) < 30) { x.preventDefault(); x.stopPropagation(); } };
    document.addEventListener("click", drop, true);
    setTimeout(() => document.removeEventListener("click", drop, true), 400);
  }
  function modal({ title, body, confirmText = "Đồng ý", cancelText = "Hủy" }) {
    return new Promise((resolve) => {
      const opener = document.activeElement, openedAt = Date.now();
      const close = (val) => {
        backdrop.remove();
        document.removeEventListener("keydown", onKey);
        // Trả focus về nút đã mở hộp thoại (nếu nút còn trên trang) để người dùng bàn phím không bị rơi về đầu trang.
        if (opener && opener !== document.body && opener.isConnected) opener.focus({ preventScroll: true });
        resolve(val);
      };
      const onKey = (e) => {
        if (e.key === "Escape") return close(false);
        if (e.key !== "Tab") return;
        const f = [...backdrop.querySelectorAll("a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex='0']")].filter((x) => x.getClientRects().length);
        const first = f[0], last = f[f.length - 1], at = document.activeElement;
        if (!backdrop.contains(at) || (e.shiftKey ? at === first : at === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      };
      const okBtn = el("button", { class: "btn", onclick: (e) => { dropSecondTap(e); close(true); } }, confirmText);
      const backdrop = el("div", { class: "modal-backdrop", // Lần bấm thứ hai của cú nhấp đúp vào nút mở rơi trúng nền: không coi là bấm ra ngoài để đóng.
        onclick: (e) => { if (e.target === backdrop && Date.now() - openedAt > 400) close(false); } },
        el("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": title },
          el("h3", {}, title),
          body,
          el("div", { class: "btn-row", style: "justify-content:flex-end;margin-top:16px" },
            cancelText ? el("button", { class: "btn btn-ghost", onclick: (e) => { dropSecondTap(e); close(false); } }, cancelText) : null,
            okBtn
          )
        )
      );
      document.addEventListener("keydown", onKey);
      document.body.append(backdrop);
      okBtn.focus();
    });
  }

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function storageAvailable() {
    try { localStorage.setItem("__t", "1"); localStorage.removeItem("__t"); return true; }
    catch (e) { return false; }
  }

  // ================= QUẢN LÝ NHIỀU KHÓA HỌC =================
  // Đọc từ SITE_CONFIG.COURSES (assets/js/config.js). Không viết cứng tên khóa, số buổi hay đường dẫn dữ liệu.
  const Courses = (function () {
    const CFG = window.SITE_CONFIG || {};
    const MAP = CFG.COURSES || {};
    const KEY_RE = /^[a-z0-9_-]{1,40}$/i;

    /** Cấu hình một khóa theo mã (grammar, tenses...). Chỉ nhận khóa đã khai báo. */
    function get(key) {
      key = String(key || "");
      if (!KEY_RE.test(key) || !Object.prototype.hasOwnProperty.call(MAP, key)) return null;
      return Object.assign({ KEY: key }, MAP[key]);
    }
    /** Tìm khóa theo mã khóa phía máy chủ (KHOA_...). */
    function byId(id) {
      return Object.keys(MAP).map(get).find((c) => c && c.ID === id) || null;
    }
    /** Danh sách khóa theo đúng thứ tự khai báo. */
    function list() { return Object.keys(MAP).map(get).filter(Boolean); }
    function defaultKey() { return get(CFG.DEFAULT_COURSE) ? CFG.DEFAULT_COURSE : (Object.keys(MAP)[0] || ""); }
    /**
     * Loại khóa: "lessons" (theo buổi – grammar, tenses; mặc định khi không khai báo TYPE)
     * hoặc "parts" (theo Part – toeic). Chỉ khóa "lessons" dùng danh_sach_buoi.json và bai-tap.html.
     */
    function typeOf(course) { return course && course.TYPE === "parts" ? "parts" : "lessons"; }
    function isLessonCourse(course) { return !!course && typeOf(course) === "lessons"; }

    /**
     * Xác định khóa học hiện tại:
     *  1. ?course=<mã> trên URL (bai-tap.html?course=tenses#B01)
     *  2. <body data-course="..."> của trang danh sách buổi (grammar.html, tenses.html)
     *  3. Khóa mặc định (đường dẫn cũ bai-tap.html#B01, bai-tap.html?buoi=B01)
     * Mã khóa có trên URL nhưng không hợp lệ → { ok:false }, KHÔNG tự chuyển sang khóa khác.
     */
    function resolve() {
      const params = new URLSearchParams(location.search);
      if (params.has("course")) {
        const requested = (params.get("course") || "").trim();
        const c = get(requested);
        return c ? { ok: true, key: c.KEY, course: c, source: "url" } : { ok: false, requested };
      }
      const pageKey = document.body && document.body.getAttribute("data-course");
      if (pageKey) {
        const c = get(pageKey);
        return c ? { ok: true, key: c.KEY, course: c, source: "page" } : { ok: false, requested: pageKey };
      }
      const c = get(defaultKey());
      return c ? { ok: true, key: c.KEY, course: c, source: "default" } : { ok: false, requested: "" };
    }

    /** Đường dẫn làm bài của một buổi: bai-tap.html?course=tenses#B01 */
    function lessonUrl(courseKey, lessonId) {
      return "bai-tap.html?course=" + encodeURIComponent(courseKey) + "#" + encodeURIComponent(lessonId);
    }
    /** Đường dẫn về trang danh sách buổi của khóa. */
    function listUrl(courseKey) {
      const c = get(courseKey);
      return (c && c.PAGE) || "index.html";
    }

    /** Dựng lại thanh điều hướng từ cấu hình: Trang chủ + một mục cho mỗi khóa. */
    function renderNav(activeKey) {
      document.querySelectorAll("nav.nav[data-auto-nav]").forEach((nav) => {
        const home = nav.getAttribute("data-home-active") != null;
        nav.innerHTML = "";
        nav.append(el("a", { href: "index.html", class: home ? "active" : null, "aria-current": home ? "page" : null }, "Trang chủ"));
        list().forEach((c) => {
          if (!c.PAGE) return;
          const on = c.KEY === activeKey;
          nav.append(el("a", { href: c.PAGE, class: on ? "active" : null, "aria-current": on ? "page" : null, "data-course": c.KEY }, c.NAV_LABEL || c.TITLE));
        });
      });
    }

    return { get, byId, list, defaultKey, resolve, lessonUrl, listUrl, renderNav, typeOf, isLessonCourse };
  })();

  window.App = Object.assign(window.App || {}, { el, statusBadge, findTopic, canStart, loadScript, toast, modal, uid, storageAvailable, STATUS, Courses });
})();
