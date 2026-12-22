/*
 * ĐIỀU HƯỚNG CHỮA BÀI TỪNG CÂU – dùng chung cho các khóa (window.ReviewNav)
 * -------------------------------------------------------------------------
 * Chỉ lo bộ lọc, bảng số câu và nút trước/sau. Nội dung chữa của từng câu do trang gọi tự dựng trong onShow.
 * Không đọc/ghi dữ liệu bài làm, không chấm điểm, không gửi gì. Style: assets/css/review-nav.css (tiền tố rn-).
 *
 *   const nav = ReviewNav.create({ items, filters, onShow, start, keys });
 *     items:   [{ id, number, status, flagged, review, label }]  theo đúng thứ tự hiển thị của lượt làm
 *              status: "correct" | "wrong" | "blank" | "pending" | "unscored" | null; number có thể là "14–15" (nhóm câu)
 *     filters: tên bộ lọc có sẵn ("all", "wrong", "blank", "flag", "review", "pending") hoặc { id, label, test, empty, count(x) }
 *              (id trùng bộ có sẵn thì chỉ cần ghi phần khác; count: số câu của mục khi một mục gộp nhiều câu)
 *     onShow(item | null, filter): vẽ câu; null khi bộ lọc rỗng
 *   → { filterBar, grid, stepper, legend, show, step, setFilter, visible, current, destroy }
 * Nút trước/sau, phím ← → và chỉ số "2/3" luôn đi theo danh sách đã lọc.
 */
(function () {
  "use strict";
  const STATUS = {
    correct: ["Đúng", "✓"], wrong: ["Sai", "✗"], blank: ["Bỏ trống", "–"],
    pending: ["Chờ giáo viên", "…"], unscored: ["Không tính điểm", "•"]
  };
  const PRESETS = {
    all: { label: "Tất cả", test: () => true, empty: "Lượt này không có câu nào." },
    wrong: { label: "Sai", test: (x) => x.status === "wrong", empty: "Không có câu sai nào." },
    blank: { label: "Bỏ trống", test: (x) => x.status === "blank" || !!x.hasBlank, empty: "Không có câu bỏ trống." },
    flag: { label: "Đã đánh dấu", test: (x) => !!x.flagged, empty: "Em chưa đánh dấu câu nào." },
    review: { label: "Cần rà soát", test: (x) => !!x.review, empty: "Không có câu nào cần rà soát." },
    pending: { label: "Chờ giáo viên", test: (x) => x.status === "pending", empty: "Không có câu nào chờ giáo viên chấm." }
  };
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) n.append(c);
    return n;
  }
  const statusText = (s) => (STATUS[s] ? STATUS[s][0] : "Chưa chấm");

  function create(o) {
    const items = o.items;
    const filters = (o.filters || ["all", "wrong", "blank", "flag"]).map((f) => (typeof f === "string" ? Object.assign({ id: f }, PRESETS[f]) : Object.assign({}, PRESETS[f.id], f)));
    let filter = filters[0], cur = null;
    const visible = () => items.filter(filter.test);

    const filterBtns = filters.map((f) => el("button", { type: "button", class: "rn-filter", "data-filter": f.id, onclick: () => setFilter(f.id) },
      f.label, el("b", {}, String(items.filter(f.test).reduce((n, x) => n + (f.count ? f.count(x) : 1), 0)))));
    const filterBar = el("div", { class: "rn-filters", role: "group", "aria-label": "Lọc câu" }, filterBtns);
    const prev = el("button", { type: "button", class: "rn-step", "aria-label": "Câu trước", onclick: () => step(-1) }, "← ", el("span", {}, "Trước"));
    const next = el("button", { type: "button", class: "rn-step", "aria-label": "Câu sau", onclick: () => step(1) }, el("span", {}, "Sau"), " →");
    const place = el("span", { class: "rn-place", "aria-live": "polite" });
    const stepper = el("div", { class: "rn-stepper" }, prev, place, next);
    const btns = new Map(items.map((x) => [x, el("button", { type: "button", class: "rn-n is-" + (x.status || "none"), "data-id": x.id, onclick: () => show(x) },
      el("span", {}, String(x.number)), STATUS[x.status] ? el("small", { "aria-hidden": "true" }, STATUS[x.status][1]) : null, x.flagged ? el("i", { "aria-hidden": "true" }, "⚑") : null)]));
    const grid = el("div", { class: "rn-grid", role: "group", "aria-label": "Chọn câu để chữa" });
    const used = Object.keys(STATUS).filter((k) => items.some((x) => x.status === k));
    const legend = el("p", { class: "rn-legend" }, used.map((k) => el("span", { class: "is-" + k }, STATUS[k][0])));

    function paint() {
      const list = visible(), pos = list.indexOf(cur), had = grid.contains(document.activeElement);
      const want = list.map((x) => btns.get(x));
      if (want.length !== grid.children.length || want.some((b, i) => grid.children[i] !== b)) grid.replaceChildren(...want);
      btns.forEach((b, x) => {
        const on = x === cur;
        b.classList.toggle("is-current", on);
        if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
        b.setAttribute("aria-label", "Câu " + x.number + (x.label ? ", " + x.label : "") + ", " + statusText(x.status) + (x.flagged ? ", đã đánh dấu" : "") + (x.review ? ", cần rà soát" : ""));
      });
      if (had && cur) btns.get(cur).focus({ preventScroll: true });
      filterBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(filters[i] === filter)));
      place.textContent = list.length ? (pos + 1) + "/" + list.length : "0/0";
      place.setAttribute("aria-label", list.length ? "Câu thứ " + (pos + 1) + " trong " + list.length + " câu của mục " + filter.label : "Mục " + filter.label + " không có câu nào");
      // Nút đang giữ focus mà bị tắt sẽ làm rơi focus: chuyển sang nút còn lại.
      const f = document.activeElement;
      prev.disabled = pos <= 0; next.disabled = pos === -1 || pos >= list.length - 1;
      if ((f === prev || f === next) && f.disabled) (f === prev ? next : prev).focus({ preventScroll: true });
      const c = cur && btns.get(cur);
      if (c && grid.scrollHeight > grid.clientHeight + 1 && getComputedStyle(grid).overflowY !== "visible") {
        const a = grid.getBoundingClientRect(), r = c.getBoundingClientRect();
        if (r.top < a.top || r.bottom > a.bottom) grid.scrollTop += r.top - a.top - a.height / 3;
      }
    }
    function show(x) { cur = x; paint(); o.onShow(x, filter); }
    /** Câu liền trước/sau trong danh sách đã lọc. */
    function step(d) {
      const list = visible(), i = list.indexOf(cur) + d;
      if (i >= 0 && i < list.length) show(list[i]);
    }
    /** Đổi bộ lọc: giữ câu đang xem nếu còn trong danh sách, không thì về câu đầu tiên của danh sách. */
    function setFilter(id) {
      filter = filters.find((f) => f.id === id) || filters[0];
      const list = visible();
      show(list.indexOf(cur) !== -1 ? cur : list[0] || null);
    }
    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      const t = e.target;
      if (t && t.closest && t.closest('select, textarea, input:not([type=checkbox]), audio, [contenteditable="true"], [role="tablist"], [role="separator"], .rn-nokeys')) return;
      if (document.querySelector("dialog[open], .modal-backdrop, .ls-set-panel:not([hidden])") || !stepper.isConnected || !stepper.getClientRects().length) return;
      step(e.key === "ArrowLeft" ? -1 : 1);
      e.preventDefault();
    }
    if (o.keys !== false) document.addEventListener("keydown", onKey);

    return {
      filterBar, grid, stepper, legend, show, step, setFilter, visible,
      get current() { return cur; }, get filter() { return filter; },
      find: (id) => items.find((x) => x.id === id) || null,
      emptyBox: () => el("div", { class: "rn-empty", role: "status" }, el("p", {}, filter.empty || "Không có câu nào trong mục này."),
        filter !== filters[0] ? el("button", { type: "button", class: "rn-step", onclick: () => { setFilter(filters[0].id); filterBtns[0].focus({ preventScroll: true }); } }, "Xem tất cả câu") : null),
      start() { const x = items.find((i) => i.id === o.start) || items[0] || null; show(x); },
      destroy() { document.removeEventListener("keydown", onKey); }
    };
  }
  window.ReviewNav = { create, STATUS, statusText };
})();
