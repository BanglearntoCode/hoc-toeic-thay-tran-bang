/*
 * CHỮA BÀI THEO NHÓM – TOEIC Listening Part 3 (hội thoại) và Part 4 (bài nói) (App.ToeicGroupReview)
 * ====================================================================================================
 * Hai cột: transcript bên trái, một câu đang chữa bên phải; danh sách nhóm và câu nằm ở thanh dưới.
 * Style: assets/css/toeic.css (tiền tố gr-, dùng lại rv-). Cần tải SAU toeic-review.js.
 *
 *   create({ kind, noun, audio, extra, data, att, graded }) → { el, nav, settings, guide, shortcuts, enter, destroy }
 *     data: mô hình đề do part-3.js / part-4.js dựng (groups[].raw, questions[].raw là dữ liệu gốc)
 *     att:  lượt đã nộp. Module chỉ ĐỌC: không ghi lịch sử, không đổi điểm, không gửi Google Sheets.
 *
 * MỐC THỜI GIAN VÀ DẪN CHỨNG (chỉ dùng cái database thật sự có, không suy đoán):
 *   - Nhóm có startSec/endSec          → "Nghe lại hội thoại / bài nói", "Lặp đoạn".
 *   - Nhóm không có mốc                → nghe cả bài, học sinh tự đặt điểm đầu, điểm cuối để lặp.
 *   - q.evidenceLines: [0, 2]          (tùy chọn) số thứ tự phần tử transcript[] là dẫn chứng → tô xanh, cuộn tới đó.
 *   - q.startSec/endSec hẹp hơn mốc nhóm VÀ có evidenceLines → thêm nút "Nghe đoạn chứa đáp án".
 *   - group.transcriptTimes: [[đầu, cuối], …] (tùy chọn, giây, cùng độ dài transcript[]) → tô vàng câu đang phát, tự cuộn.
 *   Database hiện tại chỉ có mốc nhóm nên ba tính năng sau tự ẩn.
 */
(function () {
  "use strict";

  const App = window.App || {};
  const LS = window.ListeningUI;
  if (!App.el || !LS || !App.ToeicReview) return;
  const { el } = App;
  const { SPEEDS, SKIP, STATUS, FILTERS, readPrefs, writePrefs, fmtTime, vocabItem, createRange } = App.ToeicReview.parts;

  const text = (v) => (typeof v === "string" && v.trim() ? v : "");
  const list = (v) => (Array.isArray(v) ? v : []);
  function span(a, b) {
    if (typeof a !== "number" || typeof b !== "number") return null;
    return Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b > a ? { start: a, end: b } : null;
  }

  // ================= Dữ liệu gốc → dữ liệu hiển thị =================
  function buildGroup(g, kind) {
    const en = list(g.raw.transcript), vi = list(g.raw.translation), times = list(g.raw.transcriptTimes);
    // Part 3: database ghi lời thoại theo lượt A, B, A, B… (không có tên hay giới tính). Part 4: một người nói, không gắn nhãn.
    const lines = en.map((line, i) => ({
      index: i, en: text(line), vi: text(vi[i]), speaker: kind === "p3" ? (i % 2 ? "B" : "A") : "",
      time: times.length === en.length && Array.isArray(times[i]) ? span(times[i][0], times[i][1]) : null
    })).filter((x) => x.en);
    return { label: g.label, short: g.label.replace(/\D+/g, ""), range: g.range, clip: g.clip, images: g.images, lines, timed: lines.some((x) => x.time), items: [] };
  }
  function buildItem(q, group, o) {
    const { att, graded, data } = o, raw = q.raw, ex = raw.explanation || {};
    const status = graded ? att.results[q.id] || null : null;
    const own = span(raw.startSec, raw.endSec);
    const evidence = list(raw.evidenceLines).filter((i) => group.lines.some((x) => x.index === i));
    const narrower = own && group.clip && own.start >= group.clip.start && own.end <= group.clip.end && own.end - own.start < group.clip.end - group.clip.start;
    return {
      id: q.id, number: q.number, group, prompt: q.text, promptVi: text(raw.translation),
      options: q.options, ex: (L) => text(ex[L]), summary: text(ex.summary),
      vocab: list(raw.vocabulary).filter((v) => v && typeof v === "object" && text(v.word)),
      mine: (att.answers && att.answers[q.id]) || "", status,
      key: (data.testScoring && q.correctAnswer) || "",
      keyLabel: q.scorable && status !== "unscored" ? "Đáp án đúng" : "Đáp án gợi ý",
      flagged: !!(att.flags && att.flags[q.id]),
      evidence, clip: evidence.length && narrower ? own : null
    };
  }

  function create(o) {
    const { kind, noun, audio } = o;
    const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
    const scriptName = kind === "p3" ? "lời thoại" : "bài nói";
    const inAttempt = new Set(o.att.ids);
    const groups = [], items = [];
    o.data.groups.forEach((g) => {
      const qs = g.questions.filter((q) => inAttempt.has(q.id));
      if (!qs.length) return;
      const group = buildGroup(g, kind);
      group.items = qs.map((q) => buildItem(q, group, o));
      groups.push(group);
      items.push(...group.items);
    });

    const prefs = Object.assign({ promptVi: true, lineVi: false, ex: false, vocab: false, auto: false, follow: true }, readPrefs()[kind]);
    const save = () => writePrefs(kind, prefs);
    const hasStatus = items.some((q) => q.status);
    const filters = FILTERS.filter((f) => f.id === "all" || f.id === "flag" || f.id === "blank" || hasStatus);
    let filter = filters[0], cur = items[0], trying = false, pane = "q";
    let tries = {}, revealed = {};     // lượt thử nghe lại: chỉ trong bộ nhớ trang
    let from = null;                   // điểm đầu đoạn lặp tự đặt (nhóm không có mốc)
    const visible = () => items.filter(filter.test);
    const hidden = (q) => trying && !revealed[q.id];
    const statusOf = (q) => (hidden(q) ? null : STATUS[q.status] || null);
    const pressed = (b, on) => b.setAttribute("aria-pressed", String(!!on));

    // ================= Audio =================
    const range = createRange(audio, paintAudio);
    const btn = (cls, onclick, content, label) => el("button", { type: "button", class: "rv-ab " + cls, onclick, "aria-label": label || null, title: label || null }, content);
    const replayBtn = btn("rv-replay", replay, "");
    const loopBtn = btn("rv-loop", toggleLoop, "");
    const answerBtn = btn("gr-answer", () => toggleRange(cur.clip), "");
    const speed = el("select", { class: "gr-speed", "aria-label": "Tốc độ phát", title: "Tốc độ phát", onchange: () => { audio.playbackRate = Number(speed.value); } },
      SPEEDS.map((s) => el("option", { value: String(s) }, s + "x")));
    const wholeBtn = el("button", { class: "btn btn-sm btn-outline", type: "button", onclick: () => range.whole() }, "Nghe tiếp cả bài");
    o.extra.replaceChildren(wholeBtn);
    const audioBox = el("div", { class: "gr-audio", role: "group", "aria-label": "Nghe lại" }, replayBtn, loopBtn,
      btn("rv-back3", () => range.skip(-SKIP), "−3s", "Tua lùi 3 giây"), btn("rv-fwd3", () => range.skip(SKIP), "+3s", "Tua tiến 3 giây"), speed);

    const isActive = (clip) => !!(clip && range.active && range.active.start === clip.start && range.active.end === clip.end);
    function toggleRange(clip) {
      if (isActive(clip) && !audio.paused) return range.stop();
      paused = false;
      range.play(clip, false);
    }
    function replay() { if (cur.group.clip) toggleRange(cur.group.clip); else range.whole(); }
    /** Có mốc: lặp đoạn đang nghe (mặc định cả nhóm). Không có mốc: đặt điểm đầu, đặt điểm cuối, bỏ lặp. */
    function toggleLoop() {
      const act = range.active;
      if (cur.group.clip) { if (act) range.setLoop(!act.loop); else range.play(cur.group.clip, true); return; }
      const t = audio.currentTime;
      if (act) { from = null; range.clear(); }
      else if (from == null) from = t;
      else if (t < from + 0.5) { if (App.toast) App.toast("Em nghe thêm rồi đặt điểm cuối, sau điểm đầu " + fmtTime(from) + " nhé."); }
      else range.play({ start: from, end: t }, true);
      paintAudio();
    }
    function paintAudio() {
      const act = range.active, playing = !audio.paused && !audio.ended, clip = cur.group.clip;
      const on = clip ? playing && isActive(clip) : playing && !act;
      replayBtn.replaceChildren(LS.icon(on ? "pause" : "play"), ...(on ? ["Dừng"] : clip ? [el("span", {}, "Nghe lại", el("span", { class: "gr-noun" }, " " + noun))] : ["Nghe cả bài"]));
      replayBtn.setAttribute("aria-label", on ? "Dừng" : clip ? "Nghe lại " + noun : "Nghe cả bài");
      loopBtn.textContent = clip ? "Lặp đoạn" : act ? "Bỏ lặp " + fmtTime(act.start) + "–" + fmtTime(act.end) : from == null ? "Lặp: đặt điểm đầu" : "Đặt điểm cuối (từ " + fmtTime(from) + ")";
      pressed(loopBtn, act && act.loop);
      const ansOn = playing && isActive(cur.clip);
      answerBtn.replaceChildren(LS.icon(ansOn ? "pause" : "play"), ansOn ? "Dừng" : "Nghe đoạn chứa đáp án");
      wholeBtn.hidden = !act;
      paintLine();
    }
    const paintSpeed = () => { speed.value = String(audio.playbackRate); };
    if (SPEEDS.indexOf(audio.playbackRate) === -1) audio.playbackRate = 1; // 0.9x, 1.1x lúc làm bài không có ở đây

    // ================= Transcript =================
    const scriptTitle = el("h2", { class: "gr-title" });
    const lineViBtn = el("button", { type: "button", class: "rv-toggle", onclick: () => { prefs.lineVi = !prefs.lineVi; save(); renderScript(); } }, "Dịch " + scriptName);
    const followInput = el("input", { type: "checkbox", checked: prefs.follow, onchange: () => { prefs.follow = followInput.checked; paused = false; save(); paintLine(); followNow(); } });
    const followBox = el("label", { class: "gr-follow" }, followInput, el("span", {}, "Tự cuộn theo audio"));
    const backBtn = el("button", { type: "button", class: "gr-back", onclick: () => { paused = false; scrollToLine(playingLine); paintLine(); } }, "Về đoạn đang nghe");
    const lines = el("div", { class: "gr-lines", tabindex: "0", role: "region", "aria-label": "Transcript" });
    const script = el("section", { class: "gr-script", "aria-label": "Transcript " + noun },
      el("div", { class: "gr-shead" }, scriptTitle, followBox, lineViBtn), lines, backBtn);
    let lineNodes = new Map(), playingLine = null, paused = false;   // paused: học sinh vừa tự cuộn, tạm ngừng kéo theo audio

    function renderScript() {
      const g = cur.group, hide = hidden(cur);
      scriptTitle.textContent = g.label + " · " + g.range;
      lineNodes = new Map();
      playingLine = null;
      lineViBtn.hidden = hide || !g.lines.some((x) => x.vi);
      followBox.hidden = hide || !g.timed;
      pressed(lineViBtn, prefs.lineVi);
      const nodes = g.images.map((src) => el("img", { class: "gr-img", src, alt: "Hình đi kèm " + g.label }));
      if (hide) nodes.push(el("p", { class: "gr-note" }, "Transcript đang tạm ẩn. Em nghe lại rồi thử chọn đáp án nhé."));
      else if (!g.lines.length) nodes.push(el("p", { class: "rv-missing" }, Noun + " này chưa có transcript. Em nghe lại audio nhé."));
      else g.lines.forEach((x) => {
        const n = el("div", { class: "gr-line" + (x.speaker ? " is-" + x.speaker.toLowerCase() : "") },
          x.speaker ? el("b", { class: "gr-speaker", "aria-label": "Người nói " + x.speaker }, x.speaker) : null,
          el("div", {}, el("p", { class: "gr-en", lang: "en" }, x.en), prefs.lineVi && x.vi ? el("p", { class: "rv-vi" }, x.vi) : null));
        lineNodes.set(x.index, n);
        nodes.push(n);
      });
      lines.replaceChildren(...nodes);
      paintEvidence();
      paintLine();
    }
    function paintEvidence() { lineNodes.forEach((n, i) => n.classList.toggle("is-evidence", cur.evidence.indexOf(i) !== -1)); }
    /** Chỉ cuộn bên trong khung transcript, không bao giờ cuộn cả trang. */
    function scrollToLine(i) {
      const n = lineNodes.get(i);
      if (!n) return;
      const a = lines.getBoundingClientRect(), b = n.getBoundingClientRect(), gap = Math.min(48, a.height / 4);
      if (b.top >= a.top && b.bottom <= a.bottom) return;
      lines.scrollTop += b.top - a.top - gap;
    }
    function followNow() { if (prefs.follow && !paused && playingLine != null && !audio.paused) scrollToLine(playingLine); }
    function paintLine() {
      const g = cur.group, t = audio.currentTime;
      const x = g.timed && lineNodes.size && t > 0 ? g.lines.find((l) => l.time && t >= l.time.start && t < l.time.end) : null;
      const i = x ? x.index : null;
      if (i !== playingLine) {
        playingLine = i;
        lineNodes.forEach((n, k) => n.classList.toggle("is-playing", k === i));
        followNow();
      }
      backBtn.hidden = i == null || (prefs.follow && !paused);
    }
    const userScroll = () => { if (cur.group.timed && !paused) { paused = true; paintLine(); } };
    const scrollKeys = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "];
    lines.addEventListener("wheel", userScroll, { passive: true });
    lines.addEventListener("touchmove", userScroll, { passive: true });
    lines.addEventListener("pointerdown", (e) => { if (e.target === lines) userScroll(); });   // kéo thanh cuộn
    lines.addEventListener("keydown", (e) => { if (scrollKeys.indexOf(e.key) !== -1) userScroll(); });

    // ================= Câu hỏi =================
    const tabs = el("div", { class: "gr-tabs", role: "group", "aria-label": "Các câu của " + noun });
    const prev = el("button", { class: "btn btn-outline rv-step", type: "button", "aria-label": "Câu trước", title: "Câu trước", onclick: () => step(-1) }, "←");
    const next = el("button", { class: "btn btn-outline rv-step", type: "button", "aria-label": "Câu sau", title: "Câu sau", onclick: () => step(1) }, "→");
    const place = el("span", { class: "rv-place", "aria-live": "polite" });
    const qhead = el("div", { class: "gr-qhead" }, tabs, el("div", { class: "rv-steps" }, prev, place, next));

    const badge = el("span", { class: "p1-badge" });
    const verdict = el("p", { class: "rv-verdict" });
    const flag = el("span", { class: "rv-flag", title: "Em đã đánh dấu câu này khi làm bài" }, "⚑");
    const tryInput = el("input", { type: "checkbox", class: "rv-try", onchange: () => { trying = tryInput.checked; tries = {}; revealed = {}; render(); } });
    const question = el("div", { class: "gr-q" });
    const expl = el("div", { class: "gr-expl" });
    const qbody = el("section", { class: "gr-qbody rv-body", "aria-label": "Chữa câu đang xem", tabindex: "-1" },
      el("div", { class: "gr-state" }, badge, verdict, flag, el("label", { class: "rv-trybox" }, tryInput, el("span", {}, "Thử nghe lại trước khi xem đáp án"))),
      question, expl);

    // Điện thoại: mỗi lần xem một phần. Đổi phần chỉ đổi lớp CSS nên audio và câu đang xem giữ nguyên.
    const paneBtns = [["q", "Câu hỏi"], ["script", "Transcript"], ["expl", "Giải thích"]].map(([k, t]) =>
      el("button", { type: "button", class: "gr-pane-btn", "data-pane": k, onclick: () => setPane(k) }, t));
    const paneBar = el("div", { class: "gr-panes", role: "group", "aria-label": "Phần đang xem" }, paneBtns);
    function setPane(k) {
      pane = k;
      root.dataset.pane = k;
      paneBtns.forEach((b) => pressed(b, b.dataset.pane === k));
      if (k === "script" && cur.evidence.length) scrollToLine(cur.evidence[0]);
    }

    const toggle = (k, label) => {
      const b = el("button", { type: "button", class: "rv-toggle", "data-k": k, onclick: () => { prefs[k] = !prefs[k]; save(); renderQuestion(); const n = question.querySelector('[data-k="' + k + '"]'); if (n) n.focus({ preventScroll: true }); } }, label);
      pressed(b, prefs[k]);
      return b;
    };
    function renderQuestion() {
      const q = cur, hide = hidden(q), st = statusOf(q), t = tries[q.id];
      badge.hidden = !st;
      badge.className = "p1-badge" + (st ? " " + st.cls : "");
      badge.textContent = st ? st.label : "";
      flag.hidden = !q.flagged;
      if (hide) verdict.replaceChildren("Kết quả đang tạm ẩn");
      else verdict.replaceChildren(
        ...(q.mine ? [el("span", {}, "Em chọn ", el("strong", { class: st ? st.cls : null }, q.mine))] : q.status === "blank" ? [] : [el("span", {}, "Em bỏ trống câu này")]),
        ...(q.key ? [el("span", {}, q.keyLabel + " ", el("strong", { class: q.status === "unscored" ? "is-unscored" : "is-correct" }, q.key))] : []));
      const hasEx = q.options.some((x) => x.letter !== q.key && q.ex(x.letter));
      question.replaceChildren(...[
        hide ? el("p", { class: "rv-try-note" }, "Nghe lại rồi thử chọn. Lượt thử này không đổi đáp án đã nộp và không tính điểm.")
          : trying && t ? el("p", { class: "rv-try-result" }, "Lượt thử: em chọn " + t + (q.key ? (t === q.key ? ", đúng rồi." : ", chưa đúng.") : ".") + " Điểm bài đã nộp giữ nguyên.") : null,
        el("div", { class: "gr-prompt" },
          el("div", {},
            el("p", { class: "rv-en" }, el("span", { class: "p3-q-num" }, q.number + ". "), el("span", { lang: "en" }, q.prompt)),
            !hide && prefs.promptVi && q.promptVi ? el("p", { class: "rv-vi" }, q.promptVi) : null),
          hide ? null : [q.promptVi ? toggle("promptVi", "Dịch câu hỏi") : null, hasEx ? toggle("ex", "Vì sao sai") : null]),
        el("ol", { class: "rv-opts", "aria-label": "Các phương án" }, q.options.map((x) => (hide ? tryRow(q, x) : optionRow(q, x)))),
        hide ? el("button", { type: "button", class: "btn rv-reveal", onclick: () => { revealed[q.id] = true; render(); qbody.focus({ preventScroll: true }); } }, "Xem đáp án và giải thích") : null
      ].flat().filter(Boolean));
      expl.classList.toggle("is-hidden", hide);
      expl.replaceChildren(...(hide ? [el("p", { class: "gr-note" }, "Lời giải đang tạm ẩn. Em thử chọn đáp án ở phần Câu hỏi trước nhé.")] : [
        el("div", { class: "rv-expl" }, el("h3", {}, "Giải thích đáp án"), el("p", {}, q.summary || "Câu này chưa có lời giải thích.")),
        q.clip ? el("div", {}, answerBtn) : null,
        q.vocab.length ? vocabBox(q) : null].filter(Boolean)));
    }
    function vocabBox(q) {
      const d = el("details", { class: "gr-vocab rv-vocab", open: prefs.vocab }, el("summary", {}, "Từ vựng (" + q.vocab.length + ")"), el("ul", {}, q.vocab.map(vocabItem)));
      d.addEventListener("toggle", () => { if (d.isConnected && prefs.vocab !== d.open) { prefs.vocab = d.open; save(); } });
      return d;
    }
    function tryRow(q, x) {
      const b = el("button", { type: "button", class: "rv-opt gr-try-opt", "data-l": x.letter, onclick: () => pickTry(x.letter) },
        el("b", { class: "rv-letter" }, x.letter), el("span", { class: "rv-opt-text rv-en", lang: "en" }, x.text));
      pressed(b, tries[q.id] === x.letter);
      return el("li", {}, b);
    }
    function pickTry(L) {
      tries[cur.id] = L;
      question.querySelectorAll(".gr-try-opt").forEach((b) => pressed(b, b.dataset.l === L));
    }
    function optionRow(q, x) {
      const L = x.letter, isMine = L === q.mine, isKey = !!q.key && L === q.key, scored = q.status && q.status !== "unscored";
      let cls = "", tag = "";
      if (isKey && scored) { cls = " is-right"; tag = isMine ? "✓ Em chọn đúng" : "✓ Đáp án đúng"; }
      else if (isKey) { cls = " is-hint"; tag = q.keyLabel + (isMine ? " · Em chọn" : ""); }
      else if (isMine && q.status === "wrong") { cls = " is-wrong"; tag = "✗ Em chọn"; }
      else if (isMine) { cls = " is-mine"; tag = "Em chọn"; }
      return el("li", { class: "rv-opt" + cls, "data-l": L },
        el("b", { class: "rv-letter" }, L),
        el("div", { class: "rv-opt-text" },
          el("p", { class: "rv-en", lang: "en" }, x.text),
          prefs.ex && !isKey && q.ex(L) ? el("p", { class: "rv-ex" }, q.ex(L)) : null),
        tag ? el("span", { class: "rv-tag" }, tag) : null);
    }
    /** Nút số câu, dùng cho tab ba câu (đầy đủ chữ) và danh sách câu ở thanh dưới. */
    function numberBtn(q, cls, label) {
      const st = statusOf(q), isCur = q === cur;
      return el("button", {
        type: "button", class: cls + (st ? " " + st.cls : q.mine || hidden(q) ? "" : " is-blank") + (isCur ? " is-current" : ""), "data-number": String(q.number),
        "aria-current": isCur ? "true" : null, "aria-label": "Câu " + q.number + (st ? ", " + st.label : "") + (isCur ? ", đang xem" : "") + (q.flagged ? ", đã đánh dấu" : ""),
        onclick: () => show(q)
      }, label + q.number, st ? el("small", { "aria-hidden": "true" }, st.mark) : null, q.flagged ? el("i", { "aria-hidden": "true" }, "⚑") : null);
    }
    /** Vẽ lại danh sách nút mà không làm rơi focus bàn phím. */
    function refill(box, nodes) {
      const had = box.contains(document.activeElement);
      box.replaceChildren(...nodes);
      if (had) { const c = box.querySelector("button.is-current") || box.querySelector("button"); if (c) c.focus({ preventScroll: true }); }
    }

    // ================= Thanh dưới: bộ lọc, danh sách nhóm và câu =================
    const filterBtns = filters.map((f) => el("button", { type: "button", class: "rv-filter", "data-filter": f.id, onclick: () => setFilter(f) }, f.label, el("b", {}, String(items.filter(f.test).length))));
    const wrongItems = items.filter((q) => q.status === "wrong");
    const nextWrong = wrongItems.length ? el("button", { type: "button", class: "btn btn-sm gr-next-wrong", onclick: gotoNextWrong }, "Câu sai tiếp theo →") : null;
    const listBtn = el("button", { type: "button", class: "btn btn-sm btn-outline gr-list-btn", "aria-expanded": "false", onclick: () => openList(!nav.classList.contains("is-open")) });
    const groupBox = el("ul", { class: "gr-groups" });
    const nav = el("nav", { class: "gr-nav", "aria-label": "Danh sách " + noun + " và câu" },
      el("div", { class: "gr-nav-top" }, listBtn, el("div", { class: "rv-filters", role: "group", "aria-label": "Lọc câu" }, filterBtns), nextWrong), groupBox);
    function openList(on) { nav.classList.toggle("is-open", on); listBtn.setAttribute("aria-expanded", String(on)); }

    function renderNav() {
      const shown = visible();
      refill(tabs, cur.group.items.map((q) => numberBtn(q, "gr-tab", "Câu ")));
      refill(groupBox, groups.map((g) => {
        const qs = g.items.filter((q) => shown.indexOf(q) !== -1);
        if (!qs.length) return null;
        const scored = g.items.filter((q) => q.status && q.status !== "unscored");
        const right = scored.filter((q) => q.status === "correct").length;
        const score = scored.length && !g.items.some(hidden) ? right + "/" + scored.length : "";
        return el("li", { class: "gr-group" + (g === cur.group ? " is-current" : "") },
          el("button", { type: "button", class: "gr-group-btn", "aria-label": g.label + ", " + g.range + (score ? ", đúng " + score : ""), title: g.label + " · " + g.range + (score ? " · đúng " + score : ""), onclick: () => show(qs[0]) },
            el("b", {}, g.short), score ? el("span", {}, score) : null),
          el("div", { class: "gr-nums" }, qs.map((q) => numberBtn(q, "rv-n", ""))));
      }).filter(Boolean));
      filterBtns.forEach((b, i) => pressed(b, filters[i] === filter));
      listBtn.textContent = cur.group.label + " ▾";
      const pos = shown.indexOf(cur);
      place.textContent = (filter.id === "all" ? "" : filter.label + " ") + (pos === -1 ? "–" : pos + 1) + "/" + shown.length;
      const f = document.activeElement;
      prev.disabled = !neighbour(-1); next.disabled = !neighbour(1);
      if ((f === prev || f === next) && f.disabled) (f === prev ? next : prev).focus({ preventScroll: true });
    }

    // ================= Khung =================
    const emptyBox = el("div", { class: "rv-empty", role: "status" });
    const work = el("div", { class: "gr-work" }, qhead, audioBox, paneBar, script, qbody);
    const root = el("div", { class: "rv gr gr-" + kind, "data-pane": "q" }, work, emptyBox);

    function render() {
      const empty = !visible().length;
      work.hidden = empty;
      emptyBox.hidden = !empty;
      if (empty) emptyBox.replaceChildren(el("p", {}, filter.empty), el("button", { type: "button", class: "btn btn-outline", onclick: () => { setFilter(filters[0]); filterBtns[0].focus({ preventScroll: true }); } }, "Xem tất cả câu"));
      renderScript();
      renderQuestion();
      renderNav();
      paintAudio();
    }
    function show(q) {
      const old = cur, moved = q.group !== old.group, wasHidden = hidden(old);
      openList(false);
      if (q !== old) {
        // Đổi nhóm: hủy đoạn và vòng lặp cũ. Đổi câu trong cùng nhóm: hội thoại đang phát vẫn phát tiếp.
        if (moved || isActive(old.clip)) range.stop();
        if (moved) { from = null; paused = false; }
        cur = q;
      }
      if (moved || wasHidden !== hidden(q)) { renderScript(); if (moved) lines.scrollTop = 0; } else paintEvidence();
      renderQuestion();
      renderNav();
      paintAudio();
      if (q !== old) qbody.scrollTop = 0;
      if (q.evidence.length) scrollToLine(q.evidence[0]);
      if (moved && prefs.auto && q.group.clip) range.play(q.group.clip, false);
      backToTop();
    }
    /** Câu liền trước/sau trong bộ lọc, tính từ câu đang xem (kể cả khi câu đang xem nằm ngoài bộ lọc). */
    function neighbour(d) {
      const at = items.indexOf(cur), shown = visible();
      return d > 0 ? shown.find((q) => items.indexOf(q) > at) : shown.filter((q) => items.indexOf(q) < at).pop();
    }
    function step(d) { const q = neighbour(d); if (q) show(q); }
    function gotoNextWrong() {
      const at = items.indexOf(cur);
      const q = wrongItems.find((x) => items.indexOf(x) > at) || wrongItems[0];
      if (!filter.test(q)) { filter = filters[0]; render(); }
      show(q);
    }
    function setFilter(f) {
      const open = nav.classList.contains("is-open");
      filter = f;
      const shown = visible();
      if (!shown.length) range.stop();
      render();
      if (shown.length && shown.indexOf(cur) === -1) show(shown[0]);
      openList(open);                  // điện thoại: vẫn mở danh sách để chọn câu
    }
    // Màn hình hẹp cuộn cả khu chữa bài: sang câu mới thì về đầu câu.
    function backToTop() {
      const s = root.closest(".ls-main");
      if (!s) return;
      const d = root.getBoundingClientRect().top - s.getBoundingClientRect().top;
      if (d < 0) s.scrollTop += d;
    }

    /** Vào thẳng khu chữa bài (chỉ cần trên màn hình hẹp, nơi thanh kết quả chiếm nửa màn hình). */
    function enter() {
      const s = root.closest(".ls-main");
      if (s) s.scrollTop += root.getBoundingClientRect().top - s.getBoundingClientRect().top;
    }

    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target;
      if (t && t.matches && t.matches("select, textarea, input:not([type=checkbox])")) return;
      if (work.hidden || document.querySelector("dialog[open], .modal-backdrop, .ls-set-panel:not([hidden])")) return;
      const k = e.key.toUpperCase();
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") step(e.key === "ArrowLeft" ? -1 : 1);
      else if (k === "R") { if (cur.group.clip) { paused = false; range.play(cur.group.clip, false); } else range.whole(); }
      else if (hidden(cur) && cur.options.some((x) => x.letter === k)) pickTry(k);
      else return;
      e.preventDefault();
    }
    document.addEventListener("keydown", onKey);
    audio.addEventListener("ratechange", paintSpeed);
    ["timeupdate", "seeked"].forEach((ev) => audio.addEventListener(ev, paintLine));

    const autoInput = el("input", { type: "checkbox", checked: prefs.auto, onchange: () => { prefs.auto = autoInput.checked; save(); } });
    const hasClip = groups.some((g) => g.clip);
    paintSpeed();
    setPane(pane);
    render();
    return {
      el: root, nav, enter,
      settings: hasClip ? [{ title: "Nghe lại", nodes: LS.settingRow(autoInput, "Tự phát khi chuyển sang " + noun + " khác") }] : [],
      guide: [
        hasClip ? "\"Nghe lại " + noun + "\" phát trọn đoạn của " + noun + " đang xem, \"Lặp đoạn\" phát lặp lại đoạn đó." : null,
        "Chọn \"Câu sai\" ở thanh dưới thì nút ← → chỉ đi qua các câu sai."
      ],
      shortcuts: [["← →", "Câu trước, câu sau"], ["R", hasClip ? "Nghe lại " + noun : "Nghe cả bài, tạm dừng"]],
      destroy() {
        document.removeEventListener("keydown", onKey);
        audio.removeEventListener("ratechange", paintSpeed);
        ["timeupdate", "seeked"].forEach((ev) => audio.removeEventListener(ev, paintLine));
        range.destroy();
      }
    };
  }

  App.ToeicGroupReview = { create };
})();
