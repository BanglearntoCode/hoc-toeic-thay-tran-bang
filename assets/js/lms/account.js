/*
 * MENU TÀI KHOẢN DÙNG CHUNG: nút "Đăng nhập" khi chưa đăng nhập; ảnh, tên và menu khi đã đăng nhập.
 * ----------------------------------------------------------------------------------------------------------------
 *  - Trạng thái lấy từ Supabase Auth qua client.js (window.LMS). Cả trang chỉ có một Supabase Client, tệp này không tạo thêm.
 *  - Trang học: gate.js nạp tệp này trước khi dựng trang nên menu đúng ngay từ lần vẽ đầu.
 *    Trang chủ: công khai, chỉ tải thư viện Supabase khi máy có phiên đăng nhập (hoặc khi tab khác vừa đăng nhập).
 *  - Vai trò lấy từ hàm me() trên máy chủ. Menu chỉ để dẫn đường; quyền thật do RLS và các hàm trên máy chủ quyết định.
 *  - Giao diện: assets/css/account.css, mọi lớp có tiền tố .ta-.
 */
(function () {
  "use strict";
  if (window.TTBAccount) return;
  const C = window.LMS_CONFIG, src = document.currentScript.src, V = new URL(src).search;
  const ROOT = window.LMS_ROOT || (window.LMS_ROOT = new URL("../../../", src).href);
  const KEY = "lms-auth";

  // phase: wait (đang khôi phục phiên), out (chưa đăng nhập), in (đã đăng nhập). perm: load, ok, fail (hồ sơ và quyền từ máy chủ).
  const st = { phase: "wait", user: null, me: null, perm: "load" };
  let wrap = null, open = false, drawn = "", sdk = null, attached = false;

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (v == null || v === false) return; if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v); });
    n.append(...kids.flat().filter((x) => x != null && x !== false));
    return n;
  }
  function stored() { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && s.user ? s : null; } catch (e) { return null; } }

  // ---------------------------------------------------------------- nguồn trạng thái
  function load(rel) { return new Promise((ok, no) => { const s = document.createElement("script"); s.src = new URL(rel, ROOT).href; s.onload = ok; s.onerror = () => { s.remove(); no(new Error("Không tải được " + rel)); }; document.head.append(s); }); }
  function client() {
    if (window.LMS) return Promise.resolve();
    if (!sdk) sdk = (window.supabase ? Promise.resolve() : load("assets/vendor/supabase-js-2.121.0.js")).then(() => load("assets/js/lms/client.js" + V)).catch((e) => { sdk = null; throw e; });
    return sdk;
  }
  function start() {
    if (window.LMS) {
      if (LMS.user) { st.phase = "in"; st.user = LMS.user; }
      if (LMS.me) { st.me = LMS.me; st.perm = "ok"; }
      return attach();
    }
    const s = stored(), back = /[?&]code=/.test(location.search);           // back: Google trả về thẳng trang chủ
    if (!s && !back) { st.phase = "out"; return paint(); }
    if (s && s.expires_at * 1000 > Date.now()) { st.phase = "in"; st.user = s.user; }
    else setTimeout(() => { if (st.phase !== "wait") return; const x = stored(); st.phase = x ? "in" : "out"; st.user = x && x.user; st.perm = "fail"; paint(); }, 4000);   // mạng quá chậm: hiện theo phiên đã lưu
    paint();
    client().then(attach, () => { const x = stored(); st.phase = x ? "in" : "out"; st.user = x && x.user; st.perm = "fail"; paint(); });
  }
  function attach() {
    if (!attached) { attached = true; LMS.onAuth(changed); }
    paint();
    if (!LMS.me) LMS.resync();
  }
  /** Mọi thay đổi phiên, ở tab này hay tab khác: SIGNED_IN, SIGNED_OUT, TOKEN_REFRESHED, USER_UPDATED, INITIAL_SESSION, quay lại bằng Back. */
  function changed(ev, user) {
    const same = !!user && !!st.user && user.id === st.user.id;
    if (!user) { st.phase = "out"; st.user = st.me = null; st.perm = "load"; toggle(false); }
    else {
      st.phase = "in"; st.user = user;
      if (!same) { st.me = null; st.perm = "load"; toggle(false); }
      if (!st.me || ev === "USER_UPDATED" || ev === "RESTORE") permissions();
    }
    paint();
  }
  let asking = "";
  function permissions() {
    const id = st.user.id;
    if (asking === id || !window.LMS) return;
    asking = id;
    if (st.perm === "fail") { st.perm = "load"; paint(); }
    LMS.loadMe().then((me) => {
      if (!st.user || st.user.id !== id) return;
      if (!me) return LMS.sb.auth.signOut({ scope: "local" });               // tài khoản không còn trên máy chủ
      st.me = me; st.perm = "ok";
      if (!LMS.on && (!LMS.me || LMS.me.id !== id)) { LMS.me = me; LMS.staff = !!(me.admin || me.teacher); }
    }).catch(() => { if (st.user && st.user.id === id && !st.me) st.perm = "fail"; }).finally(() => { asking = ""; paint(); if (st.user && !st.me && st.user.id !== id) permissions(); });
  }
  function retry() { if (st.phase !== "in" || st.perm !== "fail") return; client().then(() => { attach(); if (st.phase === "in" && !st.me) permissions(); }, () => {}); }

  // ---------------------------------------------------------------- nội dung menu
  function display() {
    const u = st.user, me = st.me, m = u.user_metadata || {};
    let name = me && ((me.student && me.student.name) || (me.teacher && me.teacher.name) || me.name);
    // Tên trong lớp có thể khác tên Google: nhớ trong thẻ này để trang sau không đổi chữ khi quyền vừa tải xong
    try {
      if (name) sessionStorage.setItem("lms-name", JSON.stringify([u.id, name]));
      else { const c = JSON.parse(sessionStorage.getItem("lms-name")); if (c && c[0] === u.id) name = c[1]; }
    } catch (e) { /* bỏ qua */ }
    name = String(name || m.full_name || m.name || u.email || "Tài khoản").trim();
    const pic = m.avatar_url || m.picture;
    return { name, email: u.email || "", pic: /^https:\/\//.test(pic || "") ? pic : "" };
  }
  /** Trạng thái gọn cho các phần khác của trang: wait, out, load, fail, mfa, admin, teacher, locked, new (chưa nhập mã), student. */
  function role() {
    const me = st.me;
    if (st.phase !== "in") return st.phase;
    if (!me) return st.perm === "fail" ? "fail" : "load";
    if (me.needs_mfa) return "mfa";
    if (me.admin) return "admin";
    if (me.teacher) return "teacher";
    if (me.status === "locked" || (me.student && me.student.status !== "active")) return "locked";
    return me.student && me.student.active ? "student" : "new";
  }
  let told = "";
  /** Báo cho nút chính, danh mục khóa ở trang chủ… mỗi khi tài khoản hoặc quyền đổi. */
  function tell() {
    const now = role() + "|" + (st.user ? st.user.id : "");
    if (now === told) return;
    told = now; document.dispatchEvent(new CustomEvent("ttb:account", { detail: state() }));
  }
  const state = () => ({ role: C && C.ENABLED ? role() : "off", id: st.user ? st.user.id : null });
  /** [vai trò, [[chữ, đường dẫn, nổi bật]], ghi chú] */
  function menu() {
    const me = st.me, S = "hoc-tap.html", Q = "quan-ly.html";
    if (!me) return ["", [], st.perm === "fail" ? "Chưa tải được thông tin tài khoản vì mất kết nối. Em vẫn đang đăng nhập." : "Đang tải thông tin tài khoản…"];
    if (me.needs_mfa) return ["Quản trị viên", [["Nhập mã xác thực để vào quản trị", Q, true]], ""];
    if (me.admin) return ["Quản trị viên", [["Trang quản trị", Q, true], ["Quản lý lớp học", Q + "#lop"], ["Quản lý học sinh", Q + "#hoc-sinh"], ["Quản lý kết quả học tập", Q + "#bai-nop"], ["Thông tin tài khoản", Q + "#tai-khoan"]], ""];
    if (me.teacher) return ["Giáo viên", [["Quản lý lớp học được phân công", Q + "#lop", true], ["Thông tin tài khoản", Q + "#tai-khoan"]], ""];
    if (me.status === "locked" || (me.student && me.student.status !== "active")) return ["", [], "Tài khoản đang bị khóa. Em liên hệ thầy để được mở lại."];
    if (!me.student || !me.student.active) return ["Chưa kích hoạt", [["Nhập mã học sinh", S, true]], "Em đã đăng nhập. Nhập mã thầy gửi để mở khóa học."];
    return ["Học sinh", [["Học tập", S + "#tong-quan"], ["Kết quả", S + "#ket-qua"], ["Tài khoản", S + "#tai-khoan"]], ""];
  }

  // ---------------------------------------------------------------- vẽ
  function avatar(d, big) {
    const w = d.name.split(/\s+/), box = el("span", { class: "ta-ava" + (big ? " ta-ava-big" : ""), "aria-hidden": "true" }, ((w.length > 1 ? w[0][0] : "") + w[w.length - 1][0]).toUpperCase());
    if (d.pic) { const i = el("img", { src: d.pic, alt: "", referrerpolicy: "no-referrer", decoding: "async" }); i.addEventListener("error", () => i.remove()); box.append(i); }
    return box;
  }
  function caret() {
    const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ta-caret"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", "M6 9l6 6 6-6"); s.append(p); return s;
  }
  function paint() {
    if (!wrap) return;
    tell();
    const d = st.phase === "in" ? display() : null, m = d && menu(), sig = JSON.stringify([st.phase, d, m]);
    if (sig === drawn) return;
    const active = wrap.contains(document.activeElement) ? document.activeElement.className : "";
    drawn = sig; wrap.dataset.state = st.phase;
    if (st.phase === "wait") return wrap.replaceChildren(el("span", { class: "ta-wait", role: "status" }, el("span", { class: "ta-sr" }, "Đang kiểm tra đăng nhập")));
    if (st.phase === "out") return wrap.replaceChildren(el("a", { class: "ta-login", href: ROOT + "dang-nhap.html", onclick: (e) => { if (window.LMS && LMS.on && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); LMS.login(); } } }, "Đăng nhập"));
    const todo = st.me && !st.me.needs_mfa && m[0] === "Chưa kích hoạt";
    wrap.replaceChildren(
      el("button", { type: "button", class: "ta-btn", "aria-expanded": String(open), "aria-controls": "ta-panel", "aria-label": "Tài khoản: " + d.name + (todo ? ", chưa kích hoạt" : ""), title: d.name, onclick: () => toggle(!open) }, avatar(d), todo ? el("i", { class: "ta-dot" }) : null, el("span", { class: "ta-name" }, d.name), caret()),
      el("div", { class: "ta-panel", id: "ta-panel", hidden: !open },
        el("div", { class: "ta-head" }, avatar(d, true), el("div", { class: "ta-who" }, el("b", {}, d.name), d.email && d.email !== d.name ? el("small", {}, d.email) : null, m[0] ? el("span", { class: "ta-role" }, m[0]) : null)),
        m[2] ? el("p", { class: "ta-note", role: "status" }, m[2]) : null,
        m[1].length ? el("ul", { class: "ta-list" }, m[1].map((x) => el("li", {}, el("a", { class: "ta-item" + (x[2] ? " is-main" : ""), href: ROOT + x[1] }, x[0])))) : null,
        st.perm === "fail" && !st.me ? el("button", { type: "button", class: "ta-item", onclick: retry }, "Thử lại") : null,
        el("button", { type: "button", class: "ta-item ta-out", onclick: logout }, "Đăng xuất")));
    if (open) place(wrap.querySelector(".ta-panel"));
    if (active) { const n = wrap.querySelector("." + active.split(" ")[0]); if (n) n.focus({ preventScroll: true }); }
  }
  function toggle(on, focus) {
    if (open === on || !wrap) return;
    open = on;
    const b = wrap.querySelector(".ta-btn"), p = wrap.querySelector(".ta-panel");
    if (!b) return;
    b.setAttribute("aria-expanded", String(on)); p.hidden = !on;
    if (on) { place(p); retry(); }
    if (!on && focus) b.focus();
  }
  /** Nút không nằm sát mép phải (điện thoại có thêm nút menu): đẩy khung menu vào trong màn hình. */
  function place(p) { p.style.right = ""; const w = document.documentElement.clientWidth, r = p.getBoundingClientRect(); if (r.left < 12) p.style.right = Math.max(r.left - 12, r.right + 12 - w) + "px"; }
  async function logout(e) {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Đang đăng xuất…";
    try { await client(); await LMS.logout(); } catch (x) { try { localStorage.removeItem(KEY); } catch (y) { /* bỏ qua */ } }
    // Trang chủ xem được khi chưa đăng nhập nên ở lại; các trang khác đều cần đăng nhập
    if (document.querySelector('[data-tn="landing"]')) location.reload(); else location.href = ROOT + "dang-nhap.html";
  }

  // ---------------------------------------------------------------- bàn phím, bấm ra ngoài, tab khác
  function onKey(e) {
    if (!open) { if (e.key === "ArrowDown" && e.target.closest && e.target.closest(".ta-btn")) { e.preventDefault(); toggle(true); const f = wrap.querySelector(".ta-item"); if (f) f.focus(); } return; }
    if (e.key === "Escape") { e.stopPropagation(); return toggle(false, wrap.contains(document.activeElement)); }
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !wrap.contains(document.activeElement)) return;
    e.preventDefault();
    const list = [...wrap.querySelectorAll(".ta-item")], i = list.indexOf(document.activeElement);
    if (e.key === "ArrowUp" && i <= 0) return wrap.querySelector(".ta-btn").focus();
    (list[e.key === "ArrowDown" ? i + 1 : i - 1] || list[list.length - 1]).focus();
  }
  const outside = (e) => { if (open && !wrap.contains(e.target)) toggle(false); };
  const onStorage = (e) => { if (!window.LMS && (e.key === KEY || e.key === null)) start(); };   // trang chủ chưa tải thư viện: tab khác vừa đăng nhập
  const onShow = (e) => { if (!e.persisted) return; toggle(false); if (!window.LMS) start(); };

  window.TTBAccount = {
    state, retry, client,
    /** Vẽ lại các phần phụ thuộc quyền khi quay lại trang, dù tài khoản không đổi. */
    refresh() { told = ""; tell(); },
    /** Đặt menu vào một chỗ trong trang. Gọi lại khi trang vẽ lại header: menu được chuyển sang chỗ mới, giữ nguyên trạng thái. */
    mount(host) {
      if (!C || !C.ENABLED) return;
      const first = !wrap;
      if (first) wrap = el("div", { class: "ta", onclick: (e) => { if (e.target.closest("a.ta-item")) toggle(false); } });
      host.append(wrap);
      if (!first) return;
      document.addEventListener("keydown", onKey, true);
      document.addEventListener("pointerdown", outside);
      document.addEventListener("focusin", outside);
      addEventListener("storage", onStorage);
      addEventListener("pageshow", onShow);
      addEventListener("online", retry);
      addEventListener("resize", () => { if (open) place(wrap.querySelector(".ta-panel")); });
      start();
    }
  };
})();
