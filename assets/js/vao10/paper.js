// Tờ đề dùng chung cho lúc làm bài và lúc xem lại: chia phần, cột văn bản, câu hỏi, lọc, đánh dấu, ghi chú, tô sáng.
import { h, paint, union, pick, typeName, isGroup, rich } from "./kit.js?v=20261225a";

/**
 * d: đề từ máy chủ (sections, answers, ui). o: { review, choose(id, chữ), changed(), locked() }.
 * Trả { node, refresh(), goto(id) }. Không đảo thứ tự phương án vì lời giải dẫn chiếu chữ cái.
 */
export function paper(d, o) {
  const ui = d.ui = { marks: {}, notes: {}, hl: {}, ...(d.ui || {}) }; if (ui.on == null) ui.on = true;
  const free = d.kind === "practice" && !isGroup(d.type); let at = 0, filter = "all", pane = "text", order = 0;
  const all = d.sections.flatMap((s, si) => s.questions.map((q) => ({ q, si, no: free ? ++order : q.number }))), of = (id) => all.find((x) => x.q.id === id);
  const state = (q) => { const a = d.answers[q.id]; return !a ? "blank" : !o.review ? "done" : a === q.correct ? "right" : "wrong"; };
  const FILTERS = [["all", "Tất cả"], ...(o.review ? [["wrong", "Câu sai"]] : []), ["blank", "Bỏ trống"], ["mark", "Đã đánh dấu"]];
  const shown = (x) => filter === "all" || (filter === "mark" ? !!ui.marks[x.q.id] : state(x.q) === filter);
  const root = h("div", { class: "v-paper" }), map = h("div", { class: "v-map", role: "group", "aria-label": "Danh sách câu" }), tabs = h("div", { class: "v-tabs", role: "group", "aria-label": "Các phần của đề" }), tools = h("div", { class: "v-tools" }), body = h("div", { class: "v-body" });

  // ---------- Tô sáng: bật thì thấy vết tô và tô thêm được, tắt thì ẩn hết nhưng không xóa ----------
  const texts = new Map(), pen = h("button", { type: "button", class: "btn v-pen", hidden: true }, "Tô sáng đoạn đã chọn");
  const text = (key, value, tag = "div") => { const n = h(tag, { class: "v-text", "data-k": key }); texts.set(key, value); return paint(n, value, ui.on ? ui.hl[key] : null); };
  const repaint = (key) => root.querySelectorAll(".v-text[data-k]").forEach((n) => { if (!key || n.dataset.k === key) paint(n, texts.get(n.dataset.k), ui.on ? ui.hl[n.dataset.k] : null); });
  function selected() {
    const s = getSelection(); if (!ui.on || !s.rangeCount || s.isCollapsed) return []; const r = s.getRangeAt(0);
    return [...body.querySelectorAll(".v-text[data-k]")].filter((n) => r.intersectsNode(n)).map((n) => {
      const pos = (c, i, end) => { if (!n.contains(c)) return end ? n.textContent.length : 0; const x = document.createRange(); x.selectNodeContents(n); x.setEnd(c, i); return x.toString().length; };
      return [n.dataset.k, pos(r.startContainer, r.startOffset, false), pos(r.endContainer, r.endOffset, true)];
    }).filter((x) => x[1] < x[2]);
  }
  const onSelect = () => { if (!root.isConnected) return document.removeEventListener("selectionchange", onSelect); pen.hidden = !selected().length; };
  document.addEventListener("selectionchange", onSelect);
  pen.addEventListener("pointerdown", (e) => e.preventDefault());
  pen.addEventListener("click", () => { selected().forEach(([k, a, b]) => { ui.hl[k] = union([...(ui.hl[k] || []), [a, b]]); repaint(k); }); getSelection().removeAllRanges(); pen.hidden = true; o.changed(); });
  body.addEventListener("click", (e) => {
    const m = e.target.closest("mark"), n = m && m.closest(".v-text[data-k]"); if (!n || !getSelection().isCollapsed) return; e.preventDefault();
    const x = document.createRange(); x.selectNodeContents(n); x.setEndBefore(m); const p = x.toString().length; ui.hl[n.dataset.k] = (ui.hl[n.dataset.k] || []).filter(([a, b]) => p < a || p >= b); repaint(n.dataset.k); o.changed();
  });

  // ---------- Một câu ----------
  function question(x) {
    const { q, no } = x, st = state(q), name = "q-" + q.id, note = ui.notes[q.id] || "";
    const opt = ([k, t]) => {
      const mine = d.answers[q.id] === k, good = o.review && q.correct === k;
      return h("label", { class: "v-opt" + (good ? " is-right" : o.review && mine ? " is-wrong" : "") }, h("input", { type: "radio", name, value: k, checked: mine, disabled: o.review || o.locked(), onchange: () => { o.choose(q.id, k); sync(card, q); } }),
        h("b", {}, k), h("span", {}, rich(t)), good || (o.review && mine) ? h("em", {}, good ? (mine ? "Em chọn đúng" : "Đáp án") : "Em chọn") : null);
    };
    const area = h("textarea", { class: "input", rows: 2, maxlength: 1000, "aria-label": `Ghi chú câu ${no}`, placeholder: "Ghi chú của em", oninput: (e) => { if (e.target.value) ui.notes[q.id] = e.target.value; else delete ui.notes[q.id]; o.changed(); } }); area.value = note;
    const noteBox = h("div", { class: "v-note", hidden: !note }, area);
    const card = h("article", { class: "v-q is-" + st, id: "c-" + q.id, tabindex: "-1", "aria-label": `Câu ${no}` },
      h("header", {}, h("h3", {}, `Câu ${no}`), o.review ? h("span", { class: "v-chip is-" + st }, { right: "Đúng", wrong: "Sai", blank: "Bỏ trống" }[st]) : null, q.from ? h("small", {}, q.from) : null, h("span", { class: "v-gap" }),
        h("button", { type: "button", class: "v-mini", "data-mark": true, "aria-pressed": String(!!ui.marks[q.id]), onclick: (e) => { if (ui.marks[q.id]) delete ui.marks[q.id]; else ui.marks[q.id] = 1; e.currentTarget.setAttribute("aria-pressed", String(!!ui.marks[q.id])); o.changed(); drawMap(); } }, "Đánh dấu"),
        o.review && !note ? null : h("button", { type: "button", class: "v-mini", "aria-expanded": String(!!note), onclick: (e) => { noteBox.hidden = !noteBox.hidden; e.currentTarget.setAttribute("aria-expanded", String(!noteBox.hidden)); if (!noteBox.hidden) area.focus(); } }, "Ghi chú")),
      q.stem ? text("q:" + q.id, q.stem) : null,
      h("div", { class: "v-opts" + (Object.values(q.options).every((t) => t.replace(/<\/?u>/g, "").length <= 18) ? " is-short" : ""), role: "radiogroup", "aria-label": `Phương án câu ${no}` }, Object.entries(q.options).sort((a, b) => a[0].localeCompare(b[0])).map(opt)), noteBox,
      o.review ? h("div", { class: "v-why" }, h("h4", {}, `Đáp án ${q.correct}`), q.source ? h("p", { class: "v-sub" }, q.source) : null, (q.explanation || []).map((t) => h("p", {}, rich(t))),
        (q.vocab || []).length ? h("dl", { class: "v-vocab" }, h("dt", { class: "v-vocab-h" }, "Từ vựng"), q.vocab.map((v) => h("dd", {}, h("b", {}, v.word), v.ipa ? ` /${String(v.ipa).replace(/^\/|\/$/g, "")}/` : "", v.meaning ? ": " + v.meaning : ""))) : null) : null);
    if (o.review) area.readOnly = true; return card;
  }
  function sync(card, q) { card.className = "v-q is-" + state(q); drawMap(); drawTabs(); }

  // ---------- Khung ----------
  function drawMap() {
    map.replaceChildren(...all.map((x) => h("button", { type: "button", class: `is-${state(x.q)}${ui.marks[x.q.id] ? " is-mark" : ""}${x.si === at ? " is-here" : ""}`, "aria-label": `Câu ${x.no}, ${{ blank: "bỏ trống", done: "đã trả lời", right: "đúng", wrong: "sai" }[state(x.q)]}${ui.marks[x.q.id] ? ", đã đánh dấu" : ""}`, onclick: () => goto(x.q.id) }, String(x.no))));
  }
  function drawTabs() {
    tabs.hidden = d.sections.length < 2;
    const i = document.activeElement && document.activeElement.parentElement === tabs ? [...tabs.children].indexOf(document.activeElement) : -1;
    tabs.replaceChildren(...d.sections.map((s, si) => { const l = all.filter((x) => x.si === si), n = l.filter((x) => (o.review ? state(x.q) === "right" : state(x.q) !== "blank")).length; return h("button", { type: "button", "aria-pressed": String(si === at), onclick: () => show(si) }, typeName(s.type), h("small", {}, `${n}/${l.length}`)); }));
    if (i >= 0) tabs.children[i].focus({ preventScroll: true });
  }
  function drawTools() {
    tools.replaceChildren(pick("Lọc câu trong phần này", FILTERS, filter, (v) => { filter = v; drawTools(); drawBody(); }),
      h("button", { type: "button", class: "v-mini", "data-hl": true, "aria-pressed": String(ui.on), title: "Bật rồi bôi đen chữ để tô. Chạm vào chỗ đã tô để bỏ.", onclick: () => { ui.on = !ui.on; pen.hidden = true; drawTools(); repaint(); o.changed(); } }, ui.on ? "Tô sáng: bật" : "Tô sáng: tắt"));
  }
  function drawBody() {
    const s = d.sections[at], list = all.filter((x) => x.si === at && shown(x)), has = s.passage.length > 0;
    const qs = h("div", { class: "v-qs" }, list.length ? list.map(question) : h("p", { class: "v-empty" }, "Không có câu nào khớp bộ lọc trong phần này."), nextRow());
    const doc = has ? h("section", { class: "v-doc", "aria-label": "Văn bản", tabindex: "0" }, s.passage.map((p, i) => text(`p:${s.questions[0].id}:${i}`, p, "p")), (s.notes || []).length ? h("details", {}, h("summary", {}, "Bản dịch và chú giải"), s.notes.map((t) => h("p", {}, rich(t)))) : null) : null;
    const flip = (v) => { pane = v; body.dataset.pane = v; body.querySelectorAll(".v-flip button").forEach((b, i) => b.setAttribute("aria-pressed", String((i ? "q" : "text") === v))); };
    body.className = "v-body" + (has ? " is-split" : ""); body.dataset.pane = pane;
    body.replaceChildren(...[s.instruction ? h("p", { class: "v-inst" }, rich(s.instruction)) : null, has ? h("div", { class: "v-flip", role: "group", "aria-label": "Chuyển văn bản và câu hỏi" }, [["text", "Văn bản"], ["q", "Câu hỏi"]].map(([v, t]) => h("button", { type: "button", "aria-pressed": String(v === pane), onclick: () => flip(v) }, t))) : null, doc, qs].filter(Boolean));
  }
  const nextRow = () => d.sections.length < 2 ? null : h("div", { class: "v-next" }, at ? h("button", { type: "button", class: "btn btn-ghost", onclick: () => show(at - 1) }, "Phần trước") : h("span"), at < d.sections.length - 1 ? h("button", { type: "button", class: "btn btn-outline", onclick: () => show(at + 1) }, "Phần sau: " + typeName(d.sections[at + 1].type)) : null);
  function show(si) { at = si; pane = "text"; drawTabs(); drawMap(); drawBody(); const on = tabs.children[si]; if (on) tabs.scrollLeft = on.offsetLeft - 40; root.scrollIntoView({ block: "start" }); }
  function goto(id) {
    const x = of(id); if (!shown(x)) { filter = "all"; drawTools(); } if (x.si !== at) { at = x.si; drawTabs(); } pane = "q"; drawMap(); drawBody();
    const n = document.getElementById("c-" + id); n.scrollIntoView({ block: "center" }); n.focus({ preventScroll: true });
  }
  function refresh() { drawMap(); drawTabs(); drawTools(); drawBody(); }
  root.append(tabs, h("details", { class: "v-mapbox", open: matchMedia("(min-width: 900px)").matches }, h("summary", {}, "Danh sách câu"), map), tools, body, pen); refresh();
  return { node: root, refresh, goto, flagged: () => all.filter((x) => ui.marks[x.q.id]).length, blank: () => all.filter((x) => !d.answers[x.q.id]).length };
}
