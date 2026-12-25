/*
 * TRANG CHỦ: danh mục "Chọn khóa học" và hai nút ở đầu trang. Tên, mô tả, đường dẫn lấy từ assets/js/course-registry.js.
 * Nạp ngay sau danh mục, chạy trước lần vẽ đầu nên không giật; không có JavaScript thì các thẻ viết sẵn trong index.html vẫn dùng được.
 *  - Nút của từng thẻ theo tài khoản: khách "Đăng nhập để học", học sinh có quyền "Vào học", chưa có quyền "Nhận tư vấn".
 *    Quyền do máy chủ trả về (LMS.access). Đây chỉ là lối đi: trang khóa học và máy chủ tự kiểm tra lại.
 *  - "Xem nội dung" mở một khung ngay dưới hàng thẻ, mỗi lúc một khóa. Liên kết #khoa-<mã> mở đúng khung đó.
 */
(function () {
  "use strict";
  const T = window.TTBNav;
  if (!T) return;
  const { el, icon, registry: R, url } = T, A = window.TTBAccount;
  const grid = document.querySelector("[data-catalog]"), hero = document.querySelector("[data-hero-cta]");
  const consult = document.querySelector("[data-consult]").href;
  const leafs = (x) => (x.items ? x.items.flatMap(leafs) : [x]);
  const last = (id) => R.trailOf(id).slice(-1)[0];

  let role = A ? A.state().role : "off", uid = A ? A.state().id : null, access = null, failed = false, shown = "", asked = 0;

  // ---------------------------------------------------------------- quyền học
  const course = (x) => access && access.courses.find((c) => c.id === x.course);
  /** Học sinh mở được mục này không. Người khác (khách, giáo viên) luôn có liên kết: trang khóa học tự xử lý. */
  function can(item, entry) {
    if (role !== "student") return true;
    const c = course(entry);
    if (!c) return false;
    if (item.id === "vao10-cd") return c.practice;
    if (item.id === "vao10-de") return c.exams > 0 || c.mods.length > 0;
    const mods = leafs(item).map((x) => x.mod).filter(Boolean);
    return mods.length ? mods.some((m) => c.mods.some((k) => k.id === m)) : true;
  }
  /** Khóa chỉ mở một học phần: vào thẳng học phần đó. */
  function entryPath(x) {
    const c = course(x);
    if (c && x.course !== "vao10" && c.mods.length === 1) { const it = x.detail.flatMap((id) => leafs(last(id))).find((i) => i.mod === c.mods[0].id); if (it) return it.path; }
    return x.path;
  }
  function action(x) {
    const go = (text, href, cls, out) => el("a", { class: "cc-go btn " + (cls || "btn-primary"), href, "aria-label": `${text}: ${x.title}`, target: out ? "_blank" : null, rel: out ? "noopener" : null }, text);
    if (role === "out") return go("Đăng nhập để học", url(x.path));
    if (role === "new") return go("Nhập mã học sinh", url("hoc-tap.html"));
    if (role === "admin" || role === "teacher" || role === "mfa") return go("Mở khóa học", url(x.path));
    if (role === "locked") return go("Liên hệ thầy", consult, "btn-outline", true);
    if (role === "fail" || failed) return el("button", { type: "button", class: "cc-go btn btn-outline", onclick: () => { if (role === "fail") A.retry(); else load(); } }, "Thử lại");
    if (role === "student" && !access || role === "wait" || role === "load") return el("span", { class: "cc-go btn cc-wait", role: "status" }, el("span", { class: "visually-hidden" }, "Đang tải quyền học"));
    if (role === "student" && !course(x)) return go("Nhận tư vấn", consult, "btn-outline", true);
    return go("Vào học", url(entryPath(x)));
  }

  // ---------------------------------------------------------------- thẻ và khung nội dung
  const chip = (x, entry) => el("li", {}, x.soon ? el("span", { class: "cc-chip is-soon" }, x.label, el("small", {}, "Sắp ra mắt"))
    : can(x, entry) ? el("a", { class: "cc-chip", href: url(x.path) }, x.label, x.name ? el("small", {}, x.name) : null)
      : el("span", { class: "cc-chip is-off" }, x.label, x.name ? el("small", {}, x.name) : null));
  function panel(x) {
    const list = x.detail.map(last), groups = list.filter((i) => i.items), single = list.filter((i) => !i.items);
    return el("section", { class: "cc-panel", id: "noi-dung-" + x.id, "aria-label": "Nội dung " + x.title },
      el("div", { class: "cc-panel-head" }, el("h4", {}, "Nội dung " + x.title), el("button", { type: "button", class: "cc-close", "aria-label": "Đóng nội dung " + x.title, onclick: () => show("", true) }, icon("close"))),
      groups.map((g) => el("div", { class: "cc-skill" }, can(g, x) ? el("a", { class: "cc-skill-name", href: url(g.path) }, g.label) : el("span", { class: "cc-skill-name" }, g.label), el("ul", {}, g.items.map((i) => chip(i, x))))),
      single.length ? el("ul", {}, single.map((i) => chip(i, x))) : null,
      x.id === "grammar" || x.id === "tenses" ? el("p", { class: "cc-note" }, "Mỗi bài có ba phần: trắc nghiệm, tự điền đáp án và dịch Việt – Anh.") : null);
  }
  const card = (x) => el("article", { class: "cc", id: "khoa-" + x.id, "data-id": x.id },
    el("div", { class: "cc-head" }, icon(x.icon), el("h3", {}, x.title)), el("p", { class: "cc-desc" }, x.desc), el("p", { class: "cc-sub" }, x.sub),
    el("div", { class: "cc-foot" }, el("button", { type: "button", class: "cc-more", "aria-expanded": "false", "aria-controls": "noi-dung-" + x.id, onclick: () => show(shown === x.id ? "" : x.id) }, "Xem nội dung", icon("caret")), action(x)));

  /** Mở khung của một khóa, đóng khung khóa khác. */
  function show(id, focus) {
    const old = shown; shown = id;
    grid.querySelectorAll(".cc-panel").forEach((n) => n.remove());
    grid.querySelectorAll(".cc").forEach((n) => {
      const on = n.dataset.id === id, b = n.querySelector(".cc-more");
      n.classList.toggle("is-open", on); b.setAttribute("aria-expanded", String(on)); b.firstChild.textContent = on ? "Ẩn nội dung" : "Xem nội dung";
      if (on) n.after(panel(R.ENTRIES.find((x) => x.id === id)));
    });
    if (focus && old) grid.querySelector(`#khoa-${old} .cc-more`).focus();
  }
  function paint() {
    R.ENTRIES.forEach((x) => { const n = document.getElementById("khoa-" + x.id).querySelector(".cc-go"), had = n === document.activeElement, b = action(x); n.replaceWith(b); if (had) b.focus(); });
    if (shown) show(shown);
    paintHero();
  }
  function paintHero() {
    const [main, second] = hero.children, x = T.ctaOf(role), guest = !x || x.href === "#khoa-hoc";
    main.classList.toggle("is-wait", !x);
    if (x) { main.textContent = x.text; main.href = x.href; }
    if (guest && x) { second.textContent = "Đăng ký tư vấn"; second.href = consult; second.target = "_blank"; }
    else { second.textContent = "Xem khóa học"; second.href = "#khoa-hoc"; second.removeAttribute("target"); }
  }

  // ---------------------------------------------------------------- theo tài khoản
  /** Hỏi máy chủ khóa nào đang mở. Câu trả lời của tài khoản trước hoặc của lần hỏi cũ bị bỏ. */
  function load() {
    const n = ++asked, me = uid;
    failed = false; paint();
    A.client().then(() => LMS.access()).then((d) => { if (n !== asked || d.uid !== me) return; access = d; paint(); }, () => { if (n !== asked) return; failed = !access; paint(); });
  }
  function changed(e) {
    const same = e.detail.id === uid && e.detail.role === role;
    role = e.detail.role; uid = e.detail.id;
    if (!same) { asked++; access = null; failed = false; }
    if (role === "student") load(); else paint();
    resume();
  }
  document.addEventListener("ttb:account", changed);
  addEventListener("pageshow", (e) => { if (e.persisted && role === "student") load(); });
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => { if (document.hidden) hiddenAt = Date.now(); else if (role === "student" && Date.now() - hiddenAt > 30000) load(); });

  // ---------------------------------------------------------------- liên kết #khoa-<mã>
  function fromHash(h) { const x = R.ENTRIES.find((e) => "#khoa-" + e.id === h); if (x) { show(x.id); document.getElementById("khoa-" + x.id).scrollIntoView(); } }
  addEventListener("hashchange", () => fromHash(location.hash));
  document.addEventListener("click", (e) => { const a = e.target.closest && e.target.closest('a[href^="#khoa-"]'); if (a && a.getAttribute("href") === location.hash) fromHash(location.hash); });

  // Máy có bài đang làm dở nhưng chưa biết của ai: chỉ mời mở trang chọn người học, không nêu tên hay tên bài.
  // Khu này nằm sau danh mục nên phải chờ trang đọc xong.
  let box = null;
  function resume() { if (box) box.hidden = !(box.dataset.ready && (role === "off" || role === "student")); }
  document.addEventListener("DOMContentLoaded", () => {
    if (!T.hasDraft()) return;
    box = document.querySelector("[data-resume]");
    box.querySelector("[data-resume-body]").replaceChildren(el("a", { class: "resume-ask", href: url(R.PAGES.study.path) }, icon("play"),
      el("span", {}, el("strong", {}, "Máy này có bài đang làm dở"), el("small", {}, "Chọn đúng tên của em để làm tiếp từ chỗ đã dừng.")), icon("arrow")));
    box.dataset.ready = "1"; resume();
  });

  grid.replaceChildren(...R.ENTRIES.map(card));
  paintHero();
  if (role === "student") load();
  if (location.hash.startsWith("#khoa-")) fromHash(location.hash);
})();
