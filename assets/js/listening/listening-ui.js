/*
 * GIAO DIỆN TẬP TRUNG DÙNG CHUNG CHO MÀN HÌNH LISTENING (TOEIC Part 1–4, IELTS Section 1–4, IELTS Full Test)
 * -----------------------------------------------------------------------------------------------------------
 * Tạo window.ListeningUI. Script thường (không phải module) để TOEIC (IIFE) và IELTS (ES module) dùng chung một bản.
 * Style: assets/css/listening-ui.css (tiền tố .ls-). Không đụng tới dữ liệu, chấm điểm, localStorage của bài làm.
 *
 *   createApp({ header, player, notice, main, aside, bottom, className })
 *       Khung làm việc: header | thanh audio | [nội dung cuộn | bảng câu] | thanh dưới. Chỉ .ls-main cuộn, nên không
 *       thanh nào che được nội dung. Bật body.ls-focus (ẩn header, breadcrumb, footer của website); destroy() trả lại như cũ.
 *   createHeader({ back, title, shortTitle, badge, status, submit, settings })
 *   createSettings({ sections, guide, shortcuts, fontSize })      nút bánh răng + menu nổi
 *   createAudioBar(audio, { ... })                                 thanh điều khiển cho một <audio> CÓ SẴN (TOEIC)
 *   scrollQuestionIntoVisibleArea(target, { smooth })              đưa câu hỏi vào vùng nhìn thấy, chỉ cuộn khi cần
 *
 * Biến CSS đo từ chiều cao thật (ResizeObserver + visualViewport), đặt trên <html>:
 *   --listening-header-height, --listening-player-height, --listening-bottom-height,
 *   --listening-visible-height (đã trừ bàn phím điện thoại), --listening-content-height (vùng nội dung cuộn)
 */
(function () {
  "use strict";

  const UI_KEY = "tb-listening-ui-v1";   // tùy chọn hiển thị (cỡ chữ), khóa riêng, không lẫn với bài làm
  const FONT_STEPS = [1, 1.12, 1.25];
  const GAP = 14;                        // khoảng an toàn quanh câu hỏi khi cuộn (px)
  const rootStyle = document.documentElement.style;

  function el(tag, attrs, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat(Infinity)) if (c != null && c !== false) n.append(c);
    return n;
  }
  const ICONS = {
    gear: "M10.3 3.2h3.4l.5 2.5 1.6.9 2.4-.8 1.7 2.9-1.9 1.7v1.9l1.9 1.7-1.7 2.9-2.4-.8-1.6.9-.5 2.5h-3.4l-.5-2.5-1.6-.9-2.4.8-1.7-2.9 1.9-1.7v-1.9L4.1 8.7l1.7-2.9 2.4.8 1.6-.9zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    back: "M15 5l-7 7 7 7",
    play: "M7 5l12 7-12 7z",
    pause: "M8 5v14M16 5v14",
    vol: "M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11",
    mute: "M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6",
    close: "M6 6l12 12M18 6L6 18"
  };
  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "ls-ico ls-ico-" + name);
    p.setAttribute("d", ICONS[name]); s.append(p);
    return s;
  }
  function fmtTime(sec) {
    sec = Number.isFinite(sec) && sec > 0 ? Math.floor(sec) : 0;
    return String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
  }
  const reducedMotion = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  // ================= Vùng nhìn thấy và cuộn =================
  /** Khung cuộn dọc gần nhất chứa phần tử; không có thì là cả trang. */
  function scrollerOf(node) {
    for (let p = node.parentElement; p && p !== document.body; p = p.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) return p;
    }
    return document.scrollingElement || document.documentElement;
  }
  /** Mép trên/dưới (toạ độ màn hình) của phần thật sự nhìn thấy trong khung cuộn, đã trừ bàn phím điện thoại. */
  function visibleArea(scroller) {
    const vv = window.visualViewport;
    const vTop = vv ? vv.offsetTop : 0, vBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    if (scroller === document.scrollingElement || scroller === document.documentElement) return { top: vTop, bottom: vBottom };
    const r = scroller.getBoundingClientRect();
    const top = r.top + scroller.clientTop;
    return { top: Math.max(top, vTop), bottom: Math.min(top + scroller.clientHeight, vBottom) };
  }
  /** target: phần tử, hoặc { from, to } (từ mép trên của from tới mép dưới của to). */
  function rectOf(t) {
    if (t instanceof Element) { const r = t.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }
    return { top: t.from.getBoundingClientRect().top, bottom: t.to.getBoundingClientRect().bottom };
  }

  /**
   * Đưa câu hỏi vào vùng nhìn thấy, chỉ cuộn đúng phần cần thiết. Đã thấy đủ thì không cuộn.
   * target có thể là mảng, xếp từ khối rộng nhất (cả đề bài của câu) tới hẹp nhất (ô trả lời): dùng khối đầu tiên vừa màn hình.
   * Không khối nào vừa: ưu tiên phần đầu của khối cuối cùng. Trả về true nếu có cuộn. Không đụng tới audio hay focus.
   */
  function scrollQuestionIntoVisibleArea(target, opts) {
    const o = opts || {};
    const list = (Array.isArray(target) ? target : [target]).filter(Boolean);
    if (!list.length) return false;
    const last = list[list.length - 1];
    const node = last instanceof Element ? last : last.to;
    const scroller = o.scroller || scrollerOf(node);
    const area = visibleArea(scroller);
    const top = area.top + GAP, bottom = area.bottom - GAP;
    const fits = (r) => r.bottom - r.top <= bottom - top + 1;
    const pick = (arr) => arr.map(rectOf).find(fits);
    revealSideways(node, scroller);
    // Bản thân câu hỏi đã thấy đủ: không cuộn chỉ để kéo thêm đề bài của nhóm vào.
    const core = pick(list.length > 1 ? list.slice(1) : list);
    if (core && core.top >= top - 1 && core.bottom <= bottom + 1) return false;
    const r = pick(list) || rectOf(last);
    let delta = 0;
    if (!fits(r) || r.top < top - 1) delta = r.top - top;
    else if (r.bottom > bottom + 1) delta = r.bottom - bottom;
    const max = scroller.scrollHeight - scroller.clientHeight;
    const y = Math.max(0, Math.min(max, scroller.scrollTop + delta));
    if (Math.abs(y - scroller.scrollTop) < 1) return false;
    // Nhảy xa thì đến thẳng nơi (cuộn mượt qua cả đề gây chóng mặt và chậm); gần thì cuộn mượt.
    const far = Math.abs(delta) > (bottom - top) * 2;
    scroller.scrollTo({ top: y, behavior: o.smooth === false || far || reducedMotion() ? "auto" : "smooth" });
    return true;
  }
  /** Ô trả lời nằm trong bảng cuộn ngang (điện thoại): kéo bảng cho thấy ô. */
  function revealSideways(node, stop) {
    for (let p = node.parentElement; p && p !== stop && p !== document.body; p = p.parentElement) {
      if (p.scrollWidth <= p.clientWidth + 1 || !/(auto|scroll)/.test(getComputedStyle(p).overflowX)) continue;
      const a = p.getBoundingClientRect(), b = node.getBoundingClientRect();
      if (b.left < a.left) p.scrollLeft += b.left - a.left - GAP;
      else if (b.right > a.right) p.scrollLeft += Math.min(b.right - a.right + GAP, b.left - a.left - GAP);
    }
  }

  // ================= Khung làm việc =================
  let active = null;

  function createApp(o) {
    if (active) active.destroy();
    const wrap = (cls, node) => (node ? el("div", { class: cls }, node) : null);
    const head = wrap("ls-head", o.header), player = wrap("ls-player", o.player), notice = wrap("ls-notice", o.notice), bottom = wrap("ls-bottom", o.bottom);
    const main = el("main", { class: "ls-main", id: o.mainId || "ls-main", tabindex: "-1" }, o.main);
    const aside = o.aside ? el("div", { class: "ls-aside" }, o.aside) : null;
    const app = el("div", { class: "ls-app" + (o.className ? " " + o.className : "") }, head, player, notice, main, aside, bottom);

    const setPx = (name, node) => rootStyle.setProperty(name, (node ? Math.ceil(node.getBoundingClientRect().height) : 0) + "px");
    let keyboard = false, destroyed = false;
    function measure() {
      if (destroyed) return;
      const vv = window.visualViewport;
      // Bàn phím ảo thu nhỏ visualViewport mà không đổi innerHeight. Phóng to bằng hai ngón (scale > 1) không tính là bàn phím.
      const kb = !!vv && Math.abs(vv.scale - 1) < 0.02 && window.innerHeight - vv.height > 120;
      rootStyle.setProperty("--listening-visible-height", kb ? Math.round(vv.height) + "px" : "100dvh");
      app.style.top = kb && vv.offsetTop ? Math.round(vv.offsetTop) + "px" : "";
      app.classList.toggle("is-keyboard", kb);
      setPx("--listening-header-height", head);
      setPx("--listening-player-height", player);
      rootStyle.setProperty("--listening-bottom-height", Math.max(0, Math.ceil(app.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom)) + "px");
      rootStyle.setProperty("--listening-content-height", main.clientHeight + "px");
      if (kb !== keyboard) { keyboard = kb; keepFocusVisible(); }
    }
    // Bàn phím vừa mở/đóng, xoay máy, đổi kích thước cửa sổ: giữ ô đang nhập trong vùng nhìn thấy.
    function keepFocusVisible() {
      const a = document.activeElement;
      if (a && a !== main && main.contains(a) && a.matches("input, select, textarea")) scrollQuestionIntoVisibleArea(o.blockOf ? o.blockOf(a) : a, { smooth: false });
    }
    let raf = 0;
    const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; measure(); }); };
    const onResize = () => { measure(); keepFocusVisible(); };
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(later) : null;
    if (ro) [head, player, notice, aside, bottom, main].forEach((n) => n && ro.observe(n));
    window.addEventListener("resize", onResize);
    if (window.visualViewport) { visualViewport.addEventListener("resize", measure); visualViewport.addEventListener("scroll", measure); }

    document.body.classList.add("ls-focus");
    later();
    active = {
      el: app, main, aside,
      scrollTop() { main.scrollTop = 0; },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        cancelAnimationFrame(raf);
        if (ro) ro.disconnect();
        window.removeEventListener("resize", onResize);
        if (window.visualViewport) { visualViewport.removeEventListener("resize", measure); visualViewport.removeEventListener("scroll", measure); }
        ["header", "player", "bottom", "visible", "content"].forEach((k) => rootStyle.removeProperty("--listening-" + k + "-height"));
        document.body.classList.remove("ls-focus");
        app.remove();
        if (active === this) active = null;
      }
    };
    return active;
  }

  // ================= Header gọn =================
  /** back: { href, text, onclick }; title: ["TOEIC", "Part 1", "Test 01"]; status: các nút trạng thái (tiến độ, đồng hồ). */
  function createHeader(o) {
    const back = el("a", { class: "ls-back", href: o.back.href, "aria-label": o.back.label || "Về danh sách đề", title: o.back.label || "Về danh sách đề", onclick: o.back.onclick },
      icon("back"), el("span", { class: "ls-back-text" }, o.back.text || "Danh sách"));
    const long = o.title.join(" · ");
    return el("header", { class: "ls-header" }, back,
      el("h1", { class: "ls-title", title: long },
        el("span", { class: "ls-title-long" }, long),
        el("span", { class: "ls-title-short", "aria-hidden": "true" }, o.shortTitle || long)),
      o.badge || null,
      el("div", { class: "ls-status" }, o.status),
      el("div", { class: "ls-actions" }, o.submit, o.settings ? o.settings.el : null));
  }

  // ================= Menu cài đặt =================
  let menuSeq = 0;
  const readUi = () => { try { return JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch (e) { return {}; } };
  function applyFont(i) {
    rootStyle.setProperty("--ls-fs", String(FONT_STEPS[i]));
    try { localStorage.setItem(UI_KEY, JSON.stringify(Object.assign(readUi(), { font: i }))); } catch (e) { /* bỏ qua */ }
  }
  function fontControl() {
    let cur = FONT_STEPS[readUi().font] ? readUi().font : 0;
    const btns = ["A", "A+", "A++"].map((t, i) => el("button", { type: "button", class: "ls-seg-btn", "aria-label": ["Cỡ chữ chuẩn", "Cỡ chữ lớn", "Cỡ chữ rất lớn"][i], onclick: () => { cur = i; applyFont(i); paint(); } }, t));
    const paint = () => btns.forEach((b, i) => b.setAttribute("aria-pressed", String(i === cur)));
    rootStyle.setProperty("--ls-fs", String(FONT_STEPS[cur]));
    paint();
    return el("div", { class: "ls-seg", role: "group", "aria-label": "Cỡ chữ" }, btns);
  }

  /**
   * sections: [{ title, nodes }]; guide: [chuỗi hoặc phần tử]; shortcuts: [[phím, tác dụng]].
   * Menu nổi trên nội dung (không đẩy đề). Đóng bằng Escape, bấm ra ngoài, nút đóng hoặc bấm lại bánh răng.
   */
  function createSettings(o) {
    const id = "ls-settings-" + (++menuSeq);
    const group = (title, nodes) => el("section", { class: "ls-set-group" }, title ? el("h3", {}, title) : null, nodes);
    const closeBtn = el("button", { type: "button", class: "ls-set-close", "aria-label": "Đóng cài đặt" }, icon("close"));
    const panel = el("div", { class: "ls-set-panel", id, role: "dialog", "aria-label": "Cài đặt và hướng dẫn", tabindex: "-1", hidden: true },
      el("div", { class: "ls-set-head" }, el("h2", {}, "Cài đặt"), closeBtn),
      (o.sections || []).filter(Boolean).map((s) => group(s.title, s.nodes)),
      o.fontSize === false ? null : group("Cỡ chữ", fontControl()),
      o.guide && o.guide.length ? group("Hướng dẫn", el("ul", { class: "ls-guide" }, o.guide.filter(Boolean).map((g) => el("li", {}, g)))) : null,
      o.shortcuts && o.shortcuts.length ? group("Phím tắt", el("dl", { class: "ls-keys" }, o.shortcuts.map(([k, d]) => el("div", {}, el("dt", {}, k.split(" ").map((x) => el("kbd", {}, x))), el("dd", {}, d))))) : null);
    const btn = el("button", { type: "button", class: "ls-icon-btn ls-gear", "aria-label": "Cài đặt và hướng dẫn", title: "Cài đặt và hướng dẫn", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-controls": id }, icon("gear"));
    const box = el("div", { class: "ls-settings" }, btn, panel);

    const onDown = (e) => { if (!box.contains(e.target)) close(false); };
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(true); } };
    const onFocus = (e) => { if (!box.contains(e.target)) close(false); };   // Tab ra khỏi menu
    function open() {
      panel.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      document.addEventListener("pointerdown", onDown, true);
      document.addEventListener("keydown", onKey, true);
      document.addEventListener("focusin", onFocus);
      panel.focus({ preventScroll: true });
    }
    function close(returnFocus) {
      if (panel.hidden) return;
      panel.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocus);
      if (returnFocus) btn.focus({ preventScroll: true });
    }
    btn.addEventListener("click", () => (panel.hidden ? open() : close(true)));
    closeBtn.addEventListener("click", () => close(true));
    return { el: box, open, close };
  }
  /** Một dòng bật/tắt trong menu (input có sẵn của từng Part/Section, giữ nguyên listener). */
  const settingRow = (input, text) => el("label", { class: "ls-check" }, input, el("span", {}, text));

  // ================= Thanh audio cho <audio> có sẵn (TOEIC) =================
  /**
   * Thay thanh điều khiển mặc định của trình duyệt bằng MỘT nút duy nhất: "Bắt đầu" / "Nghe tiếp" ở lần đầu, sau đó là Phát/Tạm dừng.
   * Nút này luôn đi qua bước khởi tạo (onStart, tua tới chỗ nghe dở). Không tạo <audio> mới.
   * o: { duration, resumeAt, startLabel, speeds, onStart, onBlocked }
   */
  function createAudioBar(audio, o) {
    audio.controls = false;
    audio.hidden = true;
    const resumeAt = o.resumeAt > 1 ? o.resumeAt : 0;
    let started = false, dragging = false;

    const playBtn = el("button", { type: "button", class: "ls-play p1-start" });
    const seek = el("input", { type: "range", class: "ls-seek", min: "0", max: String(Math.max(1, Math.round(o.duration || 0))), step: "1", value: String(resumeAt), disabled: true, "aria-label": "Vị trí audio" });
    const cur = el("span", { class: "ls-time-cur" }, fmtTime(resumeAt));
    const tot = el("span", { class: "ls-time-tot" }, o.duration ? fmtTime(o.duration) : "--:--");
    const speed = el("select", { class: "ls-speed p1-speed", "aria-label": "Tốc độ phát", title: "Tốc độ phát" },
      o.speeds.map((s) => el("option", { value: String(s), selected: s === 1 }, s + "×")));
    const muteBtn = el("button", { type: "button", class: "ls-icon-btn ls-mute" });
    const vol = el("input", { type: "range", class: "ls-vol p3-volume", min: "0", max: "1", step: "0.05", value: "1", "aria-label": "Âm lượng" });
    const errBox = el("div", { class: "ls-audio-error p1-audio-error", role: "alert", hidden: true }, "Không tải được file nghe.",
      el("button", { class: "btn btn-sm btn-outline", type: "button", onclick: () => { errBox.hidden = true; audio.load(); } }, "Thử lại"));
    const extra = el("div", { class: "ls-audio-extra" });
    const box = el("section", { class: "ls-audio p1-audio", "aria-label": "Trình phát audio của đề" },
      el("div", { class: "ls-audio-row" }, playBtn,
        el("div", { class: "ls-track" }, cur, seek, tot), extra,
        el("div", { class: "ls-audio-side" }, speed, muteBtn, vol)),
      errBox, audio);

    function paintPlay() {
      const playing = !audio.paused && !audio.ended;
      const first = !started;
      const label = first ? (resumeAt ? "Nghe tiếp " + fmtTime(resumeAt) : o.startLabel || "Bắt đầu") : playing ? "Tạm dừng audio" : "Phát audio";
      playBtn.classList.toggle("is-first", first);
      playBtn.setAttribute("aria-label", label);
      playBtn.replaceChildren(icon(playing ? "pause" : "play"), ...(first ? [el("span", {}, label)] : []));
      box.classList.toggle("is-playing", playing);
    }
    function paintTime() {
      if (dragging) return;
      const t = audio.currentTime;
      cur.textContent = fmtTime(t);
      seek.value = String(t);
      seek.setAttribute("aria-valuetext", fmtTime(t) + " trên " + tot.textContent);
    }
    function paintVol() {
      const off = audio.muted || audio.volume === 0;
      muteBtn.replaceChildren(icon(off ? "mute" : "vol"));
      muteBtn.setAttribute("aria-label", off ? "Bật âm thanh" : "Tắt tiếng");
      muteBtn.title = off ? "Bật âm thanh" : "Tắt tiếng";
    }
    function markStarted() {
      if (started) return;
      started = true;
      if (o.onStart) o.onStart();
    }
    playBtn.addEventListener("click", () => {
      if (!audio.paused && !audio.ended) { audio.pause(); return; }
      if (!started && resumeAt && audio.currentTime < 1) {
        const go = () => { try { audio.currentTime = resumeAt; } catch (e) { /* bỏ qua */ } };
        if (audio.readyState >= 1) go(); else audio.addEventListener("loadedmetadata", go, { once: true });
      }
      const p = audio.play();
      if (p && p.catch) p.catch((e) => { if (!e || e.name !== "AbortError") { if (o.onBlocked) o.onBlocked(); } });
      markStarted();
      paintPlay();
    });
    audio.addEventListener("play", () => { markStarted(); paintPlay(); });
    ["pause", "ended"].forEach((ev) => audio.addEventListener(ev, paintPlay));
    audio.addEventListener("loadedmetadata", () => {
      seek.disabled = false;
      if (Number.isFinite(audio.duration)) { seek.max = String(audio.duration); tot.textContent = fmtTime(audio.duration); }
    });
    ["timeupdate", "seeked"].forEach((ev) => audio.addEventListener(ev, () => { if (audio.readyState >= 1) paintTime(); }));
    audio.addEventListener("error", () => { if (audio.getAttribute("src")) errBox.hidden = false; });
    audio.addEventListener("volumechange", paintVol);
    seek.addEventListener("input", () => { dragging = true; cur.textContent = fmtTime(Number(seek.value)); });
    seek.addEventListener("change", () => { dragging = false; audio.currentTime = Number(seek.value); });
    speed.addEventListener("change", () => { audio.playbackRate = Number(speed.value) || 1; });
    vol.addEventListener("input", () => { audio.volume = Number(vol.value); if (audio.muted && audio.volume > 0) audio.muted = false; });
    muteBtn.addEventListener("click", () => {
      if (audio.volume === 0) { audio.volume = 1; vol.value = "1"; audio.muted = false; } else audio.muted = !audio.muted;
    });
    paintPlay(); paintVol();
    return { el: box, extra };
  }

  window.ListeningUI = { createApp, createHeader, createSettings, settingRow, createAudioBar, scrollQuestionIntoVisibleArea, visibleArea, icon };
})();
