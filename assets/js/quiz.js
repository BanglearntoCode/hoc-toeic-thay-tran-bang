/* Trang làm bài một chuyên đề: topic.html?id=grammar-XX */
(function () {
  "use strict";

  const { el, statusBadge, findTopic, canStart, loadScript, toast, modal, uid, storageAvailable } = window.App;
  const CFG = window.SITE_CONFIG || {};
  const root = document.getElementById("root");
  const PARTS = [
    { key: "A", field: "partA", name: "Phần A", label: "Trắc nghiệm", max: 50 },
    { key: "B", field: "partB", name: "Phần B", label: "Tự điền đáp án", max: 50 },
    { key: "C", field: "partC", name: "Phần C", label: "Dịch Việt – Anh", max: 20 }
  ];
  const CAN_STORE = storageAvailable();

  // Mã chuyên đề lấy từ topic.html#grammar-01 (hoặc topic.html?id=grammar-01)
  const topicId = (location.hash.slice(1) || new URLSearchParams(location.search).get("id") || "").trim();
  const DRAFT_KEY = "tb-draft-v1-" + topicId;

  let topic = null;   // thông tin trong topics.js
  let data = null;    // câu hỏi trong data/topics/xxx.js
  let parts = [];     // các phần có câu hỏi
  let draft = null;   // bài làm hiện tại

  // ================= Lưu tạm =================
  function readDraft() {
    if (!CAN_STORE) return null;
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY));
      return d && d.topicId === topicId && d.student ? d : null;
    } catch (e) { return null; }
  }
  let saveTimer;
  function saveDraft(immediate) {
    if (!CAN_STORE || !draft) return;
    const write = () => {
      draft.savedAt = new Date().toISOString();
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        const s = document.getElementById("saveStatus");
        if (s) s.textContent = "Đã lưu tạm lúc " + new Date(draft.savedAt).toLocaleTimeString("vi-VN");
      } catch (e) { /* bộ nhớ đầy – bỏ qua */ }
    };
    clearTimeout(saveTimer);
    if (immediate) write(); else saveTimer = setTimeout(write, 400);
  }
  function clearDraft() { if (CAN_STORE) localStorage.removeItem(DRAFT_KEY); }

  function newDraft(student) {
    return {
      version: 1, topicId, submissionId: uid(), student,
      answers: { A: {}, B: {}, C: {} }, flags: {}, currentPart: parts[0].key,
      startedAt: new Date().toISOString(), savedAt: null
    };
  }

  // ================= Khởi động =================
  async function init() {
    topic = findTopic(topicId);
    if (!topic) return renderMessage("Không tìm thấy chuyên đề", "Đường dẫn không đúng hoặc chuyên đề không tồn tại.");
    document.title = topic.title + " – Học TIẾNG ANH cùng thầy Trần Bằng";

    if (!canStart(topic)) {
      const msg = topic.status === "done"
        ? "Chuyên đề này đã hoàn thành và hiện không nhận bài nộp."
        : "Nội dung đang được cập nhật. Em quay lại sau nhé!";
      return renderMessage(topic.title, msg, topic.status);
    }

    try {
      await loadScript(topic.dataFile);
      data = (window.TOPIC_DATA || {})[topicId];
    } catch (e) { data = null; }

    parts = data ? PARTS.filter((p) => Array.isArray(data[p.field]) && data[p.field].length) : [];
    if (!parts.length) return renderMessage(topic.title, "Nội dung đang được cập nhật. Em quay lại sau nhé!", topic.status);

    renderIntro();
  }

  function header(extra) {
    return el("div", { class: "card" },
      el("div", { style: "display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap" },
        el("h1", { style: "margin:0;font-size:1.5rem" }, topic ? topic.title : ""),
        topic ? statusBadge(topic.status) : null
      ),
      extra
    );
  }

  function renderMessage(title, msg, status) {
    root.innerHTML = "";
    root.append(el("div", { class: "card center" },
      status ? statusBadge(status) : null,
      el("h1", { style: "font-size:1.4rem;margin-top:10px" }, title),
      el("p", { class: "muted" }, msg),
      el("a", { class: "btn btn-outline", href: "grammar.html" }, "← Về danh sách chuyên đề")
    ));
  }

  function sampleBanner() {
    return data && data.isSample ? el("div", { class: "sample-banner" }, "⚠ DỮ LIỆU MẪU – CẦN THAY THẾ") : null;
  }

  // ================= Giới thiệu =================
  function renderIntro() {
    root.innerHTML = "";
    window.scrollTo(0, 0);
    const existing = readDraft();
    const summary = el("ul", {}, parts.map((p) =>
      el("li", {}, `${p.name} – ${p.label}: ${data[p.field].length} câu`)));

    const actions = el("div", { class: "btn-row", style: "margin-top:12px" });
    let resumeBox = null;
    if (existing) {
      const when = existing.savedAt ? new Date(existing.savedAt).toLocaleString("vi-VN") : "";
      resumeBox = el("div", { class: "alert alert-warn" },
        el("strong", {}, "Em có bài làm chưa nộp trên máy này"),
        el("div", {}, `${existing.student.name} – ${existing.student.className}${when ? " · lưu lúc " + when : ""}`));
      actions.append(
        el("button", { class: "btn", onclick: () => { draft = existing; renderQuiz(); } }, "Tiếp tục làm bài"),
        el("button", { class: "btn btn-ghost", onclick: async () => {
          const ok = await modal({ title: "Làm lại từ đầu?", body: el("p", {}, "Bài làm chưa nộp sẽ bị xóa khỏi máy này."), confirmText: "Làm lại", cancelText: "Không" });
          if (ok) { clearDraft(); renderForm(); }
        } }, "Làm lại từ đầu"));
    } else {
      actions.append(el("button", { class: "btn", onclick: renderForm }, "Bắt đầu làm bài"));
    }

    root.append(
      sampleBanner() || "",
      header(el("div", {},
        el("p", { class: "muted" }, topic.description || ""),
        el("strong", {}, "Cấu trúc bài:"), summary,
        CAN_STORE ? el("p", { class: "muted", style: "font-size:.9rem" }, "Bài làm được lưu tạm trên trình duyệt để không bị mất khi tải lại trang. Sau khi nộp, bài lưu tạm sẽ được xóa.")
          : el("div", { class: "alert alert-warn" }, "Trình duyệt đang chặn lưu tạm. Em đừng tải lại trang trong lúc làm bài nhé."),
        resumeBox, actions,
        el("div", { style: "margin-top:12px" }, el("a", { href: "grammar.html" }, "← Về danh sách chuyên đề"))
      ))
    );
  }

  // ================= Nhập thông tin =================
  function renderForm() {
    root.innerHTML = "";
    window.scrollTo(0, 0);
    const nameInput = el("input", { class: "input", id: "studentName", type: "text", maxlength: "100", autocomplete: "name", placeholder: "Ví dụ: Nguyễn Văn A" });
    const classSelect = el("select", { class: "input", id: "studentClass" },
      el("option", { value: "" }, "-- Chọn lớp --"),
      (CFG.CLASSES || []).map((c) => el("option", { value: c }, c)));
    const nameErr = el("div", { class: "field-error", role: "alert" });
    const classErr = el("div", { class: "field-error", role: "alert" });

    const submit = (e) => {
      e.preventDefault();
      const name = nameInput.value.replace(/\s+/g, " ").trim();
      const className = classSelect.value;
      nameErr.textContent = ""; classErr.textContent = "";
      let ok = true;
      if (!name) { nameErr.textContent = "Em vui lòng nhập họ và tên."; ok = false; }
      else if (name.length < 2) { nameErr.textContent = "Họ và tên cần có ít nhất 2 ký tự."; ok = false; }
      else if (/[<>{}\[\]\\=]/.test(name)) { nameErr.textContent = "Họ và tên không được chứa ký tự đặc biệt."; ok = false; }
      if (!className || !(CFG.CLASSES || []).includes(className)) { classErr.textContent = "Em vui lòng chọn lớp của mình trong danh sách."; ok = false; }
      if (!ok) { (nameErr.textContent ? nameInput : classSelect).focus(); return; }
      draft = newDraft({ name, className });
      saveDraft(true);
      renderQuiz();
    };

    root.append(
      sampleBanner() || "",
      header(el("p", { class: "muted" }, "Em nhập thông tin trước khi làm bài.")),
      el("form", { class: "card", onsubmit: submit, novalidate: true },
        el("div", { class: "form-group" }, el("label", { for: "studentName" }, "Họ và tên *"), nameInput, nameErr),
        el("div", { class: "form-group" }, el("label", { for: "studentClass" }, "Lớp *"), classSelect, classErr),
        el("div", { class: "btn-row" },
          el("button", { class: "btn", type: "submit" }, "Xác nhận và làm bài"),
          el("button", { class: "btn btn-ghost", type: "button", onclick: renderIntro }, "Quay lại"))
      )
    );
    nameInput.focus();
  }

  // ================= Làm bài =================
  function isAnswered(partKey, qid) {
    const v = draft.answers[partKey][qid];
    return typeof v === "string" && v.trim() !== "";
  }
  function countAnswered(part) {
    return data[part.field].filter((q) => isAnswered(part.key, q.id)).length;
  }

  function renderQuiz() {
    root.innerHTML = "";
    window.scrollTo(0, 0);
    if (!parts.some((p) => p.key === draft.currentPart)) draft.currentPart = parts[0].key;

    const tabs = el("div", { class: "tabs", role: "tablist" });
    const tabRefs = {};
    const sections = {};

    parts.forEach((p) => {
      const sub = el("small", {});
      const bar = el("div", {});
      const tab = el("button", { class: "tab", type: "button", role: "tab", onclick: () => switchPart(p.key) },
        el("strong", {}, p.name), el("small", {}, p.label), el("div", {}, sub), el("div", { class: "progress" }, bar));
      tabs.append(tab);
      tabRefs[p.key] = { tab, sub, bar };
      sections[p.key] = buildSection(p);
    });

    const info = el("div", { class: "muted", style: "font-size:.9rem;margin-bottom:8px" },
      "Học sinh: ", el("strong", {}, draft.student.name), " · Lớp: ", el("strong", {}, draft.student.className));

    root.append(
      sampleBanner() || "",
      el("div", { class: "card" },
        el("h1", { style: "font-size:1.3rem;margin:0 0 4px" }, topic.title), info),
      el("div", { class: "quiz-top" }, tabs),
      ...Object.values(sections).map((s) => s.node),
      el("div", { class: "save-status", id: "saveStatus" },
        draft.savedAt ? "Đã lưu tạm lúc " + new Date(draft.savedAt).toLocaleTimeString("vi-VN") : "")
    );

    function refresh(partKey) {
      parts.forEach((p) => {
        if (partKey && p.key !== partKey) return;
        const n = countAnswered(p), total = data[p.field].length;
        tabRefs[p.key].sub.textContent = `Đã trả lời ${n}/${total} câu`;
        tabRefs[p.key].bar.style.width = (total ? (n / total) * 100 : 0) + "%";
        sections[p.key].progress.textContent = `Đã trả lời ${n}/${total} câu`;
        sections[p.key].refreshPalette();
      });
    }

    function switchPart(key) {
      draft.currentPart = key;
      parts.forEach((p) => {
        const active = p.key === key;
        tabRefs[p.key].tab.classList.toggle("active", active);
        tabRefs[p.key].tab.setAttribute("aria-selected", active);
        sections[p.key].node.classList.toggle("hidden", !active);
      });
      saveDraft();
    }

    function buildSection(p) {
      const questions = data[p.field].slice(0, p.max);
      const progress = el("div", { style: "font-weight:700" });
      const palette = el("div", { class: "palette" });
      const paletteBtns = {};
      const qNodes = {};
      const list = el("div", {});

      questions.forEach((q, i) => {
        const num = i + 1;
        const pb = el("button", { type: "button", title: "Câu " + num, onclick: () => {
          qNodes[q.id].scrollIntoView({ behavior: "smooth", block: "start" });
        } }, String(num));
        paletteBtns[q.id] = pb;
        palette.append(pb);

        const flag = el("input", { type: "checkbox" });
        flag.checked = !!draft.flags[q.id];
        const qNode = el("div", { class: "q" + (flag.checked ? " is-flagged" : ""), id: "q-" + q.id });
        flag.addEventListener("change", () => {
          if (flag.checked) draft.flags[q.id] = true; else delete draft.flags[q.id];
          qNode.classList.toggle("is-flagged", flag.checked);
          refresh(p.key); saveDraft();
        });

        qNode.append(el("div", { class: "q-head" },
          el("div", { class: "q-text" }, el("span", { class: "q-num" }, "Câu " + num + "."), q.question),
          el("label", { class: "flag", title: "Đánh dấu để xem lại" }, flag, "Chưa chắc")));

        if (p.key === "A") {
          const choices = el("div", { class: "choices", role: "radiogroup" });
          const labels = [];
          ["A", "B", "C", "D"].forEach((letter) => {
            if (!q.options || q.options[letter] == null) return;
            const radio = el("input", { type: "radio", name: "ans-" + q.id, value: letter });
            radio.checked = draft.answers.A[q.id] === letter;
            const lab = el("label", { class: "choice" + (radio.checked ? " selected" : "") }, radio, el("b", {}, letter + "."), el("span", {}, q.options[letter]));
            radio.addEventListener("change", () => {
              draft.answers.A[q.id] = letter;
              labels.forEach((l) => l.classList.toggle("selected", l === lab));
              refresh("A"); saveDraft();
            });
            labels.push(lab);
            choices.append(lab);
          });
          qNode.append(choices);
        } else {
          const max = p.key === "B" ? CFG.MAX_FILL_LENGTH || 200 : CFG.MAX_TRANSLATION_LENGTH || 1000;
          const input = p.key === "B"
            ? el("input", { class: "input", type: "text", maxlength: max, autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "Nhập đáp án" })
            : el("textarea", { class: "input", maxlength: max, placeholder: "Nhập câu dịch tiếng Anh" });
          input.value = draft.answers[p.key][q.id] || "";
          const counter = p.key === "C" ? el("div", { class: "char-count" }) : null;
          const updateCounter = () => { if (counter) counter.textContent = `${input.value.length}/${max} ký tự`; };
          updateCounter();
          input.addEventListener("input", () => {
            draft.answers[p.key][q.id] = input.value.slice(0, max);
            updateCounter();
            refresh(p.key); saveDraft();
          });
          qNode.append(input);
          if (counter) qNode.append(counter); // append(null) sẽ in ra chữ "null"
        }
        qNodes[q.id] = qNode;
        list.append(qNode);
      });

      const idx = parts.indexOf(p);
      const prev = parts[idx - 1], next = parts[idx + 1];
      const nav = el("div", { class: "quiz-actions" },
        el("div", { class: "btn-row" },
          prev ? el("button", { class: "btn btn-ghost", type: "button", onclick: () => { switchPart(prev.key); window.scrollTo(0, 0); } }, "← " + prev.name) : null),
        el("div", { class: "btn-row" },
          el("button", { class: "btn btn-outline", type: "button", onclick: () => {
            saveDraft(true);
            if (next) { switchPart(next.key); window.scrollTo(0, 0); toast("Đã lưu. Chuyển sang " + next.name); }
            else toast("Đã lưu bài làm tạm thời");
          } }, next ? "Lưu và tiếp tục →" : "Lưu bài"),
          el("button", { class: "btn", type: "button", onclick: confirmSubmit }, "Nộp bài"))
      );

      const node = el("section", { class: "card hidden" },
        el("h2", { style: "font-size:1.2rem;margin-bottom:4px" }, `${p.name} – ${p.label}`),
        data.instructions && data.instructions[p.key] ? el("p", { class: "muted", style: "margin:0 0 6px" }, data.instructions[p.key]) : null,
        progress, palette,
        el("div", { class: "legend" },
          el("span", {}, el("i", { style: "background:var(--red)" }), "Đã trả lời"),
          el("span", {}, el("i", { style: "background:#fff;border:1.5px solid #cfd2d8" }), "Chưa trả lời"),
          el("span", {}, el("i", { style: "background:#f59e0b;border-radius:50%" }), "Chưa chắc")),
        list, nav);

      function refreshPalette() {
        questions.forEach((q) => {
          paletteBtns[q.id].classList.toggle("answered", isAnswered(p.key, q.id));
          paletteBtns[q.id].classList.toggle("flagged", !!draft.flags[q.id]);
        });
      }
      return { node, progress, refreshPalette };
    }

    refresh();
    switchPart(draft.currentPart);
  }

  // ================= Nộp bài =================
  async function confirmSubmit() {
    saveDraft(true);
    const rows = parts.map((p) => {
      const total = data[p.field].length, n = countAnswered(p);
      return { p, total, missing: total - n };
    });
    const missingTotal = rows.reduce((s, r) => s + r.missing, 0);
    const flagged = Object.keys(draft.flags).length;
    const body = el("div", {},
      el("p", {}, missingTotal ? `Em còn ${missingTotal} câu chưa trả lời:` : "Em đã trả lời tất cả các câu."),
      missingTotal ? el("ul", {}, rows.filter((r) => r.missing).map((r) => el("li", {}, `${r.p.name}: ${r.missing}/${r.total} câu chưa trả lời`))) : null,
      flagged ? el("p", {}, `Có ${flagged} câu em đánh dấu "Chưa chắc".`) : null,
      el("p", { class: "muted" }, "Sau khi nộp, em không sửa được bài này nữa. Em có chắc muốn nộp bài?"));
    const ok = await modal({ title: "Xác nhận nộp bài", body, confirmText: "Nộp bài", cancelText: "Xem lại" });
    if (ok) submit();
  }

  function buildPayload() {
    const answers = { A: {}, B: {}, C: {} };
    const questions = {};
    parts.forEach((p) => {
      const max = p.key === "A" ? 1 : p.key === "B" ? CFG.MAX_FILL_LENGTH || 200 : CFG.MAX_TRANSLATION_LENGTH || 1000;
      data[p.field].slice(0, p.max).forEach((q) => {
        const raw = draft.answers[p.key][q.id];
        let v = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, max) : "";
        if (p.key === "A" && !/^[ABCD]$/.test(v)) v = "";
        answers[p.key][q.id] = v;
        let text = q.question;
        if (p.key === "A" && q.options) text += " | " + ["A", "B", "C", "D"].filter((l) => q.options[l] != null).map((l) => `${l}. ${q.options[l]}`).join(" | ");
        questions[q.id] = String(text).slice(0, 1000);
      });
    });
    return {
      action: "submit",
      submissionId: draft.submissionId,
      topicId,
      topicTitle: topic.title,
      student: { name: draft.student.name, className: draft.student.className },
      answers,
      questions,
      flagged: Object.keys(draft.flags),
      startedAt: draft.startedAt,
      clientSubmittedAt: new Date().toISOString()
    };
  }

  let submitting = false;
  async function submit() {
    if (submitting) return;
    const url = (CFG.APPS_SCRIPT_URL || "").trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
      return showSubmitError("Hệ thống nộp bài chưa được cấu hình. Em vui lòng báo giáo viên. Bài làm của em vẫn được lưu tạm trên máy này.");
    }
    submitting = true;
    const overlay = el("div", { class: "modal-backdrop" },
      el("div", { class: "modal center" }, el("div", { class: "result-icon" }, "⏳"), el("h3", {}, "Đang nộp bài..."), el("p", { class: "muted" }, "Em vui lòng không đóng trang.")));
    document.body.append(overlay);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CFG.SUBMIT_TIMEOUT_MS || 45000);
    let result = null, errorMsg = "";
    try {
      const res = await fetch(url, {
        method: "POST",
        // text/plain để tránh CORS preflight với Apps Script
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(buildPayload()),
        redirect: "follow",
        signal: ctrl.signal
      });
      result = await res.json();
    } catch (e) {
      errorMsg = e.name === "AbortError"
        ? "Hệ thống phản hồi quá lâu. Em kiểm tra mạng rồi bấm \"Nộp lại\". Bài sẽ không bị nộp trùng."
        : "Không gửi được bài, có thể do mất kết nối mạng. Em kiểm tra mạng rồi bấm \"Nộp lại\".";
    } finally {
      clearTimeout(timer);
      overlay.remove();
      submitting = false;
    }

    if (result && result.ok === true && result.submissionId === draft.submissionId) {
      return renderSuccess(result);
    }
    if (!errorMsg) errorMsg = (result && result.message) || "Hệ thống chưa ghi nhận được bài. Em bấm \"Nộp lại\" hoặc báo giáo viên.";
    showSubmitError(errorMsg);
  }

  async function showSubmitError(msg) {
    const again = await modal({
      title: "Chưa nộp được bài",
      body: el("div", {}, el("div", { class: "alert alert-error" }, msg), el("p", { class: "muted" }, "Bài làm của em vẫn được giữ nguyên.")),
      confirmText: "Nộp lại", cancelText: "Đóng"
    });
    if (again) submit();
  }

  function renderSuccess(result) {
    const student = draft.student;
    const code = result.submissionCode || draft.submissionId.slice(0, 8).toUpperCase();
    clearDraft(); // xóa toàn bộ dữ liệu lưu tạm, gồm cả họ tên
    draft = null;
    root.innerHTML = "";
    window.scrollTo(0, 0);
    root.append(el("div", { class: "card center" },
      el("div", { class: "result-icon" }, "✅"),
      el("h1", { style: "font-size:1.5rem" }, "Nộp bài thành công!"),
      el("p", {}, `Cảm ơn ${student.name} (${student.className}). Thầy đã nhận được bài làm chuyên đề "${topic.title}".`),
      el("div", { class: "alert alert-ok" },
        el("div", {}, "Trạng thái: ", el("strong", {}, result.duplicate ? "Đã ghi nhận (bài này đã được nộp trước đó)" : "Đã ghi nhận")),
        el("div", {}, "Mã bài nộp: ", el("strong", {}, code)),
        result.receivedAt ? el("div", {}, "Thời gian: ", new Date(result.receivedAt).toLocaleString("vi-VN")) : null),
      el("p", { class: "muted" }, "Phần dịch sẽ được giáo viên chấm sau."),
      el("div", { class: "btn-row", style: "justify-content:center" },
        el("a", { class: "btn", href: "grammar.html" }, "Về danh sách chuyên đề"),
        el("a", { class: "btn btn-ghost", href: "index.html" }, "Trang chủ"))
    ));
  }

  // Cảnh báo khi rời trang trong lúc đang làm (bài vẫn được lưu tạm)
  window.addEventListener("beforeunload", () => { if (draft) saveDraft(true); });

  window.addEventListener("hashchange", () => location.reload());

  init();
})();
