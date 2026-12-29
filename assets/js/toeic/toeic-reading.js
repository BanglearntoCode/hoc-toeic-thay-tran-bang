/*
 * KHUNG LÀM BÀI VÀ CHỮA BÀI CỦA TOEIC READING (App.ToeicReading) – dùng chung Part 5, 6, 7
 * =========================================================================================
 * Dựng trên window.ListeningUI (khung tập trung, menu cài đặt) và window.ReviewNav (điều hướng chữa bài).
 * Style: assets/css/toeic.css (tiền tố rd-). Không đụng tới chấm điểm, bài nháp hay lịch sử.
 *
 *   openApp(container, { part, title, badge, status, submit, settings, notice, main, bottom, sheet, sheetMode })
 *       sheet: nội dung bảng câu. sheetMode "side": cột phải trên máy tính, tấm nổi dưới 961px; "popup": luôn là tấm nổi.
 *       → { app, sheetBtn, closeSheet, destroy }
 *   splitPane({ key, left, right, tabs })     hai cột cuộn độc lập, kéo được tỷ lệ; điện thoại chuyển bằng tab, nhớ vị trí cuộn
 *   groupExam(o) / groupReview(o)             màn hình làm bài / chữa bài theo nhóm (Part 6: đoạn, Part 7: nhóm tài liệu)
 *   marker(o)                                 học sinh tự tô màu văn bản, không sửa HTML của đề
 *   prefs(name) → { get, set }                tùy chọn hiển thị (khóa tb-toeic-reading-ui-v1), không lẫn với bài làm
 */
(function () {
  "use strict";
  const App = window.App || {};
  const LS = window.ListeningUI;
  if (!App.el || !LS) return;
  const { el } = App;
  const V = App.ToeicStaffView || null, WHO = V ? "Học sinh" : "Em";   // giáo viên xem bài đã nộp
  const UI_KEY = "tb-toeic-reading-ui-v1";
  const NARROW = "(max-width: 960px)";

  const readAll = () => { try { const v = JSON.parse(localStorage.getItem(UI_KEY)); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } };
  function prefs(name, defaults) {
    return {
      get() { return Object.assign({}, defaults, readAll()[name]); },
      set(patch) { try { const all = readAll(); all[name] = Object.assign({}, all[name], patch); localStorage.setItem(UI_KEY, JSON.stringify(all)); } catch (e) { /* bỏ qua */ } }
    };
  }

  function openApp(container, o) {
    const popup = o.sheetMode === "popup";
    const sheetBtn = o.sheet ? el("button", { type: "button", class: "btn btn-sm btn-outline rd-sheet-btn" + (popup ? " is-always" : ""), "aria-expanded": "false" }, o.sheetText || "Bảng câu") : null;
    if (typeof o.bottom === "function") o.bottom = o.bottom(sheetBtn);
    const app = LS.createApp({
      className: "rd-app is-p" + o.part + (popup ? " rd-popup" : " rd-side") + (o.result ? " is-result" : "") + (o.fit ? " rd-fit" : ""),
      header: LS.createHeader({
        back: V ? { href: V.back, text: "Bài đã nộp", label: "Về Bài đã nộp" } : { href: "#", text: "Danh sách", label: "Về danh sách đề" },
        title: ["TOEIC", "Part " + o.part, o.title], shortTitle: "Part " + o.part + " · " + o.title.replace(/^.*?(Test \d+)$/i, "$1"),
        badge: o.badge ? el("span", { class: "ls-badge" }, o.badge) : null,
        status: o.status, submit: o.submit, settings: o.settings
      }),
      notice: o.notice, main: o.main, aside: o.sheet ? el("div", { class: "rd-sheet" }, o.sheet) : null, bottom: o.bottom
    });
    container.innerHTML = "";
    container.append(app.el);

    function setSheet(on, returnFocus) {
      if (!sheetBtn) return;
      app.el.classList.toggle("is-sheet-open", on);
      sheetBtn.setAttribute("aria-expanded", String(on));
      if (on) { const b = app.aside.querySelector(".is-current, button, a"); if (b) b.focus({ preventScroll: true }); }
      else if (returnFocus) sheetBtn.focus({ preventScroll: true });
    }
    const isOpen = () => app.el.classList.contains("is-sheet-open");
    const onKey = (e) => { if (e.key === "Escape" && isOpen() && !document.querySelector(".modal-backdrop")) { e.preventDefault(); setSheet(false, true); } };
    const onDown = (e) => { if (isOpen() && !app.aside.contains(e.target) && !sheetBtn.contains(e.target)) setSheet(false); };
    if (sheetBtn) {
      sheetBtn.addEventListener("click", () => setSheet(!isOpen(), true));
      document.addEventListener("keydown", onKey);
      document.addEventListener("pointerdown", onDown, true);
    }
    return {
      app, sheetBtn, closeSheet: () => { if (isOpen()) setSheet(false); },
      destroy() { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown, true); app.destroy(); }
    };
  }

  /**
   * left/right: phần tử nội dung. tabs: ["Văn bản", "Câu hỏi"].
   * remember(id): đổi nhóm – cất vị trí cuộn của nhóm cũ, trả lại vị trí của nhóm mới (nhóm chưa mở thì về đầu).
   */
  function splitPane(o) {
    const P = prefs("split", { ratio: 55 });
    const MIN = 35, MAX = 68;
    const saved = {};
    let id = null, tab = o.startTab || "left";
    const pane = (side, node, label) => el("section", { class: "rd-pane rd-" + side, tabindex: "0", "aria-label": label }, node);
    const L = pane("left", o.left, o.tabs[0]), R = pane("right", o.right, o.tabs[1]);
    const bar = el("div", { class: "rd-split-bar", role: "separator", tabindex: "0", "aria-orientation": "vertical", "aria-label": "Kéo để đổi độ rộng hai cột", "aria-valuemin": String(MIN), "aria-valuemax": String(MAX) });
    const tabBtns = ["left", "right"].map((s, i) => el("button", { type: "button", class: "rd-tab", "data-tab": s, onclick: () => setTab(s) }, o.tabs[i]));
    const tabBar = el("div", { class: "rd-tabs", role: "group", "aria-label": "Phần đang xem" }, tabBtns);
    const root = el("div", { class: "rd-split" }, tabBar, L, bar, R);

    function setRatio(v, save) {
      const r = Math.round(Math.min(MAX, Math.max(MIN, v)));
      root.style.setProperty("--rd-left", r + "fr"); root.style.setProperty("--rd-right", (100 - r) + "fr");
      bar.setAttribute("aria-valuenow", String(r));
      if (save) P.set({ ratio: r });
      return r;
    }
    let ratio = setRatio(P.get().ratio);
    bar.addEventListener("pointerdown", (e) => {
      e.preventDefault(); bar.setPointerCapture(e.pointerId);
      const box = root.getBoundingClientRect();
      const move = (ev) => { ratio = setRatio(100 * (ev.clientX - box.left) / box.width); };
      const up = () => { bar.removeEventListener("pointermove", move); setRatio(ratio, true); };
      bar.addEventListener("pointermove", move);
      bar.addEventListener("pointerup", up, { once: true }); bar.addEventListener("pointercancel", up, { once: true });
    });
    bar.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: -2, ArrowRight: 2 }[e.key];
      if (d) { e.preventDefault(); ratio = setRatio(ratio + d, true); }
    });
    bar.addEventListener("dblclick", () => { ratio = setRatio(55, true); });

    // Ẩn một bên bằng display:none làm mất vị trí cuộn, nên tự nhớ theo từng nhóm.
    const pos = () => (saved[id] || (saved[id] = { left: 0, right: 0 }));
    const track = (side, node) => node.addEventListener("scroll", () => { if (id != null && node.clientHeight) pos()[side] = node.scrollTop; }, { passive: true });
    track("left", L); track("right", R);
    function restore() { L.scrollTop = pos().left; R.scrollTop = pos().right; }
    function setTab(s) {
      tab = s;
      root.dataset.tab = s;
      tabBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tab === s)));
      if (id != null) restore();
    }
    setTab(tab);
    return {
      el: root, left: L, right: R, setTab, tabBtns,
      get tab() { return tab; },
      isNarrow: () => matchMedia(NARROW).matches,
      remember(newId) { id = newId; restore(); },
      setRatio: (v) => { ratio = setRatio(v, true); },
      get ratio() { return ratio; }
    };
  }

  /** Bốn phương án khi chữa bài. order: mã gốc theo thứ tự học sinh đã thấy; nhãn A–D theo vị trí. */
  function optionList(o) {
    return el("ol", { class: "rv-opts rd-opts", "aria-label": "Các phương án" }, o.order.map((code, i) => {
      const isMine = code === o.mine, isKey = code === o.key;
      return el("li", { class: "rv-opt" + (isKey ? " is-right" : isMine ? " is-wrong" : ""), "data-l": "ABCD"[i], "data-code": code },
        el("b", { class: "rv-letter" }, "ABCD"[i]),
        el("div", { class: "rv-opt-text" }, el("p", { class: "rv-en", lang: "en" }, o.text(code))),
        isMine || isKey ? el("span", { class: "rv-tag" }, isMine && isKey ? "✓ " + WHO + " chọn, " + (o.keyLabel || "đáp án đúng").toLowerCase() : isKey ? "✓ " + (o.keyLabel || "Đáp án đúng") : "✗ " + WHO + " chọn") : null);
    }));
  }

  const ratioSetting = (split) => {
    const btns = [45, 55, 65].map((v) => el("button", { type: "button", class: "ls-seg-btn", onclick: () => { split.setRatio(v); paint(); } }, v + "/" + (100 - v)));
    const paint = () => btns.forEach((b, i) => b.setAttribute("aria-pressed", String([45, 55, 65][i] === split.ratio)));
    split.el.querySelector(".rd-split-bar").addEventListener("pointerup", () => setTimeout(paint, 0));
    split.el.querySelector(".rd-split-bar").addEventListener("keyup", paint);
    paint();
    return { title: "Độ rộng văn bản / câu hỏi (máy tính)", nodes: el("div", { class: "ls-seg", role: "group", "aria-label": "Độ rộng hai cột" }, btns) };
  };
  const rangeText = (qs) => (qs.length > 1 ? qs[0].number + "–" + qs[qs.length - 1].number : String(qs[0].number));

  // ================= Làm bài theo nhóm =================
  /**
   * o: { noun: "Đoạn"|"Nhóm", groups, questionsOf(g), draft, busy(), persist(), meta(g), tools, prompt(q),
   *      text(g, api) → phần tử văn bản, onUpdate(api) }
   * Chỉ đọc/ghi draft.picks, draft.flags, draft.pos, draft.cur như trước. Radio: name = q.id, value = mã gốc.
   */
  function groupExam(o) {
    const { draft, groups } = o;
    const qs = [];
    groups.forEach((g) => qs.push(...o.questionsOf(g)));
    const byId = new Map(qs.map((q) => [q.id, q]));
    const groupIndex = (id) => groups.findIndex((g) => o.questionsOf(g).some((q) => q.id === id));
    const label = (q, code) => "ABCD"[draft.optOrder[q.id].indexOf(code)];
    if (!byId.has(draft.cur)) draft.cur = null;
    const blocks = new Map();       // khối câu dựng một lần, đổi nhóm chỉ gắn/gỡ nên giữ nguyên lựa chọn

    const counter = el("span", { class: "ls-count", "aria-live": "polite" });
    const counts = el("p", { class: "rd-counts" });
    const place = el("p", { class: "rd-page-text", "aria-live": "polite" });
    const title = el("h2", { class: "rd-text-title", tabindex: "-1" });
    const meta = el("span", { class: "rd-text-meta" });
    const textBox = el("div", { class: "rd-text-body" });
    const qBox = el("div", { class: "rd-qs" });
    const split = splitPane({ tabs: ["Văn bản", "Câu hỏi"], left: [el("div", { class: "rd-text-head" }, title, meta, o.tools || null), textBox], right: qBox });
    const prevBtn = el("button", { class: "btn btn-outline rd-turn", type: "button", "aria-label": o.noun + " trước", onclick: () => show(draft.pos - 1, true) }, "← ", el("span", {}, o.noun + " trước"));
    const nextBtn = el("button", { class: "btn btn-outline rd-turn", type: "button", "aria-label": o.noun + " sau", onclick: () => show(draft.pos + 1, true) }, el("span", {}, o.noun + " sau"), " →");

    const boardBtns = new Map(), groupBtns = [];
    const board = el("div", { class: "rd-board" }, groups.map((g, i) => {
      const gb = el("button", { class: "rd-gbtn", type: "button", onclick: () => { api.closeSheet(); show(i, true); } });
      groupBtns.push(gb);
      return el("div", { class: "rd-bgroup" }, gb, el("div", { class: "p3-board" }, o.questionsOf(g).map((q) => {
        const b = el("button", { class: "p3-board-btn", type: "button", onclick: () => { api.closeSheet(); goTo(q.id); } });
        boardBtns.set(q.id, b);
        return b;
      })));
    }));

    function update() {
      const a = qs.filter((q) => draft.picks[q.id]).length, f = qs.filter((q) => draft.flags[q.id]).length;
      counter.textContent = a + "/" + qs.length;
      counter.setAttribute("aria-label", "Đã làm " + a + " trên " + qs.length + " câu");
      counts.textContent = "Còn trống " + (qs.length - a) + " · Đánh dấu " + f;
      qs.forEach((q) => {
        const pick = draft.picks[q.id], fl = !!draft.flags[q.id], b = boardBtns.get(q.id), cur = q.id === draft.cur;
        b.className = "p3-board-btn" + (pick ? " is-answered" : "") + (fl ? " is-flagged" : "") + (cur ? " is-current" : "");
        b.replaceChildren(el("span", { class: "p3-board-num" }, String(q.number)), el("span", { class: "p3-board-ans" }, (pick ? label(q, pick) : "–") + (fl ? " ⚑" : "")));
        b.setAttribute("aria-label", "Câu " + q.number + ": " + (pick ? "đã chọn " + label(q, pick) : "chưa làm") + (fl ? ", đánh dấu" : ""));
        const fs = blocks.get(q.id);
        if (fs) { fs.classList.toggle("is-answered", !!pick); fs.classList.toggle("is-flagged", fl); fs.classList.toggle("is-current", cur); }
      });
      groups.forEach((g, i) => {
        const list = o.questionsOf(g), done = list.filter((q) => draft.picks[q.id]).length;
        groupBtns[i].className = "rd-gbtn" + (i === draft.pos ? " is-current" : "");
        groupBtns[i].textContent = o.noun + " " + (i + 1) + " · " + done + "/" + list.length;
      });
      const here = o.questionsOf(groups[draft.pos]);
      place.replaceChildren(el("strong", {}, o.noun + " " + (draft.pos + 1) + "/" + groups.length), el("span", {}, " · câu " + rangeText(here)));
      split.tabBtns[1].textContent = "Câu hỏi " + here.filter((q) => draft.picks[q.id]).length + "/" + here.length;
      prevBtn.disabled = draft.pos <= 0; nextBtn.disabled = draft.pos >= groups.length - 1;
      if (o.onUpdate) o.onUpdate(api);
    }
    function setCur(id) { if (draft.cur === id) return; draft.cur = id; update(); }

    function block(q) {
      if (blocks.has(q.id)) return blocks.get(q.id);
      const lg = "rd-lg-" + q.id;
      const flag = el("button", { class: "p2-flag p3-flag", type: "button", "aria-pressed": String(!!draft.flags[q.id]), "aria-label": "Đánh dấu câu " + q.number }, "⚑", el("span", { class: "p3-btn-text" }, " Đánh dấu"));
      const clear = el("button", { class: "btn btn-sm btn-ghost p3-clear", type: "button", "aria-label": "Xóa lựa chọn câu " + q.number }, "Xóa lựa chọn");
      const fs = el("fieldset", { class: "p3-q rd-q", "data-number": String(q.number), "data-id": q.id, "aria-labelledby": lg },
        el("div", { class: "p3-q-head" }, el("p", { class: "p3-q-text", id: lg }, o.prompt(q)), el("div", { class: "p3-q-tools" }, clear, flag)),
        el("div", { class: "p3-opts" }, draft.optOrder[q.id].map((code, k) => el("label", { class: "p3-opt" },
          el("input", { type: "radio", name: q.id, value: code, checked: draft.picks[q.id] === code, onchange: () => { if (o.busy()) return; draft.picks[q.id] = code; draft.cur = q.id; o.persist(); update(); } }),   // lưu MÃ GỐC, không phải nhãn hiển thị
          el("span", { class: "p3-opt-letter", "aria-hidden": "true" }, "ABCD"[k]),
          el("span", { class: "p3-opt-text", lang: "en" }, el("span", { class: "sr-only" }, "(" + "ABCD"[k] + ") "), q.options[code])))));
      clear.addEventListener("click", () => {
        if (o.busy() || !draft.picks[q.id]) return;
        delete draft.picks[q.id];
        fs.querySelectorAll("input").forEach((x) => { x.checked = false; });
        draft.cur = q.id; o.persist(); update();
        flag.focus({ preventScroll: true });     // nút vừa bấm biến mất: giữ focus trong câu
      });
      flag.addEventListener("click", () => {
        if (o.busy()) return;
        if (draft.flags[q.id]) delete draft.flags[q.id]; else draft.flags[q.id] = true;
        flag.setAttribute("aria-pressed", String(!!draft.flags[q.id]));
        draft.cur = q.id; o.persist(); update();
      });
      fs.addEventListener("focusin", () => setCur(q.id));
      fs.addEventListener("pointerdown", () => setCur(q.id));
      blocks.set(q.id, fs);
      return fs;
    }
    function show(i, focusTitle) {
      if (i < 0 || i >= groups.length) return;
      const g = groups[i], list = o.questionsOf(g);
      draft.pos = i;
      if (!list.some((q) => q.id === draft.cur)) draft.cur = list[0].id;
      title.textContent = o.noun + " " + (i + 1) + " · Câu " + rangeText(list);
      meta.replaceChildren(...[o.meta(g)].flat().filter(Boolean));
      textBox.replaceChildren(o.text(g, api));
      qBox.replaceChildren(...list.map(block));
      update();                      // điền chỗ trống trước, văn bản đủ chiều cao thì vị trí cuộn mới khôi phục đúng
      split.remember(g.id);
      o.persist();
      if (focusTitle && !split.isNarrow()) title.focus({ preventScroll: true });
    }
    function goTo(id, focus) {
      const i = groupIndex(id);
      if (i < 0) return;
      if (i !== draft.pos || !blocks.has(id) || !blocks.get(id).isConnected) show(i);
      split.setTab("right");
      draft.cur = id;
      const fs = block(byId.get(id));
      if (focus !== false) (fs.querySelector("input:checked") || fs.querySelector("input")).focus({ preventScroll: true });
      LS.scrollQuestionIntoVisibleArea(fs, { smooth: false, scroller: split.right });
      o.persist(); update();
    }
    const api = {
      split, counter, goTo, show, update,
      closeSheet: () => {},             // gán lại sau khi mở khung
      settings: () => ratioSetting(split),
      sheet: [el("div", { class: "rd-sheet-head" }, el("h2", {}, "Bảng câu"), counts), board,
        el("button", { class: "btn btn-sm btn-outline rd-blank", type: "button", onclick: () => {
          const blanks = qs.filter((q) => !draft.picks[q.id]);
          api.closeSheet();
          if (!blanks.length) { if (App.toast) App.toast("Em đã chọn đáp án cho tất cả các câu."); return; }
          const at = qs.findIndex((q) => q.id === draft.cur);
          goTo((blanks.find((q) => qs.indexOf(q) > at) || blanks[0]).id);
        } }, "Tới câu chưa làm")],
      bar: (sheetBtn) => el("div", { class: "rd-bar" }, prevBtn, place, sheetBtn, nextBtn),
      lock(on) { blocks.forEach((b) => b.querySelectorAll("input, button").forEach((x) => { x.disabled = on; })); },
      start(resumed) {
        const cur = resumed && draft.cur;
        show(draft.pos);
        if (cur) { const t = split.tab; goTo(cur, false); if (split.isNarrow() && !Object.keys(draft.picks).length) split.setTab(t); }
      }
    };
    return api;
  }

  // ================= Chữa bài theo nhóm =================
  /**
   * o: { part, test, att, title, badge, groups, questionsOf(g), det, noun, meta(g), tools, headExtra, text(g, item), prompt(q), keyLabel, notes(d) → phần tử,
   *      summary, settings (mục cài đặt thêm), guide, notice }
   * Trái là văn bản của nhóm, phải là một câu. Đi tới câu ở nhóm khác thì văn bản đổi theo đúng nhóm đó.
   */
  function groupReview(container, o) {
    const items = [];
    o.groups.forEach((g, i) => o.questionsOf(g).forEach((q) => items.push({
      id: q.id, q, g, label: o.noun.toLowerCase() + " " + (i + 1), number: q.number, status: o.det[q.id].status,
      flagged: !!(o.att.flags && o.att.flags[q.id]), review: !!o.det[q.id].needsReview })));
    const orderOf = (q) => { const x = o.att.optOrder && o.att.optOrder[q.id]; return Array.isArray(x) ? x : ["A", "B", "C", "D"]; };
    const title = el("h2", { class: "rd-text-title" });
    const meta = el("span", { class: "rd-text-meta" });
    const textBox = el("div", { class: "rd-text-body" });
    const solBox = el("div", { class: "rd-sols" });
    const split = splitPane({ tabs: ["Văn bản", "Chữa câu"], startTab: "right", left: [el("div", { class: "rd-text-head" }, title, meta, o.tools || null), textBox], right: solBox });
    let group = null, shell = null;

    const chips = (x) => el("div", { class: "rd-chips", role: "group", "aria-label": "Các câu cùng " + o.noun.toLowerCase() }, items.filter((y) => y.g === x.g).map((y) =>
      el("button", { type: "button", class: "rn-n is-" + y.status + (y === x ? " is-current" : ""), "aria-current": y === x ? "true" : null, "aria-label": "Câu " + y.number + ", " + window.ReviewNav.statusText(y.status),
        onclick: () => { nav.show(y); const c = solBox.querySelector(".rd-chips .is-current"); if (c) c.focus({ preventScroll: true }); } },
        String(y.number), el("small", { "aria-hidden": "true" }, window.ReviewNav.STATUS[y.status][1]))));
    const solution = (x) => {
      const d = o.det[x.id];
      return el("article", { class: "rd-sol", "data-id": x.id, "data-number": String(x.number), "data-status": x.status },
        chips(x),
        el("div", { class: "rd-sol-head" }, el("h2", { class: "rd-sol-num", tabindex: "-1" }, "Câu " + x.number),
          el("span", { class: "p1-badge is-" + x.status }, window.ReviewNav.statusText(x.status)),
          x.flagged ? el("span", { class: "p2-flag-tag" }, "⚑ Đã đánh dấu") : null,
          x.review ? el("span", { class: "p5-review-tag" }, "⚠ Cần rà soát") : null),
        o.prompt(x.q),
        optionList({ order: orderOf(x.q), text: (c) => x.q.options[c], mine: d.selected, key: d.correctAnswer, keyLabel: o.keyLabel }),
        d.selected ? null : el("p", { class: "rd-sol-blank" }, WHO + " bỏ trống câu này."),
        o.notes(d, x.q));
    };
    const nav = window.ReviewNav.create({
      items, filters: V ? ["all", "wrong", "blank", "review"] : ["all", "wrong", "blank", "flag", "review"], start: (items.find((x) => x.status === "wrong") || items[0]).id,
      onShow(x) {
        if (shell) shell.closeSheet();
        if (!x) return solBox.replaceChildren(nav.emptyBox());
        solBox.replaceChildren(solution(x));
        if (x.g !== group) { group = x.g; split.remember(null); refreshText(x); split.remember(group.id); } else refreshText(x, true);
        split.right.scrollTop = 0;
      }
    });
    function refreshText(x, same) {
      x = x || nav.current;
      if (!x) return;
      if (!same || o.textPerItem) {
        title.textContent = o.noun + " " + (o.groups.indexOf(x.g) + 1) + " · Câu " + rangeText(o.questionsOf(x.g));
        meta.replaceChildren(...[o.meta(x.g)].flat().filter(Boolean));
        const top = split.left.scrollTop;
        textBox.replaceChildren(o.text(x.g, x));
        if (same) split.left.scrollTop = top;
      }
      if (o.afterText) o.afterText(x, split);
    }

    // Bộ lọc nằm ở thanh dưới trên máy tính, chuyển vào bảng câu trên màn hình hẹp.
    const inSheet = el("div", { class: "rd-sheet-filters" }), inBar = el("div", { class: "rd-bar-filters" });
    const mq = matchMedia(NARROW);
    const place = () => (mq.matches ? inSheet : inBar).append(nav.filterBar);
    mq.addEventListener("change", place); place();

    shell = openApp(container, {
      part: o.part, title: o.title, result: true, badge: o.badge, status: o.status, sheetMode: "popup", fit: true, notice: o.notice,
      settings: LS.createSettings({ sections: [ratioSetting(split)].concat(o.settings || []), guide: o.guide, shortcuts: [["← →", "Câu trước, câu sau"]] }),
      main: [o.summary, split.el],
      sheet: [el("div", { class: "rd-sheet-head" }, el("h2", {}, "Bảng câu")), inSheet, nav.grid, nav.legend],
      bottom: (sheetBtn) => el("div", { class: "rd-bar" }, sheetBtn, inBar, nav.stepper)
    });
    nav.start();
    return { nav, split, refreshText, destroy() { mq.removeEventListener("change", place); nav.destroy(); shell.destroy(); } };
  }

  // ================= Học sinh tự tô màu =================
  /**
   * Dùng CSS Custom Highlight nên KHÔNG thêm thẻ, không sửa văn bản của đề. Trình duyệt chưa hỗ trợ: supported = false, tính năng ẩn đi.
   * Mỗi khối văn bản có data-doc (mã tài liệu) và data-block. Dấu tô: { doc, block, start, end } theo vị trí ký tự trong khối.
   * o: { root(): phần tử chứa văn bản, marks: mảng dấu đã lưu, onChange(marks) }
   */
  function marker(o) {
    const supported = !!(window.CSS && CSS.highlights && window.Highlight);
    let marks = (o.marks || []).filter((m) => m && Number.isInteger(m.start) && m.end > m.start);
    const addBtn = el("button", { type: "button", onclick: () => apply(true) }, "Tô màu");
    const delBtn = el("button", { type: "button", onclick: () => apply(false) }, "Bỏ tô");
    const box = el("div", { class: "rd-marker", role: "toolbar", "aria-label": "Tô màu phần đã chọn", hidden: true }, addBtn, delBtn);
    box.addEventListener("pointerdown", (e) => e.preventDefault());   // giữ vùng chọn khi bấm nút
    const same = (m, n) => m.doc === n.doc && m.block === n.block;
    const textLen = (block, node, offset) => { const r = document.createRange(); r.selectNodeContents(block); r.setEnd(node, offset); return r.toString().length; };
    /** Vùng đang chọn, tách theo từng khối. */
    function selected() {
      const s = getSelection(), root = o.root();
      if (!root || !s || !s.rangeCount || s.isCollapsed) return [];
      const r = s.getRangeAt(0), out = [];
      if (!r.intersectsNode(root)) return [];
      root.querySelectorAll("[data-block]").forEach((b) => {
        if (!r.intersectsNode(b)) return;
        const start = b.contains(r.startContainer) ? textLen(b, r.startContainer, r.startOffset) : 0;
        const end = b.contains(r.endContainer) ? textLen(b, r.endContainer, r.endOffset) : b.textContent.length;
        if (end > start) out.push({ doc: b.dataset.doc, block: b.dataset.block, start, end });
      });
      return out;
    }
    const overlaps = (m) => marks.some((x) => same(x, m) && x.start < m.end && x.end > m.start);
    function apply(add) {
      selected().forEach((m) => {
        const next = [];
        let a = m.start, b = m.end;
        marks.forEach((x) => {
          if (!same(x, m) || x.end < m.start || x.start > m.end) return next.push(x);
          if (add) { a = Math.min(a, x.start); b = Math.max(b, x.end); return; }     // gộp với dấu chồng hoặc liền kề
          if (x.start < m.start) next.push(Object.assign({}, x, { end: m.start }));
          if (x.end > m.end) next.push(Object.assign({}, x, { start: m.end }));
        });
        if (add) next.push({ doc: m.doc, block: m.block, start: a, end: b });
        marks = next;
      });
      getSelection().removeAllRanges();
      box.hidden = true;
      o.onChange(marks); paint();
    }
    function point(block, at) {
      const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      let n, left = at;
      while ((n = w.nextNode())) { if (left <= n.length) return [n, left]; left -= n.length; }
      return null;
    }
    function paint() {
      if (!supported) return;
      const root = o.root(), hl = new Highlight();
      if (root) root.querySelectorAll("[data-block]").forEach((b) => marks.filter((m) => m.doc === b.dataset.doc && m.block === b.dataset.block).forEach((m) => {
        const s = point(b, m.start), e = point(b, m.end);
        if (!s || !e) return;
        const r = document.createRange(); r.setStart(s[0], s[1]); r.setEnd(e[0], e[1]); hl.add(r);
      }));
      CSS.highlights.set("rd-mark", hl);
    }
    let timer = 0;
    function onSelect() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const list = selected();
        box.hidden = !list.length;
        if (!list.length) return;
        delBtn.hidden = !list.some(overlaps);
        const r = getSelection().getRangeAt(0).getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
        const below = r.bottom + h + 60 < innerHeight;   // phía dưới để không đè menu sao chép của điện thoại
        box.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
        box.style.top = Math.max(8, below ? r.bottom + 10 : r.top - h - 10) + "px";
      }, 150);
    }
    if (supported) { document.body.append(box); document.addEventListener("selectionchange", onSelect); }
    return { supported, paint, destroy() { clearTimeout(timer); document.removeEventListener("selectionchange", onSelect); box.remove(); if (supported) CSS.highlights.delete("rd-mark"); } };
  }

  // ----- Lời giải tiếng Việt trong answers.json: translation, vocabulary của câu và passageNotes của bài đọc -----
  const hasText = (s) => typeof s === "string" && s.trim() !== "";
  /** Bản dịch và từ vựng của một câu. Trả mảng rỗng nếu đề chưa có. */
  function answerNotes(d) {
    const vocab = (Array.isArray(d.vocabulary) ? d.vocabulary : []).filter((v) => v && hasText(v.word) && hasText(v.meaning));
    return [
      hasText(d.translation) ? el("p", {}, el("strong", {}, "Bản dịch: "), d.translation) : null,
      vocab.length ? el("section", { class: "rv-vocab", "aria-label": "Từ vựng" }, el("h3", {}, "Từ vựng"), el("ul", {}, vocab.map((v) => el("li", {}, el("strong", { lang: "en" }, v.word), ": " + v.meaning)))) : null];
  }
  /** Bản dịch cả bài đọc, mặc định đóng, nhớ trạng thái mở khi chuyển câu. Trả null nếu đề chưa có. */
  function passageTranslation(key, id) {
    const n = key && key.passageNotes && key.passageNotes[id], lines = n && Array.isArray(n.translation) ? n.translation.filter(hasText) : [];
    if (!lines.length) return null;
    const P = prefs("vi", { open: false });
    const d = el("details", { class: "rd-extra rd-vi", open: P.get().open === true }, el("summary", {}, "Bản dịch tiếng Việt"), lines.map((t) => el("p", {}, t)));
    d.addEventListener("toggle", () => { if (d.isConnected) P.set({ open: d.open }); });
    return d;
  }

  App.ToeicReading = { openApp, splitPane, optionList, groupExam, groupReview, marker, prefs, answerNotes, passageTranslation, NARROW };
})();
