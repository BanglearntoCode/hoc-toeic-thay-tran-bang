/*
 * CHỮA BÀI TỪNG CÂU – dùng chung cho TOEIC Listening Part 1 và Part 2 (App.ToeicReview)
 * ======================================================================================
 * Style: assets/css/toeic.css (tiền tố rv-). Cần tải SAU common.js và listening-ui.js.
 *
 *   createReview({ kind, items, audio, media, defaults })  → { el, settings, shortcuts, enter, destroy }
 *       Khu chữa bài: ảnh (nếu có) + chi tiết câu đang xem + bảng số câu có bộ lọc.
 *   createSummary({ ... })                                  → thanh kết quả một hàng, phần phụ nằm trong "Chi tiết"
 *
 * items: [{ id, number, options, mine, status, key, keyLabel, flagged, clip, prompt, promptVi, en, vi, ex, summary, vocab }]
 *   status "correct" | "wrong" | "blank" | "unscored" | null (lượt chưa chấm); key "" nếu không được hiện đáp án
 *   clip   { start, end } lấy từ database, hoặc null. KHÔNG có mốc thì không hiện nút nghe riêng câu; học sinh nghe cả bài
 *          và có thể tự đặt điểm đầu, điểm cuối tại chỗ đang nghe để lặp.
 *
 * Module này chỉ ĐỌC lượt đã nộp. Lượt "thử nghe lại" chỉ nằm trong bộ nhớ của trang: không ghi lịch sử, không đổi điểm,
 * không gửi Google Sheets. Thứ duy nhất được lưu là tùy chọn hiển thị (khóa tb-toeic-review-v1).
 * Mọi chữ từ database đi qua textContent (App.el).
 */
(function () {
  "use strict";

  const App = window.App || {};
  const LS = window.ListeningUI;
  if (!App.el || !LS) return;
  const { el } = App;

  const PREF_KEY = "tb-toeic-review-v1";
  const SPEEDS = [0.5, 0.75, 1, 1.25];
  const SKIP = 3;
  const STATUS = {
    correct: { label: "Đúng", cls: "is-correct", mark: "✓" },
    wrong: { label: "Sai", cls: "is-wrong", mark: "✗" },
    blank: { label: "Bỏ trống", cls: "is-blank", mark: "–" },
    unscored: { label: "Không tính điểm", cls: "is-unscored", mark: "•" }
  };
  const isBlank = (q) => (q.status ? q.status === "blank" : !q.mine);
  const FILTERS = [
    { id: "all", label: "Tất cả", test: () => true },
    { id: "wrong", label: "Câu sai", test: (q) => q.status === "wrong", empty: "Không có câu sai nào." },
    { id: "blank", label: "Bỏ trống", test: isBlank, empty: "Không có câu bỏ trống." },
    { id: "miss", label: "Sai và bỏ trống", test: (q) => q.status === "wrong" || isBlank(q), empty: "Không có câu sai hay bỏ trống. Em làm tốt lắm!" },
    { id: "flag", label: "Đã đánh dấu", test: (q) => q.flagged, empty: "Em chưa đánh dấu câu nào." }
  ];

  function readPrefs() { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { return {}; } }
  function writePrefs(kind, prefs) {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(Object.assign(readPrefs(), { [kind]: prefs }))); } catch (e) { /* bỏ qua */ }
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  }

  function vocabItem(v) {
    return el("li", {},
      el("p", {}, el("strong", { lang: "en" }, v.word), v.ipa ? " " + v.ipa : null, v.type ? el("em", {}, v.type) : null, v.meaning ? ": " + v.meaning : null),
      v.example ? el("p", { class: "rv-vex", lang: "en" }, v.example) : null,
      v.exampleTranslation ? el("p", { class: "rv-vi" }, v.exampleTranslation) : null);
  }

  // ================= Nghe một đoạn trên <audio> có sẵn =================
  /** Phát đoạn [start, end] một lần hoặc lặp lại. Học sinh tự tua ra ngoài đoạn → bỏ giới hạn, nghe tự do. */
  function createRange(audio, onChange) {
    let cur = null, internal = false, pendingMeta = null;
    const blocked = () => App.toast && App.toast("Chưa phát được audio. Em bấm nút phát trên thanh audio nhé.");
    function jump(t) {
      internal = true;
      try { audio.currentTime = t; } catch (e) { internal = false; }
    }
    function dropMeta() { if (pendingMeta) { audio.removeEventListener("loadedmetadata", pendingMeta); pendingMeta = null; } }
    function clear() {
      dropMeta();
      if (!cur) return;
      cur = null;
      onChange();
    }
    function start() {
      const p = audio.play();
      if (p && p.catch) p.catch((e) => { if (!e || e.name !== "AbortError") { clear(); blocked(); } });
    }
    const onTime = () => {
      if (!cur || pendingMeta || internal || audio.seeking || audio.currentTime < cur.end) return;
      if (audio.currentTime > cur.end + 2) return clear(); // học sinh tự tua qua cuối đoạn: nghe tự do, không dừng
      if (cur.loop) jump(cur.start);
      else { audio.pause(); clear(); }
    };
    const onSeeked = () => {
      if (internal) { internal = false; return; }
      if (cur && (audio.currentTime < cur.start - 0.5 || audio.currentTime > cur.end + 0.5)) clear();
    };
    const onEnded = () => { if (cur && cur.loop) { jump(cur.start); start(); } else clear(); };
    const evs = { timeupdate: onTime, seeked: onSeeked, ended: onEnded, play: onChange, pause: onChange };
    Object.keys(evs).forEach((k) => audio.addEventListener(k, evs[k]));
    return {
      get active() { return cur; },
      play(range, loop) {
        dropMeta();
        cur = { start: range.start, end: range.end, loop: !!loop };
        if (audio.readyState >= 1) jump(range.start);
        else {
          pendingMeta = () => { pendingMeta = null; jump(range.start); };
          audio.addEventListener("loadedmetadata", pendingMeta, { once: true });
        }
        start();
        onChange();
      },
      setLoop(on) { if (cur) { cur.loop = !!on; onChange(); } },
      clear,
      /** Dừng hẳn đoạn đang phát (đổi câu). Đang nghe cả bài thì không đụng tới. */
      stop() { if (cur) { audio.pause(); clear(); } },
      /** Nghe cả bài từ chỗ hiện tại. Đang phát một đoạn thì bỏ giới hạn và phát tiếp; đang nghe cả bài thì tạm dừng. */
      whole() {
        const inRange = !!cur;
        clear();
        if (audio.paused || audio.ended) start(); else if (!inRange) audio.pause();
      },
      skip(d) {
        if (audio.readyState < 1) return;
        const lo = cur ? cur.start : 0, hi = cur ? cur.end - 0.2 : (audio.duration || 0);
        audio.currentTime = Math.max(lo, Math.min(hi, audio.currentTime + d));
      },
      destroy() { dropMeta(); cur = null; Object.keys(evs).forEach((k) => audio.removeEventListener(k, evs[k])); }
    };
  }

  // ================= Khu chữa bài =================
  function createReview(o) {
    const { items, audio, kind } = o;
    const prefs = Object.assign({ promptVi: true, vi: false, ex: false, vocab: false, auto: false }, readPrefs()[kind]);
    const hasClips = items.some((q) => q.clip);
    const filters = FILTERS.filter((f) => f.id === "all" || (f.id === "flag" ? o.canFlag : f.id === "blank" || items.some((q) => q.status)));
    const media = {};
    let filter = filters[0], cur = 0, trying = false;
    let tries = {}, revealed = {};       // chỉ trong bộ nhớ trang
    let from = null;                     // điểm đầu đoạn lặp học sinh tự đặt (câu không có mốc)

    const visible = () => items.filter(filter.test);
    const hidden = (q) => trying && !revealed[q.id];

    // ----- Phần cố định (không vẽ lại, nên không mất focus bàn phím) -----
    const title = el("h2", { class: "rv-num", tabindex: "-1" });
    const badge = el("span", { class: "p1-badge" });
    const flag = el("span", { class: "rv-flag", title: "Em đã đánh dấu câu này khi làm bài" }, "⚑ Đã đánh dấu");
    const prev = el("button", { class: "btn btn-outline rv-step", type: "button", "aria-label": "Câu trước", onclick: () => step(-1) }, "← ", el("span", {}, "Câu trước"));
    const next = el("button", { class: "btn btn-outline rv-step", type: "button", "aria-label": "Câu sau", onclick: () => step(1) }, el("span", {}, "Câu sau"), " →");
    const place = el("span", { class: "rv-place", "aria-live": "polite" });
    const verdict = el("p", { class: "rv-verdict" });
    const tryInput = el("input", { type: "checkbox", class: "rv-try", onchange: () => { trying = tryInput.checked; tries = {}; revealed = {}; render(); } });
    const body = el("div", { class: "rv-body" });
    const mediaBox = el("div", { class: "rv-media" });

    // ----- Audio -----
    const range = createRange(audio, paintAudio);
    const btn = (cls, onclick, text, label) => el("button", { type: "button", class: "rv-ab " + cls, onclick, "aria-label": label || null, title: label || null }, text);
    const replayBtn = btn("rv-replay", replay, "");
    const loopBtn = btn("rv-loop", toggleLoop, "");
    const wholeBtn = btn("rv-whole", () => range.whole(), "");
    const speedBtns = SPEEDS.map((s) => el("button", { type: "button", class: "rv-speed", "aria-label": "Tốc độ " + s, onclick: () => { audio.playbackRate = s; } }, s + "x"));
    const noClip = el("p", { class: "rv-noclip" }, "Câu này chưa có mốc thời gian riêng. Em nghe cả bài rồi đặt điểm đầu, điểm cuối để lặp.");
    const audioBox = el("div", { class: "rv-audio", role: "group", "aria-label": "Nghe lại" },
      replayBtn, wholeBtn, loopBtn,
      btn("rv-back3", () => range.skip(-SKIP), "−3s", "Tua lùi 3 giây"), btn("rv-fwd3", () => range.skip(SKIP), "+3s", "Tua tiến 3 giây"),
      el("div", { class: "rv-speeds", role: "group", "aria-label": "Tốc độ phát" }, speedBtns));

    function replay() {
      const q = items[cur];
      if (!q.clip) return;
      if (range.active && !audio.paused && !range.active.loop) range.stop();
      else range.play(q.clip, false);
    }
    /** Có mốc: bật/tắt lặp đoạn của câu. Không có mốc: bấm lần 1 đặt điểm đầu, lần 2 đặt điểm cuối và lặp, lần 3 bỏ lặp. */
    function toggleLoop() {
      const q = items[cur], act = range.active;
      if (q.clip) {
        if (!act) range.play(q.clip, true); else range.setLoop(!act.loop);
        return;
      }
      const t = audio.currentTime;
      if (act) { from = null; range.clear(); }
      else if (from == null) from = t;
      else if (t < from + 0.5) { if (App.toast) App.toast("Em nghe thêm rồi đặt điểm cuối, sau điểm đầu " + fmtTime(from) + " nhé."); }
      else range.play({ start: from, end: t }, true);
      paintAudio();
    }
    function paintAudio() {
      const q = items[cur], act = range.active, playing = !audio.paused && !audio.ended, clip = !!q.clip;
      const once = !!act && !act.loop && playing, whole = !act && playing;
      replayBtn.hidden = !clip; noClip.hidden = clip;
      if (clip) replayBtn.replaceChildren(LS.icon(once ? "pause" : "play"), once ? "Dừng" : "Nghe lại câu", el("small", {}, fmtTime(q.clip.start) + "–" + fmtTime(q.clip.end)));
      loopBtn.textContent = clip ? "Lặp đoạn" : act ? "Bỏ lặp " + fmtTime(act.start) + "–" + fmtTime(act.end) : from == null ? "Lặp: đặt điểm đầu" : "Đặt điểm cuối (từ " + fmtTime(from) + ")";
      loopBtn.setAttribute("aria-pressed", String(!!(act && act.loop)));
      wholeBtn.replaceChildren(LS.icon(whole ? "pause" : "play"), whole ? "Tạm dừng" : "Nghe cả bài");
      wholeBtn.classList.toggle("is-main", !clip);
    }
    function paintSpeed() { speedBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(audio.playbackRate === SPEEDS[i]))); }
    if (SPEEDS.indexOf(audio.playbackRate) === -1) audio.playbackRate = 1; // tốc độ lúc làm bài (0.9x, 1.1x) không có ở đây
    audio.addEventListener("ratechange", paintSpeed);

    // ----- Nút bật/tắt phần mở rộng -----
    const toggles = [
      ["promptVi", "Dịch câu hỏi", (q) => q.promptVi],
      ["vi", kind === "p2" ? "Dịch phương án" : "Dịch nghĩa", (q) => q.options.some((L) => q.vi[L])],
      ["ex", "Vì sao sai", (q) => q.options.some((L) => L !== q.key && q.ex[L])],
      ["vocab", "Từ vựng", (q) => q.vocab.length]
    ].map(([k, text, has]) => ({ k, has, text, node: el("button", { type: "button", class: "rv-toggle", "data-k": k, onclick: () => { prefs[k] = !prefs[k]; writePrefs(kind, prefs); renderBody(); } }) }));
    const toggleBox = el("div", { class: "rv-toggles", role: "group", "aria-label": "Thông tin mở rộng" }, toggles.map((t) => t.node));

    const detail = el("section", { class: "rv-detail", "aria-label": "Chữa câu đang xem" },
      el("div", { class: "rv-head" }, title, badge, flag, el("div", { class: "rv-steps" }, prev, place, next)),
      el("div", { class: "rv-sub" }, verdict, el("label", { class: "rv-trybox" }, tryInput, el("span", {}, "Thử nghe lại trước khi xem đáp án"))),
      audioBox, noClip, toggleBox, body);
    const emptyBox = el("div", { class: "rv-empty", role: "status" });

    // ----- Bảng số câu -----
    const filterBtns = filters.map((f) => {
      const n = items.filter(f.test).length;
      return el("button", { type: "button", class: "rv-filter", "data-filter": f.id, onclick: () => setFilter(f) }, f.label, el("b", {}, String(n)));
    });
    const grid = el("ul", { class: "rv-grid" });
    const legendKeys = ["correct", "wrong", "blank", "unscored"].filter((k) => items.some((q) => q.status === k));
    const nav = el("nav", { class: "rv-nav", "aria-label": "Chọn câu để chữa" },
      el("div", { class: "rv-filters", role: "group", "aria-label": "Lọc câu" }, filterBtns), grid,
      legendKeys.length ? el("p", { class: "rv-legend" }, legendKeys.map((k) => el("span", { class: STATUS[k].cls }, STATUS[k].label))) : null);

    const root = el("div", { class: "rv rv-" + kind }, 
      o.media ? el("div", { class: "rv-left" }, mediaBox, nav) : null, detail, emptyBox, o.media ? null : nav);

    function renderNav() {
      const list = visible();
      const hadFocus = grid.contains(document.activeElement);
      grid.replaceChildren(...list.map((q) => {
        const isCur = q === items[cur], st = hidden(q) ? null : STATUS[q.status];
        return el("li", {}, el("button", {
          type: "button", class: "rv-n" + (st ? " " + st.cls : q.mine || hidden(q) ? "" : " is-blank") + (isCur ? " is-current" : ""), "aria-current": isCur ? "step" : null,
          "aria-label": "Câu " + q.number + (st ? ", " + st.label : "") + (q.flagged ? ", đã đánh dấu" : ""), onclick: () => show(items.indexOf(q))
        }, String(q.number), st ? el("small", { "aria-hidden": "true" }, st.mark) : null, q.flagged ? el("i", { "aria-hidden": "true" }, "⚑") : null));
      }));
      if (hadFocus) { const c = grid.querySelector(".is-current"); if (c) c.focus({ preventScroll: true }); }
      filterBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(filters[i] === filter)));
      const pos = list.indexOf(items[cur]);
      place.textContent = (filter.id === "all" ? "" : filter.label + " ") + (pos + 1) + "/" + list.length;
      // Nút đang giữ focus mà bị tắt sẽ làm rơi focus: chuyển sang nút còn lại.
      const f = document.activeElement;
      prev.disabled = pos <= 0; next.disabled = pos === -1 || pos >= list.length - 1;
      if ((f === prev || f === next) && f.disabled) (f === prev ? next : prev).focus({ preventScroll: true });
    }

    function renderBody() {
      const q = items[cur], hide = hidden(q);
      toggleBox.hidden = hide || !toggles.some((t) => t.has(q));
      toggles.forEach((t) => {
        t.node.hidden = !t.has(q);
        t.node.setAttribute("aria-pressed", String(!!prefs[t.k]));
        t.node.textContent = t.text + (t.k === "vocab" ? " (" + q.vocab.length + ")" : "");
      });
      body.replaceChildren(...(hide ? tryNodes(q) : solutionNodes(q)).filter(Boolean));
    }

    /** Chế độ thử lại: chưa đưa transcript, đáp án, lời giải vào trang. */
    function tryNodes(q) {
      return [
        el("p", { class: "rv-try-note" }, "Nghe lại rồi thử chọn. Lượt thử này không đổi đáp án đã nộp và không tính điểm."),
        el("div", { class: "rv-try-opts", role: "group", "aria-label": "Thử chọn đáp án" }, q.options.map((L) => el("button", {
          type: "button", class: "rv-try-opt", "data-l": L, "aria-pressed": String(tries[q.id] === L), onclick: () => pickTry(L)
        }, L))),
        el("button", { type: "button", class: "btn rv-reveal", onclick: () => { revealed[q.id] = true; render(); title.focus({ preventScroll: true }); } }, "Xem đáp án và giải thích")
      ];
    }
    function pickTry(L) {
      tries[items[cur].id] = L;
      body.querySelectorAll(".rv-try-opt").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.l === L)));
    }

    function solutionNodes(q) {
      const t = tries[q.id];
      const anyEn = q.prompt || q.options.some((L) => q.en[L]);
      return [
        trying && t ? el("p", { class: "rv-try-result" }, "Lượt thử: em chọn " + t + (q.key ? (t === q.key ? ", đúng rồi." : ", chưa đúng.") : ".") + " Điểm bài đã nộp giữ nguyên.") : null,
        q.prompt || (q.promptVi && prefs.promptVi) ? el("div", { class: "rv-prompt" },
          q.prompt ? el("p", { class: "rv-en", lang: "en" }, q.prompt) : null,
          q.promptVi && prefs.promptVi ? el("p", { class: "rv-vi" }, q.promptVi) : null) : null,
        anyEn ? null : el("p", { class: "rv-missing" }, "Câu này chưa có transcript. Em nghe lại audio nhé."),
        el("ol", { class: "rv-opts", "aria-label": "Các phương án" }, q.options.map((L) => optionRow(q, L))),
        q.summary ? el("div", { class: "rv-expl" }, el("h3", {}, "Giải thích đáp án"), el("p", {}, q.summary)) : null,
        q.vocab.length && prefs.vocab ? el("section", { class: "rv-vocab", "aria-label": "Từ vựng" }, el("h3", {}, "Từ vựng"), el("ul", {}, q.vocab.map(vocabItem))) : null
      ];
    }
    function optionRow(q, L) {
      const isMine = L === q.mine, isKey = !!q.key && L === q.key, scored = q.status && q.status !== "unscored";
      let cls = "", tag = "";
      if (isKey && scored) { cls = " is-right"; tag = isMine ? "✓ Em chọn đúng" : "✓ Đáp án đúng"; }
      else if (isKey) { cls = " is-hint"; tag = q.keyLabel + (isMine ? " · Em chọn" : ""); }
      else if (isMine && q.status === "wrong") { cls = " is-wrong"; tag = "✗ Em chọn"; }
      else if (isMine) { cls = " is-mine"; tag = "Em chọn"; }
      return el("li", { class: "rv-opt" + cls, "data-l": L },
        el("b", { class: "rv-letter" }, L),
        el("div", { class: "rv-opt-text" },
          q.en[L] ? el("p", { class: "rv-en", lang: "en" }, q.en[L]) : null,
          prefs.vi && q.vi[L] ? el("p", { class: "rv-vi" }, q.vi[L]) : null,
          prefs.ex && !isKey && q.ex[L] ? el("p", { class: "rv-ex" }, q.ex[L]) : null),
        tag ? el("span", { class: "rv-tag" }, tag) : null);
    }
    function render() {
      const empty = !visible().length;
      root.classList.toggle("is-empty", empty);
      detail.hidden = mediaBox.hidden = empty;
      emptyBox.hidden = !empty;
      if (empty) {
        emptyBox.replaceChildren(el("p", {}, filter.empty), el("button", { type: "button", class: "btn btn-outline", onclick: () => { setFilter(filters[0]); filterBtns[0].focus({ preventScroll: true }); } }, "Xem tất cả câu"));
        return renderNav();
      }
      const q = items[cur], hide = hidden(q), st = hide ? null : STATUS[q.status];
      title.textContent = "Câu " + q.number;
      badge.hidden = !st;
      badge.className = "p1-badge" + (st ? " " + st.cls : "");
      badge.textContent = st ? st.label : "";
      flag.hidden = !q.flagged;
      if (hide) verdict.replaceChildren("Kết quả đang tạm ẩn");
      else verdict.replaceChildren(
        q.mine ? el("span", {}, "Em chọn ", el("strong", { class: st ? st.cls : null }, q.mine)) : el("span", {}, "Em bỏ trống câu này"),
        ...(q.key ? [el("span", {}, q.keyLabel + " ", el("strong", { class: q.status === "unscored" ? "is-unscored" : "is-correct" }, q.key))] : []));
      if (o.media) {
        media[q.id] = media[q.id] || o.media(q);
        if (mediaBox.firstChild !== media[q.id]) mediaBox.replaceChildren(media[q.id]);
      }
      paintAudio();
      renderBody();
      renderNav();
    }

    function show(i) {
      if (i < 0 || i >= items.length) return;
      if (i !== cur) {
        range.stop();                 // hủy đoạn và vòng lặp của câu cũ
        from = null;
        cur = i;
        if (prefs.auto && items[i].clip) range.play(items[i].clip, false);
      }
      render();
      backToTop();
    }
    function step(d) {
      const list = visible(), i = list.indexOf(items[cur]) + d;
      if (list.length && i >= 0 && i < list.length) show(items.indexOf(list[i]));
    }
    function setFilter(f) {
      filter = f;
      const list = visible();
      if (list.length && f.id !== "all") show(items.indexOf(list[0])); // chọn bộ lọc: bắt đầu từ câu đầu tiên của nhóm
      else { if (!list.length) range.stop(); render(); }
    }

    // ----- Cuộn: chỉ khi đầu khu chữa bài đã trôi lên trên vùng nhìn thấy -----
    const scroller = () => root.closest(".ls-main");
    const offset = () => root.getBoundingClientRect().top - scroller().getBoundingClientRect().top;
    function backToTop() { const s = scroller(); if (s && offset() < 0) s.scrollTop += offset() - 8; }
    function enter() {
      const s = scroller();
      if (!s) return;
      s.scrollTop += offset() - 8;
      title.focus({ preventScroll: true });
    }

    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target;
      if (t && t.matches && t.matches("select, textarea, input:not([type=checkbox])")) return;
      if (root.classList.contains("is-empty") || document.querySelector("dialog[open], .modal-backdrop, .ls-set-panel:not([hidden])")) return;
      const k = e.key.toUpperCase(), q = items[cur];
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") step(e.key === "ArrowLeft" ? -1 : 1);
      else if (k === "R") { if (q.clip) range.play(q.clip, false); else range.whole(); }
      else if (hidden(q) && q.options.indexOf(k) !== -1) pickTry(k);
      else return;
      e.preventDefault();
    }
    document.addEventListener("keydown", onKey);

    const autoInput = el("input", { type: "checkbox", checked: prefs.auto, onchange: () => { prefs.auto = autoInput.checked; writePrefs(kind, prefs); } });
    paintSpeed();
    render();
    return {
      el: root, enter,
      settings: hasClips ? [{ title: "Nghe lại", nodes: LS.settingRow(autoInput, "Tự phát đoạn nghe khi chuyển câu") }] : [],
      shortcuts: [["← →", "Câu trước, câu sau"], ["R", hasClips ? "Nghe lại câu" : "Nghe cả bài, tạm dừng"]],
      destroy() { document.removeEventListener("keydown", onKey); audio.removeEventListener("ratechange", paintSpeed); range.destroy(); }
    };
  }

  // ================= Thanh kết quả =================
  /** o: { main, percent, chips: [[lớp, chữ]], notice, actions, status, details } */
  function createSummary(o) {
    const part = Number(new URLSearchParams(location.search).get("part")) || 1;
    const staff = !!App.ToeicStaffView;   // giáo viên xem bài đã nộp: không mời làm đề tiếp hay mở sổ tay
    const next = !staff && App.Toeic && App.Toeic.nextTest ? App.Toeic.nextTest() : null;
    return el("section", { class: "p1-score rv-score", "aria-label": "Kết quả" },
      el("div", { class: "p1-score-main" }, el("span", { class: "p1-score-num" }, o.main), o.percent != null ? el("span", { class: "p1-score-pct" }, o.percent + "%") : null),
      el("ul", { class: "p1-score-chips" }, o.chips.map(([cls, text]) => el("li", { class: cls }, text))),
      el("div", { class: "rv-actions" }, o.actions, next ? el("a", { class: "btn btn-outline rv-next", href: next.href }, "Đề tiếp theo", el("span", { class: "sr-only" }, ": " + next.title)) : null),
      o.notice ? el("p", { class: "rv-notice" + (staff ? " is-staff" : "") }, o.notice) : null,
      o.status || null,
      el("details", { class: "rv-more" }, el("summary", {}, "Chi tiết"), el("div", { class: "rv-more-body" }, o.details, staff ? null : el("p", {}, el("a", { class: "rv-book", href: "so-tay.html?khoa=toeic-p" + part }, "Sổ tay câu sai")))));
  }

  // parts: phần dùng lại cho khu chữa bài theo nhóm của Part 3, Part 4 (toeic-group-review.js)
  App.ToeicReview = { createReview, createSummary, parts: { SPEEDS, SKIP, STATUS, FILTERS, readPrefs, writePrefs, fmtTime, vocabItem, createRange } };
})();
